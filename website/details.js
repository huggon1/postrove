import { escapeHTML as e } from "./content.js";

// Setup and data handling follow the root READMEs' Installation and use section.
// The platform list follows their AI members table.
export const detailsCopy = {
  en: {
    title: "Getting started",
    demo: {
      label: "Source demo · Compare & global search",
      setup: "Use Node.js 24+ and a source checkout with a demo script in package.json. Run these commands in the project folder.",
      steps: "Open the pixel-game topic and choose Compare. Press Esc to return, then use ⌘ K or Ctrl K to search for “horizontal speed”. No login or model key required. Quit to clear the temporary profile.",
    },
    questions: [
      {
        question: "What do I need to get started?",
        demo: "Try the source demo",
        answer:
          "Install Google Chrome and Postrove. In Settings → Background models, add a connection, complete authentication, and select a model. In Manage members, sign in and enable a language expert. Reddit allows guests.",
      },
      {
        question: "Which platform AI can I ask?",
        answer:
          "Ask Grok for X, Diandian for Xiaohongshu, Gemini for YouTube, or Reddit AI search (Ask). Grok and Gemini offer Chinese and English experts; Diandian offers Chinese, and Reddit offers English. Automated searches can trigger account checks or restrictions. We recommend using a secondary account.",
      },
      {
        question: "Where is my data stored?",
        answer:
          "Reports and website sessions are stored on your computer. Tasks send relevant questions and materials to the selected platforms and configured model.",
      },
    ],
  },
  "zh-CN": {
    title: "开始使用",
    demo: {
      label: "源码试玩 · 并排比较与全局搜索",
      setup: "安装 Node.js 24 或更高版本，确认这份源码的 package.json 包含 demo 脚本。在项目目录运行以下命令。",
      steps: "打开像素游戏话题，选择「并排比较」。按 Esc 返回，再用 ⌘ K 或 Ctrl K 搜索 “horizontal speed”。示例无需账号或模型密钥，退出后自动清理临时数据。",
    },
    questions: [
      {
        question: "需要配置什么？",
        demo: "源码免登录试玩",
        answer:
          "安装 Google Chrome 和 Postrove。在“设置 → 后台模型”中新建连接、完成认证并选择模型。在“管理成员”里登录平台并启用语言专家。Reddit 支持访客提问。",
      },
      {
        question: "可以向哪些平台 AI 提问？",
        answer:
          "可以向 X 的 Grok、小红书的点点、YouTube 的 Gemini 和 Reddit AI 搜索（Ask）提问。Grok 和 Gemini 提供中文与英文专家，点点提供中文专家，Reddit 提供英文专家。自动搜索可能触发平台验证或账号限制，建议使用备用账号。",
      },
      {
        question: "数据保存在哪里？",
        answer:
          "报告和网站会话保存在本机。任务执行时，相关问题和材料会发送给所选平台和配置的模型。",
      },
    ],
  },
};

export function renderDemo(language) {
  const demo = detailsCopy[language].demo;
  return `<details class="source-demo" id="source-demo">
    <summary>${e(demo.label)}</summary>
    <div>
      <p>${e(demo.setup)}</p>
      <pre><code>npm ci
npm run demo -- --language ${language}</code></pre>
      <p>${e(demo.steps)}</p>
    </div>
  </details>`;
}

export function renderDetails(language) {
  const c = detailsCopy[language];
  if (!c) throw new Error(`Unsupported homepage language: ${language}`);
  return `<section class="setup-details section-width" id="getting-started" aria-labelledby="setup-title"><h2 id="setup-title">${e(c.title)}</h2><div class="setup-questions">${c.questions
    .map(
      ({ question, answer, demo }) =>
        `<details open><summary>${e(question)}</summary><p>${e(answer)}${demo
          ? ` <a href="#source-demo">${e(demo)} ↑</a>`
          : ""}</p></details>`,
    )
    .join("")}</div></section>`;
}
