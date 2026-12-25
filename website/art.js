import { copy, escapeHTML as e } from "./content.js";

const paths = {
  download: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  arrow: "M5 19 19 5M6 5h13v13",
  play: "M6 3v18l15-9z",
  close: "M5 5l14 14M19 5 5 19",
  globe: "M2 12h20m-10-10a10 10 0 1 0 0 20 10 10 0 1 0 0-20m0 0a15 15 0 0 0 0 20 15 15 0 0 0 0-20",
  source: "M9 15l6-6m-4-2 3-3a4.25 4.25 0 0 1 6 6l-3 3m-4 4-3 3a4.25 4.25 0 0 1-6-6l3-3",
  bookmark: "M5 3h14v19l-7-5-7 5z",
  zoom: "M15 15l6 6M8 11h6m-3-3v6m0-11a8 8 0 1 0 0 16 8 8 0 1 0 0-16",
};
export function icon(id) {
  const fill = ["play", "bookmark"].includes(id) ? "currentColor" : "none";
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[id]}"/></svg>`;
}

export const brand = '<span class="brand"><img src="./assets/postrove-mark.svg" alt="" width="35" height="35">Postrove</span>';

// Registered layers share a camera, so the printed slips can move independently.
export function folio(interactive = false) {
  const layers = ["folder", "rednote", "reddit", "x", "youtube", "cover"]
    .map((part) => `<img class="${part}" src="./media/${part}.webp" width="1336" height="1215" alt="">`)
    .join("");
  const cover = `<img class="still" src="./assets/folio.webp" width="840" height="840" fetchpriority="high" alt="">`;
  return `<div class="folio" aria-hidden="true">${interactive ? cover + `<template>${layers}</template>` : layers}</div>`;
}

export function topic(c) {
  const rows = Object.entries(c.replies).map(([key, [member, platform, answer, source]], i) => `
    <details class="${key}" name="members" ${i === 0 ? "open" : ""}>
      <summary><b>${e(member)}</b><span>${e(platform)}</span></summary>
      <div><p>${e(answer)}</p><small>${icon("source")}${e(source)}</small></div>
    </details>`);
  return `<article id="example-topic" class="topic paper">
    <span class="label">${e(c.sample)}</span><h3>${e(c.question)}</h3>
    ${rows.join("")}
  </article>`;
}

export function reading(c) {
  const langs = c === copy.en ? ["en", "zh-CN"] : ["zh-CN", "en"];
  const source = copy[langs[1]];
  const labels = [c.translated, c.original].map((label, i) => `
    <label><input type="radio" name="version" value="${i ? "original" : "translated"}" ${i ? "" : "checked"}><span>${e(label)}</span></label>`);
  return `<article id="example-reader" class="reader paper">
    <header><span class="label">${e(c.example)}</span>
      <div class="versions" role="group" aria-label="${e(c.tabRead)}">${labels.join("")}</div>
    </header>
    <img src="./media/first-jump.png" width="896" height="512" loading="lazy" decoding="async" alt="">
    <div class="translation">
      <h3>${e(c.replies.youtube[3])}</h3>
      <p class="summary"><strong>${e(c.summary)}</strong> ${e(c.recap)}</p>
      <p>${e(c.article)}</p>
    </div>
    <div class="original" lang="${langs[1]}">
      <h3>${e(source.replies.youtube[3])}</h3><p>${e(source.article)}</p>
    </div>
  </article>`;
}

export function manuscript(c) {
  return `<figure class="manuscript">
    <figcaption>result.md</figcaption>
    <div><b># ${e(c.replies.youtube[3])}</b>
      <p>## ${e(c.summary)}</p>
      <p>${e(c.recap)}</p>
      <p>![${e(c.tabRead)}](<span>first-jump.png</span>)</p>
      <img src="./media/first-jump.png" width="896" height="512" loading="lazy" decoding="async" alt="">
    </div>
    <small>${e(c.example)} · Markdown</small>
  </figure>`;
}
