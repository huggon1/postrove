# Postrove architecture

Postrove is a local Electron application. Main owns configuration, scheduling, persistent state, browser access, and result publication. Pi Agents operate platform pages and process captured text. The renderer reads snapshots and sends validated preload commands.

[Interactive architecture](architecture/index.html) and its [Chinese edition](architecture/zh-CN/index.html) include each Agent's task, tools, Skill catalog, prompts, and outputs. [Product behavior](product-spec.md), [data contracts](data-contracts.md), and [prompt flow](agent-prompt-flow.md) own their respective details.

![System architecture](architecture/overview.svg)

[Diagram sources and publishing](architecture/README.md) describes regeneration, version control, and static hosting.

The diagram includes Gemini/YouTube, Reddit AI, source profiles, and platform reading tools. [Platform expansion design](platform-expansion-design.md) records the route design and live acceptance boundaries.

## Runtime boundaries and data ownership

| Layer           | Responsibility                                                                                        |
| --------------- | ----------------------------------------------------------------------------------------------------- |
| React workspace | Topics, independent replies, reading, schedules, member setup, settings                               |
| Electron Main   | Admission, frozen identities/languages, queues, model leases, cancellation, stores, receipts, results |
| Browser worker  | One Pi coding session per bridge or capture job; explicit tools and Skill loading                     |
| Content worker  | Bounded tool-free text Agents for shared content operations                                           |
| Reading worker  | Saved material chunks, translation, fidelity correction, introduction, progress                       |
| Shared Chrome   | Platform login sessions, per-connection search lanes, and exclusive browser maintenance               |

`FocusSearchStore` saves topics and schedules in `focus-search.json`. `AdvisorStore` saves enabled language experts in `advisors.json`. Website connections share login across route-and-language experts. The advisor registry binds each route to a source platform and search Skill. Reddit also admits guest use. `ForwardingStore` saves reading tasks and materials in `forwarding.json`; `TaskStore` saves execution events in `tasks.json`. Main validates every update before notifying React. [Data contracts](data-contracts.md) own exact fields and ordering.

Main coalesces workspace change notifications for 100 ms from the first event. Progress remains visible during a continuous stream. The renderer asks once for visible reading tasks and sends its known terminal versions. [The reading projection](../src/renderer/product-ui.ts) reuses matching material, refreshes changed items and drops hidden records. Active tasks always carry their latest content. Update installation uses a separate notification channel.

## Topic execution

A manual or scheduled send resolves enabled experts and freezes role, connection, question language, reading language, run identity, and prompt/Skill revisions. Main acquires an execution lease and owns a [question preparation pool](../src/main/services/focus-search/question-preparation.ts) for that topic. Each target language shares one in-flight preparation and saved outcome. Each expert appends its route source profile’s enhancement sentence to that language version. Main saves the actual question before browser execution.

Each expert receives a separate bridge task. The bridge sees a generic system, prepared question, output contract, browser tools, and the selected route’s Skill summary. It selects and loads that Skill. The Skill supplies the platform's fixed entry address and page guide. The bridge submits the prepared question once and captures the stable answer. Browser snapshots expose Reddit streaming and refreshed answer bodies beyond the general link-count filter. Reply validation requires the complete recognized answer container before Main saves its citation scope.

Main commits the answer and acknowledges it. The same Pi session continues into citation extraction. Captures and observed URLs establish provenance; Main validates the source profile’s original post, comment, or video identity before accepting sources. Main generates a reading version through one shared text operation. Original and reading versions remain separate. Each expert has its own cancellation signal and receipt state. Shared question preparation continues for its remaining consumers, and all preparation, bridge, and reading workers drain before the topic releases its model lease. Main sequences topics in its search queue. Within a topic, bridge tasks run concurrently across frozen `connectionId` values; each connection advances to its next language expert after the previous bridge saves its answer and citations. Reading preparation continues independently through the bounded content service.

## Collection and content capabilities

Manual links, collected topic sources, and authorized bot messages use one reading pipeline. `PlatformAccess.collect` starts a capture Agent for every source. The Agent receives an address, capture scope, output contract, browser tools, and reading Skill summaries. It loads the relevant Skill and chooses page operations and available platform reading tools for that scope. Main validates and saves the captured source, then dispatches direct references one level deep. The reading worker consumes saved material.

Platform reading tools provide specific retrieval operations within the capture session. `read_xiaohongshu` retrieves observed notes through its installed adapter. `read_youtube_transcript` uses pinned yt-dlp and Deno to preserve original captions, metadata, and timestamps for an observed video. The YouTube Skill guides additional page capture and browser transcript fallback. Repeated caption reads reuse the saved attempt. The generic `read_video_transcript` tool dispatches through `VideoTranscriptReaders`; each reader provides readiness and attempt-scoped reading. A Main-owned `VideoReadSession` supplies source-scoped JSON access when a reader needs the existing application session. Tool and browser captures share task-scoped evidence validation and result publication.

`translate_question`, `prepare_reading`, `translate_content`, `format_content`, `structure_content`, and `introduce_content` share one content dispatcher. [Question preparation](agent-prompt-flow.md#question-and-answer-flow) has its own structured translation contract. Main calls service operations directly for preparation and presentation. Browser Agents can call `structure_content` with a current-task capture ID; Main resolves the evidence and invokes the same isolated implementation. Text Agents receive explicit content and output instructions with empty tool and Skill lists. Text-service concurrency is bounded at two; each task carries cancellation and output budgets.

The reading worker uses the same translation and introduction implementations with its chunk/progress channel. Markdown fidelity checks preserve links, executable code, and identifiers. One correction attempt repairs fidelity failures. Original captures survive processing failures.

The [caption reader](../src/main/services/caption-reader.ts) and [runtime helper](../src/main/services/video-runtime.ts) share evidence formatting and bounded execution across video providers. Platform adapters retain their own identity, part selection, page access and track discovery.

## Browser, model, and integration boundaries

Route registration derives experts and connection choices from [advisor contracts](../src/shared/advisor-contracts.ts). [Platform IPC](../src/main/services/platform-ipc.ts) isolates browser operations from presentation. Account names come from an explicit login or refresh. Ordinary view changes read the saved observation.

`PlatformBrowser` owns Chrome, sessions, constrained operations, and `BrowserTaskQueue`. Search jobs use connection lanes; collection, login, logout, and explicit mode changes form global barriers. A queued barrier waits for active lanes and holds later jobs. Queued cancellation releases its waiting entry immediately. Active pages retain one browser mode until they drain. Shutdown rejects queued jobs and waits for active page cleanup. Session-status writes use a separate serial queue. `BrowserAgent` maps worker calls to validated operations and current-task captures. `PlatformAccess` validates source identity and caches images. Both browser Agent types use explicit `load_platform_skill`; automatic project instruction and extension discovery stays disabled in the Pi session factory.

Background task pages and material-image downloads use the installed Chrome user agent with the Chrome product name. Before page navigation, Main applies that identity with Chrome's reported Client Hints, retaining its versions, architecture, and platform. Each task page owns this identity for its lifetime.

[The Pi bridge](../src/pi/README.md) adapts native ModelRuntime, authentication, stream handling, reasoning, and request options. Main owns active connection selection and leases. A lease freezes model/options and retains its credential directory through worker cleanup. Browser and tool-free sessions export native transcripts under `browser-traces`. Task log export packages expert runs and reading attempts into one standalone page using the [trace contract](data-contracts.md#task-snapshots-and-activity-messages).

Worker environments inherit explicit proxy policy. On macOS and Windows, GUI startup resolves explicit proxy variables before manual system proxy settings. Loopback traffic retains direct routing. Default workers receive the minimal permitted environment; environment-auth connections explicitly opt into native ambient credential resolution.

`integrations/bots/` owns durable intake, authorization, account lifecycle, history reconciliation, deduplication, and receipts. Telegram and Feishu adapters own their protocols and transport credentials. Both submit the same forwarding identity contract. Bot acceptance and reading completion have independent receipts.

## Recovery, files, and profiles

Main persists the submitted checkpoint and observed conversation URL before continuing. Recovery of submitted work inspects the existing conversation; it retains captured answers when later stages fail. Queued work keeps its admitted input. Terminal runs publish an atomic, immutable result directory; latest follows the newest admitted terminal run. [Result packages](data-contracts.md#result-packages) define files and retry identities.

The build reads registered Skill headers with the Pi SDK once. The desktop, tests and offline diagram share that catalog. An unconfigured workspace loads the model runtime when the user opens Background models. Existing connections still restore before use.

Profiles isolate business records, connections, platform sessions, cached media, results, and traces. The topic upgrade preserves those stores and maps legacy platform sections to language experts. Profile copying validates regular local files and includes credentials only through its explicit option. The current startup keeps historical business-generation markers as inert migration evidence.
