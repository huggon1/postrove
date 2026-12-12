import { copy, repo, escapeHTML as e } from "./content.js";
import { brand, icon, folio, topic, reading, manuscript } from "./art.js";
import { renderDemo, renderDetails } from "./details.js";
import { editionPath } from "./routes.js";

function feature(c, id, primary = false) {
  const s = c.scenes.find((scene) => scene.id === id);
  const title = e(s.title).replace("\n", "<br>");
  return `<div id="${id}" class="${primary ? "lead" : "aside"}">
    ${primary ? `<span class="label">${e(s.label)}</span><h2>${title}</h2>` : `<h3>${title}</h3>`}
    <p>${e(s.description)}</p>
  </div>`;
}

function tour(c, language) {
  const scenes = { topics: c.tabAsk, topic: c.tabReply, compare: c.tabCompare, reading: c.tabRead };
  const src = (id) => `./assets/screenshots/${id}-${language}.png`;
  return `<section id="tour" class="section-width chapter" aria-labelledby="tour-title">
    <div class="tour-head">
      <h2 id="tour-title">${e(c.viewApp)}</h2>
      <div class="tabs" role="group" aria-label="${e(c.viewApp)}">
        ${Object.entries(scenes).map(([id, label]) =>
          `<a id="tour-${id}" data-scene="${id}" href="${src(id)}" aria-current="${id === "compare"}">${e(label)}</a>`).join("")}
      </div>
    </div>
    <a class="screen" href="${src("compare")}" target="_blank" rel="noopener" aria-labelledby="tour-compare tour-zoom">
      <span id="tour-zoom" hidden>${language === "en" ? "Open full-size screenshot in a new tab" : "在新标签页查看完整截图"}</span>
      <noscript><img src="${src("compare")}" width="2200" height="1520" loading="lazy" alt="${e(c.tabCompare)}"></noscript>${icon("zoom")}
    </a>
    <p class="caption">${e(c.appCaption)} <a href="${repo}/releases/tag/v0.2.5">${language === "en" ? "Release notes" : "版本说明"}${icon("arrow")}</a></p>
  </section>`;
}

function movie(c, language, file) {
  return `<dialog id="film" aria-label="${e(c.watch)}">
    <form method="dialog"><button aria-label="${e(c.close)}" autofocus>${icon("close")}</button></form>
    <video id="intro-video" controls playsinline preload="none" data-poster="./assets/film/poster.jpg" aria-label="${e(c.watch)}">
      <source src="${file}" type="video/mp4">
      <track kind="captions" src="./assets/film/captions-en.vtt" srclang="en" label="English">
      <track kind="captions" src="./assets/film/captions-zh-CN.vtt" srclang="zh-CN" label="简体中文">
    </video>
    <a hidden class="video-fallback" href="${file}" download>${icon("download")}${language === "en" ? "Download film" : "下载短片"} · MP4</a>
  </dialog>`;
}

export function renderHomepage(language, { assetPrefix = "./" } = {}) {
  if (!Object.hasOwn(copy, language)) throw new Error(`Unknown homepage language: ${language}`);
  const c = copy[language];
  const en = language === "en";
  const guide = en ? "README.md#installation-and-use" : "README.zh-CN.md#安装与使用";
  const film = en ? "./assets/film/postrove.mp4" : "./assets/film/postrove-zh-CN.mp4";
  const download = `<a class="button" href="${repo}/releases/latest">${icon("download")}${e(c.download)}</a>`;
  const external = (url, label) => `<a class="out" href="${repo}${url}">${e(label)}${icon("arrow")}</a>`;
  const other = en ? "zh-CN" : "en";
  const html = `
    <a class="skip-link" href="#main">${en ? "Skip to content" : "跳至正文"}</a>
    <header class="site-header section-width">
      <a href="#">${brand}</a>
      <nav aria-label="${en ? "Main navigation" : "主导航"}">
        ${["ask", "tour", "getting-started"].map((id, i) => `<a href="#${id}">${e(c.nav[i])}</a>`).join("")}
      </nav>
      <div class="links">
        <a id="language-toggle" href="${en ? "./zh-CN/" : "../"}" lang="${other}" hreflang="${other}">${icon("globe")}${en ? "中文" : "English"}</a>
        ${external("", "GitHub")}
      </div>
    </header>
    <main id="main">
      <section class="hero section-width">
        <div class="hero-copy">
          <span class="label">${icon("bookmark")}${e(c.scenes[0].label)}</span>
          <h1>${e(c.hero[0])}<br><em>${e(c.hero[1])}</em></h1>
          <p>${e(c.intro)}</p>
          <div class="actions">
            ${download}
            <a id="play-video" href="${film}"><span>${icon("play")}</span>${e(c.watch)}<small>0:32</small></a>
          </div>
          <small class="availability">${e(c.availability)}</small>
          ${renderDemo(language)}
        </div>
        ${folio(true)}
      </section>
      <section class="chapter section-width split">
        <div>${feature(c,"ask",true)}${feature(c,"languages")}</div>
        ${topic(c)}
      </section>
      <section class="library">
        <div class="section-width chapter split">
          <div>${feature(c,"sources",true)}${feature(c,"translate")}${feature(c,"forward")}</div>
          ${reading(c)}
        </div>
      </section>
      ${tour(c, language)}
      <section class="section-width chapter split">
        <div>${feature(c,"local",true)}${feature(c,"architecture")}
          <a class="out" href="./${editionPath(language, "architecture/")}">${e(c.architectureLink)}${icon("arrow")}</a>
        </div>
        ${manuscript(c)}
      </section>
      ${renderDetails(language)}
      <section class="download" id="download">
        <div class="section-width"><h2>${e(c.ctaTitle)}</h2>
          <div>${download}<small class="availability">${e(c.availability)}</small></div>
        </div>
      </section>
    </main>
    <footer class="section-width">
      <a href="#">${brand}</a>
      ${external("/blob/main/" + guide, c.gettingStarted)}
      <a href="./cards.html?lang=${language}">${e(c.gallery)}</a>
      ${external("/issues",c.feedback)}
      ${external("","GitHub")}
    </footer>
    ${movie(c, language, film)}`;
  return html.replaceAll('src="./', `src="${assetPrefix}`)
    .replaceAll('href="./', `href="${assetPrefix}`)
    .replaceAll('poster="./', `poster="${assetPrefix}`);
}
