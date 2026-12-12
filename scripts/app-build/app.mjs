import { skillPlugin } from "./skills.mjs";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { build } from "esbuild";
import { mkdir, copyFile, rm } from "node:fs/promises";
const identity = {
  revision: execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim(),
  dirty: !!execFileSync("git", ["status", "--porcelain"], {
    encoding: "utf8",
  }).trim(),
  version: JSON.parse(await readFile("package.json", "utf8")).version,
  platform: process.platform + "-" + process.arch,
  builtAt: new Date().toISOString(),
};
const define = { __POSTROVE_BUILD_IDENTITY__: JSON.stringify(identity) };
// The homepage can be previewed while rebuilding or testing the desktop.
await Promise.all(
  ["main", "renderer", "assets", "worker", "platforms"].map(async (name) => {
    const dir = `dist/${name}`;
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
  }),
);
await sharp("assets/postrove-icon.svg", { density: 576 })
  .resize(1024, 1024)
  .png()
  .toFile("dist/assets/postrove.png");
await mkdir("dist/assets/film");
for (const asset of [
  "folio.webp",
  "pixel-lab.svg",
  "motion-lab.svg",
  "postrove-mark.svg",
  "postrove-icon.svg",
  "film/postrove.mp4",
  "film/postrove-zh-CN.mp4",
  "film/captions-en.vtt",
  "film/captions-zh-CN.vtt",
])
  await copyFile(`assets/${asset}`, `dist/assets/${asset}`);
await build({
  define,
  entryPoints: ["src/main/main.ts", "src/main/preload.ts"],
  outbase: "src",
  outdir: "dist",
  outExtension: { ".js": ".cjs" },
  bundle: true,
  platform: "node",
  format: "cjs",
  external: [
    "electron",
    "electron-updater",
    "builder-util-runtime",
    "playwright-core",
    "@earendil-works/pi-coding-agent",
    "@earendil-works/pi-ai",
    "@earendil-works/pi-agent-core",
  ],
  plugins: [skillPlugin],
});
await build({
  define,
  entryPoints: [
    "src/worker/model-worker.ts",
    "src/worker/content-worker.ts",
    "src/worker/jobs/browser/worker-entry.ts",
    "src/worker/jobs/forwarding/worker-entry.ts",
  ],
  outdir: "dist/worker",
  outExtension: { ".js": ".mjs" },
  bundle: true,
  platform: "node",
  format: "esm",
  packages: "external",
  plugins: [skillPlugin],
});
await build({
  define,
  entryPoints: ["src/renderer/main.tsx"],
  outdir: "dist/renderer",
  entryNames: "app",
  chunkNames: "chunks/[name]-[hash]",
  splitting: true,
  bundle: true,
  platform: "browser",
  format: "esm",
  minify: true,
  loader: { ".svg": "file" },
});
await copyFile("src/renderer/index.html", "dist/renderer/index.html");

await import("node:fs/promises").then((fs) =>
  fs.writeFile("dist/build-identity.json", JSON.stringify(identity)),
);
