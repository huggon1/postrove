import { once } from "node:events";
import { writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import sharp from "sharp";
import { copy } from "../../website/content.js";
import { buildHomepage } from "./build.mjs";
import { previewServer } from "./serve.mjs";

const server = await previewServer(await buildHomepage());
server.listen(0, "127.0.0.1");
await once(server, "listening");
let browser;
try {
  browser = await chromium.launch({ args: ["--use-mock-keychain", "--password-store=basic"] });
  const page = await browser.newPage({ viewport: { width: 1080, height: 1440 }, reducedMotion: "reduce" });
  const exports = new Map();
  for (const [lang, { scenes }] of Object.entries(copy)) {
    for (const [i, { id }] of scenes.entries()) {
      const name = `${lang}/${String(i + 1).padStart(2, "0")}-${id}.png`;
      await page.goto(`http://127.0.0.1:${server.address().port}/cards.html?print&id=${id}&lang=${lang}`);
      const fits = await page.evaluate(async () => {
        await Promise.all([...document.images].map((image) => image.decode()));
        const rect = (selector) => document.querySelector(selector).getBoundingClientRect();
        const art = rect(".illustration > *");
        const footer = rect("footer");
        return art.top >= rect(".poster > p").bottom && art.bottom <= footer.top && footer.bottom <= innerHeight;
      });
      if (!fits) throw new Error(`Poster content overlaps: ${name}`);
      const png = await sharp(await page.screenshot()).png({ palette: true, quality: 97, effort: 9, dither: 0.5 }).toBuffer();
      exports.set(name, png);
    }
  }
  for (const [name, png] of exports)
    await writeFile(new URL(`../../website/exports/${name}`, import.meta.url), png);
  await buildHomepage();
  console.log(`Updated ${exports.size} posters and rebuilt the press kits.`);
} finally {
  await browser?.close();
  server.close();
}
