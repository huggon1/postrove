# Application verification

Start with the user action that could fail. Pick the smallest repeatable fixture that crosses the changed boundary. Keep live accounts, private records and logs out of every fixture.

## Commands and evidence

| Goal | Command |
| --- | --- |
| Verify types, local links and service rules | `npm run check` |
| Verify startup and the main desktop paths | `npm run test:smoke` |
| Reproduce one area | `npm run test:e2e -- research-desk` |
| Exercise the complete application suite | `npm run check:full` |
| List the cases on the current platform | `npx playwright test --list` |

Run the first two commands and the affected cases for routine changes. Playwright builds the app through the npm scripts. Launch review and test instances with a temporary profile. The desktop suite uses one worker per machine so native windows, Chrome lifecycle and profile locks stay deterministic. Keep the failure trace, screenshot and the earliest failing step until the fix is verified.

## E2E scope

- Entry, drafts and layout use the [desktop journey](e2e/research-desk.spec.ts), [navigation widths](e2e/workspace-layout.spec.ts) and [overlays](e2e/ui-overlays.spec.ts).
- Authentication and account state use [model settings](e2e/model-settings.spec.ts), [platform sessions](e2e/platform-session.spec.ts) and [browser ownership](e2e/platform-browser.spec.ts).
- Source changes cross the [browser agent](e2e/browser-agent.spec.ts), [platform scenarios](e2e/platform-expansion.spec.ts) and [material collection](e2e/material-collection.spec.ts). Keep login, redirect, partial capture, retry and late-worker cases.
- Use [reading recovery](e2e/reading-recovery.spec.ts) and [reader navigation](e2e/ui-reading-navigation.spec.ts) for saved content. Check visibility after deletion and restart. Read the [Windows failure record](windows-release-failures.md) before changing installation tests.

## Service and contract scope

Keep deterministic state transitions, identity, schema, translation and filesystem failures in [rules](rules/). Test a queue at admission and after cancellation or restart. Verify repeated delivery and out-of-order events. A synthetic response verifies the adapter contract. Live acceptance additionally needs the actual sign-in, content or release channel and explicit scope.

## CI scopes

[Checks](../.github/workflows/checks.yml) always runs Linux shared checks and a final `CI gate`. [Scope selection](../scripts/checks/ci.mjs) reads the full diff, including both names on moves. When history is unavailable it keeps the event's application scope.

| Change | Jobs |
| --- | --- |
| Docs, READMEs, homepage, screenshots, film source, teaser or poster alone | Static checks |
| Other changes on dev PRs or pushes to dev or main | Static checks and macOS smoke |
| Other changes on main PRs or automatic manual runs | Static checks, three macOS shards, Windows E2E, Windows package and installation |

The smoke set includes search, comparison and draft retention. Full macOS runs partition the same test list across runners and save evidence for each shard. Windows keeps its ordered core and application projects. The separate Windows package job tests installation. The gate verifies selected jobs succeeded and other jobs were skipped.

The PR label `ci:full` forces full checks and takes priority over `ci:skip-app`, which selects static checks. Label changes restart PR checks. Manual runs offer auto, quick and full. Branch pushes use their own diff. [Contribution workflow](../docs/contributing.md) describes which run permits a merge.

## Native update acceptance

[Failure cases](update-failures.md) define the shared update acceptance boundary. The controlled Electron fixture replaces update transport and native staging while retaining production UI, IPC, queue admission, and stores. The [macOS verifier](../scripts/development/verify-upgrade.mjs) proves native replacement, restart, compatible project signatures, and retained data with two real packages on separate build and verification runners. The [Windows verifier](../scripts/development/verify-windows-upgrade.mjs) installs a baseline and downloads its replacement through the production updater and NSIS. [Windows acceptance cases](windows-release-failures.md) define installation and data-retention checks. Release workflow runs upload each platform's evidence. The [release guide](../docs/releasing.md#signing-and-assets) owns signing and artifact setup.

## Packaged startup acceptance

The release package smoke check covers these failure cases:

- Missing ASAR resources, worker entries, icon, update configuration, or bundled Xiaohongshu reader stops verification before upload.
- A package version or source revision that differs from the workflow checkout fails the build identity check.
- Startup, preload, renderer, or page navigation failures produce a failed result and an available screenshot.
- A disabled packaged updater or an incorrect default browser mode fails the Settings check.
- A language change or scheduled message lost after restart fails the profile persistence check.

The check launches each platform's packaged executable twice with a fresh local profile and saves screenshots and a JSON result. Signing and native upgrade have their own checks. Live platform retrieval and the downloaded installer's first-open approval belong to [release acceptance](../docs/releasing.md#acceptance-and-publication).

`tests/rules/video-contracts.test.ts` covers generic video identity, part-specific timestamps, legacy YouTube evidence, application-ASR provenance, attempt publication, and connection-file exclusion. `tests/rules/bilibili-transcript.test.ts` covers native SRT, BV/av aliases, part/CID verification, explicit subtitle extraction, caption-access states, session fallback, cancellation, and scoped requests. The platform-expansion E2E exercises observed-URL admission and Bilibili caption material through the real Agent worker; the platform-session E2E exercises Bilibili login and scoped logout with controlled pages. Live subtitle availability and account access have separate acceptance evidence.

`platform-account-login.spec.ts` verifies login-triggered account snapshots, static status reads, and explicit refresh. Platform account layout evidence includes hover and keyboard-focus labels for homepage and refresh icons in both interface languages at desktop and compact widths.
