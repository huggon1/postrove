import { once } from "node:events";
import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { chromium } from "playwright-core";
import sharp from "sharp";
import { copy } from "../../website/content.js";
import { socialImage, socialSize } from "../../website/metadata.js";
import { buildHomepage } from "./build.mjs";
import { previewServer } from "./serve.mjs";

const { values } = parseArgs({ options: { social: { type: "boolean" } } });
const server = await previewServer(await buildHomepage());
server.listen(0, "127.0.0.1");
await once(server, "listening");
let browser;
try {
  browser = await chromium.launch({ args: ["--use-mock-keychain", "--password-store=basic"] });
  const page = await browser.newPage({ reducedMotion: "reduce" });
  const exports = new Map();
  async function render(lang, id, name, social = false) {
    const params = new URLSearchParams({ print: social ? "social" : "", id, lang });
    await page.goto(`http://127.0.0.1:${server.address().port}/cards.html?${params}`);
    const fits = await page.evaluate(async (social) => {
      await Promise.all([...document.images].map((image) => image.decode()));
      const rect = (selector) => document.querySelector(selector).getBoundingClientRect();
      if (social) {
        const art = rect(".social .folio");
        const header = rect(".social header");
        return header.right <= art.left && header.top >= 0 && header.bottom <= innerHeight &&
          art.top >= 0 && art.bottom <= innerHeight && art.right <= innerWidth;
      }
      const art = rect(".illustration > *");
      const footer = rect("footer");
      return art.top >= rect(".poster > p").bottom && art.bottom <= footer.top && footer.bottom <= innerHeight;
    }, social);
    if (!fits) throw new Error(`Poster content overlaps: ${name}`);
    const image = sharp(await page.screenshot());
    exports.set(name, await image.png(social ? {} : { palette: true, quality: 97, effort: 9, dither: 0.5 }).toBuffer());
  }
  await page.setViewportSize(socialSize);
  for (const lang of Object.keys(copy))
    await render(lang, "cover", socialImage(lang), true);
  if (!values.social) {
    await page.setViewportSize({ width: 1080, height: 1440 });
    for (const [lang, { scenes }] of Object.entries(copy))
      for (const [i, { id }] of scenes.entries())
        await render(lang, id, `exports/${lang}/${String(i + 1).padStart(2, "0")}-${id}.png`);
  }
  for (const [name, png] of exports)
    await writeFile(new URL(`../../website/${name}`, import.meta.url), png);
  await buildHomepage();
  console.log(`Updated ${exports.size} images and rebuilt the press kits.`);
} finally {
  await browser?.close();
  server.close();
}
