# Twenty milliseconds

A musician asks why a beat feels stiff. Four replies lead to an article, then back to the drum machine. At 120 BPM each pair of sixteenth notes lasts 250 ms. Moving the second attack from 125 to 145 ms gives 58% swing. The second hi-hat is also quieter. Listen from 16 seconds for the comparison and the quarter-second break before the band comes in.

[English film](../../assets/film/postrove.mp4) · [中文版](../../assets/film/postrove-zh-CN.mp4) · [English captions](../../assets/film/captions-en.vtt) · [中文字幕](../../assets/film/captions-zh-CN.vtt)

## Rebuild the two editions

Use Apple silicon, macOS system fonts, Node.js 24+, Python 3.11 and uv. Start at the repository root. Each capture launches the current Electron build with temporary local data and fictional replies. The [drum machine](instrument.js), [moving grooves](pressing.js) and [score](score.py) are original artwork for the film. Postrove handles research and reading. The musician changes the rhythm on the separate instrument.

```sh
npm ci
npm run build
node node_modules/playwright-core/cli.js install chromium
npm install --prefix tmp/film --no-save three@0.182.0
uv venv tmp/film/venv --python 3.11
uv pip install --python tmp/film/venv/bin/python numpy==2.4.6 scipy==1.17.1 imageio-ffmpeg==0.8.2
export FFMPEG="$(tmp/film/venv/bin/python -c 'import imageio_ffmpeg as f; print(f.get_ffmpeg_exe())')"
node scripts/film/render.mjs cover
node --import tsx scripts/film/capture.mjs
tmp/film/venv/bin/python scripts/film/score.py
node scripts/film/render.mjs
node scripts/film/teaser.mjs
```

The [capture script](capture.mjs) records six states per language and the locations of the actual controls and text. After changing the desktop layout, rebuild the app, recapture both editions and check that the cursor lands on Send, Compare, Collect and the translation switch. The [edit](film.js) uses a fixed 60 fps clock. Sample stills or make a 540p draft in `tmp/film/` before rendering both 1080p masters.

```sh
node scripts/film/render.mjs 5.875 8.5 10.7 11.5 14 15.6 19.75 24.8 30.5
DRAFT=1 EDITION=zh-CN node scripts/film/render.mjs
```

Review the captioned versions in the desktop app and the homepage player. Check both languages at narrow and wide widths. Keep the two WebVTT timelines aligned with the music, leave the controls visible and regenerate both silent README loops after a recut.
