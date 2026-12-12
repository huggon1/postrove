import { copy, escapeHTML as e } from "./content.js";
import { brand, folio, icon, manuscript, reading, topic } from "./art.js";
import { loadNearby } from "./images.js";

const query = new URLSearchParams(location.search);
const lang = query.get("lang") === "en" ? "en" : "zh-CN";
const c = copy[lang];
const en = lang === "en";
document.documentElement.lang = lang;
document.title = `Postrove · ${c.gallery}`;

function illustration(id) {
  switch (id) {
    case "cover": return folio();
    case "ask": return topic(c);
    case "translate": return reading(c);
    case "local": return manuscript(c);
    case "languages":
      return `<div class="prompts">
        ${Object.entries(copy).map(([language, data]) =>
          `<div class="paper" lang="${language}"><b>Grok · ${language === "en" ? "English" : "中文"}</b><p>${e(data.question)}</p></div>`).join("")}
      </div>`;
    case "sources":
      return `<div class="references">${[c.replies.youtube, c.replies.rednote].map(([member, platform, , title]) =>
        `<div class="paper"><span>${e(member)} · ${e(platform)}</span><h3>${e(title)}</h3><small>${icon("bookmark")}${en ? "Saved to Reading" : "已收进阅读库"}</small></div>`).join("")}</div>`;
    case "forward":
      return `<div class="forward"><div>${icon("source")} Telegram / ${en ? "Feishu" : "飞书"}</div>${folio()}</div>`;
    case "architecture":
      return `<div class="flow">
        <b>Postrove</b><span>Pi · API Key / OAuth / models.json</span>
        <div><span>Chrome<br>${en ? "Platform AI & pages" : "平台 AI 与网页"}</span>
          <span>${en ? "Content agents" : "内容处理 Agent"}<br>${en ? "Translation & summary" : "翻译与摘要"}</span></div>
        <b>${en ? "Local files" : "本地文件"} · Markdown</b>
      </div>`;
  }
}

const index = (i) => String(i + 1).padStart(2, "0");
const selected = c.scenes.find((s) => s.id === query.get("id"));
const root = document.querySelector("#cards");
if (selected) document.title = selected.title.replace("\n", " ") + " · Postrove";
if (selected && query.has("print")) {
  const s = selected;
  const title = s.id === "cover" ? `${e(c.hero[0])}<br><em>${e(c.hero[1])}</em>` : e(s.title).replace("\n", "<br>");
  const i = c.scenes.indexOf(s);
  document.body.className = "single-poster";
  root.innerHTML = s.id === "cover" && query.get("print") === "social"
    ? `<article class="social"><header>${brand}<h1>${title}</h1></header>${folio()}</article>`
    : `<article class="poster poster-${s.id} ${i % 2 ? "mist" : ""}" id="poster-${s.id}">
    <header>${brand}<span class="label">${icon("bookmark")}${e(s.label)}</span></header>
    <h1>${title}</h1>
    <p>${e(s.description)}</p>
    <div class="illustration">${illustration(s.id)}</div>
    <footer>github.com/huggon1/postrove<span>${index(i)} / ${index(c.scenes.length - 1)}</span></footer>
  </article>`;
} else {
  const src = (s) => `./exports/${lang}/${index(c.scenes.indexOf(s))}-${s.id}.png`;
  const other = en ? "zh-CN" : "en";
  const toggle = new URL(location.href);
  toggle.searchParams.set("lang", other);
  const header = `<header class="site-header section-width">
    <a href="${en ? "./" : "./zh-CN/"}">${brand}</a>
    <a href="${e(toggle.href)}" lang="${other}">${en ? "中文" : "English"}</a>
  </header>`;
  const download = (scene) =>
    `<a href="${src(scene)}" download aria-label="${e(scene.title)} PNG">PNG ${icon("download")}</a>`;
  root.innerHTML = header + (selected ? `
    <main class="section-width poster-view">
      <nav><a href="?lang=${lang}#${selected.id}">← ${e(c.gallery)}</a>${download(selected)}</nav>
      <h1><a href="${src(selected)}"><img src="${src(selected)}" width="1080" height="1440" alt="${e(selected.title)}"></a></h1>
    </main>` : `
    <main class="section-width">
      <div class="gallery-head"><h1>${e(c.gallery)}</h1>
        <a class="button" href="./exports/postrove-cards-${lang}.zip" download>${icon("download")}${en ? "Download all" : "下载整组图片"}</a>
      </div>
      <div class="gallery-grid">${c.scenes.map((scene) => `
        <section id="${scene.id}">
          <a href="?id=${scene.id}&amp;lang=${lang}"><img data-src="${src(scene)}" width="1080" height="1440" alt="${e(scene.title)}"></a>
          <h2>${e(scene.label)}${download(scene)}</h2>
        </section>`).join("")}
      </div>
    </main>`);
  loadNearby(root.querySelectorAll("img[data-src]"));
}
