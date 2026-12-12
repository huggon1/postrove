export const repo = "https://github.com/huggon1/postrove";

export const escapeHTML = (value) => String(value)
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;").replaceAll("'", "&#39;");

// Each spread has the same anchor, headline and story in the site and poster set.
const spread = (id, label, title, description) => ({ id, label, title, description });

const en = {
  title: "Postrove — Ask once. Read widely.",
  description: "Ask AI on X, YouTube, Reddit and Xiaohongshu. Compare replies, collect original posts and read in translation with Postrove, an open-source desktop app for macOS and Windows.",
  nav: ["How it works", "App tour", "Setup"],
  hero: ["Ask once.", "Read widely."],
  intro: "Ask AI on X, YouTube, Reddit and Xiaohongshu in one go. Save posts and video transcripts to read in your language.",
  download: "Download release",
  availability: "macOS · Apple silicon  /  Windows · x64",
  watch: "Watch film",
  close: "Close",
  sample: "Example topic",
  question: "How do I make my first pixel game with AI?",
  replies: {
    youtube: ["Gemini", "YouTube", "Start with a single jump. Ask for a player, two platforms and a flag. Test the landing before adding a second level.", "Your first jump in pixel art"],
    x: ["Grok", "X", "Draw a 16 × 16 character. Ask the model for two walking frames that keep the feet on the same line.", "A two-frame walk cycle"],
    reddit: ["Reddit Ask", "Reddit", "Make a tiny game you can finish. Give a friend one level to try, then watch where they get stuck.", "Playtesting your first level"],
    rednote: ["Diandian", "Xiaohongshu", "Pick four colors for the background. Save a fifth, brighter one for the goal so players know where to go.", "A five-color palette for a platformer"],
  },
  example: "Sample article",
  original: "Original",
  translated: "English",
  summary: "Summary",
  recap: "Build a single jump. Test it before adding art.",
  article: "Start with two blocks a short distance apart. Ask AI to make a square jump between them. Once the jump feels right, draw the player and add a flag.",
  viewApp: "Inside Postrove",
  appCaption: "The film and screenshots show the source build with sample topics. Version 0.2.5 lacks Compare and global search.",
  tabAsk: "Topics",
  tabReply: "Replies & sources",
  tabRead: "Reading",
  tabCompare: "Compare",
  architectureLink: "Explore the architecture",
  gettingStarted: "Installation guide",
  feedback: "Issues",
  gallery: "Press kit",
  ctaTitle: "What will you ask?",
  scenes: [
    spread("ask", "Topics", "One question.\nFour perspectives.", "Choose Grok, Gemini, Reddit Ask or Diandian. Each searches its own platform and replies with links to the sources it found."),
    spread("languages", "Languages", "Search across languages.", "Ask Grok in English and Chinese in the same topic. Read both replies in the language you choose."),
    spread("sources", "Reading", "Keep the posts\nbehind the answers.", "Save one source from a reply or collect them all in Reading. You can paste a link directly, too."),
    spread("forward", "Inbox", "Forward a link.", "Send a link to your Telegram or Feishu bot to add the post to the same library."),
    spread("translate", "Translation", "Read in translation.", "Get a summary and a translated reading copy. Switch back to the original whenever you want to check a detail."),
    spread("local", "Local files", "A library\nyou can build on.", "Keep the original and translation as local Markdown files. Give a tutorial to Codex or another agent to try it out."),
    spread("architecture", "Open source", "Choose your model.", "Pi runs the browser and content agents. Connect a model with an API key, account authorization or a custom service."),
  ],
};

const zh = {
  title: "Postrove — 一次提问，多方作答。",
  description: "同时向 X、小红书、YouTube 和 Reddit 上的 AI 提问，对照回答，收藏原帖，随时阅读译文。Postrove 是支持 macOS 和 Windows 的开源桌面应用。",
  nav: ["如何使用", "应用界面", "开始使用"],
  hero: ["一次提问，", "多方作答。"],
  intro: "把同一个问题交给 X、小红书、YouTube 和 Reddit 上的 AI。收藏原帖和视频文稿，用你熟悉的语言阅读。",
  download: "下载发行版",
  availability: "macOS · Apple 芯片  /  Windows · x64",
  watch: "观看短片",
  close: "关闭",
  sample: "示例话题",
  question: "我想用 AI 做一个像素小游戏，应该从哪里开始？",
  replies: {
    youtube: ["Gemini", "YouTube", "先让角色完成一次跳跃。请 AI 画出角色、两个平台和一面旗子。确认能稳稳落地后，再做下一关。", "像素游戏里的第一次跳跃"],
    x: ["Grok", "X", "先画一个 16 × 16 像素的角色，再让模型画出两帧走路动作，注意让脚底始终落在同一条线上。", "用两帧画出走路动画"],
    reddit: ["Reddit Ask", "Reddit", "先做一个能玩通的小关卡。请朋友试玩，看看他们在哪里卡住。", "怎样测试第一个关卡"],
    rednote: ["点点", "小红书", "给背景选出四种颜色，把第五种最亮的颜色留给终点，让玩家一眼就知道往哪里走。", "横版游戏的五色调色板"],
  },
  example: "示例文章",
  original: "原文",
  translated: "中文译文",
  summary: "摘要",
  recap: "先做好一次跳跃，再给游戏添上美术细节。",
  article: "把两个方块隔开一小段距离，让 AI 写一段代码，让小方块从这一端跳到另一端。等跳跃手感合适了，再画出角色，插上终点旗。",
  viewApp: "看看实际界面",
  appCaption: "短片与截图用虚构话题展示开发版。0.2.5 安装包不含并排比较和全局搜索。",
  tabAsk: "话题",
  tabReply: "回答与来源",
  tabRead: "阅读",
  tabCompare: "并排比较",
  architectureLink: "查看完整架构",
  gettingStarted: "安装指南",
  feedback: "反馈问题",
  gallery: "宣传图片",
  ctaTitle: "你想问什么？",
  scenes: [
    spread("ask", "话题", "同一个问题，\n听听四种看法。", "选好 Grok、点点、Gemini 或 Reddit Ask。每位成员会在自己的平台搜索，分别带回回答和来源链接。"),
    spread("languages", "语言", "跨语言搜索。", "同一个话题可以同时问 Grok 中文和英文专家。两份回答，都能用你选的语言读。"),
    spread("sources", "阅读库", "找到答案，\n也留下原帖。", "从回答中挑出有用的来源，或一次全部收进阅读库。已有链接也可以直接粘贴。"),
    spread("forward", "收件箱", "转发就能收藏。", "把链接发给你配置好的飞书或 Telegram 机器人，帖子会进入同一个阅读库。"),
    spread("translate", "翻译", "读译文，对原文。", "打开收藏的文章，先看摘要，再读译文。遇到值得推敲的细节，随时切回原文。"),
    spread("local", "本地文件", "读完教程，\n动手试试。", "原文和译文以 Markdown 保存在电脑上。把教程交给 Codex 或其他 Agent，试着做出小游戏。"),
    spread("architecture", "开源", "模型由你选择。", "Postrove 用 Pi 运行浏览器和内容处理 Agent。你可以通过 API Key、账号授权或自定义服务接入模型。"),
  ],
};

export const copy = { en, "zh-CN": zh };
for (const c of Object.values(copy)) {
  c.scenes.unshift(spread("cover", c.scenes.at(-1).label, c.hero.join("\n"), c.intro));
}
