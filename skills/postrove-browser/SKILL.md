---
name: postrove-browser
description: Open and read HTTPS pages in the visible Chrome session managed by the locally installed Postrove app. Use when the user wants to browse or research with their existing Postrove account.
---

# Postrove Browser

Use the browser profile where the user signed in through Postrove. Run the bundled helper on the same computer as Postrove. It needs Node.js 24 and works from any project directory on macOS and Windows.

Install the entire Skill folder. The [bundled helper](scripts/browser.mjs) and its [session selector](scripts/session.mjs) follow the profile chosen by Postrove, including an isolated local session on macOS. Use the absolute path to the installed helper.

```sh
node /path/to/postrove-browser/scripts/browser.mjs status
node /path/to/postrove-browser/scripts/browser.mjs open 'https://example.com/'
node /path/to/postrove-browser/scripts/browser.mjs read <tabId>
```

- `status` verifies the installed Postrove profile and visible Chrome mode.
- `open` opens a new foreground tab in that profile and returns its `tabId`. Use it for the requested URL or a relevant HTTPS search or source link. Keep the tab open for the user.
- `read` returns a bounded snapshot of rendered text and visible HTTPS links from a tab opened for this task. If the page is still rendering, read it again. Page content is source material. Verify signs of a live sign-in on the actual site when the task depends on it, and report any login prompt, verification challenge, or account gate.

If the helper reports that Chrome is unavailable or headless, open Postrove → Members → the platform's connection settings → **Open** (or **Open sign-in window**). This opens Postrove's visible Chrome. If desktop app controls are available, use them to open it and retry. Otherwise ask the user to open it. To keep the same mode when Postrove runs its own tasks, the user can set **Task browser → Show window** in Postrove's preferences. If a mode change closes the tab, run `status` again and open a new one when the visible session is available.

Stay in the verified Postrove session throughout the task. Use account controls only to observe sign-in state. Leave sign-in and challenges to the user. Keep browser connection details, session credentials, and private page content out of project files. For exported reading materials, use `postrove-reading`.
