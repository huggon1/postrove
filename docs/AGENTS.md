# Document map

Write maintained guides in English. Keep the two root READMEs aligned. Put each decision with its owner, link to it from elsewhere and run `npm run docs:check` after moving a path or heading.

| Reader's question | Owner |
| --- | --- |
| What can I try today? | [README](../README.md) · [简体中文](../README.zh-CN.md) |
| What should happen on success, cancellation or failure? | [Product behavior](product-spec.md) · [Interface and evidence](ui-design.md) |
| Where should this code run? | [Architecture](architecture-overview.md) · [Source map](../src/README.md) |
| Which saved records and messages must stay compatible? | [Data contracts](data-contracts.md) |
| How does a new site join the system? | [Adapter guide](platform-expansion-design.md) · [Prompts and tools](agent-prompt-flow.md) |
| How do I reproduce or check it? | [Development](development.md) · [Verification](../tests/README.md) |
| How does it reach users? | [Branches and gates](contributing.md) · [Release](releasing.md) |

Describe observable behavior in the present tense. Label proposals, fixture results and live results accurately. Preserve historical release notes and failure records. Leave temporary profiles and private traces out of the repository.
