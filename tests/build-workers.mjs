import { skillPlugin } from "../scripts/app-build/skills.mjs";
import { build } from "esbuild";
import { readFile } from "node:fs/promises";
const identity = JSON.parse(await readFile("dist/build-identity.json", "utf8"));
const common = {
  define: { __POSTROVE_BUILD_IDENTITY__: JSON.stringify(identity) },
  platform: "node",
  bundle: true,
  plugins: [skillPlugin],
};

await build({
  ...common,
  entryPoints: {
    "browser-app": "tests/support/browser-app.ts",
    "reading-fidelity-app": "tests/support/reading-fidelity-app.ts",
    "platform-expansion-app": "tests/support/platform-expansion-app.ts",
    "xiaohongshu-app": "tests/support/xiaohongshu-app.ts",
    "pi-model-worker": "tests/support/pi-model-worker.ts",
    "worker-network-app": "tests/support/worker-network-app.ts",
    forwarding: "tests/support/forwarding.ts",
    "reading-model/forwarding": "tests/support/forwarding-model.ts",
  },
  outdir: "build/test-workers",
  outExtension: { ".js": ".mjs" },
  format: "esm",
  packages: "external",
});

await build({
  ...common,
  entryPoints: {
    "update-test": "tests/support/update-app.ts",
    "content-test": "tests/support/content-app.ts",
  },
  outdir: "dist/main",
  outExtension: { ".js": ".cjs" },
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
});
