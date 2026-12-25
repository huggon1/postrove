import { marked, type Token, type Tokens } from "marked";

function tokens(body: string) {
  const result: Token[] = [];
  marked.walkTokens(marked.lexer(body), (token) => {
    result.push(token);
  });
  return result;
}
function executable(token: Token): token is Tokens.Code {
  if (token.type !== "code") return false;
  if (token.lang && !/^(text|plaintext|markdown|md|mermaid)$/i.test(token.lang))
    return true;
  return /^(?:\s*(?:git|npm|npx|node|python\d*|bash|sh|docker|curl|uv|pip\d*|const|let|var|import|export|function|class|def|from)\s|\s*[A-Z_][A-Z_\d]*=)/m.test(
    token.text,
  );
}
const destinations = (list: Token[]) =>
  list.filter(
    (t): t is Tokens.Link | Tokens.Image =>
      t.type === "link" || t.type === "image",
  );

// Link sets alone cannot detect a swapped photo or a value moved to the wrong row.
function retainedStructure(source: Token[], output: Token[]) {
  const images = (tokens: Token[]) =>
    destinations(tokens)
      .filter((t) => t.type === "image")
      .map((t) => t.href);
  if (JSON.stringify(images(source)) !== JSON.stringify(images(output)))
    return false;
  const tables = (tokens: Token[]) =>
    tokens.filter((t): t is Tokens.Table => t.type === "table");
  const before = tables(source),
    after = tables(output);
  if (!before.length) return true;
  const values = (table: Tokens.Table) =>
    [table.header, ...table.rows].map((row) =>
      row.map(
        (cell) =>
          cell.text
            .replace(/(?<=\d),(?=\d{3}\b)/g, "")
            .replaceAll("％", "%")
            .match(/[+-]?\d+(?:\.\d+)?%?/g) ?? [],
      ),
    );
  return (
    JSON.stringify(before.map(values)) === JSON.stringify(after.map(values))
  );
}

// A correction may still localize one pathname. Only restore it when both
// sequences anchor the same unique token. Parsing again checks the result.
function restorePath(original: Token[], translated: Token[], text: string) {
  const before = destinations(original);
  const after = destinations(translated);
  if (before.length !== after.length) return text;
  const changes = before.flatMap((token, i) =>
    token.type !== after[i].type || token.href !== after[i].href ? [i] : [],
  );
  if (changes.length !== 1) return text;
  const source = before[changes[0]],
    draft = after[changes[0]];
  const url = URL.parse(source.href),
    other = URL.parse(draft.href);
  if (
    source.type !== draft.type ||
    !url ||
    !other ||
    url.protocol !== "https:" ||
    url.origin !== other.origin ||
    url.username ||
    url.password ||
    other.username ||
    other.password ||
    before.some((token) => token !== source && token.href === draft.href) ||
    after.some((token) => token !== draft && token.href === source.href) ||
    draft.raw.split(draft.href).length !== 2 ||
    text.split(draft.raw).length !== 2
  )
    return text;
  const restored = text.replace(draft.raw, () =>
    draft.raw.replace(draft.href, () => source.href),
  );
  const links = destinations(tokens(restored));
  return links.length === before.length &&
    links.every(
      (token, i) =>
        token.type === before[i].type && token.href === before[i].href,
    )
    ? restored
    : text;
}

export function preserveReadingSyntax(
  original: string,
  translated: string,
  repairPath = false,
) {
  const source = tokens(original),
    output = tokens(translated);
  let text = translated;
  for (const type of ["code", "codespan"] as const) {
    const before = source.filter((t) => t.type === type),
      after = output.filter((t) => t.type === type);
    if (before.length !== after.length) continue;
    const replacements = new Map<string, string>();
    before.forEach((token, i) => {
      if (type === "codespan" || executable(token))
        replacements.set(after[i].raw, token.raw);
    });
    if (replacements.size) {
      const pattern = new RegExp(
        [...replacements.keys()]
          .sort((a, b) => b.length - a.length)
          .map((raw) => raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
          .join("|"),
        "g",
      );
      text = text.replace(pattern, (raw) => replacements.get(raw)!);
    }
  }
  if (repairPath) text = restorePath(source, tokens(text), text);
  const restored = tokens(text);
  const urls = (list: Token[]) =>
    new Set(destinations(list).map((t) => t.href));
  const expected = urls(source),
    actual = urls(restored);
  const missing = [...expected].filter((url) => !actual.has(url));
  const invented = [...actual].filter(
    (url) => !expected.has(url) && !original.includes(url),
  );
  const changedStructure = !retainedStructure(source, restored);
  const missingCode = source
    .filter(executable)
    .some(
      (token) =>
        !restored.some((t) => t.type === "code" && t.text === token.text),
    );
  const missingIdentifiers = source
    .filter((t): t is Tokens.Codespan => t.type === "codespan")
    .some(
      (token) =>
        !restored.some((t) => t.type === "codespan" && t.text === token.text),
    );
  return {
    text,
    valid:
      missing.length === 0 &&
      invented.length === 0 &&
      !missingCode &&
      !missingIdentifiers &&
      !changedStructure,
    changedStructure,
    missingUrls: missing,
    inventedUrls: invented,
    missingCode,
    missingIdentifiers,
  };
}
