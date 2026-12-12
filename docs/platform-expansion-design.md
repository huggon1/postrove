# Adding a platform

Start with the smallest user action. Reading a public link needs a source identity and a capture path. Asking an AI also needs a route, an account policy and selectable query languages. A new language for an existing route usually needs only a new stable expert ID and its language checks.

## Connections, experts, and sources

A connection identifies a signed-in site. A route connects that site to the content a user wants. An expert selects one query language. A source profile defines the target and the sentence asking for original links.

| Route | Connection | Original content | Query languages |
| --- | --- | --- | --- |
| `x-grok` | X | X posts | Chinese, English |
| `xiaohongshu-diandian` | Xiaohongshu | Notes | Chinese |
| `youtube-gemini` | Gemini Apps | YouTube videos | Chinese, English |
| `reddit-ai` | Reddit, guests allowed | Posts and comments | English |

Bilibili is a useful example of a reading integration without a search expert. Gemini illustrates the split between the site that answers and the site that publishes a source. [Explore these flows](architecture/index.html).

## Implementation path

1. **Define identity.** Add positive and negative URL examples to [source profiles](../src/shared/source-profiles.ts) and the relevant schema. Test alternate addresses, redirects, tracking parameters, invalid hosts and identity changes. Preserve a video part number whenever it selects different content.
2. **Register discovery if needed.** In [advisor contracts](../src/shared/advisor-contracts.ts), reuse an existing connection or declare its site, name and guest policy. Add one `advisorRoutes` entry with a stable ID, source, Skill, language pairs and legacy default. Keep all previously persisted IDs valid. An enhancement revision belongs to the source. Respect the [language policy](product-spec.md#members-and-language).
3. **Prove the account state.** Integrate login, explicit account refresh, sign-out and guest handling through [platform browser](../src/main/services/platform-browser.ts) and [account snapshots](../src/main/services/platform-account.ts). Use [platform IPC](../src/main/services/platform-ipc.ts) for the existing operations. Rendering Settings must use saved evidence. Verification stays with the person who owns the account.
4. **Capture originals.** Follow the [Agent flow](agent-prompt-flow.md) for the platform Skill, observed answer and citations. Validate the source identity before accepting a candidate. An answer survives missing citations. Reading enters [PlatformAccess](../src/main/services/platform-access.ts) from manual links, selected replies and authorized bot messages.
5. **Keep evidence.** A native reader may add a bounded tool. Use the [video runtime](../src/main/services/video-runtime.ts) and [caption reader](../src/main/services/caption-reader.ts) for transcript-backed sources. Keep attempted resource, capture ID, part and timestamps together. Distinguish captions, local transcription and unavailable speech. Commit partial material before a retry. [Result packages](data-contracts.md#result-packages) define publication and recovery.
6. **Expose setup.** Check [capability groups](../src/renderer/workspace/capability-groups.ts), the source icon, member labels and English translations. Reuse the existing controls. A missing requirement should open its specific setup.

## Acceptance

A deterministic adapter test should exercise an accepted source, an unrelated redirect and a partially available source. For search, include guest or sign-in behavior, a blocked page, an independent successful member, duplicate citations and a late event from a cancelled attempt. For reading, verify a saved original, restart, collection from a repeated link and view in both languages.

```sh
npm run check
npm run test:e2e -- 'platform-expansion|platform-browser|material-collection'
```

Use a separate profile for authorized live acceptance. Record the platform, visible account state, expected source, observed outcome and missing coverage without including credentials or private content. Keep that record distinct from [fixture evidence](../tests/README.md).

## Verified upstream references

Historical reference list from the 2026-10-20 design review. Verify the actual site before claiming new coverage.

- [Gemini Apps and YouTube](https://support.google.com/gemini/answer/16622858?hl=en): public-video discovery and questions; sign-in and Keep Activity requirements.
- [Reddit AI search](https://support.reddithelp.com/hc/en-us/articles/32026729424916-Reddit-s-AI-search): Ask entry, post/comment synthesis, original citations, and supported languages.
- [Agent Reach video guide](https://github.com/Panniantong/Agent-Reach/blob/main/agent_reach/skill/references/video.md): subtitle retrieval through yt-dlp, browser fallback, and separately configured audio transcription.
- [Agent Reach YouTube channel](https://github.com/Panniantong/Agent-Reach/blob/main/agent_reach/channels/youtube.py): backend and JavaScript-runtime health checks.
- [yt-dlp subtitle options](https://github.com/yt-dlp/yt-dlp#subtitle-options): creator and automatic caption tracks, language selection, and caption formats.
- [yt-dlp YouTube authentication](https://github.com/yt-dlp/yt-dlp/wiki/Extractors#exporting-youtube-cookies): account access is content-dependent and browser cookies require explicit transfer to the subprocess.
- [YouTube age restrictions](https://support.google.com/youtube/answer/10070779?hl=en): signed-in access and applicable age verification for restricted videos.
- [Reddit public content](https://support.reddithelp.com/hc/en-us/articles/26410290525844-Public-Content-Policy): public content is generally accessible to guests.
- [Reddit age requirements](https://support.reddithelp.com/hc/en-us/articles/360043066492-How-old-do-I-need-to-be-to-use-Reddit): sign-in and age-verification conditions for restricted content.
- [Gemini API video understanding](https://ai.google.dev/gemini-api/docs/video-understanding): a separate potential audio/visual backend from the Gemini Apps bridge.
