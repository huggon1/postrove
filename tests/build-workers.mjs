import { skillPlugin } from "../scripts/app-build/skills.mjs";
import { build } from "esbuild";
import { readFile } from "node:fs/promises";
const identity = JSON.parse(await readFile("dist/build-identity.json", "utf8"));
await build({
  define: { __POSTROVE_BUILD_IDENTITY__: JSON.stringify(identity) },
  entryPoints: {
    "browser-app": "tests/support/browser-app.ts",
    "platform-expansion-app": "tests/support/platform-expansion-app.ts",
    "xiaohongshu-app": "tests/support/xiaohongshu-app.ts",
    "pi-model-worker": "tests/support/pi-model-worker.ts",
    "worker-network-app": "tests/support/worker-network-app.ts",
    forwarding: "tests/support/forwarding.ts",
    "reading-model/forwarding": "tests/support/forwarding-model.ts",
  },
  outdir: "build/test-workers",
  outExtension: { ".js": ".mjs" },
  platform: "node",
  bundle: true,
  format: "esm",
  packages: "external",
  plugins: [skillPlugin],
});

await build({
  define: { __POSTROVE_BUILD_IDENTITY__: JSON.stringify(identity) },
  entryPoints: {
    "update-test": "tests/support/update-app.ts",
    "content-test": "tests/support/content-app.ts",
  },
  outdir: "dist/main",
  outExtension: { ".js": ".cjs" },
  platform: "node",
  bundle: true,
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
