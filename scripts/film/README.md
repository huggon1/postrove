# Postrove in 32 seconds

A question key opens a research session. Four printed cards represent four platform AIs. The camera follows the actual Compare, Collect and Reading version controls, then enters the pixel-game tutorial. The final jumps illustrate the reader's project. All demo records are fictional.

[Film](../../assets/film/postrove.mp4) · [Poster](../../assets/film/poster.jpg) · [Silent loop](../../assets/film/teaser.webp) · [English captions](../../assets/film/captions-en.vtt) · [Chinese captions](../../assets/film/captions-zh-CN.vtt)

## Render from the repository root

Use an Apple silicon Mac with Node.js 24+, Python 3.11 and uv. The artwork uses system fonts, Chromium's Metal renderer and Three.js. All authoring dependencies stay in the ignored temporary directory or the existing application installation.

```sh
npm ci
npm run screenshots:readme
node node_modules/playwright-core/cli.js install chromium
npm install --prefix tmp/film --no-save three@0.182.0
uv venv tmp/film/venv --python 3.11
uv pip install --python tmp/film/venv/bin/python numpy==2.4.6 scipy==1.17.1 imageio-ffmpeg==0.8.2
export FFMPEG="$(tmp/film/venv/bin/python -c 'import imageio_ffmpeg as f; print(f.get_ffmpeg_exe())')"
tmp/film/venv/bin/python scripts/film/score.py
node scripts/film/render.mjs
node scripts/film/teaser.mjs
```

[The animated scenes](film.js) use a fixed clock. The [score](score.py) synthesizes the stereo instruments and sound effects from a fixed seed. [Rendering](render.mjs) streams frames to FFmpeg at 1080p60 and checks that both tracks decode. [The loop](teaser.mjs) recuts the movie into an animated WebP.

Run `DRAFT=1 node scripts/film/render.mjs` for a 540p30 draft in `tmp/film/`. Pass times in seconds to render individual frames, for example `node scripts/film/render.mjs 9.86 11.05 15.08 21.34 23.98 24`. Check the cursor tips against the captured controls and the character's position across the cut. Refresh the two caption tracks when the edit changes.
