// Recut the full-resolution film for a silent inline README loop.
import { execFileSync } from "node:child_process";
const clips = [
  // In, out, time on screen in seconds.
  [0, 1.7, 1.15],
  [1.7, 2.7, 0.75],
  [4.04, 5.67, 1.25],
  [11.5, 12.77, 1.04],
  [12.77, 15.08, 0.91],
  [15.08, 17.68, 1.23],
  [17.68, 18.8, 0.64],
];
const ids = clips.map((_, i) => "[s" + i + "]");
const edit = clips.map(
  ([a, b, d], i) => `[0:v]trim=start=${a}:end=${b},setpts=(PTS-STARTPTS)*${d / (b - a)}${ids[i]}`,
);
edit.push(ids.join("") + `concat=n=${clips.length}:v=1:a=0,fps=18,scale=864:486:flags=lanczos`);
execFileSync(process.env.FFMPEG || "ffmpeg", [
  "-v",
  "error",
  "-y",
  "-threads",
  "2",
  "-filter_complex_threads",
  "1",
  "-i",
  "assets/film/postrove.mp4",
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
  "assets/film/teaser.webp",
]);
