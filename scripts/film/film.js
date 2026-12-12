// All lengths are in desk units. One unit covers 100px when the lens is square to the desk.
import * as T from "three";
import { RoundedBoxGeometry } from "/box.js";

const graphite = "#222328",
  black = "#19191a",
  warm = "#ff733b",
  paper = "#f8f8f9",
  white = "#ffffff";
const pi = Math.PI;
const mix = (a, b, t) => a + (b - a) * t;
const unit = (x) => Math.max(0, Math.min(1, x));
const ramp = (t, a, b) => unit((t - a) / (b - a));
const ease = (t, a, b) => {
  const x = ramp(t, a, b);
  return x * x * (3 - 2 * x);
};
const smooth = (t, a, b) => {
  const x = ramp(t, a, b);
  return x ** 2 / (x ** 2 + (1 - x) ** 2);
};
const pop = (t, at) => {
  const x = (t - at) * 10;
  return x <= 0 ? 0 : 1 - Math.exp(-x) * (Math.cos(1.1 * x) + 0.9 * Math.sin(1.1 * x));
};
const vec = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

function sheet(w, h, paint) {
  const el = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const c = el.getContext("2d");
  paint?.(c);
  return el;
}
function type(c, text, x, y, size, color = black, family = "bold", align = "left", tracking = -0.054) {
  const font = {
    bold: '700 @ "Helvetica Neue"',
    roman: '500 @ "Helvetica Neue"',
    mono: "600 @ Menlo",
    italic: "italic @ Georgia",
    cn: '600 @ "PingFang SC"',
  }[family];
  c.font = font.replace("@", size + "px");
  c.letterSpacing = size * tracking + "px";
  c.fillStyle = color;
  c.textAlign = align;
  c.fillText(text, x, y);
}
function stroke(c, color, width, ...coords) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  for (let n = 0; n < coords.length; n += 2) c.lineTo(coords[n], coords[n + 1]);
  c.stroke();
}
function place(parent, obj, x = 0, y = 0, z = 0) {
  obj.position.set(x, y, z);
  parent.add(obj);
  return obj;
}
const group = (parent, ...at) => place(parent, new T.Group(), ...at);
function texture(source) {
  const map = new T.CanvasTexture(source);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}
function solid(parent, geo, color, ...at) {
  const mat = color.isMaterial ? color : new T.MeshStandardMaterial({ color, roughness: 0.63 });
  const obj = new T.Mesh(geo, mat);
  obj.castShadow = obj.receiveShadow = true;
  return place(parent, obj, ...at);
}
function brick(parent, w, h, d, r, color, ...at) {
  return solid(parent, new RoundedBoxGeometry(w, h, d, 3, r), color, ...at);
}
function gloss(parent, source, w, h, z, luminous = false) {
  const paint = luminous ? T.MeshBasicMaterial : T.MeshStandardMaterial;
  const mesh = solid(
    parent,
    new T.PlaneGeometry(w, h),
    new paint({ map: texture(source), transparent: true }),
    0,
    0,
    z,
  );
  mesh.castShadow = false;
  return mesh;
}
function ground(parent, color, z = -2.5) {
  return solid(parent, new T.PlaneGeometry(100, 100), color, 0, 0, z);
}
// Custom molded key with sloping sides and a raised legend.
function keycap(parent, color, label) {
  const obj = group(parent);
  const mesh = brick(obj, 3.5, 3.5, 1.9, 0.32, color);
  const { position: coords, normal: n } = mesh.geometry.attributes;
  for (let i = 0; i < coords.count; ++i) {
    const taper = 1 - coords.getZ(i) * 0.135;
    n.setXYZ(
      i,
      n.getX(i),
      n.getY(i),
      taper * n.getZ(i) + 0.135 * (n.getX(i) * coords.getX(i) + n.getY(i) * coords.getY(i)),
    );
    coords.setXY(i, coords.getX(i) * taper, coords.getY(i) * taper);
  }
  mesh.geometry.normalizeNormals();
  gloss(
    obj,
    sheet(512, 512, (c) => {
      c.shadowColor = "#17171a55";
      c.shadowOffsetY = 4;
      c.shadowBlur = 2;
      type(c, label, 256, 414, label === "?" ? 494 : 368, white, "bold", "center", 0);
    }),
    2.45,
    2.45,
    0.952,
  );
  return obj;
}

function opening(parent) {
  const desk = ground(parent, paper);
  const keys = [];
  const rig = group(parent);
  const glyphs = ["+", "/", "X", "Y", "Z", "!", "<", ">", "K", "J", "P", "~", "L", "*", "Q", "R", "S"];
  for (let j = -3; j <= 3; j++)
    for (let i = -4; i <= 4; i++) {
      if (!i && !j) continue;
      const key = keycap(rig, graphite, glyphs[(j * 9 + i + 40) % glyphs.length]);
      keys.push({ key, i, j });
    }
  const ask = keycap(rig, warm, "?");
  return (t, c, lens) => {
    const show = smooth(t, 0.75, 1.68),
      cut = smooth(t, 3.48, 4);
    rig.rotation.set(mix(-0.61, -0.13, show), mix(0.39, -0.34, show), mix(0.37, -0.18, show) - t * 0.021);
    desk.rotation.copy(rig.rotation);
    desk.position.copy(vec(0, 0, -1.75 - show * 1.65).applyQuaternion(rig.quaternion));
    const press = ease(t, 0.64, 0.825) - ease(t, 0.825, 1.24);
    const intro = ease(t, -0.15, 0.91);
    lens(0, 0, mix(mix(9.7, 14, intro), 20, show) - cut * 16.6, 1.1, 1.3);
    ask.position.set(show * 4.99 - cut * 4.99, show * 1.24, -press * 0.72 - show * 1.65 + cut * 1.1);
    ask.scale.setScalar(1 + show * 0.42);
    ask.rotation.set(-0.1 * show, -cut * 1.6, cut * 0.58);
    for (const { key, i, j } of keys) {
      const r = Math.hypot(i, j);
      const f = smooth(t, 0.81 + r * 0.025, 1.37 + r * 0.025);
      key.position.set(i * (4.12 + f * 21), j * (4.12 + f * 21), Math.cos(r * 2.8 - t * 4) * 0.08 + f * 2.1);
      key.rotation.set(f * j, 0.27 * i * f, f * 0.41 * j);
      key.visible = f < 0.99;
    }
    const text = ease(t, 1.12, 1.55) * (1 - ease(t, 3.38, 3.64));
    c.globalAlpha = text;
    type(c, "POSTROVE", 129, 120, 24, graphite, "mono", "left", 0.075);
    type(c, "01   /   THE QUESTION", 1792, 120, 22, black, "mono", "right", 0.055);
    stroke(c, "#19191a38", 2, 128, 155, 1792, 155);
    for (const [i, line] of ["How do I make", "a pixel game"].entries()) {
      const f = ease(t, 1.12 + i * 0.11, 1.62 + i * 0.11);
      c.globalAlpha = text * f;
      type(c, line, 114, 502 + 185 * i + 65 * (1 - f), i ? 190 : 162, i ? graphite : black, i ? "italic" : "bold");
    }
    c.globalAlpha = 1;
  };
}

// Letterpress dividers. Each colored plate carries a different answer to the same question.
function divider(parent, w, h, d, radius, color) {
  const x = w / 2,
    y = h / 2,
    r = radius;
  const s = new T.Shape();
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y).quadraticCurveTo(x, -y, x, -y + r);
  s.lineTo(x, y - r).quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y).quadraticCurveTo(-x, y, -x, y - r);
  s.lineTo(-x, -y + r).quadraticCurveTo(-x, -y, -x + r, -y);
  return solid(
    parent,
    new T.ExtrudeGeometry(s, { depth: d, bevelSegments: 4, bevelSize: 0.018, bevelThickness: 0.013 }),
    color,
    0,
    0,
    -d / 2,
  );
}
function plate(c, index) {
  const [site, ai, ink, tint, language] = [
    ["X", "Grok", black, "#e1e4ea", "EN"],
    ["Reddit", "Reddit AI", "#e55b21", "#ffdbc5", "EN"],
    ["YouTube", "Gemini", "#304de8", "#dbe2ff", "EN"],
    ["小红书", "点点", "#d82052", "#ffd6d8", "ZH"],
  ][index];
  type(c, "0" + (index + 1), 55, 102, 49, ink, "mono");
  type(c, language, 742, 102, 42, ink, "mono", "right", 0.01);
  stroke(c, ink, 4, 55, 145, 745, 145);
  c.save();
  c.translate(400, 488);
  c.fillStyle = tint;
  c.fillRect(-345, -293, 690, 586);
  c.fillStyle = ink;
  if (index === 0) {
    for (let i = 0; i < 16; ++i) {
      c.rotate(pi / 8);
      c.fillRect(-22, 32, 44, 221);
    }
  } else if (index === 1) {
    for (let i = 0; i < 4; ++i) {
      c.rotate(pi / 2);
      c.beginPath();
      c.moveTo(10, 10);
      c.lineTo(228, 10);
      c.arc(10, 10, 218, 0, pi / 2);
      c.fill();
    }
  } else if (index === 2) {
    for (let i = 0; i < 7; ++i) {
      const length = 232 - 34 * i;
      c.fillRect(-196 + 62 * i, -length, 49, 2 * length);
    }
  } else {
    for (let i = 0; i < 8; ++i) {
      c.rotate(pi / 4);
      c.beginPath();
      c.ellipse(0, 133, 47, 117, 0, 0, pi * 2);
      c.fill();
    }
  }
  c.restore();
  type(c, site, 49, 955, site === "小红书" ? 118 : 144, black, site === "小红书" ? "cn" : "bold");
  type(c, ai, 53, 1069, 77, ink, index === 3 ? "cn" : "roman");
  stroke(c, ink, 9, 671, 1064, 736, 999, 736, 1060);
  stroke(c, ink, 9, 675, 999, 736, 999);
}

function sources(parent) {
  ground(parent, graphite, -2);
  const cards = Array.from({ length: 4 }, (_, i) => {
    const obj = group(parent);
    divider(obj, 3.88, 5.52, 0.075, 0.15, white);
    gloss(
      obj,
      sheet(800, 1140, (c) => plate(c, i)),
      3.84,
      5.472,
      0.058,
    );
    return obj;
  });
  return (t, c, lens) => {
    const enter = ease(t, 4.14, 4.65),
      zoom = smooth(t, 7.32, 8),
      hold = enter * (1 - ease(t, 7.25, 7.62));
    const travel = ramp(t, 4, 7.7);
    lens(2.1 * zoom, -0.1 * zoom, 20.9 - travel * 0.7 - zoom * 17.3, 0, 0.88);
    for (const [i, card] of cards.entries()) {
      const f = pop(t, 3.99 + i * 0.14);
      const x = (i - 1.5) * 4.32;
      card.position.set(
        x * f,
        -0.68 + Math.sin(2 * t + i * 2.3) * 0.18 - (1 - f) * 8,
        (2 - i) * 0.18 + zoom * (i === 2 ? 1 : 0),
      );
      card.rotation.set(
        -0.88 * (1 - f) - 0.07,
        0.8 * (1 - f) + (i - 1.5) * 0.027 + 0.095 * Math.sin(1.6 * t + i),
        (0.13 - i * 0.085) * f + (0.4 - i * 0.3) * (1 - f),
      );
    }
    c.globalAlpha = hold;
    type(c, "Ask four AIs at once.", 960, 199 + 42 * (1 - enter), 132, white, "bold", "center");
  };
}

function cut(parent, outline, d, color, bevel = 0.02) {
  return solid(
    parent,
    new T.ExtrudeGeometry(outline, {
      depth: d,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 3,
    }),
    color,
    0,
    0,
    -d / 2,
  );
}
function flag(parent) {
  const s = new T.Shape();
  s.moveTo(-0.52, 1.2).lineTo(0.52, 1.2).lineTo(0.52, -1.2).lineTo(0, -0.82).lineTo(-0.52, -1.2);
  return cut(parent, s, 0.09, warm);
}
function label(c, text, x, y, number) {
  type(c, number + "   /   " + text, x, y, 23, graphite, "mono", "left", 0.064);
}
function sourceCard(parent) {
  const card = group(parent);
  divider(card, 4.1, 5.84, 0.084, 0.15, white);
  gloss(
    card,
    sheet(800, 1140, (c) => plate(c, 3)),
    4.06,
    5.785,
    0.06,
  );
  return card;
}
function library(parent) {
  ground(parent, paper, -3.6);
  const box = group(parent),
    files = [];
  divider(box, 7.23, 5, 0.22, 0.28, graphite).position.set(0, -0.77, -1.64);
  brick(box, 7.28, 0.27, 3.1, 0.11, "#18191c", 0, -3.18, 0);
  for (const side of [-1, 1]) {
    brick(box, 0.14, 3.55, 3.12, 0.066, "#26272b", side * 3.55, -1.39, 0);
  }
  for (let i = 0; i < 9; i++) {
    const file = group(box);
    const stock = ["#c8c9cd", white, paper][i % 3];
    divider(file, 6.67, 5.35, 0.079, 0.2, stock);
    const tab = divider(file, 1.73, 0.62, 0.075, 0.18, stock);
    tab.position.set([-2.47, -0.73, 1][i % 3], 2.75, -0.04);
    gloss(
      file,
      sheet(1200, 950, (c) => {
        type(c, ["X", "Reddit", "YouTube"][i % 3], 66, 165, 98, graphite);
        for (let k = 0; k < 6; k++) stroke(c, "#c8c9ca", 9, 70, 245 + k * 104, 1120, 245 + k * 104);
      }),
      6.61,
      5.23,
      0.063,
    );
    files.push(file);
  }
  const front = group(box, 0, -1.44, 1.54);
  divider(front, 7.3, 3.78, 0.19, 0.26, graphite);
  gloss(
    front,
    sheet(1300, 650, (c) => {
      type(c, "Reading", 75, 326, 223, white);
      stroke(c, "#aaabae", 3, 87, 422, 1214, 422);
      for (let i = 0; i < 28; i++) {
        stroke(c, "#dadbde", 2, 87 + i * 17, 490, 87 + i * 17, i % 4 ? 530 : 566);
      }
      type(c, "POSTROVE", 1214, 552, 48, white, "mono", "right", 0.065);
    }),
    7.2,
    3.6,
    0.117,
  );
  const selected = sourceCard(box);
  const ribbon = flag(box);
  return (t, c, lens) => {
    const come = pop(t, 15.84),
      insert = smooth(t, 16.72, 17.68),
      out = smooth(t, 19, 19.55);
    const a = ease(t, 16.49, 16.93) * (1 - ease(t, 19, 19.41));

    box.scale.setScalar(0.89);
    box.position.set(-4.14, -0.61 - (1 - come) * 6 - out * 11, 0);
    box.rotation.set(0.37, 0.43 - 0.063 * (t - 16), 0.067 - 0.038 * (t - 16) + 0.23 * out);
    files.forEach((file, i) => {
      const shift = ease(t, 16 + i * 0.044, 16.47 + i * 0.044);
      file.position.set(0, -0.12 - (1 - shift) * (1.3 - i * 0.08) - i * 0.052, -1.31 + i * 0.245);
      file.rotation.x = 0.16 - 0.038 * i;
    });
    selected.position.set(0.59 - 0.35 * insert, 4.95 - 4.65 * insert, 0.97);
    selected.rotation.set(-0.058, -0.07 * (1 - insert), -0.27 * (1 - insert) - 0.016);
    const reveal = smooth(t, 16, 16.75);
    const point = selected.localToWorld(vec(0, 0.42, 0.06));
    lens(
      point.x * (1 - reveal),
      point.y * (1 - reveal),
      mix(point.z + 1.38, 20 + out * 3, reveal),
      point.z * (1 - reveal),
      0.4,
    );
    const hook = pop(t, 17.45);
    ribbon.position.set(2.3, -0.12 + 9 * (1 - hook), 1.88);
    ribbon.rotation.y = pi * 2 * (1 - hook);
    c.globalAlpha = a;
    label(c, "READING", 1090, 256, "03");
    type(c, "Save the", 1076, 484 + 72 * (1 - a), 167);
    type(c, "source.", 1074, 676 + 72 * (1 - a), 200, graphite, "italic");
  };
}

function brand(parent) {
  const desk = ground(parent, paper, -2.35);
  const logo = group(parent);
  const leaves = ["#86898f", "#dadbde", graphite].map((color, i) => {
    const leaf = group(logo);
    divider(leaf, 5.62, 7.16, 0.21, 0.84, color);
    return leaf;
  });
  const front = leaves[2];
  const p = new T.Shape();
  p.moveTo(-1.55, 2.1).lineTo(0.19, 2.1).bezierCurveTo(2.18, 2.1, 2.18, -0.64, 0.19, -0.64);
  p.lineTo(-0.47, -0.64).lineTo(-0.47, -1.73).lineTo(-1.55, -1.73);
  const hole = new T.Path();
  hole
    .moveTo(-0.47, 1.23)
    .lineTo(0.14, 1.23)
    .bezierCurveTo(0.83, 1.23, 0.83, 0.21, 0.14, 0.21)
    .lineTo(-0.47, 0.21);
  p.holes.push(hole);
  cut(front, p, 0.06, white).position.z = 0.173;
  const tab = flag(front);
  return (t, c, lens) => {
    lens(0, 0, 20, 0, 0.54);
    const settle = smooth(t, 28.65, 29.59),
      reveal = ease(t, 29.46, 29.93);
    const line = ease(t, 29.74, 30.25);
    const scale = mix(0.93, 0.333, settle);
    desk.position.z = mix(-4.5, -0.33, settle);
    logo.position.set(-4.88 * settle, 0.54 * settle, 0);
    logo.scale.setScalar(scale);
    logo.rotation.set(-0.25 * (1 - settle), 0.58 * (1 - settle), 0.14 * (1 - settle));
    leaves.forEach((leaf, i) => {
      const f = pop(t, 27.93 + i * 0.137);
      leaf.position.set((i - 1) * 0.82 + (-1 + i) * 11 * (1 - f), 16 * (1 - f) - 0.16 * i, 0.51 * (i - 1));
      leaf.rotation.set((1 - f) * 1.2, (1 - f) * 2, [0.245, 0.07, -0.14][i] + (1 - f) * 0.5);
    });
    const hang = pop(t, 28.46);
    tab.position.set(1.27, -2.86 + (1 - hang) * 4, 0.28);
    tab.scale.y = Math.max(0.001, hang);
    c.globalAlpha = reveal;
    type(c, "Postrove", 642, 568 + (1 - reveal) * 76, 263, black);
    c.globalAlpha = line;
    type(
      c,
      "Ask across platforms. Read in one place.",
      960,
      791 + (1 - line) * 31,
      63,
      black,
      "roman",
      "center",
      -0.032,
    );
  };
}

// The tutorial illustration uses a 630 × 224 grid. The character and the three
// launch positions keep those coordinates as the camera enters the level.
function leap(parent) {
  const sky = ground(parent, "#15223c", -3);
  sky.material = new T.MeshBasicMaterial({
    map: texture(
      sheet(2048, 2048, (c) => {
        c.fillStyle = "#15223c";
        c.fillRect(0, 0, 2048, 2048);
        for (let i = 0; i <= 32; i++) {
          stroke(c, "#253454", 2, 0, i * 64, 2048, i * 64);
          stroke(c, "#253454", 2, i * 64, 0, i * 64, 2048);
        }
      }),
    ),
  });
  sky.scale.set(0.3864, 0.3864, 1);
  sky.position.y = 0.173;
  const stage = group(parent),
    level = group(stage);
  level.scale.setScalar(0.05);
  // Match the last printed frame before the tutorial gains depth.
  const guide = gloss(
    level,
    sheet(1280, 640, (c) => {
      c.scale(4, 4);
      c.fillStyle = "#cbd3ef";
      c.font = "9px Arial";
      c.letterSpacing = "2px";
      c.fillText("PIXEL LAB / FICTIONAL DEMO", 24, 30);
      c.strokeStyle = "#8ba3ff";
      c.lineWidth = 3;
      c.setLineDash([5, 8]);
      c.stroke(new Path2D("M200 144Q243 67 315 130"));
    }),
    320, 160, -8, true,
  );
  guide.position.set(160, -80, -8);
  for (const [x, y, w] of [
    [-42, 192, 221],
    [272, 161, 112],
    [450, 129, 86],
    [563, 92, 156],
  ]) {
    brick(level, w, 18, 51, 1.43, "#5a806f", x + w / 2, -y - 19, -7);
    brick(level, w + 0.75, 12, 52, 1.6, "#a9eed2", x + w / 2, -y - 6, -7);
  }
  const hero = group(level),
    purple = "#bdb0ff";
  const s = new T.Shape();
  s.moveTo(-18, 46)
    .lineTo(18, 46)
    .lineTo(18, 40)
    .lineTo(23, 40)
    .lineTo(23, 17)
    .lineTo(17, 17)
    .lineTo(17, 11)
    .lineTo(-17, 11)
    .lineTo(-17, 17)
    .lineTo(-23, 17)
    .lineTo(-23, 40)
    .lineTo(-18, 40);
  cut(hero, s, 26, purple, 0.65);
  brick(hero, 30, 9, 1.8, 0.55, "#edeaff", 0, 32, 14);
  const eyes = [-8, 8].map((x) => brick(hero, 4, 6, 1.36, 0.46, "#222548", x, 33, 15));
  const feet = [-13, 13].map((x) => {
    const pivot = group(hero, x, 12, 0);
    brick(pivot, 9.6, 12, 19, 0.62, purple, 0, -6, 0);
    return pivot;
  });
  const sparks = [
    [350, 109, 25.95],
    [516, 78, 26.98],
  ].map(([x, y, time]) => {
    const glow = group(level, x, -y, 0);
    const coin = group(glow);
    for (const r of [0, pi / 2]) brick(coin, 5, 19, 5, 0.8, "#efff9b").rotation.z = r;
    const stars = Array.from({ length: 18 }, (_, i) =>
      brick(glow, 4, 4, 4, 0.44, [warm, white, "#efff9b"][i % 3]),
    );
    return { time, coin, stars };
  });
  return (t, c, lens) => {
    const angle = ease(t, 24.06, 25.21),
      chase = ease(t, 25.68, 27.52);
    const run = ease(t, 24.22, 24.96);
    let x = 100 + 54 * run,
      y = 192,
      arc = 0,
      impact = 0;
    for (const [from, to, dx, dy, h] of [
      [24.92, 26, 190, 31, 84],
      [26.12, 27, 165, 32, 77],
      [27.12, 27.84, 126, 37, 67],
    ]) {
      const k = ramp(t, from, to);
      x += k * dx;
      y -= k * dy + 4 * h * k * (1 - k);
      arc += Math.sin(pi * k);
      impact += Math.exp(-(((t - to) / 0.064) ** 2)) + 0.64 * Math.exp(-(((t - from + 0.024) / 0.055) ** 2));
    }
    const aim = mix(mix(196.5, 193.5, angle), 548, ease(t, 24.78, 27.71));
    sky.position.x = -0.431 - (aim - 196.5) * 0.021;
    guide.material.opacity = 1 - ease(t, 24, 24.25);
    guide.visible = guide.material.opacity > 0;
    level.scale.z = mix(0.00125, 0.05, ease(t, 24, 24.45));
    level.position.set(-aim * 0.05, 5.4 + 0.2 * angle - 2.68 * chase, 0);
    stage.rotation.set(0.22 * angle, 0.35 * angle - 0.56 * chase, 0.052 * angle - 0.087 * chase);
    hero.position.set(x, -y, 0);
    hero.rotation.set(0, 0.45 * angle + 0.33 * arc, -0.16 * arc);
    hero.scale.set(1 + 0.12 * impact, 1 - 0.224 * impact + 0.026 * Math.sin(t * 26), 1);
    for (const eye of eyes) eye.scale.y = 1 - 0.86 * Math.exp(-(((t - 24.33) / 0.045) ** 2));
    for (let i = 0; i < 2; i++)
      feet[i].rotation.z = (2 * i - 1) * (arc * 0.81 + Math.sin(t * 26) * 0.58 * run * (1 - arc));
    for (const { coin, stars, time } of sparks) {
      const k = ramp(t, time - 0.04, time + 0.53);
      coin.visible = k < 0.08;
      coin.rotation.y = angle * 2.6 * Math.sin(t * 5);
      stars.forEach((star, i) => {
        star.visible = k > 0 && k < 1;
        const phase = i * 2.4;
        const rad = (1 - (1 - k) ** 3) * (30 + i * 2);
        star.position.set(
          Math.cos(phase) * rad,
          Math.sin(phase) * rad - 27 * k * k + 16 * k,
          15 * Math.sin(i) + k * 19,
        );
        star.rotation.set(i, k * 6, phase + k * 3);
        star.scale.setScalar((1 - k) * 1.3);
      });
    }
    lens(0, 0, 20 - angle * 1.72 + chase * 2.84, 0, 0.62);
    c.globalAlpha = ease(t, 24.12, 24.52) * (1 - ease(t, 25.02, 25.29));
    type(c, "Your move.", 960, 260, 155, white, "italic", "center");
    c.globalAlpha = ease(t, 27.83, 28);
    c.fillStyle = paper;
    c.fillRect(0, 0, 1920, 1080);
  };
}

// Registration points are measured in the demo's 1100 × 760 logical viewport.
function workstation(parent, views, reading) {
  const selected = reading ? null : sourceCard(parent);
  const background = reading ? "#eff0f1" : graphite;
  ground(parent, background, -2.06);
  const body = group(parent);
  const u = 0.011,
    w = u * 1100,
    h = u * 760;
  const frame = divider(body, w + 0.12, h + 0.12, 0.14, 0.23, "#18191b");
  frame.position.z = -0.18;
  const prints = views.map((image) =>
    gloss(
      body,
      sheet(2200, 1520, (c) => {
        c.beginPath();
        c.roundRect(0, 0, 2200, 1520, 31);
        c.clip();
        c.drawImage(image, 0, 0);
      }),
      w,
      h,
      0,
      true,
    ),
  );
  const events = reading
    ? [[21.34, 206, 109]]
    : [
        [9.86, 997, 430],
        [11.05, 770, 53],
        [15.08, 979, 607],
      ];
  // A wipe replaces the text without ever superimposing two answers.
  function view(index, progress) {
    prints.forEach((shot, i) => {
      shot.visible = i === index || (progress < 1 && i === index - 1);
      const width = i === index ? progress : 1;
      shot.material.map.repeat.x = width;
      shot.scale.x = width;
      shot.position.set(((width - 1) * w) / 2, 0, 0.003 * i);
      shot.renderOrder = i;
    });
  }
  return (t, c, lens, camera) => {
    const enter = reading ? 19.5 : 8;
    const open = ease(t, enter, enter + 0.61);
    const glide = smooth(t, enter + 1.21, enter + 1.84);
    const detail = reading ? ease(t, 22.4, 23.5) : ease(t, 12.65, 14.43);
    const push = reading ? smooth(t, 23.22, 24) : ease(t, 15.18, 16);
    const rise = pop(t, enter);
    body.position.set(3.1, -(1 - rise) * 9, 0);
    body.rotation.set(-0.18 * (1 - open), 0.11 * (1 - glide), -0.029 * (1 - glide));
    const x = reading ? mix(550, 425, push) : mix(550, 803, detail);
    const y = reading ? mix(411, 460, push) : mix(302 + 121 * ease(t, 11.14, 11.65), 536, detail);
    const z = reading ? 14 - 5.25 * detail - 4.11 * push : 12.8 - 6.6 * detail;
    lens((3.1 + (x - 550) * u) * glide, (380 - y) * u * glide, mix(20, z, glide), 0, 0.21);
    if (selected) {
      selected.visible = push > 0;
      selected.rotation.set(0.28 * push, 1.35 - 0.97 * push, -0.19 * push);
      selected.scale.setScalar(0.01 + 0.88 * ease(t, 15.18, 15.78));
      const anchor = vec(0, 0.42, 0.06).applyEuler(selected.rotation).multiplyScalar(selected.scale.x);
      const lift = ease(t, 15.18, 15.83);
      selected.position
        .set(mix(8.03, camera.position.x, lift), mix(-2.5, camera.position.y, lift), mix(0.64, 4.82, push))
        .sub(anchor);
    }
    const alpha = open * (1 - ease(t, enter + 1.18, enter + 1.4));
    c.globalAlpha = alpha;
    const ink = reading ? black : white;
    type(c, reading ? "04   /   TRANSLATION" : "02   /   TOPICS", 99, 249, 23, ink, "mono", "left", 0.064);
    type(c, reading ? "Read in" : "Compare", 87, (reading ? 435 : 464) + 74 * (1 - open), 128, ink);
    type(
      c,
      reading ? "your" : "replies.",
      87,
      (reading ? 591 : 644) + 74 * (1 - open),
      152,
      reading ? graphite : white,
      "italic",
    );
    if (reading) type(c, "language.", 87, 763 + 74 * (1 - open), 126, graphite, "italic");
    const active = events.filter(([at]) => t >= at + 0.055).length;
    const index = Math.min(active, prints.length - 1);
    view(index, index ? ease(t, events[index - 1][0] + 0.055, events[index - 1][0] + 0.175) : 1);
    // The cursor lives at the same depth as the screen, even as the lens travels.
    for (let i = 0; i < events.length; i++) {
      const [at, px, py] = events[i];
      if (t < at - 0.94 || t > at + 0.46) continue;
      const f = ease(t, at - 0.94, at - 0.084),
        pulse = ease(t, at - 0.044, at + 0.417);
      camera.updateMatrixWorld();
      const dx = reading ? 2.28 : i === 1 ? 2.5 : -2.54;
      const dy = i === 1 ? 4.84 : 1.12;
      const cursor = body
        .localToWorld(vec((px - 550) * u + (1 - f) * dx, (380 - py) * u - (1 - f) * dy, 0))
        .project(camera);
      c.save();
      c.translate((1 + cursor.x) * 960, (1 - cursor.y) * 540);
      c.globalAlpha = 1 - pulse;
      c.lineWidth = 6;
      c.strokeStyle = warm;
      c.beginPath();
      c.arc(0, 0, 8 + pulse * 89, 0, 2 * pi);
      if (pulse) c.stroke();
      c.globalAlpha = (1 - pulse) * ease(t, at - 0.78, at - 0.4);
      const size = 1 - 0.21 * Math.exp(-(((t - at) / 0.053) ** 2));
      c.scale(size, size);
      c.shadowOffsetY = 7;
      c.shadowBlur = 8;
      c.shadowColor = "#1f222d3d";
      const arrow = new Path2D("M0 0L71 37L39 46L24 77Z");
      c.lineJoin = "round";
      c.strokeStyle = "#fff";
      c.lineWidth = 10;
      c.stroke(arrow);
      c.fillStyle = black;
      c.fill(arrow);
      c.restore();
    }
  };
}

export async function setup(width) {
  const height = (width * 9) / 16;
  const canvas = sheet(width, height),
    c = canvas.getContext("2d");
  const world = new T.Scene();
  const camera = new T.PerspectiveCamera(30.22, 16 / 9, 0.5, 105);
  const renderer = new T.WebGLRenderer({ alpha: false, antialias: true });
  renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.VSMShadowMap;
  const key = place(world, new T.DirectionalLight(0xffffff, 2.15), -6, 10, 19);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 55 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow, { normalBias: 0.012, bias: -0.00025, radius: 17, blurSamples: 16 });
  place(world, new T.HemisphereLight(0xffffff, 0xceced1, 1.95), 0, 1, 0);
  place(world, new T.DirectionalLight(0xf6f6fa, 1.12), 9, 4, -5);

  // A separate camera pass derives focus blur from distance to the actual geometry.
  const target = new T.WebGLRenderTarget(width, height, {
    samples: 4,
    depthTexture: new T.DepthTexture(width, height),
  });
  const post = new T.Scene(),
    flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const focus = { value: 15 },
    blur = { value: 0 };
  place(
    post,
    new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        uniforms: { film: { value: target.texture }, depth: { value: target.depthTexture }, focus, blur },
        vertexShader: "varying vec2 p; void main(){p=uv;gl_Position=vec4(position,1.);}",
        fragmentShader: `
      uniform sampler2D film,depth;
      uniform float focus,blur;
      varying vec2 p;
      void main() {
        float d=52.5/(105.-104.5*texture2D(depth,p).x);
        float coc=min(14.,abs(d-focus)*blur);
        vec3 color=texture2D(film,p).rgb;
        if(coc>.66) {
          for(int i=1;i<=28;i++) {
            float k=float(i), a=k*2.39996;
            vec2 s=coc*sqrt(k/28.)*vec2(cos(a)/1920.,sin(a)/1080.);
            color+=texture2D(film,p+s).rgb;
          }
          color/=29.;
        }
        color*=1.015-.24*dot(p-.5,p-.5);
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
        float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        gl_FragColor.rgb+=(grain-.5)*.009;
      }`,
      }),
    ),
  );
  const images = await Promise.all(
    ["topics", "topic", "compare", "reading-original", "reading"].map(async (name) => {
      const image = new Image();
      image.src = "/" + name + ".png";
      await image.decode();
      return image;
    }),
  );
  const topics = (obj) => workstation(obj, images.slice(0, 3), false);
  const reading = (obj) => workstation(obj, images.slice(3), true);
  const layers = [opening, sources, topics, library, reading, leap, brand].map((fn) => {
    const obj = group(world);
    return { obj, paint: fn(obj) };
  });
  const lens = (x, y, z, targetZ = 0, b = 2) => {
    camera.position.set(x, y, z);
    camera.rotation.set(0, 0, 0);
    focus.value = z - targetZ;
    blur.value = b;
  };
  c.scale(width / 1920, height / 1080);
  const stops = [4, 8, 16, 19.5, 24, 28, 32];
  function expose(t) {
    const index = stops.findIndex((end) => t < end);
    layers.forEach(({ obj }, i) => (obj.visible = i === index));
    c.clearRect(0, 0, 1920, 1080);
    c.save();
    layers[index].paint(t, c, lens, camera);
    c.restore();
    renderer.setRenderTarget(target);
    renderer.render(world, camera);
    renderer.setRenderTarget(null);
    renderer.render(post, flat);
    c.globalCompositeOperation = "destination-over";
    c.drawImage(renderer.domElement, 0, 0, 1920, 1080);
    c.globalCompositeOperation = "source-over";
  }
  // Simulate a 180° shutter in fast moves, without blurring the reading holds.
  const shutter = sheet(width, height),
    exposure = shutter.getContext("2d");
  const moves = [
    [0.59, 1.61],
    [3.53, 4.79],
    [7.39, 8.38],
    [15.24, 16.8],
    [19.09, 19.88],
    [24.94, 29.47],
  ];
  return (t, quality = 0.975) => {
    if (width < 1920 || stops.some((end) => Math.abs(end - t) < 0.01) || !moves.some(([a, b]) => t > a && t < b)) {
      expose(t);
      return canvas.toDataURL("image/jpeg", quality).split(",")[1];
    }
    for (let i = -3; i <= 3; i++) {
      expose(t + i / 720);
      exposure.globalAlpha = 1 / (i + 4);
      exposure.drawImage(canvas, 0, 0);
    }
    return shutter.toDataURL("image/jpeg", quality).split(",")[1];
  };
}
