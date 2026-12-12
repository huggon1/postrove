// The S-16. The face is drawn in millimetre-like local units; +Z is up off the bench.
import * as T from "three";
import { RoundedBoxGeometry } from "/box.js";

const pi = Math.PI;
const ink = "#161718",
  red = "#ff5025";
const W = 16.6,
  H = 6.55,
  dialX = 6.05,
  dialY = 1.31;
const keys = Array.from({ length: 16 }, (_, i) => (i - 7.5) * 0.95 + (Math.floor(i / 4) - 1.5) * 0.06);
const smooth = (t, a, b) => T.MathUtils.smoothstep(t, a, b);
const index = (n) => (n + 1).toString().padStart(2, "0");

function texture(w, h, paint) {
  const sheet = document.createElement("canvas");
  sheet.width = w;
  sheet.height = h;
  paint?.(sheet.getContext("2d"), w, h);
  const map = new T.CanvasTexture(sheet);
  map.anisotropy = 4;
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

function print(
  c,
  str,
  x,
  y,
  size,
  color = ink,
  tracking = 0,
  face = "600 Menlo,monospace",
  align = "left",
) {
  c.fillStyle = color;
  c.textAlign = align;
  c.textBaseline = "middle";
  c.font = face.replace(" ", ` ${size}px `);
  c.letterSpacing = tracking + "px";
  c.fillText(str, x, y);
}

function rect(c, x, y, w, h, r, color, shadow = 0, offset = 0) {
  c.save();
  c.fillStyle = color;
  if (shadow) {
    c.shadowColor = "#0e0c10b0";
    c.shadowBlur = shadow;
    c.shadowOffsetY = offset;
    c.shadowOffsetX = offset * 0.65;
  }
  c.beginPath();
  c.roundRect(x - w / 2, y - h / 2, w, h, r);
  c.fill();
  c.restore();
}

// Paint contact shadows, engraved legends and a deterministic brushed finish once.
function panel(c, w, h) {
  const u = w / W,
    x = (v) => v * u + w / 2,
    y = (v) => h / 2 - v * u;
  const aluminum = c.createLinearGradient(0, 0, w, h);
  ["#dbdcdd", "#f8f8f7", "#c8c9cb", "#ebebec"].forEach((col, i) => aluminum.addColorStop(i / 3, col));
  c.fillStyle = aluminum;
  c.fillRect(0, 0, w, h);
  let seed = 1591;
  const noise = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pixels = c.getImageData(0, 0, w, h);
  for (let row = 0, k = 0; row < h; row++) {
    const line = (noise() - 0.5) * 5;
    for (let col = 0; col < w; col++, k += 4) {
      const grit = (noise() - 0.5) * 22 + line;
      for (let channel = 0; channel < 3; channel++) pixels.data[k + channel] += grit;
    }
  }
  c.putImageData(pixels, 0, 0);
  const text = (str, a, b, pt, col = ink, ls = 0, face, align) =>
    print(c, str, x(a), y(b), pt * u, col, ls * u, face, align);
  const circle = (a, b, r, col, s, f) =>
    rect(c, x(a), y(b), r * 2 * u, r * 2 * u, r * u, col, s * u, f * u);
  const inset = (a, b, ww, hh, r) => {
    rect(c, x(a), y(b) + u * 0.02, ww * u, hh * u, r * u, "#ffffff");
    rect(c, x(a), y(b), ww * u, hh * u, r * u, "#353636", 0.031 * u, 0.009 * u);
  };
  for (const a of [-7.85, 7.85])
    for (const b of [-2.84, 2.84]) {
      circle(a, b - 0.01, 0.087, "#fafafa");
      circle(a, b, 0.084, "#6c6d70");
      circle(a, b, 0.072, "#bbbdc0");
      circle(a, b, 0.039, "#212225");
      c.fillStyle = "#494a4d";
      c.fillRect(x(a) - 0.026 * u, y(b) - 0.026 * u, 0.052 * u, 0.052 * u);
    }
  text("Postrove", -7.57, 1.931, 0.89, ink, -0.054, '700 "Helvetica Neue",Arial');
  c.fillStyle = red;
  c.beginPath();
  for (const [dx, dy] of [
    [-0.116, 0.193],
    [0.116, 0.193],
    [0.116, -0.195],
    [0, -0.112],
    [-0.116, -0.195],
  ])
    c.lineTo(x(-3.803 + dx), y(2.034 + dy));
  c.fill();
  for (let row = 0; row < 4; row++)
    for (let col = 0; col < 24; col++) {
      const a = -7.45 + col * 0.158,
        b = 0.91 - row * 0.158;
      circle(a, b - 0.008, 0.051, "#fff");
      circle(a, b, 0.048, "#6c6c6b");
      circle(a, b, 0.041, "#18191b");
    }
  inset(0.37, 1.36, 7.1, 2.62, 0.174);
  rect(c, x(0.37), y(1.36), 7.03 * u, 2.57 * u, 0.15 * u, ink, 0.095 * u, 0.024 * u);
  circle(dialX, dialY, 1.065, ink, 0.26, 0.16);
  circle(dialX, dialY, 1.06, ink, 0.09, 0.047);
  for (let k = 0; k <= 32; k++) {
    const a = ((k - 16) * pi) / 24;
    const len = k % 4 === 0 ? 0.145 : 0.068;
    c.save();
    c.translate(x(dialX), y(dialY));
    c.rotate(a);
    c.fillStyle = ink;
    c.fillRect(-0.012 * u, -(1.138 + len) * u, 0.024 * u, len * u);
    c.restore();
  }
  for (let k of [0, 8, 16, 24, 32]) {
    const a = ((k - 16) * pi) / 24;
    text(
      String(50 + k / 2),
      dialX + 1.435 * Math.sin(a),
      dialY + 1.435 * Math.cos(a),
      0.147,
      ink,
      0,
      undefined,
      "center",
    );
  }
  text("SWING", dialX, 0.106, 0.159, ink, 0.052, undefined, "center");
  rect(c, x(0), y(-1.59), 15.55 * u, 1.91 * u, 0.124 * u, "#151515", 0.087 * u, 0.048 * u);
  inset(0, -1.57, 15.56, 1.91, 0.135);
  for (const [i, a] of keys.entries()) {
    inset(a, -0.332, 0.421, 0.095, 0.043);
    if (i % 4 === 0) {
      const end = keys[i + 3] + 0.35;
      text("0" + (i / 4 + 1), a - 0.34, -2.805, 0.151, ink, 0.015);
      c.fillStyle = "#535456";
      c.fillRect(x(a + 0.018), y(-2.792), u * (end - a - 0.018), 0.016 * u);
      c.fillRect(x(end), y(-2.748), 0.02 * u, 0.057 * u);
    }
  }
}

function lcd(c, t, swing, current, level, silent) {
  const orange = "#ff592c",
    white = "#f4f4ed";
  c.fillStyle = "#090b0c";
  c.fillRect(0, 0, 1440, 480);
  print(c, "HI-HAT", 59, 76, 47, white, 2);
  print(c, "1/16", 309, 77, 40, "#a2a4a5");
  print(c, "120 BPM", 884, 77, 41, white, 0, undefined, "right");
  for (let j = 0; j < 5; j++) {
    c.fillStyle = "#282b2c";
    c.fillRect(56, 158 + j * 49, 878, 2);
  }
  for (let i = 0; i < 16; i++) {
    const alt = i % 2;
    const pos = 57 + 54.8 * (i + alt * (swing - 50) * 0.02);
    const strength = 1 - (swing - 50) * 0.06 * alt;
    const active = i === current && !silent;
    c.fillStyle = active ? orange : "#424648";
    c.fillRect(pos, 134, 2, 244);
    c.fillRect(pos, 405, i % 4 === 0 ? 16 : 5, 10);
    c.fillStyle = active ? orange : white;
    if (t < 20 || t >= 26)
      for (let n = 0; n < 18; n++) {
        const noise = n ? 1 - 0.54 * Math.sin(n * 4.207 + i * 2.74) ** 2 : 1;
        const height = (active ? 108 + 17 * level : 84) * strength * Math.exp(-n * 0.134) * noise;
        c.fillRect(pos + 2.27 * n, 256 - height, 2.15, 2 * height);
      }
    if (active) {
      c.fillStyle = orange;
      c.fillRect(pos - 3, 401, 39, 17);
    }
  }
  if (t >= 20 && t < 26) {
    const phase = (t - 20) * pi * 4;
    for (let k = 6; k >= 0; k--) {
      c.beginPath();
      for (let j = 0; j < 880; j++) {
        const x = j / 880,
          a = phase - 0.126 * k;
        const envelope = 100 * Math.sin(pi * x) * (0.66 + 0.34 * Math.cos(7 * pi * x - a));
        const v = envelope * (0.67 * Math.sin(32 * x - a) + 0.31 * Math.sin(81 * x + 2 * a));
        c.lineTo(55 + j, 256 + v);
      }
      c.lineWidth = k ? 2 : 6;
      c.strokeStyle = k ? "rgba(255,80,37," + (0.6 - k * 0.079) + ")" : white;
      c.stroke();
    }
  }
  c.fillStyle = "#34383b";
  c.fillRect(990, 55, 2, 371);
  print(c, "SWING", 1197, 104, 52, white, 10, undefined, "center");
  const n = Math.floor(swing),
    shift = smooth(swing - n, 0.45, 1) * 234;
  print(c, "5", 1028, 291, 229, orange, 0, '600 "Helvetica Neue",Arial');
  c.save();
  c.beginPath();
  c.rect(1015, 165, 405, 232);
  c.clip();
  for (let i = 0; i < 2; i++)
    print(c, String(n - 50 + i), 1164, 291 - shift + i * 234, 229, orange, 0, '600 "Helvetica Neue",Arial');
  c.restore();
  print(c, "%", 1307, 316, 109, orange, 0, '600 "Helvetica Neue",Arial');
  const g = c.createLinearGradient(0, 0, 1440, 360);
  g.addColorStop(0, "#ffffff0e");
  g.addColorStop(0.32, "#ffffff05");
  g.addColorStop(0.34, "#ffffff0e");
  g.addColorStop(0.39, "#ffffff04");
  g.addColorStop(0.65, "#ffffff00");
  g.addColorStop(1, "#ffffff12");
  c.fillStyle = g;
  c.fillRect(0, 0, 1440, 480);
}

// A continuous turned profile with cut radial flutes, not a ring of separate meshes.
function milledDial() {
  const p = [],
    indices = [],
    count = 192;
  const rings = [
    [0.02, 0.205],
    [0.889, 0.205],
    [0.956, 0.24],
    [0.976, 0.265],
    [0.98, 0.31, 0.022],
    [0.98, 0.727, 0.022],
    [0.977, 0.764],
    [0.952, 0.796],
    [0.913, 0.81],
    [0, 0.81],
  ];
  for (const [j, [r, z, depth = 0]] of rings.entries()) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * 2 * pi,
        radius = r - depth * (i % 2);
      p.push(radius * Math.cos(a), radius * Math.sin(a), z);
      const a0 = i + j * count,
        b0 = ((i + 1) % count) + j * count;
      if (j) indices.push(a0 - count, b0 - count, a0, a0, b0 - count, b0);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(p, 3));
  geo.setIndex(indices);
  return geo.toNonIndexed();
}

function studio() {
  const tex = texture(1024, 512, (c) => {
    c.fillStyle = "#303136";
    c.fillRect(0, 0, 1024, 512);
    c.fillStyle = "#fff";
    c.fillRect(0, 25, 740, 100);
    c.fillRect(15, 167, 270, 59);
    c.fillRect(364, 183, 92, 215);
    c.fillRect(811, 0, 30, 420);
    c.fillStyle = "#b5b6b9";
    c.fillRect(530, 200, 65, 189);
    c.fillRect(650, 110, 120, 99);
  });
  tex.mapping = T.EquirectangularReflectionMapping;
  return tex;
}

// A fixed film gate. Use geometry depth for the macro pull and a restrained
// halation pass for the light leaking from the pads and oscilloscope.
function filmGate(renderer, camera) {
  const size = renderer.getDrawingBufferSize(new T.Vector2());
  const shot = new T.WebGLRenderTarget(size.x, size.y, {
    samples: 4,
    depthTexture: new T.DepthTexture(size.x, size.y),
    type: renderer.extensions.has("EXT_color_buffer_float") ? T.HalfFloatType : T.UnsignedByteType,
  });
  const post = new T.Scene(),
    lens = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const settings = new T.Vector3();
  const material = new T.ShaderMaterial({
    uniforms: {
      image: { value: shot.texture },
      depth: { value: shot.depthTexture },
      range: { value: new T.Vector2(camera.near, camera.far) },
      settings: { value: settings },
    },
    vertexShader: "varying vec2 st; void main(){ st=uv; gl_Position=vec4(position,1.); }",
    fragmentShader: `
      varying vec2 st;
      uniform sampler2D image,depth;
      uniform vec2 range;
      uniform vec3 settings;
      void main(){
        vec2 pixel=1./vec2(1920.,1080.);
        float z=texture2D(depth,st).x;
        float d=range.x*range.y / (range.y-(range.y-range.x)*z);
        float coc=min(10.,abs(d-settings.x)*settings.y);
        vec3 col=texture2D(image,st).rgb;
        if(coc>.55){
          for(int i=1;i<=20;i++){
            float f=float(i), a=f*2.399963;
            col+=texture2D(image,st+pixel*sqrt(f/20.)*coc*vec2(cos(a),sin(a))).rgb;
          }
          col/=21.;
        }
        float halo=0.;
        for(int i=0;i<12;i++){
          float f=float(i), a=f*2.399963;
          vec3 light=texture2D(image,st+pixel*(1.3+f)*vec2(cos(a),sin(a))).rgb;
          halo+=max(0.,light.r-max(light.g,light.b)*1.9-.21);
        }
        col+=vec3(.008,.0025,.0009)*halo;
        vec3 high=max(col-.76,0.);
        col-=high*high/(high+.45);
        col*=1.02-(.23+.65*settings.z)*dot(st-.5,st-.5);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
        float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        gl_FragColor.rgb+=(grain-.5)*.012;
      }`,
  });
  post.add(new T.Mesh(new T.PlaneGeometry(2, 2), material));
  return (scene, focus, blur, dark) => {
    settings.set(focus, blur, Number(dark));
    const target = renderer.getRenderTarget();
    const { enabled, type } = renderer.shadowMap;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.setRenderTarget(shot);
    renderer.render(scene, camera);
    renderer.setRenderTarget(target);
    renderer.shadowMap.enabled = enabled;
    renderer.shadowMap.type = type;
    renderer.render(post, lens);
  };
}

export function instrument(renderer) {
  const scene = new T.Scene();
  scene.environment = studio();
  scene.environmentIntensity = 0.78;
  const camera = new T.PerspectiveCamera(27, 16 / 9, 0.1, 80);
  const expose = filmGate(renderer, camera);
  const vec = (...v) => new T.Vector3(...v);
  const place = (obj, x, y, z, parent = scene) => {
    obj.position.set(x, y, z);
    parent.add(obj);
    return obj;
  };
  const material = (color, metalness = 0.1, roughness = 0.5, map) =>
    new T.MeshStandardMaterial({ color, metalness, roughness, map: map || null });
  const matte = material("#18191c"),
    black = material("#08090a", 0.25, 0.34),
    metal = material("#afb0b1", 0.73, 0.28);
  const box = (w, h, d, r, mat, x, y, z, group) => {
    const geom = new RoundedBoxGeometry(w, h, d, 3, r);
    if (mat.map) {
      const { uv, position: p } = geom.attributes;
      for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + p.getX(i) / w, 0.5 + p.getY(i) / h);
    }
    return place(new T.Mesh(geom, mat), x, y, z, group);
  };
  const plane = (w, h, map, x, y, z) =>
    place(new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map })), x, y, z);
  const disk = (r, h, mat, z) => {
    const obj = place(new T.Mesh(new T.CylinderGeometry(r, r, h, 128), mat), dialX, dialY, z);
    obj.rotation.x = pi / 2;
  };
  const hemi = place(new T.HemisphereLight(0xfafafa, 0x838493, 1.16), 0, 0, 1);
  const key = place(new T.DirectionalLight(0xfffefd, 2.18), -6, 10, 13);
  const fill = place(new T.DirectionalLight(0xeff3ff, 0.74), 8, -6, 4);
  const slant = place(new T.SpotLight(0xff4517, 0, 0, 0.41, 0.87), -2, 4, 7);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 3, far: 38 });
  key.shadow.camera.updateProjectionMatrix();
  Object.assign(key.shadow, { radius: 5, bias: -0.00014, normalBias: 0.009 });
  const stages = ["#d7d7da", "#0a0b10"].map((bg, dark) => {
    const map = texture(2400, 1600, (c) => {
      const g = c.createRadialGradient(810, 555, 124, 1180, 780, 965);
      g.addColorStop(0, dark ? "#424759" : "#efeff0");
      g.addColorStop(0.52, dark ? "#252831" : "#d8d8da");
      g.addColorStop(0.83, bg);
      c.fillStyle = g;
      c.fillRect(0, 0, 2400, 1600);
      if (dark) {
        const spill = c.createRadialGradient(1555, 752, 120, 1555, 752, 424);
        spill.addColorStop(0, "#ff380841");
        spill.addColorStop(1, "#ff380800");
        c.fillStyle = spill;
        c.fillRect(0, 0, 2400, 1600);
      }
      for (const [size, off] of [
        [75, 29],
        [25, 11],
        [6, 0],
      ])
        rect(c, 1200, 800, W * 60 - 18, H * 60 - 17, 15, "#16151a", size, off);
    });
    return { map, background: new T.Color(bg) };
  });
  const bench = plane(40, 1600 / 60, stages[0].map, 0, 0, -0.94);
  box(W - 0.28, H - 0.28, 0.43, 0.18, matte, 0, 0, -0.705);
  box(W - 0.08, H - 0.08, 0.13, 0.048, black, 0, 0, -0.513);
  const body = box(
    W,
    H,
    0.49,
    0.145,
    material("#f2f2f2", 0.43, 0.564, texture(3984, 1572, panel)),
    0,
    0,
    -0.245,
  );
  body.receiveShadow = true;
  box(7.02, 2.56, 0.18, 0.086, black, 0.37, 1.36, 0.046);
  const screen = texture(1440, 480);

  plane(6.77, 2.26, screen, 0.37, 1.36, 0.137);
  disk(1.079, 0.078, metal, 0.035);
  disk(1.031, 0.148, black, 0.115);
  disk(0.916, 0.198, matte, 0.204);
  const knob = place(new T.Group(), dialX, dialY, 0);
  const flutes = milledDial();
  flutes.computeVertexNormals();
  knob.add(new T.Mesh(flutes, material("#ff4412", 0.36, 0.314)));
  const cap = texture(768, 768, (c) => {
    const cone = c.createConicGradient(0.42, 384, 384);
    for (let n of [0, 0.5])
      for (const [a, col] of [
        [0, "#ee450e"],
        [0.104, "#ff5f24"],
        [0.13, "#ff7438"],
        [0.21, "#f95312"],
        [0.37, "#e93608"],
        [0.487, "#fb440a"],
      ])
        cone.addColorStop(n + a, col);
    cone.addColorStop(1, "#ee450e");
    c.fillStyle = cone;
    c.fillRect(0, 0, 768, 768);
    for (let i = 0; i < 382; i += 3) {
      c.beginPath();
      c.arc(384, 384, i, 0, pi * 2);
      c.strokeStyle = "#ffb26447";
      c.lineWidth = 1.4;
      c.stroke();
    }
  });
  disk(0.909, 0.018, material("#fff", 0.24, 0.3, cap), 0.808);
  box(0.089, 0.408, 0.024, 0.011, black, 0, 0.674, 0.814, knob);
  box(15.482, 1.827, 0.103, 0.045, matte, 0, -1.57, 0.012);
  const pads = keys.map((x, i) => {
    box(0.936, 1.791, 0.09, 0.044, black, x, -1.57, 0.06);
    const surface = texture(216, 424, (c) => {
      c.fillStyle = i % 4 === 0 ? "#424245" : "#28282b";
      c.fillRect(0, 0, 216, 424);
      print(c, index(i), 108, 143, 58, "#ededef", -1, undefined, "center");
      for (let j = 0; j < 3; j++) {
        rect(c, 108, 298 + j * 15, 114, 6, 3, "#17171a");
        rect(c, 108, 302 + j * 15, 107, 2, 1, "#ffffff3c");
      }
    });
    const cap = box(0.855, 1.678, 0.389, 0.092, material("#fff", 0.075, 0.53, surface), x, -1.57, 0.269);
    cap.material.emissive.set("#ef2c04");
    const led = box(0.39, 0.07, 0.024, 0.012, material("#201b19", 0.3, 0.25), x, -0.332, 0.014);
    led.material.emissive.set("#ff4617");
    return { cap, led };
  });
  scene.traverse((obj) => {
    if (obj.isMesh && obj !== body && obj !== bench) obj.castShadow = true;
  });
  const flare = place(new T.PointLight(0xff4b0b, 1, 1.44, 2), 0, 0, 0.54);

  let focus;
  function shoot(x, y, z, width, yaw, pitch, roll = 0) {
    const range = width / (2 * camera.aspect * Math.tan((camera.fov * pi) / 360));
    focus = range;
    camera.rotation.set(pitch, yaw, roll, "YXZ");
    camera.position.set(x, y, z).add(vec(0, 0, range).applyQuaternion(camera.quaternion));
  }
  return (t) => {
    const swing = 50 + 8 * smooth(t, 18.28, 19.62);
    const silent = t >= 19.75 && t < 20;
    // Match score.py: the swung take starts at bar ten. Each eighth still lasts 250 ms.
    const pair = Math.floor(t * 4),
      phase = t - pair * 0.25;
    const second = t >= 18 ? 0.145 : 0.125;
    const offbeat = phase + 1e-8 >= second;
    const active = (pair % 8) * 2 + Number(offbeat);
    const elapsed = offbeat ? phase - second : phase;
    const age = t >= 1.875 && t < 2 ? elapsed * (1 - elapsed / 0.25) : elapsed;
    const hit = silent ? 0 : t >= 18 && offbeat ? 0.52 : 1;
    const level = hit * (1 - smooth(age, 0.042, 0.146));
    const travel = hit * (1 - smooth(age, 0.02, 0.101));
    knob.rotation.z = ((58 - swing) * pi) / 12;
    for (const [i, { cap, led }] of pads.entries()) {
      const pulse = i === active ? level : 0;
      cap.position.z = 0.269 - (i === active ? 0.129 * travel : 0);
      cap.material.color.setScalar(1 - 0.09 * pulse);
      cap.material.emissiveIntensity = pulse;
      led.material.emissiveIntensity = 2.3 * pulse;
    }
    flare.position.set(keys[active], -0.331, 0.249);
    flare.intensity = level * 0.269;
    const breakbeat = t >= 20 && t < 26;
    const dim = breakbeat ? 0.34 : 1;
    hemi.intensity = 1.16 * dim;
    fill.intensity = breakbeat ? 0.62 : 0.74;
    fill.color.setHex(breakbeat ? 0x87adff : 0xeff3ff);
    key.intensity = breakbeat ? 0.93 : 2.18;
    key.color.setHex(breakbeat ? 0xf2f6ff : 0xfffefd);
    scene.environmentIntensity = 0.78 * dim;
    slant.intensity = breakbeat ? 276 + 55 * level : 0;
    slant.position.x = (t - 21) * 8.1;
    slant.target.position.x = slant.position.x;
    slant.target.updateMatrixWorld();
    const stage = stages[Number(breakbeat)];
    bench.material.map = stage.map;
    scene.background = stage.background;
    lcd(screen.image.getContext("2d"), t, swing, active, level, silent);
    screen.needsUpdate = true;
    if (t < 1)
      shoot(-4.45 + 1.21 * t, 0.595, 0.185, 9.2 - 0.22 * t, -0.31 + 0.22 * t, 0.63 - 0.17 * t, 0.08);
    else if (t < 2) {
      const u = t - 1;
      shoot(0.48 + 6.0 * u, -1.22, 0.268, 5.95 - 0.79 * u, 0.68 - 0.2 * u, 0.937, 0.08);
    } else if (t < 20) {
      const u = smooth(t, 18, 19.74);
      shoot(
        4.58 + 0.018 * u,
        1.29,
        0.343,
        6.58 - 0.28 * u,
        -0.36 + 0.34 * u,
        0.68 - 0.46 * u,
        -0.117 + 0.123 * u,
      );
    } else if (t < 26) {
      const u = (t - 20) / 2;
      const accent = Math.exp(-14 * ((t - 20) % 0.5));
      shoot(
        0.09 - 0.31 * u,
        -0.26 * (1 - u),
        -0.08,
        20.82 + 0.37 * u - 0.26 * accent,
        0.28 - 0.6 * u,
        0.86 - 0.23 * u,
        -0.12 + 0.176 * u,
      );
    } else {
      const u = (t - 26) / 2;
      shoot(-0.19 * (1 - u), 0, 0, 19.38 - 0.91 * u, -0.12 + 0.139 * u, 0.31 - 0.2 * u, 0.095 - 0.095 * u);
    }
    const blur = t < 1 ? 1.22 : t < 2 ? 5.3 : t < 20 ? 1.93 : breakbeat ? 0.81 : 0.34;
    expose(scene, focus + (t < 1 ? 0.32 : 0), blur, breakbeat);
  };
}
