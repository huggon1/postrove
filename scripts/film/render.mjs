// One offline clock drives both editions. Serve only the specific art and fixture files.
import { createServer } from "node:http";
import { createReadStream, mkdirSync, writeFileSync, renameSync } from "node:fs";
import { once } from "node:events";
import { spawn, execFileSync } from "node:child_process";
import { chromium } from "playwright-core";

const tmp = "tmp/film",
  out = "assets/film",
  tree = tmp + "/node_modules/three";
const { DRAFT, FFMPEG = "ffmpeg", EDITION } = process.env;
const frames = process.argv.slice(2);
const locales = EDITION ? [EDITION] : ["zh-CN", "en"];
const fps = DRAFT ? 30 : 60;
const width = DRAFT ? 960 : 1920;
const routes = new Map([
  ["/three.module.js", tree + "/build/three.module.js"],
  ["/three.core.js", tree + "/build/three.core.js"],
  ["/box.js", tree + "/examples/jsm/geometries/RoundedBoxGeometry.js"],
  ["/mark.svg", "assets/postrove-mark.svg"],
  ...["film.js", "groove.js", "instrument.js", "pressing.js"].map((k) => ["/" + k, "scripts/film/" + k]),
]);
for (const lang of locales) {
  if (!["zh-CN", "en"].includes(lang)) throw new Error("Unknown edition");
  for (const key of ["composer", "topic", "compare", "collect", "original", "reading", "anchors"]) {
    const path = "/" + key + "-" + lang + (key === "anchors" ? ".json" : ".png");
    routes.set(path, tmp + "/shots" + path);
  }
}
mkdirSync(tmp, { recursive: true });
const server = createServer((req, res) => {
  if (req.url === "/")
    return res.end(
      '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><script type="importmap">{"imports":{"three":"/three.module.js"}}</script>',
    );
  const path = routes.get(req.url);
  if (!path) return res.writeHead(404).end();
  res.setHeader(
    "Content-Type",
    { js: "text/javascript", svg: "image/svg+xml", json: "application/json", png: "image/png" }[
      path.split(".").pop()
    ],
  );
  createReadStream(path)
    .on("error", () => res.writeHead(404).end())
    .pipe(res);
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
let browser;
try {
  browser = await chromium.launch({
    channel: "chromium",
    args: ["--enable-gpu", "--use-angle=metal", "--use-mock-keychain", "--password-store=basic"],
  });
  const page = await browser.newPage();
  page.on("pageerror", console.error);
  await page.goto("http://127.0.0.1:" + server.address().port);
  const cover = await page.evaluate(
    async () => (await import("/groove.js")).cover().toDataURL().split(",")[1],
  );
  writeFileSync(tmp + "/cover.png", Buffer.from(cover, "base64"));
  if (frames[0] !== "cover") {
    await page.evaluate(async (w) => {
      window.film = await (await import("/film.js")).setup(w);
    }, width);
    for (const lang of locales) {
      await page.evaluate((lang) => window.film.load(lang), lang);
      const frame = async (t) => Buffer.from(await page.evaluate((t) => window.film.draw(t), t), "base64");
      if (!DRAFT && lang === locales[0] && (!frames.length || frames[0] === "poster")) {
        const data = await page.evaluate(() => window.film.draw(0.32, 0.88));
        writeFileSync(out + "/poster.jpg", Buffer.from(data, "base64"));
      }
      if (frames[0] === "poster") break;
      if (frames.length) {
        for (const time of frames.map(Number)) {
          if (!(time >= 0 && time < 32)) throw new Error("Provide a time in [0,32)");
          writeFileSync(tmp + "/" + lang + "-" + time + ".jpg", await frame(time));
        }
        continue;
      }
      const filename = lang === "en" ? "postrove.mp4" : "postrove-zh-CN.mp4";
      const movie = tmp + "/" + (DRAFT ? "draft-" : "") + filename;
      const encoder = spawn(
        FFMPEG,
        [
          "-v",
          "error",
          "-y",
          "-threads",
          "1",
          "-filter_threads",
          "1",
          "-f",
          "image2pipe",
          "-framerate",
          String(fps),
          "-c:v",
          "mjpeg",
          "-i",
          "-",
          "-i",
          tmp + "/score.wav",
          "-vf",
          "scale=in_range=full:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709,format=yuv420p",
          "-c:v",
          "libx264",
          "-preset",
          DRAFT ? "veryfast" : "slow",
          "-crf",
          DRAFT ? "20" : "21",
          "-x264-params",
          "colorprim=bt709:transfer=bt709:colormatrix=bt709",
          "-threads",
          "4",
          "-c:a",
          "aac",
          "-b:a",
          "256k",
          "-movflags",
          "+faststart",
          movie,
        ],
        { stdio: ["pipe", "ignore", "inherit"] },
      );
      try {
        const result = once(encoder, "close");
        for (let i = 0; i < fps * 32; i++) {
          if (i % fps === 0) console.log(lang, i / fps, new Date().toISOString());
          if (!encoder.stdin.write(await frame(i / fps))) await once(encoder.stdin, "drain");
        }
        encoder.stdin.end();
        if ((await result)[0]) throw new Error("Could not encode film");
        execFileSync(FFMPEG, ["-v", "error", "-xerror", "-threads", "2", "-i", movie, "-f", "null", "-"]);
        if (!DRAFT) {
          renameSync(movie, out + "/" + filename);
        }
      } finally {
        encoder.kill();
      }
    }
  }
} finally {
  await browser?.close();
  server.close();
}
