# Desktop interface

Follow a question through its sources. Keep the question, reply author and original link visible at each decision. [Product behavior](product-spec.md) defines which actions are allowed.

## Layout

- Follow system appearance from the first frame. Use system typography, neutral surfaces and platform avatars. Keep the orange bookmark and layered sheets on the composer. Use a single page heading and mark the current route or topic with shape and `aria-current`.
- At 936 px and above, use the sidebar for monthly topic history. Settings uses that space for categories. On smaller screens, move navigation to the top and history below the composer. Below 601 px, move navigation to the bottom and let documents fill the window.
- Keep the new topic view focused on the composer. Recipients are editable before sending. A blocked or partial send must name the actual action. Never submit an unfinished IME composition. Preserve drafts across navigation.
- Use one toolbar per document. A topic and a saved source share the workspace when at least 850 px remain after navigation. In less space the reader covers the thread. Keep both mounted so Back returns to the same answer. Compare shares the existing answers and their selections. Do not let a long title, link or code block widen a pane.
- Reveal secondary reply controls on hover and keyboard focus. Keep them visible on touch screens. A successful read needs no status badge. Show running work, failures and recovery where they occur. Keep infrequent operations in a single menu, reachable by keyboard. Use modal dialogs for confirmation, search, editing and enlarged image previews.
- Respect reduced motion. Preserve keyboard focus, Escape dismissal and focus return. Keep notifications clear of navigation.

Use a 23 px page title, 14 px row titles, and 12–13 px secondary text. Group settings rows with dividers. Keep row actions independent of the row link. Preserve 16–17 px article text while tightening the toolbar and heading space. Let language controls wrap below the identity on narrow screens.

## Review evidence

[Content admission](../AGENTS.md#ui-content-admission) applies equally to visible text, tooltips, accessibility names and translations. Inspect rendered states in both languages. Keep review-only images in the test output directory.

| Trigger | English and Chinese | Source |
| --- | --- | --- |
| Capability cards | Configured / 已配置, Setup needed / 待配置 | Existing setup states in the legend and button names. Use filled and hollow dots, retain all existing capability labels and open requirements directly. |
| Member row | Connect / 连接平台, Manage settings / 管理配置 | Existing connection action used as the row button name and tooltip according to availability. The platform, status and language names reuse existing account information. |
| Preferences | Speech to text / 语音转文字, Model · 190 MB / 模型 · 190 MB | Existing section title and resource size. Show missing resources, progress and recovery actions only in their corresponding installation states. |
| First launch with no topics | Start your first topic / 发起第一个话题, Background models / 后台模型, Add a member / 添加成员, Start a topic / 发起话题 | Existing topic, member and model setup actions. Show only the missing setup steps. |
| First launch and sample viewer | Open sample topic / 打开示例话题, Sample topic / 示例话题, Search the sample topic and sources / 搜索示例话题和来源 | Required action, separate viewer title and scope when search is limited to fictional records. The viewer has no file, collection or account actions. |
| First topic artwork | Sample topic / 示例话题 | Existing sample action on the illustration. Escape returns focus to the illustration. |
| Nonempty topic list | History / 历史 | Existing toggle for the full monthly archive, with unread and schedule filters. |
| Topic, reply or saved reading | More actions / 更多操作 | Required menu trigger for existing actions. Close on Escape and return focus to the trigger. |
| Topic and reading visible together | Expand reader / 展开阅读, Collapse reader / 收起阅读 | Required controls for toggling the width of an open reading. Omit when the reader already occupies a narrow window. |
| A reply has at least three sources | {0} more sources / 另有 {0} 个来源 | Required disclosure showing the number of remaining sources. Show all sources during selection and in the matched reply after search. |
| Composer and navigation | Start a topic / 发起话题, What would you like to ask? / 有什么想问问大家的？, Topic message / 话题内容 | Existing composer action, prompt and field name. |
| Desktop sidebar toggle | Collapse sidebar / 收起侧栏, Expand sidebar / 展开侧栏 | Required action, title and accessible name follow the current width state |
| First opening of Background models | Loading… / 载入中… and Retry / 重试 | Existing loading feedback while the local catalog initializes and the existing retry action after failure. |
| Search opens | Search / 搜索, Search topics, reading and schedules / 搜索话题、阅读和定时消息 | Required input label and scope. Category and empty-result text reuse existing translations. |
| A recipient is selected | Remove / 移除 plus the member name, EN or ZH on compact chips | Existing remove action and member language, spelled out in the accessible name |
| Keyboard actions | ⌘ K or Ctrl K, ⌘ ↵ or Ctrl ↵ | Shortcuts for opening search and sending. Search works inside a thread or reader. Escape returns to the same view. Keep editing, confirmation and active collection dialogs undisturbed. The send title uses the current action. |
| Demo source titles | Reading / 阅读 | Existing reading action opens the bundled article. A deleted local record disables its source. |
| Two or more video chapters | Show chapter summaries only / 只看分段摘要, Expand all chapters / 展开全部正文 | Required actions to hide or restore the chapter bodies. Individual chapter titles operate their own disclosures. |
| Standalone reading or reply image | Enlarge image / 放大图片 | Required accessible action and preview dialog name. The original alternative text identifies the picture. Close reuses the existing dismissal. |
| First matching link in an answer | Collect / 收取, Collecting / 收取中, Reading / 阅读 | Reuse the existing source actions and their submission state for the same candidate. |
| Multiple replies | Compare / 并排比较 | Required toggle between continuous reading and columns |
| Source counts | 1 source, 1 source selected, Could not collect 1 source | Grammatical forms of existing count messages |
| Other page headings, menu items, search categories, member and update states | Existing product strings in both locales | Same operation and state as before |

[Desktop scenarios](../tests/e2e/research-desk.spec.ts) exercise both system appearances, setup, collapse, removing a recipient, search, passage highlighting, focus, scrolling and draft retention at 1100, 640 and 390 px. [Layout](../tests/e2e/workspace-layout.spec.ts) checks both locales through nine widths. [Update notices](../tests/e2e/application-update-notices.spec.ts) adds the 340 px case. Rebuild the [published views](../assets/screenshots/README.md) from the same fictional records used by the demo.
