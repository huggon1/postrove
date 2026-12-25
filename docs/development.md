# Development guide

Commands run from the repository root with Node.js 24 or later and npm.

For branch or worktree creation, PRs, batch promotion, and urgent release fixes, follow the [contribution workflow](contributing.md).

## Try the desktop in a minute

For a quick preview on an empty desktop, select **Open sample topic**. It holds the answers and readings in memory, with local illustrations and no external links. To try search and navigation, run `npm ci` once, then `npm run demo` or `npm run demo -- --language zh-CN`. Open the pixel-game topic, compare replies, search for the tutorial and switch to its original text. These records are fictional. In this temporary tour, each of the four source titles opens a local reading. The tour hides external source and collection actions on the sample topic. The screenshots use the normal release controls with two example readings. The command creates a temporary review profile and removes it on exit. Quit the app to finish. Use a persistent review profile for real setup.

## Run the application from source

```sh
npm ci
npm run dev
```

`dev` builds `dist/` and launches Electron. Quit and rerun after source changes. The default launch uses regular application data. The topic upgrade preserves business records, connections, platform sessions, and results through the [retention contract](data-contracts.md#telegram-queue-and-upgrade-retention).

## Try changes with separate data

```sh
POSTROVE_TEST_DATA="$PWD/tmp/dev-profile" npm run dev
```

The selected directory retains its records across launches. A separate path defaults to review mode, with bot receiving paused during preparation. Saving bot credentials starts the selected receiver for that instance.

In Windows PowerShell, set the same profile with `$env:POSTROVE_TEST_DATA = "$PWD/tmp/dev-profile"` before running `npm run dev`.

## Storage on macOS

Normal startup and reviews use local credential files. Old Chrome profiles with a native marker remain untouched when Postrove selects the isolated store. Sign in once there. Update the complete [Browser skill](../skills/postrove-browser/) to follow the session selector. Older encrypted Telegram or model credentials can be replaced through normal setup. [Storage contracts](data-contracts.md#development-profiles-and-execution-identity) describe explicit legacy options and their system-prompt risk.

## Work with platform content

Install Google Chrome and configure the platform connection in Members. Shared Chrome retains site sessions under the selected profile. Reddit supports guest use. `npm run setup:xhs` prepares the optional Xiaohongshu note reader. `npm run setup:youtube` downloads and verifies pinned yt-dlp and Deno for original YouTube captions and Bilibili native captions; browser capture supplies fallback. Bilibili caption reading reuses the shared browser session when its subtitle endpoint requires sign-in. `npm run prepare:runtime` prepares both packaged readers.

## Check types or build output

`npm run typecheck` reports TypeScript diagnostics. `npm run build` rebuilds Electron, workers, and the renderer. The [test guide](../tests/README.md) owns the verification commands and evidence scope.

## Preview the homepage

Run `npm run homepage:dev` and open [English](http://127.0.0.1:4317/postrove/) or [简体中文](http://127.0.0.1:4317/postrove/zh-CN/). Add `#film` to open the player. Use `-- --port 4320` for another port or `-- --dir dist/homepage` to serve an existing build. Rebuild after editing.

`npm run homepage:build` renders both languages, the four-view desktop tour, the player and the press kit into `dist/homepage/`. [Content](../website/content.js) owns copy. [Artwork](../website/art.js) places the shared objects. The [film guide](../scripts/film/README.md) covers source frames, score, captions and rendering. Refresh screenshots before re-rendering the film. Regenerate the sixteen card images with `node scripts/homepage/posters.mjs` and rebuild the site to package both ZIP downloads. Inspect [the gallery](http://127.0.0.1:4317/postrove/cards.html) before committing.

[Homepage CI](../.github/workflows/pages.yml) builds related PRs to `main`. Deployment uses main and the reviewed static files. App builds preserve the preview folder and the package includes only desktop outputs.

## Create an installation package

```sh
npm run prepare:runtime
npm run package:app
```

Run `npm run package:app` on macOS Apple silicon or `npm run package:windows` on Windows x64. Keep renderer-only packages and test parsers in `devDependencies`. esbuild bundles the renderer, while Workers load their external packages at runtime. Packaging clears generated `release/` output and rebuilds the app and icon. macOS produces DMG, ZIP, and `latest-mac.yml`; Windows produces a per-user NSIS EXE and `latest.yml`. Both commands write blockmaps, SHA-256 checksums, and a build manifest after checking the update feed's package digest. The cleanup also retires the obsolete bird-search runtime.

## Application artwork

[`assets/postrove-icon.svg`](../assets/postrove-icon.svg) supplies the README, window, Dock, favicon, and package icon. [`assets/postrove-mark.svg`](../assets/postrove-mark.svg) supplies the compact workspace mark. `npm run build` copies both SVGs and renders `dist/assets/postrove.png`; `npm run build:icon` renders `build/postrove.ico` and, on macOS, `build/postrove.icns` from the same artwork.

## Prepare a review profile

```sh
npm run review -- --profile /absolute/path/to/review-data
npm run review -- --profile /absolute/path/to/new-review-data --from /absolute/path/to/source-data
```

Copy preparation requires an inactive source and preserves current-generation records. `--include-auth` includes supported credentials, including the native Pi connection directory and its model catalogs. Review startup keeps bot receiving paused until the selected connection is configured or verified in that instance. The launcher displays build and profile identity.

## Verify the topic workspace

Use a review profile with the intended model and platform sessions. Enable language experts, send a topic, read independent replies and member receipts, save a scheduled message, collect sources into Reading, stop an active member, and export its Pi logs. Check partial-platform results and English output. Record inputs, screenshots, saved state, and observed failures in a local acceptance directory. [Product behavior](product-spec.md) defines expected outcomes.

## README screenshots

The [screenshot guide](../assets/screenshots/README.md) owns the current scenes and sample-data scope. Capture both interface languages from the running topic workspace with separate profiles and fictional records.

## Verify reading with live sources

Submit a public source link in Reading. Inspect source coverage, translated body, introduction, and direct references. The [reading helper](../scripts/development/verify-reading.ts) submits through Electron IPC and exports saved material:

```sh
npm run build
npx tsx scripts/development/verify-reading.ts --profile /absolute/path/to/review-data --output /absolute/path/to/reading-evidence
```

The helper's `--help` lists sample selection. `--retry-existing` exercises the retained internal recovery API; user-facing flows expose retry and Stop in reading status.

## Release preparation

After local packaging, `npm run test:package` launches the native packaged executable with separate data, checks startup, enabled updates, and retained language and schedules after restart. It saves evidence under `.tmp/package-verification/`. Options `--app`, `--profile`, and `--output` select the installation, retained test data, and evidence paths.

On Windows, `npm run test:windows-installation` exercises installation, reinstallation, and uninstallation in a Unicode path. `npm run test:windows-upgrade` builds two versions, installs the baseline, and uses the production updater to download, replace, and restart the application. Evidence enters `.tmp/windows-installation/` and `.tmp/windows-upgrade/evidence/`.

The [release guide](releasing.md) owns approval, signing, assets, and GitHub publication. On macOS, its workflow uses `npm run prepare:upgrade` to build a signed pair and `npm run test:upgrade` to verify native replacement and restart on a separate runner. Evidence enters `.tmp/signed-upgrade/evidence/` and workflow artifacts.
