# Renderer

Start with the [desktop interface](../../docs/ui-design.md) and [product behavior](../../docs/product-spec.md). React owns presentation and session drafts. Only the validated preload bridge crosses into Main.

- [App](App.tsx) owns pages, keyboard shortcuts, selection and document navigation. [Find](workspace/Find.tsx) searches the current visible library, topic replies and schedules.
- [Workspace](workspace/use-workspace.ts) accepts the latest snapshot and tracks scoped operations. [View models](product-ui.ts) reuse reading material by version. [Bridge](bridge.ts) localizes failures.
- [Topics](workspace/Topics.tsx) shares reply nodes between thread and comparison. [Reading](workspace/Reading.tsx) owns intake, library and reader. [Schedules](workspace/Schedules.tsx) uses [schedule fields](workspace/ScheduleFields.tsx).
- [Members](workspace/Members.tsx) and [Settings](workspace/Settings.tsx) consume shared connection identities. [Capability groups](workspace/capability-groups.ts) map source profiles to setup actions. [Components](components/) contain connection editors, updates and sanitized Markdown.
- [Workspace styles](workspace/workspace.css) define tokens and primary layout. [Document panes](workspace/desk.css) share available width between [replies](workspace/thread.css) and the [reader](workspace/reader.css). [Details](workspace/details.css), [settings](workspace/settings.css) and [schedules](workspace/schedules.css) own their controls.
