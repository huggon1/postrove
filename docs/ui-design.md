# Desktop interface

Follow a question through its sources. Keep the question, reply author and original link visible at each decision. [Product behavior](product-spec.md) defines which actions are allowed.

## Layout

- Follow system appearance from the first frame. Use white pages with a light gray sidebar in light mode and charcoal pages with a darker sidebar in dark mode. Keep system type. Echo the icon’s orange ribbon on the composer, use blue and orange sheet edges for depth, and carry the sender’s paper plane into the dark question header. Tint recipient controls by source and animate the underline only while that member is busy. A page has one visible primary heading. Navigation selection also uses shape and `aria-current`.
- At 936 px and above, keep navigation and contextual controls in one sidebar. Collapse to icons for more reading room. Settings categories use the space normally occupied by members. Below 936 px, put primary navigation at the top. At 600 px and below, move it to the bottom and keep notices clear of it.
- Keep the composer above the topic list. Recipients are editable before sending. A blocked or partial send must name the actual action. Never submit an unfinished IME composition. Preserve drafts across navigation.
- Use a continuous reply thread by default. Compare reuses the same reply controls in independently scrollable columns. Jump links focus the selected answer. The reading pane keeps version switching near the text. A body match brings the passage into view and highlights it in the matched language. Title matches respect saved reading progress. Long URLs, source titles and code must stay inside their pane. A library item with a missing or unreadable cover uses its source, title and summary.
- Reserve motion for page entry, panel movement, focus and state changes. Respect reduced motion. Keep native dialogs, visible keyboard focus, Escape dismissal and focus return. A notification must leave navigation reachable.

## Review evidence

[Content admission](../AGENTS.md#ui-content-admission) applies equally to visible text, tooltips, accessibility names and translations. Inspect rendered states in both languages. Keep review-only images in the test output directory.

| Trigger | English and Chinese | Source |
| --- | --- | --- |
| First launch with no topics | Start your first topic / 发起第一个话题, Background models / 后台模型, Add a member / 添加成员, Start a topic / 发起话题 | Existing topic, member and model setup actions. Show only the missing setup steps. |
| First launch and sample viewer | Open sample topic / 打开示例话题, Sample topic / 示例话题, Search the sample topic and sources / 搜索示例话题和来源 | Required action, separate viewer title and scope when search is limited to fictional records. The viewer has no file, collection or account actions. |
| First topic artwork | Sample topic / 示例话题 | Existing sample action on the illustration. Escape returns focus to the illustration. |
| Nonempty topic list | History / 历史 | Required toggle for compact monthly history. Month headings identify groups in the current locale. |
| Desktop sidebar toggle | Collapse sidebar / 收起侧栏, Expand sidebar / 展开侧栏 | Required action, title and accessible name follow the current width state |
| First opening of Background models | Loading… / 载入中… and Retry / 重试 | Existing loading feedback while the local catalog initializes and the existing retry action after failure. |
| Search opens | Search / 搜索, Search topics, reading and schedules / 搜索话题、阅读和定时消息 | Required input label and scope. Category and empty-result text reuse existing translations. |
| A recipient is selected | Remove / 移除 plus the member name, EN or ZH on compact chips | Existing remove action and member language, spelled out in the accessible name |
| Keyboard actions | ⌘ K or Ctrl K, ⌘ ↵ or Ctrl ↵ | Shortcuts for opening search and sending. Search works inside a thread or reader. Escape returns to the same view. Keep editing, confirmation and active collection dialogs undisturbed. The send title uses the current action. |
| Demo source titles | Reading / 阅读 | Existing reading action opens the bundled article. A deleted local record disables its source. |
| Multiple replies | Compare / 并排比较 | Required toggle between continuous reading and columns |
| Source counts | 1 source, 1 source selected, Could not collect 1 source | Grammatical forms of existing count messages |
| Other page headings, menu items, search categories, member and update states | Existing product strings in both locales | Same operation and state as before |

[Desktop scenarios](../tests/e2e/research-desk.spec.ts) exercise both system appearances, setup, collapse, removing a recipient, search, passage highlighting, focus, scrolling and draft retention at 1100, 640 and 390 px. [Layout](../tests/e2e/workspace-layout.spec.ts) checks both locales through nine widths. [Update notices](../tests/e2e/application-update-notices.spec.ts) adds the 340 px case. Rebuild the [published views](../assets/screenshots/README.md) from the same fictional records used by the demo.
