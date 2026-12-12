// The diagram owns the path through the system. Route IDs, prompt text,
// supported tools and Skill summaries come from the shipped modules.
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import "tsx/esm";

const { advisors, advisorRoutes, advisorRouteFor } = await import("../../src/shared/advisor-contracts.ts");
const { sourceProfiles } = await import("../../src/shared/source-profiles.ts");
const { createBrowserTools } = await import("../../src/platforms/browser/tools.ts");
const { browserSystem, materialCollectionInstruction, platformSearchInstruction, searchCitationInstruction, searchInstruction } =
  await import("../../src/platforms/browser/prompts.ts");
const { executeContent } = await import("../../src/worker/content/capabilities.ts");

// Mirror the app's Markdown loader so only registered Skills enter the catalog.
const hook = registerHooks({
  load(url, context, next) {
    if (!url.endsWith(".md")) return next(url, context);
    const source = "export default " + JSON.stringify(readFileSync(new URL(url), "utf8"));
    return { format: "module", source, shortCircuit: true };
  },
});
const { platformSkills, platformSkillCatalog } = await import("../../src/platforms/browser/skills.ts");
hook.deregister();
const registered = await platformSkills();
const guides = Object.fromEntries(registered.map(({ name, content }) => [name, content.trim().replaceAll("\r\n", "\n")]));
const skills = registered.map(({ name, description }) => ({ name, description }));
const reading = await platformSkillCatalog("collect", "web");
const definitions = (list, notes = false, video = false) => createBrowserTools(list, notes, async () => {}, video);
const toolsFor = (...args) => definitions(...args).map((tool) => tool.name);
const inputs = Object.fromEntries(definitions(skills, true, true).map(({ name, parameters }) => [name, parameters]));
const sample = { en: "I want to make a pixel game with AI. Where do I start?", "zh-CN": "我想用 AI 做个像素游戏，该从哪开始？" };

export const rows = [
  ["question", "main-topic", "bridge", "platform-ai", "replies"],
  ["links", "main-reading", "capture", "sources", "originals"],
  ["content", "storage"],
  ["config", "source-policy", "skill", "browser", "reading-tools"],
];

export async function model(lang) {
  const t = (en, zh) => lang === "en" ? en : zh;
  const nodes = {};
  function node(id, title, subtitle, summary, related, file) {
    nodes[id] = { title, subtitle, summary, related: related.split(" "), file };
  }
  node("question", t("Topic", "话题"), t("Manual or scheduled", "手动或定时发送"),
    t("React submits a question and enabled expert IDs through preload. Each due schedule creates a separate topic while the app is running.",
      "React 通过 preload 提交问题和已启用的专家。应用运行时，每次到期的定时发送都会创建独立话题。"),
    "main-topic config", "src/renderer/README.md");
  node("main-topic", t("Topic queue", "话题队列"), t("Freeze run settings", "固定本次执行条件"),
    t("Main runs topics in admission order and leases one model for the run. Each language shares one question preparation and correction budget. Each expert keeps an independent conversation, receipt and cancellation signal.",
      "Main 按受理顺序执行话题并锁定本次模型。同一语言的专家共享一次提问准备和纠正预算，各自保留独立会话、回执和取消信号。"),
    "translate_question source-policy bridge", "src/main/services/focus-search/question-preparation.ts");
  node("bridge", t("Bridge agent", "平台桥梁 Agent"), t("Submit once", "只提交一次问题"),
    t("The Pi session loads the route’s search guide, submits the prepared question once and captures the completed answer. Recovery checks the recorded conversation before continuing.",
      "Pi 会话加载当前路线的搜索指南，提交已准备好的完整问题，捕获稳定回答。恢复已提交任务时先检查记录中的原会话。"),
    "platform-ai browser source-policy", "src/platforms/browser/prompts.ts");
  node("platform-ai", t("Platform AI", "平台 AI"), t("Independent answers", "各自独立回答"),
    t("Grok searches X, Diandian searches Xiaohongshu, Gemini finds YouTube videos and Reddit Ask finds discussions. Reddit permits guest access. A site verification request affects its own connection.",
      "Grok 查找 X 帖子，点点查找小红书笔记，Gemini 查找 YouTube 视频，Reddit Ask 查找讨论。Reddit 支持访客提问，站点验证只影响对应连接。"),
    "bridge config replies", "src/shared/advisor-contracts.ts");
  node("replies", t("Replies", "回答与来源"), t("Save before citations", "先存回答，再取引用"),
    t("Main commits the original answer before asking the same session for citations. It checks source identity against observed links. Empty or failed citations leave the answer readable. A collection action reserves a reading identity for each selected source.",
      "Main 保存原始回答后，在同一会话提取引用并按实际链接核对来源身份。没有来源或提取失败时仍可阅读回答。用户选择收取后，系统为每个来源预留阅读记录。"),
    "capture_search_sources prepare_reading main-reading", "docs/data-contracts.md#candidate-sources-and-parsing-submission");
  node("links", t("Link intake", "链接入口"), t("Paste · Telegram · Feishu", "粘贴 · Telegram · 飞书"),
    t("A pasted link and an authorized bot message enter the same reading queue. Bot intake saves the message identity before acknowledgement. Repeated delivery reuses the reservation.",
      "直接粘贴的链接与已授权机器人消息进入同一阅读队列。机器人先保存消息身份再确认接收，重复投递沿用原记录。"),
    "main-reading storage", "src/main/README.md");
  node("main-reading", t("Reading queue", "阅读队列"), t("URL and scope", "地址与采集范围"),
    t("Main freezes the reading language. PlatformAccess.collect starts a capture for the main source. Each direct reference gets its own capture, one level deep.",
      "Main 固定本次阅读语言。PlatformAccess.collect 为主资料启动采集，再分别采集直接引用，只展开一层。"),
    "capture originals", "src/main/services/platform-access.ts");
  node("capture", t("Capture agent", "内容采集 Agent"), t("Load a reading guide", "加载阅读指南"),
    t("The agent loads a Skill for the observed page. Installed readers determine which tools it can use alongside Chrome. Each source keeps its own evidence and coverage.",
      "Agent 按观察到的页面加载 Skill。已安装的读取器决定它能搭配 Chrome 调用哪些工具。每份资料独立保留证据和覆盖范围。"),
    "sources reading-tools skill", "src/platforms/browser/prompts.ts");
  node("sources", t("Source pages", "来源页面"), t("Posts · video · web", "帖子 · 视频 · 网页"),
    t("A Reddit comment retains its parent context. YouTube timestamps point into one video. Bilibili parts have separate identities. A transcript covers captioned or spoken content only.",
      "Reddit 评论保留上级上下文。YouTube 时间点定位到同一视频，哔哩哔哩分 P 各有身份。文稿覆盖字幕或语音内容。"),
    "reading-tools originals", "src/shared/source-profiles.ts");
  node("originals", t("Materials", "原始资料"), t("Validate and save", "校验证据并保存"),
    t("Main saves each source before dispatching the reading worker. A failed recapture retains the previous material. Unchanged sources keep completed chunks. A changed body triggers new preparation.",
      "Main 先保存来源，再交给阅读 Worker。重新采集失败时保留原资料。来源不变时复用已完成的分块，正文变化则重新处理。"),
    "translate_content introduce_content storage", "docs/data-contracts.md#submitted-sources-and-reports");
  node("content", t("Text operations", "文字处理"), t("Questions · replies · translation · summaries", "提问准备 · 回复处理 · 逐块翻译 · 导读"),
    t("Main limits the shared content service to two concurrent workers. Each operation receives explicit text with empty tool and Skill lists. The reading worker reuses these operations, preserving links, code and identifiers.",
      "Main 的共享内容服务最多并发两个 Worker。每次只处理指定文本，工具与 Skill 列表均为空。阅读 Worker 复用这些操作，保留链接、代码和标识符。"),
    "storage", "src/worker/content/capabilities.ts");
  node("storage", t("Local results", "本地结果"), t("Immutable result.md  ·  latest.md by admission time", "固定的 result.md · 按受理顺序更新 latest.md"),
    t("Main publishes complete, partial, stopped and failed runs by renaming a finished staging directory. A retry has its own attempt ID. The newest admitted terminal run supplies latest.md, even if an older run finishes later.",
      "Main 在暂存目录写齐文件后，重命名发布完成、部分完成、已停止或失败的结果。重试有独立尝试 ID。latest.md 指向受理时间最新且已结束的任务，不受旧任务晚完成影响。"),
    "replies originals", "docs/data-contracts.md#result-packages");
  node("config", t("Connections", "成员与连接"), t("Shared site sign-in", "同站点共享登录"),
    t("An AI connection owns the signed-in session. Each route binds a source platform and a search Skill. Expert language, reading language and UI language are independent.",
      "AI 连接持有登录会话。每条路线绑定来源平台和搜索 Skill。专家提问语言、阅读语言和界面语言彼此独立。"),
    "source-policy bridge", "src/shared/advisor-contracts.ts");
  node("source-policy", t("Source profiles", "来源策略"), t("Prompt and identity", "增强句与来源身份"),
    t("After question preparation Main appends the selected profile’s sentence in the target language. It records the exact submitted text and revision, then validates the original source type.",
      "提问准备完成后，Main 追加目标语言的来源增强句，保存实际提问与策略版本，再校验原始来源类型。"),
    "main-topic bridge", "src/shared/source-profiles.ts");
  node("skill", t("Skill catalog", "Skill 目录"), t("Load on demand", "按任务加载"),
    t("A bridge sees one search guide. A capture sees the reading catalog. Only names and descriptions are in the startup packet. An explicit tool call loads the chosen body.",
      "桥梁只看到当前路线的搜索指南，采集会话看到阅读目录。启动时只提供名称与简介，调用工具后才加载选中指南的正文。"),
    "load_platform_skill bridge capture", "src/platforms/browser/skills.ts");
  node("browser", t("Shared Chrome", "共享 Chrome"), t("Parallel connections", "按连接并行"),
    t("Searches run in parallel across connections. Experts sharing one connection take turns through citation extraction. Collection, sign-in, sign-out and browser-mode changes wait for exclusive browser access.",
      "不同连接可以并行搜索，同一连接的专家依次执行到引用提取结束。采集、登录、退出和浏览器模式切换会等待独占浏览器。"),
    "browser-action bridge capture", "src/main/services/browser-task-queue.ts");
  node("reading-tools", t("Reader tools", "读取工具"), t("Captions · local speech", "字幕 · 本地语音识别"),
    t("YouTube and Bilibili prefer native captions and fall back to local speech recognition when captions are absent. Xiaohongshu video uses local speech recognition. Available metadata survives a transcription failure.",
      "YouTube 和哔哩哔哩优先读取原生字幕，缺少字幕时使用本地语音识别。小红书视频直接使用本地语音识别。转写失败仍保留已有元数据。"),
    "read_xiaohongshu read_youtube_transcript read_video_transcript capture", "docs/speech-processing.md");

  const experts = advisors.map((advisor) => {
    const { id, connectionId, language, name, platform, skill } = advisor;
    const guide = skills.find((s) => s.name === skill);
    if (!guide) throw new Error(`Missing registered Skill: ${skill}`);
    const submitted = searchInstruction(platform, sample[language], "all", language);
    return {
      id, platform, language, label: `${name} · ${language}`, skill, connectionId,
      tools: toolsFor([guide]),
      user: platformSearchInstruction(platform, submitted, undefined, advisorRouteFor(advisor).id),
    };
  });
  const identity = {
    x: t("Post ID", "帖子 ID"),
    xiaohongshu: t("Note ID and its observed access parameters", "笔记 ID 与实际访问参数"),
    youtube: t("Video ID with optional time locator", "视频 ID 与可选时间定位"),
    reddit: t("Post or comment ID with post context", "帖子 ID 或评论 ID 及其帖子上下文"),
  };
  const routes = advisorRoutes.map(({ id, skill, connectionId, platform, experts }) => ({
    id, skill, connectionId, ...sourceProfiles[platform], identity: identity[platform],
    languages: experts.map(([language]) => language),
  }));

  const captures = [
    ["web", t("Web page", "网页"), "example.org/guide", false, false],
    ["youtube", t("YouTube link", "YouTube 链接"), "www.youtube.com/watch?v=<video>", false, true],
    ["youtube-discovered", t("Referenced video", "引用视频"), "www.youtube.com/watch?v=<ref>", false, true],
    ["reddit-comment", t("Cited Reddit comment", "引用的 Reddit 评论"), "www.reddit.com/comments/<post>/_/<comment>/"],
    ["bilibili", t("Bilibili part", "哔哩哔哩分 P"), "www.bilibili.com/video/<video>?p=2", false, true],
    ["note", t("Xiaohongshu note", "小红书笔记"), "www.xiaohongshu.com/explore/<note>", true],
    ["video", t("Xiaohongshu video", "小红书视频"), "www.xiaohongshu.com/explore/<video>", false, true],
  ].map(([id, label, address, notes, video]) => ({
    id, label, url: `https://${address}`, notes, video,
  }));

  // Run text operations against a fixed in-memory reply. No provider is contacted.
  const text = t("Start with one jump.", "先做一次跳跃。");
  const operations = {
    translate_question: [t("Translate a question", "翻译提问"), "sourceLanguage · question"],
    prepare_reading: [t("Prepare a reply", "生成回复阅读版"), "Markdown"],
    translate_content: [t("Translate a chunk", "翻译资料分块"), "Markdown"],
    format_content: [t("Format text", "整理排版"), "Markdown"],
    structure_content: [t("Structure a capture", "结构化捕获"), "title · markdown · citations"],
    introduce_content: [t("Summarize a source", "生成资料导读"), t("Short introduction", "简短导读")],
  };
  for (const [operation, op] of Object.entries(operations)) {
    const input = operation === "translate_question" ? sample[lang] : text;
    await executeContent({ operation, targetLanguage: lang, text: input }, async (user, system) => {
      op.push({ system, user });
      if (operation === "translate_question") return JSON.stringify({ sourceLanguage: lang, question: input });
      if (operation === "structure_content") return JSON.stringify({ title: "", markdown: text, citations: [] });
      return text;
    });
  }
  const exampleUrl = (id) => captures.find((item) => item.id === id).url;
  const tools = {
    "browser-action": [t("Operate Chrome using observed references.", "按观察到的元素引用操作 Chrome。"), { action: "capture", ref: "b1" }, "captureId · Markdown"],
    load_platform_skill: [t("Load a guide in this job’s catalog.", "加载本任务目录中可见的指南。"), { name: "x-search" }, "SKILL.md"],
    capture_search_sources: [t("Use the saved answer or a source panel after the answer commit.", "回答保存后，从已存回答或来源面板提取引用。"), { savedReplyCaptureId: "reply-1" }, "captureId · links"],
    read_xiaohongshu: [t("Read an observed image note with the installed helper.", "调用已安装的读取器获取观察到的图文笔记。"), { url: exampleUrl("note") }, "captureId · Markdown · images"],
    read_youtube_transcript: [t("Resolve an observed video and its timed text.", "读取观察到的 YouTube 视频与带时间点的文稿。"), { url: exampleUrl("youtube") }, "captureId · segments · provenance"],
    read_video_transcript: [t("Read a supported video or part. Reuse a saved attempt.", "读取支持的视频或分 P，复用已保存的尝试。"), { url: exampleUrl("bilibili") }, "captureId · segments · coverage"],
  };
  // Fail regeneration when a registered tool or detail lacks a destination.
  const views = new Set([...Object.keys(nodes), ...Object.keys(tools), ...Object.keys(operations)]);
  for (const id of [...rows.flat(), ...Object.values(nodes).flatMap((n) => n.related), ...Object.keys(inputs)])
    if (!views.has(id)) throw new Error(`Missing architecture view: ${id}`);
  return {
    nodes, experts, captures, routes, skills, guides, inputs, tools, operations, browserSystem,
    reading: reading.map((s) => s.name),
    continuation: searchCitationInstruction("{platform}", "https://example.org/answer", "reply-1"),
    noteContinuation: searchCitationInstruction("xiaohongshu", "https://example.org/answer", "reply-1"),
    captureTools: {
      basic: toolsFor(reading), notes: toolsFor(reading, true),
      video: toolsFor(reading, false, true), both: toolsFor(reading, true, true),
    },
    capture: materialCollectionInstruction("{url}"),
    reference: materialCollectionInstruction("{url}", false),
  };
}
