# Architecture explorer

| Edition | Inspect offline | Embed in a README | Edit in Mermaid |
| --- | --- | --- | --- |
| English | [HTML](index.html) | [SVG](overview.svg) | [Mermaid](overview.mmd) |
| 简体中文 | [HTML](zh-CN/index.html) | [SVG](zh-CN/overview.svg) | [Mermaid](zh-CN/overview.mmd) |

Download either HTML file and open it in a browser. Select a node with a click, Enter or Space. Try a different expert or toggle readers to see the tool list and sample startup JSON change. Escape closes the inspector. Each edition embeds its diagrams, guides and downloads. Language, source and documentation links use the repository layout.

## Regenerate both editions

With the project's development dependencies installed, run these commands at the repository root.

```sh
node docs/architecture/build.mjs
npm run docs:check
```

[The model](model.mjs) reads registered routes, Skills, tool schemas and prompts from the app. Text examples use an in-memory reply. They illustrate the [runtime](../architecture-overview.md) and [prompt flow](../agent-prompt-flow.md) without opening Chrome or calling a model.

Edit [the generator](build.mjs), [styles](style.css) or [inspector](explorer.js) for layout and interaction. Commit the source and generated files together. Run `node docs/architecture/build.mjs --check` to detect stale output.

The [homepage build](../../scripts/homepage/build.mjs) copies the committed exports under `architecture/` and `architecture/zh-CN/`. It links source files to GitHub and keeps navigation on the site. Run `npm run homepage:dev` to inspect both editions locally.
