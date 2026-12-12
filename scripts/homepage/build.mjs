import {
  copyFile,
  cp,
  mkdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildPressKit } from "./press-kit.mjs";
import { renderHomepage } from "../../website/render.js";
import { repo } from "../../website/content.js";
import { editionPath } from "../../website/routes.js";
import {
  pageLinks,
  renderHead,
  renderSitemap,
  languages,
} from "../../website/metadata.js";

const repositoryRoot = fileURLToPath(new URL("../../", import.meta.url));
const files = [
  ...["styles.css", "main.js", "routes.js", "images.js", "content.js", "art.js", "cards.html", "cards.css", "cards.js"]
    .map((name) => [`website/${name}`, name]),
  ...[
    "postrove-mark.svg", "postrove-icon.svg", "folio.webp", "film/postrove.mp4", "film/postrove-zh-CN.mp4", "film/poster.jpg",
    ...languages.flatMap((language) => [
      `film/captions-${language}.vtt`,
      ...["topics", "topic", "compare", "reading"].map((name) => `screenshots/${name}-${language}.png`),
    ]),
  ].map((name) => [`assets/${name}`, `assets/${name}`]),
];

// Use the checked-in exports. Pages can build without the desktop toolchain.
async function includeArchitecture(output, language) {
  const section = "architecture/";
  const edition = editionPath(language, section);
  const source = path.join(repositoryRoot, "docs", edition);
  const target = path.join(output, edition);
  const en = language === "en";
  const root = en ? "../../" : "../../../";
  const github = `${repo}/blob/main/`;
  const home = editionPath(language, en ? "../" : "../../");
  const icon = await readFile(path.join(repositoryRoot, "assets/postrove-icon.svg"), "base64");
  const page = (await readFile(path.join(source, "index.html"), "utf8"))
    .replace('href="data:,"', `href="data:image/svg+xml;base64,${icon}"`)
    .replace("</head>", pageLinks(language, section) + "\n</head>")
    .replace(`href="${root}${en ? "README.md" : "README.zh-CN.md"}">`,
      `href="${home}" aria-label="${en ? "Postrove home" : "返回 Postrove 官网"}"><span aria-hidden="true">←</span>`)
    .replace(en ? 'href="zh-CN/index.html"' : 'href="../index.html"', en ? 'href="zh-CN/"' : 'href="../"')
    .replaceAll(`href="${root}docs/`, `href="${github}docs/`)
    .replace(`"root":"${root}"`, `"root":"${github}"`);
  if (!page.includes(`"root":"${github}"`) || page.includes(`href="${root}`))
    throw new Error(`Unresolved repository links in ${edition}index.html`);
  await mkdir(target, { recursive: true });
  await writeFile(path.join(target, "index.html"), page);
  for (const name of ["overview.svg", "overview.mmd"])
    await copyFile(path.join(source, name), path.join(target, name));
}

export async function buildHomepage({
  outputDirectory = path.join(repositoryRoot, "dist/homepage"),
} = {}) {
  for (const [source] of files) {
    const details = await stat(path.join(repositoryRoot, source));
    if (!details.isFile())
      throw new Error(`Homepage source is not a file: ${source}`);
  }

  await rm(outputDirectory, { recursive: true, force: true });
  for (const [source, destination] of files) {
    const outputFile = path.join(outputDirectory, destination);
    await mkdir(path.dirname(outputFile), { recursive: true });
    await copyFile(path.join(repositoryRoot, source), outputFile);
  }

  await cp(
    path.join(repositoryRoot, "website/media"),
    path.join(outputDirectory, "media"),
    { recursive: true },
  );
  await cp(
    path.join(repositoryRoot, "website/exports"),
    path.join(outputDirectory, "exports"),
    { recursive: true },
  );
  const template = await readFile(
    path.join(repositoryRoot, "website/index.html"),
    "utf8",
  );
  for (const language of languages) {
    await buildPressKit(outputDirectory, language);
    const assetPrefix = language === "en" ? "./" : "../";
    const directory = path.join(outputDirectory, editionPath(language));
    await includeArchitecture(outputDirectory, language);
    await mkdir(directory, { recursive: true });
    const replacements = {
      language,
      assetPrefix,
      head: renderHead(language, assetPrefix),
      body: renderHomepage(language, { assetPrefix }),
    };
    const html = template.replace(
      /\{\{(language|assetPrefix|head|body)\}\}/g,
      (_, key) => replacements[key],
    );
    await writeFile(path.join(directory, "index.html"), html);
  }
  await writeFile(path.join(outputDirectory, "sitemap.xml"), renderSitemap());
  return outputDirectory;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await buildHomepage();
  console.log("Built homepage at dist/homepage");
}
