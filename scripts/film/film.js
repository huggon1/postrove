// At 120 BPM every thirty frames is a quarter note. Cameras never travel through text.
import * as T from "three";
import { instrument } from "./instrument.js";
import { pressing } from "./pressing.js";
import {
  ink,
  red,
  paper,
  tau,
  mix,
  ease,
  out,
  ramp,
  sheet,
  box,
  type,
  disc,
  grid,
  record,
} from "./groove.js";

const W = 1920,
  H = 1080;
function stage(c, color) {
  box(c, 0, 0, W, H, color);
}
function clip(c, x, y, w, h, r = 0) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.clip();
}
function cursor(c, t, at, button, dx = 90, dy = 56) {
  const arrive = ease(t, at - 0.56, at - 0.06),
    hit = ramp(t, at, at + 0.31);
  const x = button.x + button.width * 0.62,
    y = button.y + button.height * 0.56;
  if (arrive === 0 || hit === 1) return;
  c.save();
  c.translate(x, y);
  if (hit > 0) {
    c.globalAlpha = (1 - hit) * 0.85;
    c.lineWidth = 2;
    c.beginPath();
    c.arc(0, 0, 7 + 31 * out(hit, 0, 1), 0, tau);
    c.strokeStyle = red;
    c.stroke();
    c.globalAlpha = 1;
  }
  c.translate((1 - arrive) * dx, (1 - arrive) * dy - 10 * Math.sin(Math.PI * arrive));
  c.globalAlpha = ramp(arrive, 0, 0.4) * (1 - ramp(hit, 0.42, 1));
  const s = 1.29 - 0.24 * Math.sin(hit * Math.PI);
  c.scale(s, s);
  c.shadowColor = "#0004";
  c.shadowBlur = 6;
  c.shadowOffsetY = 3;
  const shape = new Path2D("M0 0L2 24 8 18 13 28 18 25 12 16 21 15Z");
  c.strokeStyle = "white";
  c.lineJoin = "round";
  c.lineWidth = 2.5;
  c.stroke(shape);
  c.fillStyle = ink;
  c.shadowBlur = 0;
  c.shadowOffsetY = 0;
  c.fill(shape);
  c.restore();
}
function mark(c, rect, t, at, dark = false) {
  if (!rect || t < at) return;
  const { x, y, width: w, height: h } = rect;
  box(c, x - 2, y + h - 2, (w + 4) * out(t, at, at + 0.32), 2.2, dark ? "#ff7048" : red, 1);
}
function intro(c, t, en) {
  const flip = t >= 3,
    p = ramp(t, flip ? 3 : 2, flip ? 4 : 3);
  const fg = flip ? paper : ink,
    bg = flip ? ink : paper;
  stage(c, bg);
  const words = en ? (flip ? "Why so stiff?" : "Right on time.") : flip ? "怎么这么僵？" : "拍子很准。";
  const size = en ? 231 : 260;
  // A rigid lattice comes apart with the two record scratches.
  for (let i = 0; i < 16; i++) {
    const x = 120 * i,
      j = i % 2 ? 1 : -1;
    const displacement = flip ? Math.sin((i + 0.5) * 0.51 + p * 6) * 56 : 0;
    const h = flip ? 167 + displacement : 210;
    const bounce = (i % 2 === 0 ? 0.65 : 1) * Math.sin(Math.PI * ramp(p - i * 0.009, 0, 0.28)) * 48;

    const color = i % 4 === 0 || (flip && i % 2 === 0) ? red : fg;
    box(c, x + 1, -65, 118, h + bounce + 65, color);
    box(c, x + 1, H - h + j * displacement * 0.42 - bounce, 118, 400, color);
  }
  c.save();
  c.translate(960 + (en ? 0 : 65), H / 2 + size * 0.34 + 35 * (1 - out(p, 0, 0.27)));
  c.transform(1, 0, Math.sin(ramp(p, 0.46, 0.78) * Math.PI) * -0.11, 1, 0, 0);
  type(c, words, 0, 0, size, fg, en ? "heavy" : "cn", "center");
  c.restore();
}
function headline(c, v, text, en, color) {
  c.save();
  c.globalAlpha = v;
  type(c, text, 94, 231 + (1 - v) * 65, en ? 122 : 142, color, en ? "sans" : "cn");
  c.restore();
}
function split(c, t, en, imgs) {
  const u = t - 6;
  stage(c, ink);
  const motion = out(u, 0, 0.37);
  headline(c, motion, en ? "Four platforms." : "四个平台。", en, paper);
  const x = 316;
  for (let i = 0; i < 4; i++) {
    const end = 176 + i * 240,
      tone = [paper, "#ff6386", "#86a2ff", red][i];
    const draw = out(u, 0.01 + i * 0.04, 0.48 + i * 0.04);
    // Four sound waves leave one point. Each has its own propagation delay.
    c.save();
    clip(c, 0, 0, x + draw * 1040, H);
    c.strokeStyle = tone;
    for (let n = -10; n <= 10; n++) {
      c.globalAlpha = n ? 0.48 : 1;
      c.lineWidth = n ? 1.2 : 2.6;
      c.beginPath();
      for (let q = 0; q <= 360; q++) {
        const a = q / 360,
          env = Math.sin(a * Math.PI) ** 2;
        const p = a * 3.5 + u * (-1.18 + i * 0.09) + i * 0.22;
        const level = env * (59 + 16 * Math.cos(tau * (u * 2 - a)));
        const v = Math.sin(tau * p + n * 0.076) * level;
        const y = mix(540, end, ease(a, 0, 1)) + v + n * env * 2.7;
        c.lineTo(x + a * 1040, y);
      }
      c.stroke();
    }
    c.restore();
    const appear = out(u, 0.16 + i * 0.085, 0.49 + i * 0.085);
    if (!appear) continue;
    c.save();
    c.translate(1260 + 120 * (1 - appear), end);
    c.globalAlpha = appear;
    const rect = imgs.members[i];
    const w = rect.width * 4.5;
    clip(c, 0, -62, w, 124, 62);
    box(c, 0, -62, w, 124, "#fff");
    c.drawImage(imgs.composer, 2 * rect.x, 2 * rect.y, 2 * rect.width, 2 * rect.height, 0, -63, w, 126);
    c.restore();
  }
  const s = 282 * motion;
  disc(c, x, 540, s * 0.66, paper);
  c.drawImage(imgs.logo, x - s / 2, 540 - s / 2, s, s);
}
function desk(c, t, en, imgs, a) {
  stage(c, paper);
  const start = t < 6,
    topic = t < 8.5,
    compare = t < 11.5,
    light = t < 12,
    original = t < 14;
  const key = start
    ? "composer"
    : topic
      ? "topic"
      : compare
        ? "compare"
        : light
          ? "collect"
          : original
            ? "original"
            : "reading";
  c.save();
  // Framing is set by the actual desktop viewport, with separate editorial cuts on the beat.
  if (start) {
    const slide = out(t, 4, 4.3),
      lift = ease(t, 4.38, 4.77);
    if (lift > 0 && lift < 1) {
      c.save();
      c.globalAlpha = 1 - ease(lift, 0, 0.56);
      c.translate(960, 540);
      c.scale(1.39, 1.39);
      c.translate(-550, -355);
      clip(c, 0, 0, 1100, 710, 16);
      c.drawImage(imgs.composer, 0, 0, 1100, 710);
      box(c, 285, 378, 362, 37, "white");
      c.restore();
    }
    const scale = mix(1.39, 2.278, lift);
    c.translate(960, 540 + (1 - slide) * 100 + lift * 32);
    c.scale(scale, scale);
    c.translate(mix(-550, -662, lift), mix(-355, -432, lift));
    if (lift > 0) {
      c.save();
      c.globalAlpha = lift;
      c.shadowColor = "#16191e32";
      c.shadowBlur = 76;
      c.shadowOffsetY = 22;
      box(c, 268, 365, 784, 134, "#fff", 28);
      c.restore();
      clip(c, 268, 365, 784, 134, 28);
    }
  } else if (light) {
    const rise = out(t, 7.5, 7.85);
    const focus = ease(t, 8.78, 9.16);
    const scale = mix(1.42, 1.875, focus);
    c.translate(960, 540 + 120 * (1 - rise));
    c.scale(scale, scale);
    c.translate(-550, mix(-355, -413.5, focus));
  } else {
    stage(c, "#101112");
    const q = out(t, 12, 12.35);
    c.translate(960, 540 + (1 - q) * 180);
    c.scale(1.76, 1.76);
    c.translate(-550, -378);
  }
  box(c, -1, -1, 1102, 712, light ? "#fff" : ink, 17);
  c.save();
  c.shadowColor = "#03071230";
  c.shadowOffsetY = 22;
  c.shadowBlur = 65;
  box(c, 0, 0, 1100, 710, "white", 16);
  c.restore();
  clip(c, 0, 0, 1100, 710, 16);
  c.drawImage(imgs[key], 0, 0, 1100, 710);

  if (start) {
    const { x, y } = a["message-text"],
      end = a["message-end"].x;
    const f = Math.floor(ramp(t, 4.54, 5.36) * (en ? 30 : 13)) / (en ? 30 : 13);
    const pos = x + (end - x) * f;
    if (f < 1) {
      box(c, pos, y, end - pos + 7, 22, "#fff");
      box(c, pos, y + 2, 1.5, 19, ink);
    }
    cursor(c, t, 5.875, a.composer, -110, 47);
  } else if (topic) cursor(c, t, 8.5, a.topic, 121, 155);
  else if (light) {
    cursor(c, t, 8.5, a.topic);
    mark(c, a["compare-title-1"], t, 9.05);
    mark(c, a["compare-title-2"], t, 9.5);
    mark(c, a["compare-delay"], t, 10);
    mark(c, a["compare-swing"], t, 10.3);
    if (t < 11.71) cursor(c, t, 11.5, a.compare, 101, -57);
    else cursor(c, t, 12, a.collect, 0, 0);
  } else {
    cursor(c, t, 14, a["original-switch"], 145, 85);
    if (!original) {
      // Let the actual sleeve start spinning inside the article before the cut.
      const cover = a.reading;
      const scale = cover.width / 1680;
      c.save();
      clip(c, cover.x, cover.y, cover.width, cover.height, 10);
      c.translate(cover.x + 1306 * scale, cover.y + 311 * scale);
      c.rotate(-0.18 + ease(t, 15.36, 16.29) * 0.44);
      c.drawImage(imgs.lp, -468 * scale, -468 * scale, 936 * scale, 936 * scale);
      c.restore();
      mark(c, a["reading-delay"], t, 14.48, true);
      mark(c, a["reading-swing"], t, 14.65, true);
    }
  }
  c.restore();
  if (start) headline(c, out(t, 4.57, 4.89), en ? "One question." : "一个问题。", en, ink);
}

function offset(c, t, en, lp) {
  const u = t - 16;
  stage(c, paper);
  const move = out(u, 0.01, 0.63);
  c.save();
  c.translate(1570, 540);
  c.rotate(0.18 + u * 0.45 + 0.23 * move);
  const r = 590 + 38 * move;
  c.drawImage(lp, -r, -r, r * 2, r * 2);
  c.restore();
  c.save();
  c.translate(80, 0);
  type(c, en ? "Second hi-hat" : "第二下踩镲", 1, 196, 66, ink, en ? "sans" : "cn");
  box(c, 0, 231, 815, 3, ink);
  type(c, "+20", -16, 538, 340);
  type(c, "ms", 569, 538, 158);
  grid(c, 0, 733, 815, 115, 8, ease(u, 0.75, 1.25), (u * 8) % 8);
  c.restore();
}
function reprise(c, t, en, imgs) {
  stage(c, paper);
  const q = out(t, 26.5, 26.93);
  type(
    c,
    en ? "Hear it now?" : "听出来了吗？",
    en ? 960 : 990,
    215 + 65 * (1 - q),
    152,
    ink,
    en ? "heavy" : "cn",
    "center",
  );
  for (let i = 0; i < 2; i++) {
    const v = out(t, 26.5 + i * 0.15, 27.04 + i * 0.15);
    c.save();
    c.translate(960 + (i ? 382 : -382) * (2 - v), 627 + (1 - v) * 334 + 42 * i);
    c.rotate((i ? 0.061 : -0.061) * (1.6 - 0.6 * v));
    c.shadowColor = "#0306094d";
    c.shadowBlur = 60;
    c.shadowOffsetY = 19;
    box(c, -499, -320, 998, 640, ink, 18);
    c.shadowColor = "transparent";
    clip(c, -499, -320, 998, 640, 18);
    if (i) c.drawImage(imgs.reading, -618, -391, 1236, 798);
    else c.drawImage(imgs.compare, -521, -337, 1042, 674);
    c.restore();
  }
}
function outro(c, t, en, imgs) {
  const u = t - 28;
  stage(c, paper);
  const turn = ease(u, 0.37, 0.9);
  if (u < 1.1) {
    for (let i = 0; i < 16; i++) {
      const v = out(u, i * 0.016, 0.46 + i * 0.016);
      const h = 280 + 350 * Math.sin(Math.PI * v);
      c.save();
      c.translate(mix(160 + 106.7 * i, 960, v), mix(670, 540, v));
      c.rotate(v * 0.5 - 0.6 * Math.sin(v * Math.PI));
      c.scale(1 - turn, 1 - turn);
      box(c, -52, -h / 2, 104, h, i % 2 ? red : ink, 15);
      c.restore();
    }
  }
  const show = out(u, 0.72, 1.13),
    shift = ease(u, 1.15, 1.71);
  if (!show) return;
  const x = 960 - shift * 456,
    s = show * (402 - shift * 158);
  c.save();
  clip(c, x + 142, 350, 998 * shift, 430);
  type(c, "Postrove", x + 142 + 80 * (1 - shift), 574, 239, ink, "sans");
  c.restore();
  c.drawImage(imgs.logo, x - s / 2, 500 - s / 2, s, s);
  const fade = out(u, 1.75, 2.24);
  c.globalAlpha = fade;
  type(
    c,
    en ? "Ask once. Read the sources." : "一次提问，读到原文。",
    960,
    724 + 32 * (1 - fade),
    en ? 63 : 60,
    ink,
    en ? "sans" : "cn",
    "center",
    -0.024,
  );
}
async function image(src) {
  const i = new Image();
  i.src = src;
  await i.decode();
  return i;
}
export async function setup(width) {
  const canvas = sheet(width, (width * 9) / 16),
    c = canvas.getContext("2d", { alpha: false });
  c.scale(width / W, width / W);
  const blur = sheet(canvas.width, canvas.height),
    acc = blur.getContext("2d");
  const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(canvas.width, canvas.height);
  const device = instrument(renderer);
  const sculpture = pressing(renderer);
  const imgs = { logo: await image("/mark.svg"), lp: record() };
  let en, anchors;
  return {
    async load(lang) {
      en = lang === "en";
      const request = await fetch("/anchors-" + lang + ".json");
      anchors = await request.json();
      imgs.members = anchors.members;
      await Promise.all(
        ["composer", "topic", "compare", "collect", "original", "reading"].map(
          async (k) => (imgs[k] = await image("/" + k + "-" + lang + ".png")),
        ),
      );
    },
    expose(t) {
      c.save();
      if (t < 2 || (t >= 18 && t < 26.5)) {
        if (t >= 22 && t < 26) sculpture(t);
        else device(t);
        c.drawImage(renderer.domElement, 0, 0, W, H);
      } else if (t < 4) intro(c, t, en);
      else if (t >= 6 && t < 7.5) split(c, t, en, imgs);
      else if (t < 16) desk(c, t, en, imgs, anchors);
      else if (t < 18) offset(c, t, en, imgs.lp);
      else if (t < 28) reprise(c, t, en, imgs);
      else outro(c, t, en, imgs);
      c.restore();
    },
    draw(t, quality = 0.976) {
      // Sample a short shutter only during quick movement; never smear across a cut.
      const moving =
        width === 1920 &&
        ((t > 4.4 && t < 4.77) ||
          (t > 8.8 && t < 9.15) ||
          (t > 22 && t < 26 && t !== 24) ||
          (t > 26.5 && t < 27.12) ||
          (t > 28 && t < 28.95));
      if (!moving) {
        this.expose(t);
        return canvas.toDataURL("image/jpeg", quality).split(",")[1];
      }
      for (let i = 0; i < 3; i++) {
        this.expose(t + (i - 1) / 246);
        acc.globalAlpha = 1 / (i + 1);
        acc.drawImage(canvas, 0, 0);
      }
      return blur.toDataURL("image/jpeg", quality).split(",")[1];
    },
  };
}
