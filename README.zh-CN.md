<p align="center"><img src="assets/postrove-icon.svg" width="80" alt=""></p>
<h1 align="center">Postrove</h1>
<p align="center"><strong>一次提问，多方作答。把值得读的原文留下来。</strong></p>
<p align="center">
  <a href="README.md">English</a> ·
  <a href="https://huggon1.github.io/postrove/zh-CN/">官网</a> ·
  <a href="https://github.com/huggon1/postrove/releases/latest">下载</a> ·
  <a href="#安装与使用">快速上手</a>
</p>

> **开发版预览** · [用当前源码试用](#先试用免登录)并排比较和全文搜索。[0.2.5 安装包](docs/releases/0.2.5.md)尚未包含这两项功能。

[![同一段鼓点，推迟 20 毫秒会怎么样？在 Postrove 里比较回答、翻到原文，听听前后的差别。](assets/film/teaser-zh-CN.webp)](assets/film/postrove-zh-CN.mp4)

[打开声音观看 · 32 秒](assets/film/postrove-zh-CN.mp4) · [中文字幕](assets/film/captions-zh-CN.vtt) · [English](assets/film/captions-en.vtt)

## 功能

> 我想用 AI 做个像素游戏，该从哪开始？

X 上有人记录了角色第一次跳起来的过程。小红书上有人晒出了最早的方块原型。YouTube 有人演示怎么做碰撞检测。Reddit 的开发者则建议，先把手感调好，再画地图。

在 Postrove 里问一次，就能把同一个问题交给你选中的平台 AI。打开**并排比较**，看看各自怎么回答、收到了什么问题，也可以沿着链接找到原作者。

![并排阅读两位成员的回答，直接打开原文或收取来源](assets/screenshots/compare-zh-CN.png)

### 留下真正想读的内容

点书签收取教程，再点标题就能在回答旁边阅读。要批量收取，在话题顶部的**更多操作**里选择来源或全部收取。也可以直接粘贴链接，或从已授权的 Telegram、飞书会话转发。打开**阅读**，先看导读，再读正文，需要核对细节时随时切回原文。视频有带时间的字幕或转写时，可以先浏览各段摘要，再展开想细读的正文。点 YouTube 或 B 站的时间范围能回到对应片段。正文中不带链接的图片可以点击放大。

![阅读收藏的教程，查看导读、插图和原文](assets/screenshots/reading-zh-CN.png)

- **想起片言只语就能找回。** 用 ⌘ K 或 Ctrl K 搜索话题、回答、链接、已保存的正文和定时消息。用方向键选择，按回车跳到命中的原文或译文。
- **持续追踪同一个问题。** 选择时区，按单次、日历或固定间隔定时发送，保存前预览下次发送时间。应用运行时，每次发送都会生成独立话题。
- **把资料交给编程助手。** 在阅读器里复制本地 `result.md` 的路径，交给 Agent 继续使用。[查看结果文件](docs/data-contracts.md#result-packages)

[话题列表](assets/screenshots/topics-zh-CN.png)、[完整回复](assets/screenshots/topic-zh-CN.png)、截图和短片都使用当前源码和虚构示例。首次启动时，点**打开示例话题**，无需登录就能比较四份回答、阅读来源。示例不会写入资料库。有话题后，点**历史**按月份回看，或按 ⌘ K / Ctrl K 搜索原句。

## 先试用，免登录

安装 Node.js 24 或更高版本，在包含这份 README 和 `demo` 脚本的源码目录执行以下命令。

```sh
npm ci
npm run demo -- --language zh-CN
```

打开像素游戏话题，点击**并排比较**，四个示例来源都能在本地阅读。按 Esc 逐层回到话题列表，再搜 “horizontal speed”，直接跳到英文原文。体验这组示例无需账号或模型密钥。演示使用独立的临时目录，退出应用后自动清理。

## 安装与使用

| 桌面系统 | 最新安装包 |
| --- | --- |
| macOS · Apple 芯片 | [DMG](https://github.com/huggon1/postrove/releases/latest) · 将 Postrove 拖到「应用程序」 |
| Windows · x64 | [EXE](https://github.com/huggon1/postrove/releases/latest) · 运行后选择安装目录 |

macOS 版本使用项目签名，首次启动可能需要在「隐私与安全性」中选择「仍要打开」。Windows 安装包目前未签名。

1. 安装 Google Chrome。在「设置 → 后台模型」中新建连接，完成认证并选择模型。
2. 在「管理成员」里登录平台，启用相应的语言专家。可以先试用支持访客访问的 Reddit。「设置 → 能力地图」会显示各来源需要的配置。
3. 用熟悉的语言提问，选好接收成员，按 ⌘ Enter 或 Ctrl Enter 发送。已有链接时，直接粘贴到输入框，或使用「阅读 → 添加链接」。
4. 如需转发，连接 Telegram 或飞书并授权会话。飞书支持扫码创建应用，也可以接入已具备私聊、发消息和历史消息权限的应用。

| 来源 | 可提问的成员 | 可收取的内容 |
| --- | --- | --- |
| X | Grok · 中英文 | 帖子、图片和引用 |
| 小红书 | 点点 · 中文 | 笔记、图片及可访问视频的语音 |
| YouTube | Gemini · 中英文，使用 Google 账号 | 视频信息、字幕和时间点 |
| Reddit | Reddit AI · 英文，支持访客 | 帖子、选取的评论和相关上下文 |
| 哔哩哔哩 | — | 视频信息、字幕和分 P 时间点 |
| GitHub | — | 公开仓库的默认 README |
| 其他网页 | — | 可访问的正文、图片和直接引用的资料 |

同一平台的不同语言专家共用登录。提问语言跟随专家，阅读语言可以独立于界面语言设置。实际可访问范围由平台和账号决定。YouTube 和哔哩哔哩优先使用字幕。在「设置 → 语音转文字」下载本地模型后，可以转写无字幕视频的语音。转写仅覆盖声音。拿到部分内容时，已收取的资料仍会保留。

## 数据和账号

报告、站点会话和连接文件保存在本机。凭据文件可能包含明文，请妥善保管数据目录和备份。在 macOS 上，这一版源码保留原有的系统钥匙串会话目录，需要隔离时会另建本地会话，首次使用需要重新登录。[存储细节](docs/data-contracts.md#development-profiles-and-execution-identity)

问题和相关资料会发送给所选平台及配置的模型。自动化操作可能触发额外验证、限流、账号限制甚至封禁，建议使用专用账号。

## 和 Agent 一起使用

安装 [Postrove Reading](skills/postrove-reading/)，按需让 Agent 读取保存的结果。

```sh
npx skills add huggon1/postrove --skill postrove-reading --agent claude-code --copy
```

使用 Codex 或 Cursor 时，把 `claude-code` 换成 `codex` 或 `cursor`。需要时再显式调用。若客户端无法关闭自动调用，将说明放在自动发现目录之外，需要时手动附上。

[Postrove Browser](skills/postrove-browser/SKILL.md) 使用同一台电脑上可见的 Postrove Chrome 会话，需要 Node.js 24 或更高版本。Codex 用户可将完整目录放到 `~/.agents/skills/`。从「管理成员」打开对应平台后，调用 `$postrove-browser`。

[开发指南](docs/development.md) · [接入新来源](docs/platform-expansion-design.md) · [交互架构图](https://huggon1.github.io/postrove/architecture/zh-CN/) · [离线版](docs/architecture/zh-CN/index.html) · [Agent 工具](docs/agent-prompt-flow.md) · [参与开发](docs/contributing.md) · [MIT 许可](LICENSE)
