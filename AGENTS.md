# Working on Postrove

Start with a real task. A person asks several independent members, checks where a claim came from, then keeps the useful original. Try that path with `npm run demo` after `npm ci` on Node 24. The demo uses fictional records.

## Protect the reader

- Keep the submitted question, each reply, each source and its reading version distinguishable. A failed member cannot erase a successful one. A retry cannot overwrite another attempt.
- Main owns disk writes and authorization. Validate the frame, message and record identity at the boundary. Treat web pages, model output and repository content as untrusted data.
- Work in an isolated profile. Keep installed records, credentials, browser sessions and logs private. Use synthetic reproductions. Never initiate keychain access, copy authentication or contact a live account as part of routine checks.
- Change the smallest shared boundary that fixes the cause. A new site should reuse the queue, browser, evidence and publication paths. See the [adapter guide](docs/platform-expansion-design.md).

## Make the change reviewable

Start from fetched `origin/dev` in a task worktree and preserve local work. Follow the [contribution workflow](docs/contributing.md) for PRs, promotion and release fixes. Ship or publish only on request.

Read the [document map](docs/AGENTS.md) for the affected area. Record one example of the behavior before and after. Run `npm run check`, `npm run test:smoke` and the [affected scenarios](tests/README.md). State which parts used fixtures. Keep release packaging for changes that require it.

## UI content admission

Reuse existing wording for the same purpose. Otherwise require explicit approval of the text and placement, or use the shortest label, input requirement or feedback needed to operate a control. Inspect English and Chinese in the running product and record each addition, trigger and reason in the [UI review](docs/ui-design.md). Keep optional explanations out of the interface.
