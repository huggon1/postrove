# Postrove data and message contracts

This document defines logical objects, cross-process fields, and persistence order for the topic workspace. The [product specification](product-spec.md) owns business behavior; [architecture](architecture-overview.md) owns runtime responsibilities. TypeScript schemas define the exact implemented field shapes.

## Identity and persistence ownership

The [architecture](architecture-overview.md#runtime-boundaries-and-data-ownership) defines writable-state ownership.

| Identity                 | Object                                                   |
| ------------------------ | -------------------------------------------------------- |
| `followId`               | Saved search conditions and recurring schedule           |
| `reportId`               | One independent search report                            |
| `taskId`                 | One search or parsing execution                          |
| `sectionId`              | One language expert's reply in a topic                   |
| `candidateId`, `postKey` | A candidate occurrence and its canonical source identity |
| `resultId`, `materialId` | Parsing delivery identity and saved reading report       |

Timestamps use ISO strings with timezone information. Ordinary event timestamps display local time; scheduled occurrences follow the [saved-zone presentation](product-spec.md#scheduled-messages). Saved follow snapshots keep reports readable after configuration edits or deletion.

Preferences and reading-task commits replace their JSON files atomically before publishing in-memory state. On Windows, a transient `EPERM`, `EBUSY`, or `EACCES` during replacement retries for up to two seconds. An exhausted retry returns the write error and retains the previously committed file and state.

## Search conditions, follows, and reports

`StartFocusSearch` accepts `question`, unique selected `advisorIds`, and matching unique `platforms`. The service trims outer question whitespace. New sends use `period: all`; historical period values remain readable. An advisor is one supported platform AI plus query language. `x-grok-zh` and `x-grok-en` share `connectionId: x-grok`; `xiaohongshu-diandian-zh` uses `xiaohongshu-diandian`. `advisors.json` stores the enabled IDs. Legacy callers and historical sections map X to English and Xiaohongshu to Chinese. Interface, query, and reading languages are independent. `preferences.json` stores interface language, reading language (`app`, `zh-CN`, `en`), and browser visibility.

`Follow` saves `followId`, name, question, platforms, period, schedule, paused state, revision, creation/update times, and nullable `nextRunAt`. A null next run marks exhaustion. `lastSkippedAt` records the latest skipped occurrence. `lastOccurrenceAt` records the latest consumed occurrence. `lastEvaluatedAt` retains the evaluation watermark across clock rollback and restart.

Version 2 schedules save `version: 2`, an IANA `timeZone`, `startDate` in YYYY-MM-DD, optional inclusive `endDate`, and unique HH:mm `times`. Calendar rules allow one to six times. Cadence selects these fields:

| Cadence    | Fields                                                                                                             |
| ---------- | ------------------------------------------------------------------------------------------------------------------ |
| `once`     | One time on `startDate`                                                                                            |
| `daily`    | Integer `interval` from 1 through 52                                                                               |
| `weekly`   | Integer `interval` from 1 through 52 and unique `weekdays` (0 Sunday through 6 Saturday)                           |
| `monthly`  | Integer `interval` from 1 through 52 and `monthly`: day 1–31 or `last`, or weekday with ordinal 1–4 or -1 for last |
| `interval` | One anchor time, integer `interval` from 1 through 1440, and `unit` minutes or hours                               |

The shared schema validates real calendar dates, zones, unique times and weekdays, integer bounds, and end-date ordering. The renderer and service use the same occurrence calculator. [Scheduling behavior](product-spec.md#scheduled-messages) owns calendar semantics.

Legacy daily and weekly schedules retain their `time` and `weekday`. Opening the store derives version 2 rules using the current device zone and the record's creation date. The next successful store mutation saves the normalized rules through the existing atomic replacement path.

`FocusSearchReport` saves `reportId`, `taskId`, question, output language, creation time, origin manual or follow, period, platforms, sections, and candidate submissions. Follow runs add `followId`, `followName`, `followRevision`, and `scheduledFor`. New runs freeze these inputs when admitted to the queue.

Report status is queued, running, completed, partial, failed, or stopped. `finishedAt` records its terminal time. `taskOutcome` persists completion, failure, or cancellation so startup can reconcile an interrupted task event after report commit. Each section saves `advisorId`, `connectionId`, independent `runId`, query language, prompt/Skill revisions, exact prepared and submitted prompts, original reply bytes, optional `readingReply`, candidates, state, warnings, and failure stage. `checkpoint` records prepared, submitted, or answered plus the observed conversation URL. `processingIssue` retains reading-version failure alongside the original answer. Cancellation is scoped to the section or parent topic.

A section can preserve a bounded model authorization issue with the saved connection UUID, provider display name, and OAuth flag, or a platform account action code with its existing advisor identity. Historical sections without these fields keep their saved receipt text. The manual-send readiness response carries the current model issue and the requested sign-in-required platform connection IDs. Provider error bodies and session credentials stay inside their owning processes.

Section `citationExtraction` records pending, running, completed, empty, or failed, with an optional error. The main process commits the captured answer before acknowledging source extraction. Interrupted reports retain those committed replies.

Report loading keeps current schema fields and strips retired synthesis data. Existing platform replies, candidates, and submission associations remain available.

`questionPreparations` optionally saves each topic's `zh-CN` and `en` preparation. Each entry has state `preparing`, `ready` with its question, or `failed` with its error. The report's frozen original question defines the input for both entries. Main commits a ready entry before composing and saving the expert's platform-specific prompt. Dependents reuse the saved outcome and correction budget. Supported topic recovery reuses ready and failed entries; an interrupted preparing entry starts a fresh preparation. Historical reports acquire entries as their pending experts request them.

## Candidate sources and parsing submission

Candidates contain identity, canonical `postKey`, URL, title, description, and optional displayed publication date. The saved answer and associated source captures establish citation evidence; titles and dates come from those captures. Main validates each candidate's platform and post identity. New Xiaohongshu candidates require an observed source-card address with access parameters, or a readable note whose own content container and document navigation share its note identity. Bare inline links remain answer evidence while source verification runs. Admitted addresses preserve their access parameters for parsing submission.

A submission association maps report plus canonical post identity to reserved parsing `taskId` and `resultId`. The service persists that reservation before submitting to forwarding. Repeated addition reuses the saved identity. The parsing task follows its own lifecycle and material persistence.

## Schedule admission and recovery

Follow changes and ticks use serialized mutations. A due occurrence advances `nextRunAt` before admission. `lastOccurrenceAt` and `lastEvaluatedAt` protect occurrence identity and expired periods across clock rollback. Exhaustion saves a null `nextRunAt`. [Product scheduling](product-spec.md#scheduled-messages) owns skip and queue rules. Startup derives terminal report status from saved platform and citation states, preserves stopped reports, and retains saved answers after interruption.

## Submitted sources and reports

One application or Telegram HTTPS URL enters the forwarding queue with task, result, and material identities. Parsing tasks freeze their output language.

`SourceContent` saves requested URL, platform, source identity, retrieval time, ordered Markdown, images, and actual completeness. Images keep an HTTPS address and an optional local cached address. Capture validation compares canonical X and Xiaohongshu post identities and observed URLs for other pages; saved source bytes establish translation provenance.

`ReadingMaterial` contains an ID, main or reference role, URL, title, optional source, translation chunks, summary, state, and issue. Optional `source.readingSkill` identifies a bundled reading guide. Main derives it from the observed destination for each accepted material, including references. It does not change source identity or carry model-supplied instructions. Older sources use the saved resolved or submitted address. A changed guide on recapture invalidates the derived text. A chunk saves original text, translated text, and completion. Materials begin with one main item and unique IDs and URLs. Completed material has a source, summary, and completed chunks; partial and failed items preserve available content. Source rejection saves the observed platform reason as the material issue; Xiaohongshu `300031` retains “当前笔记暂时无法浏览”.

Local speech recognition may use the selected part title or video title as a spelling hint. The hint is limited to 80 characters and excluded for links and control characters. The recognition cache includes the applied hint, so results from a different title cannot replace the matching transcript.

A speech chunk optionally stores `speech.first` and `speech.last` as inclusive zero-based indexes into the saved transcript. All speech ranges together cover the evidence once, in order. An accepted `chapters` array partitions that chunk and saves its titles, summaries and paragraph bodies. The worker derives time labels and destinations from the saved evidence and supplies the equivalent Markdown in `translated` for search and publication. Written notes remain ordinary chunks. Older chunks require no migration. The original source keeps its timestamped Markdown. Optional `images[].recognizedText` holds at most 4,000 characters of local image observations per picture. Changed speech or image observations require fresh derived text on recapture.

`ReadingMaterial.diagnostic` optionally saves a versioned issue code, cause category, observed stage, recovery actions, and bounded HTTP, platform, transport, or model failure codes. The shared `reading-diagnostics.ts` module maps explicit observations and typed errors into this shape. HTTP failures retain their status; unknown failures retain an unknown cause. Saved source content directs translation and summary recovery to `resume_processing`. Historical string `issue` fields retain their bytes; `materialDiagnostic` derives an unknown diagnostic for consumers reading those records. Raw exception text and credentials stay within the private execution boundary.

`ForwardingTaskRecord.diagnostic` exposes the terminal diagnostic through task summaries and details. Worker failure receipts carry it as `readingDiagnostic`; their existing model `diagnostic` field keeps its HTTP/provider/transport shape. Main saves source failures before worker dispatch. A retry clears the task diagnostic while each saved material retains its evidence until that stage resumes. Typed reading failures pass through wrapper causes, browser tools, and the collection service with their original stage.

When saved page text has an earlier source or caption issue, the material retains that diagnostic while a later translation or summary failure writes its own stage and `resume_processing` action to the worker failure receipt. Truncated translation retains the source issue, returned text, and unfinished chunk state.

The Xiaohongshu `XhsSession` value connects to the local reader component. Website sign-in remains in the shared browser session. A missing component connection records component readiness; a missing `xsec_token` records missing access parameters. Known site navigation identifies sign-in, verification, and account-action states. Navigation and adapter HTTP failures retain their observed status. Caption-tool observations distinguish a missing runtime, absent native captions (`transcript_captions_missing`), and a missing downloaded artifact (`transcript_caption_artifact_missing`). Historical `transcript_unavailable` reasons retain an unknown cause.

Browser observations associate each diagnostic with its observed source address. Material admission resolves the requested address, observed redirects, and canonical source identity to that source's diagnostic. Other materials retain their own observed state.

Video tools save diagnostics under the exact requested source address. A video reader can return a typed diagnostic alongside partial content. Its capture carries that observation through material admission even when completed transcript segments are present. Xiaohongshu attempts save the diagnostic and original issue stage with their checkpoints; repeated calls restore that saved observation. Speech-resource setup uses reading-component recovery, while translation and summary failures retain their separate processing receipts.

Workers emit initial materials, individual material updates, phases, execution identity, stage failures, and final results. Main-process validation preserves identity, saved source bytes, and finished chunks. The final report matches saved material state. Stopping retains the saved portion of each material.

## Task snapshots and activity messages

`readingTasks(versions)` returns every visible reading task in descending update order in one reply. A completed task version joins task ID, material ID, attempt or result ID, state and update time. A matching version omits only the content payload. Running and queued tasks always include content. The renderer replaces its visible set on refresh and discards obsolete versions. A missing ID cannot keep a deleted record alive.

`topicReports(versions)` applies the same rule to topics. A report has a reusable version only after preparation, replies and source captures settle. The version includes a session identifier so startup recovery invalidates prior views. An overlapping request resolves against its own advertised versions. Only the latest refresh updates the cache. The original `focusSearchReports()` request still returns the full visible list.

For a large cold read, the preload bridge asks for terminal bodies in batches. Main estimates a 24 MiB body budget. A single larger body can pass intact. Live work remains visible in every response. Each continuation shrinks the pending set, and the final snapshot determines ordering, visibility and submissions. New arrivals cannot keep a window waiting forever.

Translation checks preserve Markdown destinations and executable code. After correction, a single changed link or image URL can regain its original HTTPS destination only when both token sequences align, the origin matches and the replacement is unambiguous. The complete output is parsed and validated again.

`TaskSnapshot` is the execution view of task identity, kind, state, phase, progress, update time, readable error, and result reference. Search reports use result kind `focus_search_report`. Parsing records contribute their queue and processing states through the unified view.

The main process saves the initial task and report before execution, then validates and saves progress before notifying the renderer. Final report persistence precedes terminal task status. Search report partial state expresses useful saved material when task execution has ended.

`TaskActivity` contains ordered stage summaries and bounded public messages. Complete model messages and tool actions belong to the Pi session.

A task can own several Pi sessions for browser work and reading attempts. Trace association uses the parent task identity, admitted expert run identities, and individual execution/session identity. Native sessions record a `postrove-execution` custom entry with the trace task or expert run, browser or content operation, platform or material, translation segment, correction flag, and attempt number as applicable. Task log export saves one standalone HTML file named after the task. Its index presents the saved search question or parsing title, task kind and state, and the associated execution steps in native file update order. Current sessions use recorded execution metadata for naming. Older sessions use recognized application system prompts; other sessions display an unspecified-purpose label. Technical details expose task and execution identities and original filenames.

The file embeds each complete native Pi HTML page as base64. The viewer applies the application's light palette and controls to each selected page in a sandboxed frame, and provides index, previous, next, and session selection controls. Source pages remain stored intact in the file. The export opens in the system browser after saving. Persisted JSONL remains in the local profile; export reports an unavailable state when native HTML is absent. Trace contents remain local until the user chooses to export them.

## Record visibility and undo journal

Main owns `record-deletions.json` with version 1, `hidden` record references, and `undo` operations. A reference contains kind `task`, `parsed`, or `search` plus its identity. Parsed references use root `materialId`; search references use `reportId`. Each undo operation contains its UUID, references, and expiry timestamp. Main serializes Delete and Undo and atomically saves the journal before publishing visibility changes. Bulk history clearing freezes the terminal records admitted to that operation.

Deletion changes visibility independently of the execution stores. Original records, receipt deduplication, candidate provenance, cached media, and Pi traces remain local historical evidence. Result-facing IPC filters hidden content; task-facing IPC filters hidden history and marks deleted results. Profile copy carries the journal with its original identities. An expired operation keeps the deletion and retires its recovery action; a later journal write removes expired recovery entries. Candidate addition replaces a reservation whose parsing output is hidden while retaining the previous parsing execution as history.

## Development profiles and execution identity

`RuntimeProfile` records installed, review, or test mode, resolved data directory, and integration policy. Storage, credentials, browser sessions, and traces resolve under the selected profile. Independent instances use independent profiles. Review mode pauses background integrations during preparation.

Installed builds use `Postrove/profiles/default` under the operating system's application-data directory. The old product identity keeps its own files. Ordinary launches use private local files for Pi authorization, Telegram tokens and Feishu credentials. These can contain plaintext. New private files request mode 0600 and directories 0700 on POSIX systems. Treat the profile and any backup as sensitive.

On macOS existing native Chrome sessions stay in place. If an old native marker requires isolation, [profile selection](../src/main/runtime/platform-profile.ts) chooses `platform-browser/local/shared` and `platform-browser/local/note-reader` before login state or browser discovery. `platform-browser/local/session.json` contains only the boolean `isolated` for the browser helper. Fresh local profiles can keep the standard directory. The local Chrome backend uses `--use-mock-keychain`. No automatic cookie export occurs for migration.

Legacy access is opt-in. `POSTROVE_USE_NATIVE_CHROME=1` selects the previous Chrome store. `POSTROVE_IMPORT_LEGACY_SECRETS=1` permits reading historical encrypted credentials. Either option can trigger a system prompt. Keep them unset during normal use. `POSTROVE_EVAL_DENY_KEYCHAIN=1` overrides both for isolated checks.

Profile ownership and preparation use `.postrove-owner.json` and `.postrove-profile-lock`. Startup and snapshots publish a complete lock directory in one rename. A dead process leaves a reclaimable token. A truncated lock file from an older build gets a 30-second grace period before recovery. Browser metadata uses `postrove-session-status.json` and `postrove-cdp-endpoint.json`. Session-status metadata stores cookie names, domains, and expiry plus optional observed account names and handles. Each account observation carries a SHA-256 fingerprint of that platform's authentication-cookie values. A live session with a different fingerprint clears its cached identity; platform sign-out clears its identity. Authentication-cookie values stay in Chrome. Login completion and the explicit refresh action capture account identity from authenticated self controls or the fixed self-account endpoints for Xiaohongshu, Reddit, and Bilibili. Settings and ordinary browser activity read the saved snapshot. A successful refresh saves the current session’s name and handle; a failed refresh retains that session’s prior snapshot. Cached image addresses use `postrove-image://` followed by a 64-character lowercase hexadecimal cache identifier.

`PromptExecution` associates task and attempt identity, revision, output language, model, and build with reading. New records also include provider ID, Pi version, requested reasoning, and effective reasoning; advanced API mode records `api_options`. Historical records retain their original optional fields. Current reading `promptRevision` hashes its translation and introduction system strings; its scope is that base post-collection instruction pair. Browser tool definitions and loaded skill bodies are recorded in native session messages. Search saves `outputLanguage` in its report and uses native sessions for execution context.

Model execution acquires a connection lease that freezes the provider, complete Pi model metadata, reasoning, and user options. Reports and interface state read redacted connection information. Shared Chrome retains website sessions. Platform sign-out clears that platform's session state.

## Pi model connections

`pi/connections.json` stores version 2, a saved connection list, an optional active connection UUID, retirement UUIDs, and a completed-legacy-migration marker. Each connection saves its provider ID, model ID, display name, common/API options, and environment-credential policy. A migrated custom model with a former server-selected output limit also retains `serverDefaultOutputModelId`; a model change retires this compatibility marker and an explicit output setting takes precedence. Browser and reading reasoning choices save `task_default` or a Pi level. At acquisition, task defaults resolve against the current model's supported levels; an explicit level that has disappeared requires a new selection. The private worker channel carries the frozen model, options, and credential-file paths.

`model:select` stages the editor's provider and connection. `model:activate` accepts a saved `connectionId` and optional `modelId`, validates the resulting execution settings, and atomically saves the active UUID and model selection. `ModelView.currentModels` reads the active connection's catalog independently of the editor's `selected` connection and `models`. Connection checks record `checkConnectionId`, `checkModelId`, and the active execution generation. An active execution change advances that generation after persistence, aborts the prior check, and resets its state to idle. A late result updates the view only when its generation still matches. Display-name changes retain the generation.

`pi/connections/<uuid>/auth.json` belongs to Pi AuthStorage. Pi retains complete native API-key or OAuth records, including provider-specific fields, and serializes token replacement across processes. Each directory also owns native `models.json` and `models-store.json`. The selected-connection view derives its built-in/custom classification from the selected provider entry in models.json. The provider list marks IDs supplied by the independent `pi/catalog` runtime as built-in. `pi/device.json` supplies the stable installation identity requested by native login. Files use mode 0600 and new parent directories use mode 0700.

`model:refresh` accepts the selected editor candidate's UUID and returns its updated model view. Main validates the candidate, resolves native authentication, and requests a forced Pi refresh for that provider. Pi stores the remote catalog in the connection's `models-store.json`. Refresh failures return bounded operation feedback. Saving a model selection is a separate mutation.

Stored credentials stay in their connection directory. A connection using ambient credentials explicitly carries that environment policy into workers. Default workers retain the existing minimal environment. Environment-enabled workers inherit the app environment with process-control and application-control variables filtered; Pi resolves the selected provider's environment, profile, or cloud credentials.

For an eligible source, general API migration first writes and validates the new connection, then atomically saves the active UUID. After native commit, migration writes credential-free `model-connection.migrated.json` evidence and retires the imported credential copies. Encrypted credentials that were never imported stay untouched. Interrupted source cleanup resumes at startup. An existing general API becomes a Pi custom provider. OpenAI Codex uses Pi native authorization. Previous CLI connection files remain outside active connection selection, with their original files retained. The completed-migration marker keeps the retired API source outside future connection selection.

Removing a connection first saves its retirement UUID and clears its active selection. Existing leases retain the credential directory until release. Cleanup uses native Pi logout and removes the owned connection directory, then clears its retirement UUID. Startup completes saved retirements and removes abandoned authorization drafts from this namespace. Provider-side authorization management stays in the provider account.

Reauthorizing a saved connection stages a new credential directory with its existing catalog, model, and options. Saving commits the replacement connection and retires the prior directory through the same lease-aware cleanup. Cancellation keeps the saved connection active.

`ModelView.selected.replacesId` identifies the saved connection replaced by a staged reauthorization candidate. The editor accepts that candidate for the matching saved connection. A new-connection editor accepts candidates with a new identity and an empty replacement identity. Renderer-session drafts retain their candidate identity; resuming a draft after selecting another connection returns to connection setup or authentication for its original editor context.

Credentials and file paths cross the private execution channel. Public task snapshots and model views contain connection metadata, option identities, and classified failures. Authentication errors use bounded application messages. Native session export follows the local trace boundary above.

## Telegram queue and upgrade retention

Telegram state saves an optional verified `botUsername`, authorized chats, pending authorization candidates, confirmed `updateOffset`, inbound receipts, queued forwarding, and connection status. Accepted receipt, queue identity, pending acknowledgment, and cursor advance persist together. Successful forwarding submission and acknowledgment delivery then save their progress. Chat and message identity form the deduplication key. Successful Bot verification saves its username separately from credentials; status returns that username while a Token is configured. Token save verifies the submitted Bot before committing its credentials and username; Token clearing removes the cached identity. Polling connection updates preserve the verified identity and chat authorization.

The topic upgrade preserves business records, pending receipt identities, credentials, browser sessions, cached images, and result packages. Legacy `business-generation.json` remains historical evidence. Current startup reads the live stores directly. `FocusSearchStore` maps old platform sections and schedules to language experts; original questions, replies, source associations, dates, and historical periods retain their saved values.

## Shared bot receipts and Feishu accounts

`BotOrigin` identifies a channel, account, and message. New bot parsing tasks use `entry: bot` and this origin. Existing `entry: app` and `entry: telegram` tasks retain their identities. Telegram's store adapter maps its existing message keys into the shared inbox contract. Optional grants add the authorization time while existing authorized chats remain readable.

`feishu.json` stores application-keyed account identities, authorized chat IDs, sender-bound grants, discovered chats, durable receipts, queued submissions, and per-chat history checkpoints. A receipt and its reserved task and result identities persist in one atomic store update. Concurrent deliveries deduplicate within that update. Submission progress and pending acknowledgement state persist separately after delivery. Receipt retries use a stable outbound UUID derived from application and message identities.

History scans freeze an end time and overlap the prior checkpoint by one second. Authorization time and sender identity filter admission. Every page enters the same inbox as live events. The checkpoint advances after complete pagination. Revocation removes future admission; previously accepted submissions retain their identities.

`feishu-credentials.json` stores the active application credentials in a current-user file with mode 0600. Profile copying includes this file and bot account state only with `--include-auth`. Status, task views, and exported receipt evidence contain connection and message metadata. App Secrets and transport access tokens stay within Main's credential and transport boundaries. Scan registration uses the official account authorization host and keeps cancellation state in memory.

## Update receipt and queue recovery

`application-update.json` stores the current and target versions immediately before installation. Startup consumes a matching target receipt and exposes the previous version for the completion notice. A failed installation clears the receipt. Upgrades keep the selected runtime profile and its saved business records.

A queued search with pending, empty platform sections resumes from its saved conditions at startup. A submitted checkpoint resumes observation of the saved conversation; interrupted captured answers remain readable. Queued task snapshots keep that state. Searches that already ran follow the saved-result recovery path. Parsing retains its queued records through shutdown. The [updater behavior](product-spec.md#application-updates) owns installation admission and user actions.

## Result packages

Main publishes each terminal search and reading attempt under the current profile:

```text
results/
  search/<taskId>/
    result.md
    input.json
    manifest.json
    sources/<candidateId>.md
    assets/<cached-image>
  reading/<attemptId-or-legacy-resultId>/
    result.md
    input.json
    manifest.json
    sources/material-<index>.md
    assets/<cached-image>
  search/latest.md
  search/latest.json
  reading/latest.md
  reading/latest.json
```

`result.md` contains readable replies or materials, sources, and actual terminal receipts. `input.json` contains saved non-secret input and language/identity metadata. `manifest.json` records version, run identity, admission/publication times, status, SHA-256 of the canonical result, and absolute result path. Source files preserve their captured text or saved citation reference. Cached images use package-relative paths.

On startup, Main restores task state before opening the window. Historical exports are checked in the background, newest first. A request to show a result or copy its path goes straight to the publication queue. Shutdown finishes the active export and leaves the rest for the next launch. A missing Markdown file can be rebuilt only when its bytes match the saved digest.

Main writes a private staging directory, then renames it into place after all files finish. A published package remains fixed. Reading retries create a fresh `attemptId` and `attemptStartedAt` while retaining the previous package. Source-stage diagnostics keep materials partial and the task retryable after translation and introduction finish. Main recaptures those sources on retry and retains existing source text, translated chunks, and introductions during capture failure. A diagnosed recapture with fewer transcript segments, missing saved images, or a shorter body retains the richer saved source. Refreshed source content replaces its derived chunks and introduction when its readable body, images, or title changes. Refreshed observation times and coverage retain matching derived content. Startup exposes historical completed tasks with source-stage diagnostics as partial, retryable reading results. The corrected view receives a fresh attempt identity with its previous admission time and finish time; its new package records the source issue while the previous package retains its original evidence. `latest.md` contains the full content of the newest admitted terminal run plus its canonical absolute path. Admission time governs ordering when older runs finish later or are republished after restart. Equal admission times use immutable package publication times before run identity. `latest.json` records that identity. A result-file action regenerates a missing terminal package before revealing it.

Result files use mode 0600 and new directories use mode 0700. Credentials, model auth paths, and browser sessions remain in connection storage. Published packages preserve historical evidence after record visibility changes. Profile copying retains result packages and cached images while its credential option controls authentication storage.

## Source routes and transcript evidence

Search sections retain optional `routeId` and `sourceProfileRevision` alongside the existing advisor, connection, language, and prompt fields. Existing X and Xiaohongshu identities retain their saved values. New source records keep the canonical identifier in `sourceKey`; `sourceIdentity` retains the observed author or title for presentation. A YouTube video uses `youtube:video:<id>`; watch, short, Shorts, and live URL variants share that key. Observed HTTP and HTTPS video links on the supported YouTube hosts share that identity after host, video ID, credential, and port validation. Captures retain the observed address; admitted candidates save the canonical HTTPS video address. Citation timestamps remain locators on the saved URL. Reddit posts use `reddit:post:<id>` and selected comments use `reddit:comment:<id>`.

YouTube captures retain original track language, creator/automatic track kind, stable segment IDs, start/end times, timestamp links, transcript coverage, and separate visual coverage. The caption tool returns the evidence's durable `captureId` as its top-level capture identity; material references and capture admission use that same identity. Raw extraction writes to `capture-evidence/<attemptId>/youtube/<videoId>/` under the selected profile. `reader-attempt.json` records running, completed, or unavailable state. Repeated reads in the same attempt reuse that state; a retry uses its new attempt identity.

A successful reader preserves `metadata.json`, `captions.json3`, `segments.json`, `references.json`, and the source record. Terminal reading publication copies raw evidence and completed or unavailable reader state into `results/reading/<attemptId>/evidence/youtube/<videoId>/`. The package manifest records capture identity, actual coverage, reader-attempt paths, and evidence-file SHA-256 hashes. Profile copying retains capture evidence with business material. Website credentials remain in browser storage.

Generic video captures add a validated `video` identity and `provenance` to transcript evidence. `video` stores platform, original ID, source key, canonical URL, optional Bilibili part, verified CID, and source-verified aid/bvid aliases. Bilibili keys use `bilibili:video:<BV-or-av-id>:p:<part>`; timestamp links retain that part. Xiaohongshu video identities use `xiaohongshu:note:<id>`. Existing YouTube evidence keeps its original saved shape.

Main records validated source-reader metadata and capture bytes within the active collection attempt. If the capture Agent later returns an access error, invalid JSON, or omits that main capture, Main reconstructs the main material from the matching reader capture. Recovery verifies the requested video, observed navigation, video part, and attempt identity. The reader's coverage and diagnostic govern the saved material. Enabled reference collection admits the reader capture's observed direct links through the existing one-level pipeline.

`provenance.source` identifies `platform_captions` or `application_asr`. Caption kind records `human`, `automatic`, or `unknown`; application ASR records `automatic`, engine, and optional model. The compatibility `trackKind` maps these kinds to `creator`, `automatic`, and `unknown`. Transcript coverage and visual coverage remain separate observations.

Generic raw evidence uses `capture-evidence/<attemptId>/<platform>/<resource>/`. Bilibili resources append `-p<part>`; a reader may append a processing suffix. Publication copies the fixed evidence-file allowlist, including SRT, source records, and transcription JSON, into the matching result package. Manifest entries retain video identity and provenance. Publication admits artifact keys belonging to the current attempt. Website credentials remain in connection storage and task-scoped requests.

Xiaohongshu share-link intake retains the submitted URL in both the reading material and `source.sourceUrl`. Optional `source.resolvedSourceUrl` saves the browser-observed original note address with its usable access parameters. The source schema admits this association for known Xiaohongshu short-link hosts and verifies transcript evidence against the resolved note. Original full note addresses use their existing source identity. Reader captures carry actual `readerCoverage` into the saved source's completeness fields. Xiaohongshu attempt state separately records title, written-description and cover presence, speech status/coverage, and unknown visual coverage. `source-metadata.json` saves normalized same-note metadata for resource recovery; publication includes this snapshot. `references.json` retains direct HTTPS description links. Completed zero-segment ASR retains `transcription.json` and its recognition outcome. [Xiaohongshu reading](xiaohongshu-video.md) owns source access and recovery.

Bilibili attempts preserve `captions.srt`, optional original `captions.json` from the subtitle endpoint, selected public metadata, timed segments, references, and source evidence. Before caption extraction, the reader checkpoints the verified title, creator, description, selected-part title, cover, and references. A later runtime or caption failure returns this saved source with the original stage and diagnostic. Native-caption and application-ASR sources retain this metadata. A track with an `ai-` language marker records automatic native captions; other tracks retain unknown authorship. `need_login_subtitle` is saved only after the player endpoint explicitly reports that state. Reader-attempt state records the active readiness, source, or captions stage. Empty accessible subtitle lists record `bilibili_subtitles_unavailable`; source-access and extraction failures retain their own classified reasons. Website cookies stay in browser storage and enter source requests only in memory. Metadata publication selects public fields and caption-access observations.

`readingSiteStatus("bilibili")`, `loginReadingSite("bilibili")`, and `logoutReadingSite("bilibili")` expose the reading website session independently of AI member connections. Status observes a valid Bilibili `SESSDATA` cookie. A native subtitle attempt records the player endpoint's actual access response separately. Login opens the shared visible browser; logout clears the Bilibili domain while other site sessions remain saved.

## Capability and speech-installation views

`CapabilityView` exposes actual background-model presence, Chrome presence, reader readiness, and speech readiness. Platform sessions and enabled experts retain their existing contracts. `SpeechInstallView` carries the installation state, transferred and total bytes, last verified resource state, and a classified speech issue. These views contain resource states; source attempts keep their own access and coverage diagnostics. Main owns one installation operation per profile. Model bytes publish atomically after size and SHA-256 verification; a cancelled or failed transfer removes its staging file.
