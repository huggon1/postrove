// A fixed clock and a single WebGL canvas keep the 3D action in sync with the score.
import { createServer } from "node:http";
import { createReadStream, mkdirSync, writeFileSync, renameSync } from "node:fs";
import { once } from "node:events";
import { join } from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { chromium } from "playwright-core";

const tmp = "tmp/film",
  out = "assets/film",
  src = "scripts/film";
const root = process.env.FILM_INPUT || ".";
const assets = join(root, "assets");
const tree = tmp + "/node_modules/three";
const frames = process.argv.slice(2).map(Number);
const draft = !!process.env.DRAFT;
const fps = draft ? 30 : 60;
const ffmpeg = process.env.FFMPEG || "ffmpeg";
const routes = new Map([
  ["/three.module.js", tree + "/build/three.module.js"],
  ["/three.core.js", tree + "/build/three.core.js"],
  ["/box.js", tree + "/examples/jsm/geometries/RoundedBoxGeometry.js"],
  ["/film.js", src + "/film.js"],
  ["/reading-original.png", join(root, "tmp/screens/reading-original-en.png")],
  ...["topics", "topic", "compare", "reading"].map((k) => [
    "/" + k + ".png",
    join(assets, "screenshots", k + "-en.png"),
  ]),
]);
mkdirSync(out, { recursive: true });
const server = createServer((req, res) => {
  if (req.url === "/")
    return res.end(
      '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><script type="importmap">{"imports":{"three":"/three.module.js"}}</script>',
    );
  const path = routes.get(req.url);
  if (!path) return res.writeHead(404).end();
  res.setHeader("Content-Type", path.endsWith(".png") ? "image/png" : "text/javascript");
  createReadStream(path)
    .on("error", () => res.writeHead(404).end())
    .pipe(res);
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
let browser, encoder;
try {
  browser = await chromium.launch({
    channel: "chromium",
    args: ["--enable-gpu", "--use-angle=metal", "--use-mock-keychain", "--password-store=basic"],
  });
  const page = await browser.newPage();
  page.on("console", (message) => console.log(message.text()));
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.evaluate(
    async (width) => {
      window.render = await (await import("/film.js")).setup(width);
    },
    draft ? 960 : 1920,
  );

  const frame = async (time, quality) =>
    Buffer.from(await page.evaluate(([t, q]) => window.render(t, q), [time, quality]), "base64");
  if (frames.length) {
    for (const t of frames) writeFileSync(join(tmp, t + ".jpg"), await frame(t));
  } else {
    const video = draft ? tmp + "/draft.mp4" : tmp + "/postrove.mp4";
    encoder = spawn(
      ffmpeg,
      [
        "-v",
        "warning",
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
        "scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p",
        "-c:v",
        "libx264",
        "-preset",
        draft ? "veryfast" : "slow",
        "-crf",
        draft ? "22" : "21.5",
        "-x264-params",
        "colorprim=bt709:transfer=bt709:colormatrix=bt709",
        "-threads",
        "2",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-movflags",
        "+faststart",
        video,
      ],
      { stdio: ["pipe", "ignore", "inherit"] },
    );
    const result = once(encoder, "close");
    for (let i = 0; i < fps * 32; ++i) {
      if (i % fps === 0) console.log(i / fps + " s", new Date().toISOString());
      if (!encoder.stdin.write(await frame(i / fps))) await once(encoder.stdin, "drain");
    }
    encoder.stdin.end();
    if ((await result)[0]) throw new Error("Could not encode film");
    if (!draft) {
      execFileSync(ffmpeg, ["-v", "error", "-xerror", "-threads", "2", "-i", video, "-f", "null", "-"]);
      writeFileSync(out + "/poster.jpg", await frame(0, 0.9));
      renameSync(video, out + "/postrove.mp4");
    }
  }
} finally {
  encoder?.kill();
  await browser?.close();
  server.close();
}
