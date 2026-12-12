// Artwork for the fictional record. Draw the same sleeve in print and in motion.
export const ink = "#101113",
  red = "#ff5025",
  paper = "#f3f4f4";
export const tau = 2 * Math.PI;
export const mix = (a, b, t) => a + (b - a) * t;
export const ramp = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
export function ease(t, a, b) {
  const u = ramp(t, a, b);
  return u * u * u * (10 + u * (6 * u - 15));
}
export const out = (t, a, b) => 1 - (1 - ramp(t, a, b)) ** 4;
export function sheet(w, h, draw) {
  const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
  draw?.(canvas.getContext("2d"));
  return canvas;
}
export function box(c, x, y, w, h, color, r = 0) {
  c.fillStyle = color;
  if (!r) return c.fillRect(x, y, w, h);
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}
export function disc(c, x, y, r, color) {
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  c.fillStyle = color;
  c.fill();
}
export function type(c, text, x, y, size, color = ink, style = "sans", align = "left", track) {
  const face = {
    sans: '700 @ "Helvetica Neue","PingFang SC"',
    mono: "600 @ Menlo",
    cn: '600 @ "PingFang SC"',
    heavy: '900 @ "Helvetica Neue"',
  }[style];
  c.font = face.replace("@", size + "px");
  c.letterSpacing = (track ?? (style === "mono" ? 0 : style === "cn" ? -0.038 : -0.064)) * size + "px";
  c.fillStyle = color;
  c.textAlign = align;
  c.fillText(text, x, y);
  return c.measureText(text).width;
}
export function record() {
  return sheet(1600, 1600, (c) => {
    c.translate(800, 800);
    const flare = c.createConicGradient(0.12, 0, 0);
    for (const k of [0, 0.5]) {
      for (const [x, color] of [
        [0, "#101114"],
        [0.09, "#1d1e21"],
        [0.118, "#292b2d"],
        [0.154, "#54565a"],
        [0.225, "#16171a"],
        [0.29, "#24252a"],
        [0.37, "#0b0c0e"],
        [0.45, "#191a1e"],
      ])
        flare.addColorStop(k + x, color);
    }
    flare.addColorStop(1, "#101114");
    disc(c, 0, 0, 799, ink);
    disc(c, 0, 0, 796, flare);
    for (let i = 0; i < 114; i++) {
      const r = 775 - 4 * i;
      c.beginPath();
      c.arc(0, 0, r, 0, tau);
      c.lineWidth = i % 23 ? 1.7 : 4;
      c.strokeStyle = "rgba(0,0,0," + (0.51 + 0.18 * Math.cos(i * 2.4)) + ")";
      c.stroke();
      c.beginPath();
      c.arc(0, 0, r + 1, 0, tau);
      c.lineWidth = 0.65;
      c.strokeStyle = "#ffffff2a";
      c.stroke();
    }
    for (let r of [793, 786, 781, 306, 289, 277]) {
      c.beginPath();
      c.arc(0, 0, r, 0, tau);
      c.lineWidth = 1.8;
      c.strokeStyle = "#050506";
      c.stroke();
    }
    disc(c, 0, 0, 263, red);
    for (let n = 0; n < 24; n++) {
      c.rotate(tau / 24);
      box(c, -5, -235, 10, n % 2 ? 36 : 66, ink);
    }
    type(c, "58", 0, -41, 122, ink, "heavy", "center");
    type(c, "SIDE  B", 0, 95, 36, ink, "mono", "center");
    disc(c, 0, 0, 21, ink);
    disc(c, 0, 0, 16, paper);
  });
}
// Each pair is a 250 ms eighth note. Its second attack moves from 125 to 145 ms.
export function grid(c, x, y, w, h, n, swing, phase = -1, bg = ink, fg = red) {
  const step = w / n;
  for (let i = 0; i < n; i++) {
    const odd = i % 2,
      shift = odd * swing;
    const start = x + i * step;
    box(c, start, y - h, 1.8, h * 2, bg + "44");
    const cx = start + step * (0.5 + shift * 0.16);
    const weight = 1 - shift * 0.49;
    const hit = Math.max(0, 1 - Math.abs(phase - i)) ** 3;
    const half = (h * 0.84 + hit * h * 0.16) * weight;
    box(c, cx - step * 0.16, y - half, step * 0.32, half * 2, odd || hit > 0.2 ? fg : bg, step * 0.16);
  }
  box(c, x + w, y - h, 1.8, h * 2, bg + "44");
}
export function cover() {
  return sheet(1680, 620, (c) => {
    box(c, 0, 0, 1680, 620, paper);
    type(c, "HI-HAT     /     120 BPM", 66, 77, 27, ink, "mono");
    box(c, 66, 112, 674, 2, ink);
    type(c, "+20", 52, 350, 268);
    type(c, "ms", 524, 350, 138);
    grid(c, 66, 485, 674, 82, 8, 1);
    c.save();
    c.translate(1306, 311);
    c.rotate(-0.18);
    c.shadowOffsetY = 16;
    c.shadowColor = "#00000055";
    c.shadowBlur = 18;
    c.drawImage(record(), -468, -468, 936, 936);
    c.restore();
  });
}
