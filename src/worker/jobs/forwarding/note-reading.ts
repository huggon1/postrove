import { marked } from "marked";
import type { SourceContent } from "../../../shared/source-contracts";

// Bind recognized lines to the original image occurrence. Keep source Markdown
// untouched and never interpret photographed text as markup or instructions.
export function imageText(source: SourceContent, markdown: string) {
  if (!source.images.some((image) => image.recognizedText)) return markdown;
  const images = new Map(
    source.images.map((image) => [image.url, image.recognizedText]),
  );
  const plain = markdown.replace(/\s+/g, "");
  const blocks = marked.lexer(markdown);
  return blocks
    .map((block) => {
      if (block.type !== "paragraph") return block.raw;
      const additions: [string, string][] = [];
      for (const token of block.tokens ?? []) {
        if (token.type !== "image") continue;
        const text = images.get(token.href);
        if (!text) continue;
        images.delete(token.href);
        const lines = text
          .split("\n")
          .map((s) => s.trim())
          .filter(
            (s) =>
              s &&
              !plain.includes(s.replace(/\s+/g, "")) &&
              !/(?:https?:|www\.)/i.test(s),
          );
        if (!lines.length) continue;
        const quote = lines
          .map((line) => "> " + line.replace(/[\\`*_[\]<>#|~!]/g, "\\$&"))
          .join("  \n");
        additions.push([token.raw, token.raw + "\n\n" + quote + "\n\n"]);
      }
      let raw = block.raw;
      for (const [original, annotated] of additions)
        raw = raw.replace(original, () => annotated);
      return raw;
    })
    .join("");
}
