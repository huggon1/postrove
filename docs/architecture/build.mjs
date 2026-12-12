import { readFileSync, writeFileSync } from "node:fs";
import { model, rows } from "./model.mjs";

const file = (path) => new URL(path, import.meta.url);
const read = (path) => readFileSync(file(path), "utf8").trim().replaceAll("\r\n", "\n");
const escape = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
const [topics, reading, processing, shared] = rows;
const shortcuts = ["bridge", "capture", "content", "source-policy", "reading-tools"];
const columns = [
  ["Workspace", "工作区", "M3 4h18v16H3zM9 4v16"],
  ["Electron Main", "Electron Main", "M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3"],
  ["Pi worker", "Pi Worker", "M3 6l9-4 9 4-9 4zM3 12l9 4 9-4M3 18l9 4 9-4"],
  ["Browser", "浏览器", "M2 4h20v16H2zM2 9h20M6 6.5h.1m3 0h.1"],
  ["Saved by Main", "Main 持久化", "M4 6c0-5 16-5 16 0s-16 5-16 0v12c0 5 16 5 16 0V6M4 12c0 5 16 5 16 0"],
];

function diagram({ nodes }, t, title, collect) {
  const x = (i) => 24 + i * 240;
  function card(id, left, top, width = 208) {
    const { title, subtitle } = nodes[id];
    return `<g data-open="${id}" transform="translate(${left} ${top})">
<rect width="${width}" height="86" rx="13"/>
<text x="16" y="36">${escape(title)}</text><text x="16" y="62" class="caption">${escape(subtitle)}</text></g>`;
  }
  const arrow = (from, to, d, type = "flow") => `<path d="${d}" data-edge="${from} ${to}" class="${type}" fill="none" stroke-width="1.7" marker-end="url(#${type})"/>`;
  const lane = (ids, y, linked = true) => ids.map((id, i) =>
    (i && linked ? arrow(ids[i - 1], id, `M${x(i) - 32} ${y + 43}h29`) : "") + card(id, x(i), y)).join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" class="map" viewBox="0 0 1228 608" role="img" aria-labelledby="map-title" aria-describedby="map-description">
<title id="map-title">Postrove · ${title}</title><desc id="map-description">${rows.map((row) => row.map((id) => nodes[id].title).join(row === shared ? " · " : " → ")).join(". ")}</desc>
<defs>${[["flow", "#93959b"], ["transfer", "#334fc2"]].map(([name, fill]) =>
    `<marker id="${name}" markerWidth="6" markerHeight="8" refX="5" refY="4" orient="auto"><path d="M0 1L6 4 0 7Z" fill="${fill}"/></marker>`).join("")}</defs>
<style>
.map text{font:600 19px -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",Arial,sans-serif;fill:#202124}
.map .caption{font-size:15px;font-weight:400;fill:#5b5d64}
.map .label{font-size:15px;fill:#575961}
.map .flow{stroke:#93959b}.map .transfer{stroke:#334fc2}
.map g rect{stroke:#d4d5d9;stroke-width:1.2;fill:white}
.map [data-open="bridge"] rect,.map [data-open="capture"] rect{fill:#27282d;stroke:#27282d}
.map [data-open="bridge"] text,.map [data-open="capture"] text{fill:white}
.map [data-open="bridge"] .caption,.map [data-open="capture"] .caption{fill:#dedfe3}
</style>
<rect width="1228" height="608" fill="#f7f7f8" rx="20"/>
${columns.map(([en, zh, path], i) => `<g transform="translate(${x(i) + 13} 22)"><path d="${path}" stroke="#575961" fill="none" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" transform="scale(.82)"/><text x="28" y="15" class="label">${t(en, zh)}</text></g>`).join("\n")}
${lane(topics, 55)}
${arrow("replies", "main-reading", "M1088 141v23q0 12-12 12H380q-12 0-12 12v20", "transfer")}
<rect x="${t(622,655)}" y="162" width="${t(212,146)}" height="28" fill="#f7f7f8"/>
<text x="728" y="181" text-anchor="middle" style="font-size:15px;fill:#334fc2">${collect}</text>
${lane(reading, 211)}
${arrow("replies", "storage", "M1192 98h7q9 0 9 9v217q0 10-10 10h-46q-10 0-10 10v11")}
${arrow("originals", "storage", "M1088 297v58")}
${arrow("originals", "content", "M1088 310q0 13-13 13H260q-12 0-12 12v20")}
${card(processing[0], x(0), 358, 448)}
${arrow("content", "storage", "M472 401h29")}
${card(processing[1], x(2), 358, 688)}
<text x="37" y="480" class="label">${t("Shared services", "共享服务")}</text><path stroke="#dedfe2" d="M${t(169, 115)} 475H1192"/>
${lane(shared, 498, false)}
</svg>`;
}

function mermaid({ nodes }, collect, services) {
  const name = (id) => `${id}["${nodes[id].title}"]`;
  return `flowchart LR
  ${topics.map(name).join(" --> ")}
  ${reading.map(name).join(" --> ")}
  replies -->|${collect}| main-reading
  originals --> ${processing.map(name).join(" --> ")}
  originals --> storage
  replies --> storage
  subgraph shared["${services}"]
    ${shared.map(name).join("\n    ")}
  end
  config & source-policy -.-> main-topic
  skill & browser -.-> bridge & capture
  reading-tools -.-> capture`;
}

for (const lang of ["en", "zh-CN"]) {
  const en = lang === "en";
  const t = (a, b) => en ? a : b;
  const dir = t("", "zh-CN/");
  const root = t("../../", "../../../");
  const title = t("System architecture", "系统架构");
  const collect = t("Collect these sources", "收取这些来源");
  const services = t("Shared services", "共享服务");
  const data = await model(lang);
  const svg = diagram(data, t, title, collect);
  const mmd = mermaid(data, collect, services);
  const headings = [t("Question → replies", "提问 → 回答"), t("Links → materials", "链接 → 资料"), t("Processing and delivery", "处理与交付"), services];
  const button = (id, sub = false) => `<button data-open="${id}" aria-haspopup="dialog">${escape(data.nodes[id].title)}${sub ? `<small>${escape(data.nodes[id].subtitle)}</small>` : ""}</button>`;
  const docs = [
    ["architecture-overview", t("Runtime", "运行架构")],
    ["platform-expansion-design", t("Platform integration", "平台接入")],
    ["agent-prompt-flow", t("Agent prompts", "Agent 提示词")],
    ["data-contracts", t("Data contracts", "数据契约")],
  ];
  const html = `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · Postrove</title><link rel="icon" href="data:,">
<style>${read("style.css")}</style>
</head>
<body>
<header class="top"><a class="brand" href="${root}${t("README.md", "README.zh-CN.md")}">${read("../../assets/postrove-mark.svg")}Postrove</a>
<a href="${t("zh-CN/index.html", "../index.html")}" lang="${t("zh-CN", "en")}">${t("简体中文", "English")}</a></header>
<main>
<div class="intro"><h1>${title}</h1><nav aria-label="${t("Download files", "下载文件")}">
${["HTML", "SVG", "Mermaid"].map((format, i) => `<a id="download-${format.toLowerCase()}" download="postrove-architecture.${["html", "svg", "mmd"][i]}" href="${["index.html", "overview.svg", "overview.mmd"][i]}">${format} ↓</a>`).join("")}</nav></div>
<nav class="quick" aria-label="${t("Explore", "快速查看")}">${shortcuts.map((id) => button(id)).join("")}</nav>
${svg}
<div class="compact">${rows.map((row, i) => `<section><h2>${headings[i]}</h2>${row.map((id) => button(id, true)).join("")}${i === 0 ? `<p>↳ ${collect}</p>` : ""}</section>`).join("\n")}</div>
<footer><span>${t("Select a step to inspect its tasks, tools and files.", "选择节点查看任务、工具与文件。")}</span><nav>${docs.map(([path, title]) => `<a href="${root}docs/${path}.md">${title} ↗</a>`).join("")}</nav></footer></main>
<dialog id="detail-sheet" aria-labelledby="detail-title">
<header><button id="detail-back" hidden>← ${t("Back", "返回")}</button><h2 id="detail-title" tabindex="-1"></h2>
<button id="detail-close" aria-label="${t("Close", "关闭")}">×</button></header>
<div id="detail-body"></div>
</dialog>
<script type="application/json" id="detail-contract">${JSON.stringify({ ...data, root, mmd }).replaceAll("<", "\\u003c")}</script>
<script>${read("explorer.js")}</script>
</body>
</html>`;

  for (const [name, contents] of Object.entries({ "index.html": html, "overview.svg": svg, "overview.mmd": mmd })) {
    const target = file(dir + name);
    if (process.argv.includes("--check")) {
      if (readFileSync(target, "utf8").replaceAll("\r\n", "\n") !== contents + "\n") throw new Error(`Regenerate ${dir}${name}`);
    } else writeFileSync(target, contents + "\n");
  }
}
