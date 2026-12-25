// Recut the full-resolution film for a silent inline README loop.
import { execFileSync } from "node:child_process";
const clips = [
  // In, out, time on screen in seconds.
  [0, 1, 0.85],
  [4.48, 6, 1.1],
  [6.03, 7.48, 1.1],
  [9.15, 11.68, 1.2],
  [14.08, 15.98, 1.1],
  [18.05, 19.94, 0.85],
  [24.72, 26, 1],
];
const ids = clips.map((_, i) => "[s" + i + "]");
const edit = clips.map(
  ([a, b, d], i) => `[0:v]trim=start=${a}:end=${b},setpts=(PTS-STARTPTS)*${d / (b - a)}${ids[i]}`,
);
edit.push(ids.join("") + `concat=n=${clips.length}:v=1:a=0,fps=18,scale=864:486:flags=lanczos`);
for (const suffix of ["", "-zh-CN"])
  execFileSync(process.env.FFMPEG || "ffmpeg", [
    "-v",
    "error",
    "-y",
    "-threads",
    "2",
    "-filter_complex_threads",
    "1",
    "-i",
    `assets/film/postrove${suffix}.mp4`,
    "-filter_complex",
    edit.join(";"),
    "-an",
    "-c:v",
    "libwebp_anim",
    "-q:v",
    "73",
    "-compression_level",
    "5",
    "-loop",
    "0",
    `assets/film/teaser${suffix}.webp`,
  ]);
