# Main process

[Architecture](../../docs/architecture-overview.md) owns runtime boundaries; [data contracts](../../docs/data-contracts.md) owns persistence.

| Path                                                                                                  | Responsibility                                                           |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `services.ts`, `main.ts`, `window.ts`, `preload.ts`                                                   | Service assembly, lifecycle, windows, and renderer bridge                |
| `services/focus-search/`                                                                              | Search admission, follow scheduler, and candidate submission             |
| `services/forwarding/`                                                                                | Collection orchestration and reading queue                               |
| `services/tasks/`                                                                                     | Task snapshots and native Pi export                                      |
| `services/platform-access.ts`                                                                         | Capture and material validation                                          |
| `services/browser-agent.ts`                                                                           | Browser and skill tool bridge                                            |
| `services/platform-browser.ts`, `services/browser-task-queue.ts`                                      | Shared Chrome operations, connection lanes, and maintenance barriers                                 |
| `integrations/bots/`, `integrations/feishu/`                                                          | Shared inbox and lifecycle, adapter registry, and Feishu transport       |
| `integrations/telegram/`                                                                              | Authorization, receipts, and acknowledgments                             |
| `services/application-updates.ts`, `services/electron-update-driver.ts`, `services/execution-gate.ts` | Update state, native validation, and execution admission                 |
| `services/model-service.ts`                                                                           | Native Pi connections, authentication interactions, and execution leases |
| `runtime/profile.ts`                                                                                  | Validated profile preparation and upgrade retention                      |
| `storage/`                                                                                            | [Typed local state and atomic JSON replacement](storage/json-store.ts)                                                      |

`services/content-service.ts` runs bounded shared text capabilities. `services/result-publisher.ts` publishes immutable terminal Markdown packages. `storage/advisor-store.ts` saves enabled language experts.

## Extending a site

- Register the website identity, language experts and stable route IDs in [advisor contracts](../shared/advisor-contracts.ts). Several routes may share one website session. Add the source prompt and URL identity rules in [source profiles](../shared/source-profiles.ts).
- Set the login and account boundaries in [platform accounts](services/platform-account.ts). The same domain rules apply to sign-in, account identity and logout. [Platform IPC](services/platform-ipc.ts) dispatches account actions for all registered connections.
- Bundle the route's [browser skill](../platforms/browser/skills.ts). Exercise both the signed-out and signed-in paths with fictional sessions. Check source identity and saved replies when a platform fails after submission.

The [speech service](services/speech/index.ts) owns bounded media acquisition, local recognition, and model readiness. [Speech processing](../../docs/speech-processing.md) defines its resource and integration contract.
