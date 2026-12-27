<p align="center"><img src="assets/postrove-icon.svg" width="80" alt=""></p>
<h1 align="center">Postrove</h1>
<p align="center"><strong>Ask across platforms. Read in one place.</strong></p>
<p align="center">
  <a href="README.zh-CN.md">简体中文</a> ·
  <a href="https://huggon1.github.io/postrove/">Website</a> ·
  <a href="https://github.com/huggon1/postrove/releases/latest">Download</a> ·
  <a href="#installation-and-use">Get started</a>
</p>

> **Development preview** · [Try this source tree](#try-it-before-signing-in) to use Compare and full-text search. The [0.2.5 installer](docs/releases/0.2.5.md) predates both features.

[![Why does this beat feel stiff? Compare four answers, check the original and hear what 20 milliseconds can change.](assets/film/teaser.webp)](assets/film/postrove.mp4)

[Watch with sound · 32 seconds](assets/film/postrove.mp4) · [English captions](assets/film/captions-en.vtt) · [中文](assets/film/captions-zh-CN.vtt)

## Features

> I want to make a pixel game with AI. Where do I start?

A developer on X documents the first jump. A creator on Xiaohongshu shows the rough prototype. A YouTube tutorial explains collisions. A Reddit thread makes the case for testing movement before drawing a map.

Postrove sends one question to the platform AIs you choose. Open **Compare** to read their answers side by side, inspect the question each received and follow the links back to the people who made the work.

![Two independent answers and their original sources in Compare](assets/screenshots/compare-en.png)

### Collect content to read later

Bookmark a tutorial, then click its title to read it beside the answer. Use **More actions** to collect a selection or every source. Paste a link directly, or forward it from an authorized Telegram or Feishu chat. **Reading** keeps the original, the reading version and a short introduction together. Switch languages without losing the source. With timed speech, skim chapter summaries or expand the full text of a section. YouTube and Bilibili time ranges open the corresponding part of the video. Click a standalone image to enlarge it.

![A saved tutorial, with a version switch and an illustrated first scene](assets/screenshots/reading-en.png)

- **Find it again.** Press ⌘ K or Ctrl K to search questions, replies, links, saved text and schedules. Use the arrow keys and Enter to jump to the passage in the matching language.
- **Ask again on a schedule.** Choose a time zone and a one-time, calendar or interval rule. Preview the next sends. Each run creates a topic while the app is running.
- **Take it with you.** Copy the local path to `result.md` from the reader and hand it to a coding agent. [See the saved files](docs/data-contracts.md#result-packages).

The [topic list](assets/screenshots/topics-en.png), [reply thread](assets/screenshots/topic-en.png), screenshots and film use fictional records from this source tree. On first launch, choose **Open sample topic** to compare all four replies and read their sources without an account. The sample stays out of your library. With saved topics, choose **History** to browse by month or press ⌘ K / Ctrl K to find a passage.

## Try it before signing in

Use Node.js 24+ in the checkout containing this README and the `demo` script. From its root, run

```sh
npm ci
npm run demo
```

Open the pixel-game topic, choose **Compare**, then open any of the four sources locally. Press Esc to return to the topic list. Search for “horizontal speed” to jump to the exact paragraph. The demo starts with a temporary profile and removes it when you quit. It needs no account or model key to explore the example.

## Installation and use

| Desktop | Latest installer |
| --- | --- |
| macOS · Apple silicon | [DMG](https://github.com/huggon1/postrove/releases/latest) · Move Postrove to Applications |
| Windows · x64 | [EXE](https://github.com/huggon1/postrove/releases/latest) · Choose an installation directory |

The macOS build uses a project signature. First launch may require **Privacy & Security → Open Anyway**. Windows installers are currently unsigned.

1. Install Google Chrome. In **Settings → Background models**, create a connection, authenticate and select a model.
2. In **Manage members**, sign in to a platform and enable its language experts. You can start with Reddit in guest mode. **Settings → Capabilities** shows the requirements for each source.
3. Ask in your own language. Pick recipients and press ⌘ Enter or Ctrl Enter. To read a link directly, paste it into the composer or use **Reading → Add a link**.
4. For forwarding, connect Telegram or Feishu and authorize your chat. Feishu accepts scan-to-create registration or an existing app with direct-message, sending and history permissions.

| Source | Ask a platform AI | Read a link |
| --- | --- | --- |
| X | Grok · Chinese or English | Posts, images and quotations |
| Xiaohongshu | 点点 · Chinese | Notes, images and accessible video speech |
| YouTube | Gemini · Chinese or English, via a Google account | Video metadata, captions and timestamps |
| Reddit | Reddit AI · English, guest access supported | Posts, selected comments and context |
| Bilibili | — | Metadata, captions and part-specific timestamps |
| GitHub | — | Public repository README |
| Other web pages | — | Accessible article text, images and direct references |

Experts on one connection share a sign-in. Question language follows the selected expert. Reading language is independent of the app language. Source access depends on the account and the site. YouTube and Bilibili prefer captions. For speech without captions, install the local model in **Settings → Speech to text**. Transcription covers spoken audio. Partial captures retain what was available.

## Your data and accounts

Reports, website sessions and connection files live on this computer. Local credential files can contain plaintext. Keep the profile and backups private. On macOS this source version leaves older native Chrome sessions in place and starts a separate local session where needed. Sign in again there. [Storage details](docs/data-contracts.md#development-profiles-and-execution-identity)

Questions and relevant material go to the selected platforms and configured model. Automated use can lead to verification, rate limits or account restrictions, including bans. Consider dedicated accounts.

## Work with an agent

Install [Postrove Reading](skills/postrove-reading/) for on-demand access to saved results.

```sh
npx skills add huggon1/postrove --skill postrove-reading --agent claude-code --copy
```

Substitute `codex` or `cursor` for `claude-code`. Invoke the skill explicitly. For clients without manual-only skills, keep the instructions outside auto-discovery and attach them when needed.

[Postrove Browser](skills/postrove-browser/SKILL.md) uses the visible Postrove Chrome session on the same computer with Node.js 24+. Install the whole folder under `~/.agents/skills/` for Codex. Open the site from Members, then invoke `$postrove-browser`.

[Development](docs/development.md) · [Add a source](docs/platform-expansion-design.md) · [Interactive architecture](https://huggon1.github.io/postrove/architecture/) · [Offline copy](docs/architecture/index.html) · [Agent tools](docs/agent-prompt-flow.md) · [Contributing](docs/contributing.md) · [MIT](LICENSE)
