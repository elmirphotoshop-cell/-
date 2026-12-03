(function () {
'use strict';

const V3 = THREE.Vector3;
const $ = (id) => document.getElementById(id);

// ───────────────────────── renderer / scene ─────────────────────────
const canvas = $('c');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
} catch (e) {
  $('err').style.display = 'flex';
  return;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);

// Небольшое окружение для бликов на глянце (атлас жилета, сердце)
(function makeEnv() {
  const env = new THREE.Scene();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(20, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0x2a1f3a, side: THREE.BackSide })
  );
  env.add(sky);
  const add = (w, h, c, x, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(6), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m);
  };
  add(8, 4, 0xffffff, 5, 8, 8);
  add(6, 6, 0xff5a9a, -9, 3, 4);
  add(6, 3, 0x6aa8ff, 4, 2, -9);
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(env, 0.04).texture;
})();

scene.add(new THREE.HemisphereLight(0xcdd6ff, 0x3a1030, 0.55));
const key = new THREE.DirectionalLight(0xffffff, 2.4);
key.position.set(2, 7, 8);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = -14; key.shadow.camera.right = 14;
key.shadow.camera.top = 9; key.shadow.camera.bottom = -9; key.shadow.camera.far = 40;
key.shadow.bias = -0.0005;
scene.add(key);
const rim = new THREE.DirectionalLight(0x7a9bff, 2.0);
rim.position.set(-6, 3, -5);
scene.add(rim);
const heartLight = new THREE.PointLight(0xff2a5a, 4, 9, 1.6);
heartLight.position.set(0, 0.4, 1.5);
scene.add(heartLight);

const FLOOR_Y = -2.6;
const floor = new THREE.Mesh(
  new THREE.CircleGeometry(7, 64),
  new THREE.ShadowMaterial({ opacity: 0.45 })
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = FLOOR_Y;
floor.receiveShadow = true;
scene.add(floor);
// мягкое пятно под персонажем
(function () {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,60,110,.35)'); gr.addColorStop(1, 'rgba(255,60,110,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = FLOOR_Y + 0.01; scene.add(m);
})();

// ───────────────────────── heart ─────────────────────────
const heartGroup = new THREE.Group();
scene.add(heartGroup);
const heartMat = new THREE.MeshPhysicalMaterial({
  transparent: true, color: 0xe0123f, roughness: 0.22, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.1,
  emissive: 0xff0a3c, emissiveIntensity: 0.12,
});
let heartShell, heartInner;
const pinkMat = new THREE.MeshPhysicalMaterial({ color: 0xff86b3, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.15, emissive: 0xff4d88, emissiveIntensity: 0.2 });
(function () {
  const sh = new THREE.Shape();
  const N = 120;
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * Math.PI * 2;
    const x = 16 * Math.pow(Math.sin(t), 3);
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    if (i === 0) sh.moveTo(x, y); else sh.lineTo(x, y);
  }
  const geo = new THREE.ExtrudeGeometry(sh, { depth: 7, bevelEnabled: true, bevelSegments: 10, bevelSize: 4, bevelThickness: 5, curveSegments: 48 });
  geo.center();
  geo.scale(0.07, 0.07, 0.07);
  const m = new THREE.Mesh(geo, heartMat);
  m.castShadow = true;
  heartGroup.add(m);
  heartShell = m;                                   // верхний красный слой («корочка»)
  heartInner = new THREE.Mesh(geo, pinkMat);        // розовое сердце под ним
  heartInner.scale.setScalar(0.95);
  heartGroup.add(heartInner);
})();
const heartBase = new V3(0, 0, 0);
const hs = { off: new V3(), vel: new V3(), rot: 0, rotV: 0, squash: 0, squashV: 0, glow: 0 };

// ───────────────────────── character ─────────────────────────
const SKIN = new THREE.MeshStandardMaterial({ color: 0xd3a68c, roughness: 0.62 });
const SKIN_DARK = new THREE.MeshStandardMaterial({ color: 0xb98266, roughness: 0.7 });
const HAIR = new THREE.MeshStandardMaterial({ color: 0x1d1714, roughness: 1 });
const WOOL = new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 1 });
const SILVER = new THREE.MeshStandardMaterial({ color: 0xd9dde2, roughness: 0.22, metalness: 1 });
const WHITE = new THREE.MeshStandardMaterial({ color: 0xf1f1ef, roughness: 0.9 });
const PANTS = new THREE.MeshStandardMaterial({ color: 0x15151a, roughness: 0.9 });
const SHOE = new THREE.MeshStandardMaterial({ color: 0xe9e9ea, roughness: 0.6 });
const SOLE = new THREE.MeshStandardMaterial({ color: 0x222226, roughness: 0.8 });
const GLOVE = new THREE.MeshPhysicalMaterial({ color: 0xd4121f, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.2 });

// стёганая ткань с монограммой (вид как у жилета на фото)
function vestTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#0a0d1a'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = 'rgba(88,102,150,.55)';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const glyphs = ['D', 'I', 'O', 'R'];
  for (let r = 0; r < 4; r++) {
    for (let k = 0; k < 4; k++) {
      const x = k * 64 + (r % 2 ? 32 : 0), y = r * 64 + 32;
      g.save(); g.translate(x, y); g.rotate(((r + k) % 2 ? 1 : -1) * 0.35);
      g.font = 'italic 700 46px Georgia, "Times New Roman", serif';
      g.fillText(glyphs[(r * 2 + k) % 4] === 'R' ? 'D' : glyphs[(r * 2 + k) % 4], 0, 0);
      g.restore();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const VEST = new THREE.MeshStandardMaterial({ color: 0xffffff, map: vestTexture(), roughness: 0.28, metalness: 0.35, envMapIntensity: 1.4 });

function add(parent, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.scale.set(sx, sy, sz);
  m.castShadow = true;
  parent.add(m);
  return m;
}
const sphere = (r, w = 24, h = 16) => new THREE.SphereGeometry(r, w, h);

const FACING_YAW = -Math.PI / 4.2;           // лицом к сердцу и чуть к камере
const root = new THREE.Group();
root.rotation.y = FACING_YAW;
scene.add(root);
const hips = new THREE.Group(); hips.position.y = 1.6; root.add(hips);
const torso = new THREE.Group(); hips.add(torso);
const chestBreath = new THREE.Group(); torso.add(chestBreath);

// ноги: боксёрская стойка
function leg(side, zOff) {
  const a = new V3(side * 0.32, 1.55, 0), b = new V3(side * 0.42, 0.28, zOff);
  const len = a.distanceTo(b);
  const g = new THREE.Group();
  root.add(g);
  const m = add(g, new THREE.CapsuleGeometry(0.25, len - 0.5, 8, 16), PANTS);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new V3(0, 1, 0), a.clone().sub(b).normalize());
  const shoe = add(g, sphere(0.3, 20, 12), SHOE, b.x, 0.22, b.z + 0.18, 0.85, 0.7, 1.55);
  add(g, new THREE.BoxGeometry(0.52, 0.07, 0.95), SOLE, b.x, 0.04, b.z + 0.18);
}
leg(+1, 0.38);
leg(-1, -0.3);
add(hips, new THREE.CylinderGeometry(0.5, 0.52, 0.55, 24), PANTS, 0, -0.1, 0, 1.15, 1, 0.78);

// ── фото-текстуры: настоящее лицо и жилет с фотографии ──
const ASSETS = window.ASSETS || {};
const texLoader = new THREE.TextureLoader();
function photoTex(src) { const t = texLoader.load(src); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
SKIN.color.set(ASSETS.skin || '#d4a084');

// торс: чёрный худи и жилет сзади/по бокам
add(chestBreath, new THREE.CylinderGeometry(0.8, 0.76, 1.95, 28), VEST, 0, 0.62, -0.05, 1, 1, 0.42);
// передняя часть жилета — прямо с фотографии (молния, худи, футболка, узор)
(function () {
  const W = 1.664, H = 1.95, R = 1.3, a = Math.asin(W / 2 / R);
  const geo = new THREE.CylinderGeometry(R, R, H, 40, 1, true, -a, 2 * a);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / W + 0.5, pos.getY(i) / H + 0.5);
  geo.translate(0, 0.635, 0.46 - R);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: photoTex(ASSETS.torso), transparent: true, toneMapped: false, color: 0xe8e8e8 }));
  chestBreath.add(m);
})();
add(chestBreath, sphere(0.5, 24, 14), WOOL, 0, 1.6, -0.2, 1.05, 0.6, 0.85);           // капюшон сзади

// шея и голова (пропорции как на фото: небольшая голова, короткая шея, широкие плечи)
add(torso, new THREE.CylinderGeometry(0.17, 0.2, 0.34, 20), SKIN, 0, 1.64, 0.02);
const head = new THREE.Group(); head.position.set(0, 2.084, 0.06); head.scale.setScalar(0.7); torso.add(head);
add(head, sphere(1, 48, 32), SKIN, 0, 0, 0, 0.5, 0.62, 0.52);
[-1, 1].forEach((s) => {                                                              // уши
  add(head, sphere(0.13, 16, 12), SKIN, s * 0.5, -0.12, -0.02, 0.45, 1.1, 0.8);
  add(head, sphere(0.065, 12, 8), SKIN_DARK, s * 0.52, -0.12, 0.0, 0.3, 0.85, 0.6);
});
// стрижка «под машинку»
const hair = add(head, new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.3), HAIR, 0, 0.02, -0.03, 0.525, 0.65, 0.545);
hair.rotation.x = -0.15;
hair.castShadow = false;
// лицо с фото, наложенное на голову (плавные края)
(function () {
  const k = 0.0039, X0 = 480, X1 = 760, Y0 = 60, Y1 = 440;
  const g = new THREE.SphereGeometry(1, 56, 40, Math.PI / 2 - 1.0, 2.0, Math.PI * 0.04, Math.PI * 0.92);
  g.scale(0.5 * 1.012, 0.62 * 1.012, 0.52 * 1.012);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const px = 617 + p.getX(i) / k, py = 100 + (0.62 - p.getY(i)) / k;
    uv.setXY(i, (px - X0) / (X1 - X0), 1 - (py - Y0) / (Y1 - Y0));
  }
  head.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: photoTex(ASSETS.face), transparent: true, toneMapped: false, depthWrite: false, color: 0xf2f2f2 })));
})();

// ───────────── руки (считаются в мировых координатах через 2-костный IK) ─────────────
const L1 = 0.82, L2 = 0.8;
const arms = [];
function makeArm(side) {
  const upper = new THREE.Group(), fore = new THREE.Group(), joint = new THREE.Group();
  scene.add(upper); scene.add(fore); scene.add(joint);
  add(upper, new THREE.CapsuleGeometry(0.22, L1 - 0.44, 8, 20), WOOL);
  add(fore, new THREE.CapsuleGeometry(0.185, L2 - 0.37, 8, 20), WOOL);
  add(joint, sphere(0.215, 20, 14), WOOL);
  // плечо
  const shoulderBall = add(torso, sphere(0.25, 20, 14), WOOL, side * 1.07, 1.34, 0);
  // кулак + перчатка (дочерние предплечья)
  const fist = new THREE.Group(); fist.position.y = L2 / 2 + 0.1; fore.add(fist);
  add(fist, sphere(0.19, 20, 14), SKIN, 0, 0.1, 0, 1.0, 0.95, 1.05);
  add(fist, new THREE.BoxGeometry(0.34, 0.13, 0.28), SKIN, 0, 0.19, 0).material = SKIN;
  add(fist, new THREE.CapsuleGeometry(0.07, 0.14, 4, 10), SKIN, 0.2 * -side, 0.0, 0.14).rotation.x = 0.3;
  const glove = new THREE.Group(); glove.position.y = L2 / 2 + 0.05; fore.add(glove);
  add(glove, sphere(0.34, 24, 18), GLOVE, 0, 0.2, 0.0, 0.95, 1.0, 1.05);
  add(glove, new THREE.CapsuleGeometry(0.13, 0.12, 4, 12), GLOVE, -side * 0.28, 0.02, 0.18).rotation.x = 0.4;
  add(glove, new THREE.CylinderGeometry(0.2, 0.2, 0.14, 20), WHITE, 0, -0.07, 0);  // манжета
  // часы (на левой руке персонажа — как на фото)
  if (side === 1) {
    const w = new THREE.Group(); w.position.y = L2 / 2 - 0.12; fore.add(w);
    add(w, new THREE.CylinderGeometry(0.2, 0.2, 0.11, 24, 1, true), SILVER).material = SILVER.clone();
    w.children[0].material.side = THREE.DoubleSide;
    const bezel = add(w, new THREE.TorusGeometry(0.1, 0.022, 10, 28), SILVER, 0, 0, 0.2);
    add(w, new THREE.CylinderGeometry(0.095, 0.095, 0.03, 24), new THREE.MeshStandardMaterial({ color: 0x050507, roughness: 0.2, metalness: 0.4 }), 0, 0, 0.2).rotation.x = Math.PI / 2;
    add(w, new THREE.BoxGeometry(0.02, 0.06, 0.01), SILVER, 0, 0.02, 0.222);
    w.children.forEach((c) => { if (c.geometry.type === 'TorusGeometry') c.rotation.x = 0; });
  }
  const arm = { side, upper, fore, joint, fist, glove, t: -1, p: 0, hit: false, shoulderBall };
  arms.push(arm);
  return arm;
}
const armL = makeArm(+1);   // левая рука персонажа (с часами)
const armR = makeArm(-1);

arms.forEach((a) => { a.glove.visible = true; a.fist.visible = false; });

// ───────────────────────── логика ─────────────────────────
const ROOT_BASE = new V3(2.75, FLOOR_Y, 0.15);
const FACE_DIR = new V3(Math.sin(FACING_YAW), 0, Math.cos(FACING_YAW));
const T_EXT = 0.1, T_HOLD = 0.05, T_BACK = 0.2, T_TOTAL = T_EXT + T_HOLD + T_BACK;
const easeOut = (x) => 1 - Math.pow(1 - x, 3);
const easeInOut = (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
function punchCurve(t) {
  if (t < 0) return 0;
  if (t < T_EXT) return easeOut(t / T_EXT);
  if (t < T_EXT + T_HOLD) return 1;
  if (t < T_TOTAL) return 1 - easeInOut((t - T_EXT - T_HOLD) / T_BACK);
  return 0;
}

const music = $('music');
const MUSIC_START = 32;
let musicOn = true, musicStarted = false;
function startMusic() {
  if (musicStarted || !musicOn) return;
  musicStarted = true;
  try { music.currentTime = MUSIC_START; } catch (e) {}
  const pr = music.play(); if (pr && pr.catch) pr.catch(() => { musicStarted = false; });
}
music.addEventListener('ended', () => { music.currentTime = MUSIC_START; music.play(); });
let nextSide = 1;
let hits = 0, combo = 0, lastHit = -10, started = false;
let lockUntil = 0;
function punch() {
  if (performance.now() < lockUntil) return;        // первые 2 секунды после появления текста клики не считаются
  const arm = nextSide === 1 ? armL : armR;
  nextSide *= -1;
  arm.t = 0; arm.hit = false;
  startMusic();
  $('start').classList.add('gone');
  if (typeof ov !== 'undefined' && ov.textTarget) hideText();
  if (!started) { started = true;  }
}
window.addEventListener('pointerdown', (e) => { if (e.target.closest && e.target.closest('button')) return; punch(); });
window.addEventListener('keydown', (e) => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (!e.repeat) punch(); } });

// эффекты
const sprites = [];
function spriteTex(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  if (kind === 'heart') {
    g.fillStyle = '#ff3b6b'; g.beginPath();
    for (let i = 0; i <= 60; i++) {
      const t = (i / 60) * Math.PI * 2;
      const x = 16 * Math.pow(Math.sin(t), 3), y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
      g[i ? 'lineTo' : 'moveTo'](32 + x * 1.7, 34 + y * 1.7);
    }
    g.fill();
  } else {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 30);
    gr.addColorStop(0, '#fff'); gr.addColorStop(0.3, '#ffe27a'); gr.addColorStop(1, 'rgba(255,160,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(c);
}
const TEX = { heart: spriteTex('heart'), spark: spriteTex('spark') };
function burst(pos, dirX) {
  for (let i = 0; i < 18; i++) {
    const kind = i % 3 === 0 ? 'heart' : 'spark';
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX[kind], transparent: true, depthWrite: false, blending: kind === 'spark' ? THREE.AdditiveBlending : THREE.NormalBlending }));
    s.position.copy(pos);
    const sc = kind === 'heart' ? 0.28 + Math.random() * 0.2 : 0.3 + Math.random() * 0.4;
    s.scale.set(sc, sc, 1);
    const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 4;
    const v = new V3(Math.cos(a) * sp * 0.8 + dirX * 2, Math.sin(a) * sp * 0.8 + 1.5, (Math.random() - 0.3) * 3);
    scene.add(s);
    sprites.push({ s, v, life: 0, max: 0.6 + Math.random() * 0.5 });
  }
}
let shake = 0, flashA = 0;
function onHit(arm, now) {
  hits++;
  combo = now - lastHit < 0.9 ? combo + 1 : 1;
  lastHit = now;
  $('count').textContent = hits;
  const cEl = $('combo');
  if (combo >= 2) { cEl.textContent = 'Комбо ×' + combo + (combo >= 5 ? ' 🔥' : ''); cEl.classList.add('on'); }
  const k = 1 + Math.min(combo, 6) * 0.12;
  hs.vel.x += FACE_DIR.x * 4.5 * k; hs.vel.y += 0.8 * k; hs.vel.z += FACE_DIR.z * 3 * k;
  hs.rotV += -arm.side * 5 * k;
  hs.squash = Math.min(1, hs.squash + 0.9); hs.squashV = 0;
  hs.glow = 1;
  shake = 0.18 * k; flashA = 0.45;
  burst(heartGroup.position.clone().add(new V3(1.0, 0.2, 0.4)), -FACE_DIR.x);
  stageHit(now);
}

// ───────── трещины и послание внутри сердца ─────────
const STAGE_TEXTS = [
  'С днём рождения, Зарина!',
  'Оставайся такой же благородной, изумительной и сногшибательной девушкой',
  'Желаю, чтоб то добро, которое ты приносишь в мир, всегда возвращалось тебе в десятикратном размере',
];
const ov = { fadeT: -1, regrowT: -1, crackN: 0, crackA: 0, healing: false, textA: 0, textTarget: 0, shownAt: 0, paths: [] };
function makeOverlay(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { c, g: c.getContext('2d'), t };
}
const crackO = makeOverlay(1024, 1024), textO = makeOverlay(1024, 1024);
function overlayPlane(o, size, y, z) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: o.t, transparent: true, depthWrite: false, opacity: 0, toneMapped: false }));
  m.position.set(0, y, z); m.renderOrder = 3; m.visible = false; heartGroup.add(m); return m;
}
const crackPlane = overlayPlane(crackO, 2.9, 0, 0.63);
const textPlane = overlayPlane(textO, 2.35, 0.08, 0.64);

const HEART_YC = (() => { let lo = 1e9, hi = -1e9; for (let i = 0; i <= 360; i++) { const t = i / 360 * Math.PI * 2, y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t); lo = Math.min(lo, y); hi = Math.max(hi, y); } return (lo + hi) / 2; })();
function crackWalk(x, y, ang, len, depth) {
  const out = [], pts = [[x, y]], step = 0.045, n = Math.max(3, Math.round(len / step));
  for (let i = 0; i < n; i++) {
    ang += (Math.random() - 0.5) * 0.75;
    x += Math.cos(ang) * step; y += Math.sin(ang) * step; pts.push([x, y]);
    if (depth < 2 && i > 1 && i < n - 2 && Math.random() < 0.2) {
      const side = Math.random() < 0.5 ? -1 : 1;
      out.push(...crackWalk(x, y, ang + side * (0.55 + Math.random() * 0.7), len * (0.3 + Math.random() * 0.25) * (1 - i / n * 0.5), depth + 1));
    }
  }
  return [{ pts, depth }, ...out];
}
function genCracks() {
  const spots = [[-0.5, 0.5], [0.5, 0.45], [0.0, -0.1], [-0.4, -0.55], [0.45, -0.35]];
  for (let i = spots.length - 1; i > 0; i--) { const k = (Math.random() * (i + 1)) | 0; [spots[i], spots[k]] = [spots[k], spots[i]]; }
  return spots.map(([x, y]) => {
    x += (Math.random() - 0.5) * 0.18; y += (Math.random() - 0.5) * 0.18;
    const arms = 3 + ((Math.random() * 3) | 0), a0 = Math.random() * 6.28, lines = [];
    for (let a = 0; a < arms; a++) lines.push(...crackWalk(x, y, a0 + (a / arms) * 6.283 + (Math.random() - 0.5) * 0.6, 0.38 + Math.random() * 0.38, 0));
    return { x, y, lines };
  });
}
function drawCracks(n) {          // трещины от ударов: ветвятся, сужаются, светятся розовым снизу
  const g = crackO.g, U = 1024 / 2.9; g.clearRect(0, 0, 1024, 1024);
  g.save();
  g.beginPath();
  const HS = 0.07 * 0.93;
  for (let i = 0; i <= 120; i++) {
    const t = (i / 120) * Math.PI * 2;
    const hx = 16 * Math.pow(Math.sin(t), 3), hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    g[i ? 'lineTo' : 'moveTo'](512 + hx * HS * U, 512 - (hy - HEART_YC) * HS * U);
  }
  g.closePath(); g.clip();
  g.lineCap = 'round'; g.lineJoin = 'round';
  const W0 = [10, 6, 3.6];
  const stroke = (line, widthMul, color) => {
    const P = line.pts, w0 = W0[line.depth] * widthMul;
    for (let i = 1; i < P.length; i++) {
      g.beginPath();
      g.moveTo(512 + P[i - 1][0] * U, 512 - P[i - 1][1] * U); g.lineTo(512 + P[i][0] * U, 512 - P[i][1] * U);
      g.lineWidth = Math.max(1, w0 * (1 - 0.65 * i / P.length)); g.strokeStyle = color; g.stroke();
    }
  };
  for (let i = 0; i < n; i++) {
    const h = ov.paths[i], cx = 512 + h.x * U, cy = 512 - h.y * U;
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, 34);                                   // сколотое место удара
    gr.addColorStop(0, 'rgba(255,215,230,.85)'); gr.addColorStop(1, 'rgba(255,215,230,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, 34, 0, 6.283); g.fill();
    h.lines.forEach((l) => stroke(l, 2.0, 'rgba(255,205,222,.55)'));                            // светлый скол вокруг
    h.lines.forEach((l) => stroke(l, 1.15, 'rgba(255,120,170,.95)'));                           // розовый слой в глубине
    h.lines.forEach((l) => stroke(l, 0.6, 'rgba(70,0,22,.95)'));                                // тёмная щель
  }
  g.restore();
  crackO.t.needsUpdate = true;
}
// осколки корочки, которые отваливаются от сердца
const chipGeos = [new THREE.TetrahedronGeometry(1), new THREE.IcosahedronGeometry(1, 0), new THREE.OctahedronGeometry(1)].flatMap((g0) =>
  [0, 1].map(() => { const g = g0.clone(); g.scale(0.8 + Math.random() * 0.5, 0.35 + Math.random() * 0.3, 0.7 + Math.random() * 0.5); return g; }));
const chipMat = new THREE.MeshPhysicalMaterial({ color: 0xe0123f, roughness: 0.28, clearcoat: 1, emissive: 0x550010, emissiveIntensity: 0.5 });
function addChip(local, sc, v, delay) {
  const c = new V3(local.x, local.y, 0.62); heartGroup.localToWorld(c);
  const m = new THREE.Mesh(chipGeos[(Math.random() * chipGeos.length) | 0], chipMat);
  m.scale.setScalar(sc); m.position.copy(c); m.visible = !delay;
  m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
  scene.add(m);
  shards.push({ m, v, spin: new V3(Math.random() * 9, Math.random() * 9, Math.random() * 9), life: 0, sc, delay: delay || 0 });
}
function spawnChips(hole, n) {      // мелкие кусочки от удара
  for (let i = 0; i < n; i++) {
    const lp = { x: hole.x + (Math.random() - 0.5) * 0.35, y: hole.y + (Math.random() - 0.5) * 0.35 };
    addChip(lp, 0.04 + Math.random() * 0.06, new V3((Math.random() - 0.5) * 3, 0.5 + Math.random() * 2.5, 0.5 + Math.random() * 2.5), 0);
  }
}
function crumbleShell() {            // красный слой осыпается по всей поверхности сверху вниз
  let made = 0, guard = 0;
  while (made < 110 && guard++ < 4000) {
    const x = (Math.random() - 0.5) * 2.6, y = (Math.random() - 0.5) * 2.6;
    const X = x / 1.2, Y = (y + 0.15) / 1.2;
    if (Math.pow(X * X + Y * Y - 1, 3) - X * X * Y * Y * Y > 0) continue;
    made++;
    const delay = (1.3 - y) / 2.6 * 0.55 + Math.random() * 0.12;
    addChip({ x, y }, made % 7 === 0 ? 0.09 + Math.random() * 0.06 : 0.035 + Math.random() * 0.06,
      new V3((Math.random() - 0.5) * 1.6, -0.3 + Math.random() * 0.8, 0.3 + Math.random() * 1.2), delay);
  }
}
function wrapLines(g, text, W) {
  const words = text.split(' '), lines = []; let cur = '';
  words.forEach((w) => { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > W && cur) { lines.push(cur); cur = w; } else cur = t; });
  if (cur) lines.push(cur); return lines;
}
function drawText(text) {
  const g = textO.g; g.clearRect(0, 0, 1024, 1024);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const W = 800, H = 680; let fs = 128, lines = [];
  for (; fs >= 30; fs -= 4) {
    g.font = '400 ' + fs + 'px Lobster, "Segoe Script", cursive';
    lines = wrapLines(g, text, W);
    if (lines.length * fs * 1.3 <= H && lines.every((l) => g.measureText(l).width <= W + 20)) break;
  }
  const lh = fs * 1.3, y0 = 512 - (lines.length - 1) * lh / 2;
  g.lineJoin = 'round'; g.lineWidth = Math.max(8, fs * 0.16); g.strokeStyle = 'rgba(140,10,70,.95)'; g.fillStyle = '#fff'; g.shadowColor = 'rgba(120,0,50,.45)'; g.shadowBlur = 10;
  lines.forEach((l, i) => { g.strokeText(l, 512, y0 + i * lh); g.fillText(l, 512, y0 + i * lh); });
  textO.t.needsUpdate = true;
}
function regrowShell() {
  if (heartShell.visible && ov.fadeT < 0) return;
  ov.fadeT = -1; heartMat.opacity = 1; heartShell.visible = true; heartShell.scale.setScalar(0.7); ov.regrowT = 0;
  burst(heartGroup.position.clone(), 0);
}
function hideText() { ov.textTarget = 0; regrowShell(); updateHint(); }

if (document.fonts && document.fonts.load) document.fonts.load('40px Lobster', 'Зарина');
const pipsEl = $('pips');
for (let i = 0; i < 5; i++) pipsEl.appendChild(document.createElement('i'));
const plural = (n) => (n === 1 ? 'удар' : n < 5 ? 'удара' : 'ударов');
function updateHint() {
  const h = $('hint'), textShowing = ov.textTarget > 0;
  let msg, filled;
  const pos = hits ? (hits - 1) % 5 + 1 : 0;
  if (finaleDone) { msg = 'С днём рождения! 🌹 Кликай по букету — полетят лепестки. <b>«↺ Заново»</b> — начать сначала'; filled = 5; }
  else if (!hits) { msg = '👆 <b>Кликай или тапай по экрану</b> (или жми пробел) — боксёр будет бить по сердцу'; filled = 0; }
  else if (textShowing) { msg = performance.now() < lockUntil ? '💌 Читай послание…' : '💌 Послание внутри сердца. <b>Кликни ещё раз</b>, чтобы продолжить'; filled = 5; }
  else {
    filled = hits % 5 === 0 ? 0 : pos;
    const left = hits % 5 === 0 ? 5 : 5 - pos;
    if (hits >= 15) msg = '💥 Сердце вот-вот взорвётся! Ещё <b>' + left + ' ' + plural(left) + '</b>';
    else msg = 'Бей ещё — от сердца отлетают кусочки! До послания: <b>' + left + ' ' + plural(left) + '</b>';
  }
  h.innerHTML = msg;
  [...pipsEl.children].forEach((e, i) => e.classList.toggle('on', i < filled));
}
function stageHit(now) {
  if (finaleDone) return;
  const stage = Math.floor((hits - 1) / 5), pos = (hits - 1) % 5 + 1;
  if (pos === 1) { ov.paths = genCracks(); ov.healing = false; ov.crackN = 0; }
  if (pos < 5) {
    ov.crackN = pos; ov.crackA = 1; ov.healing = false; drawCracks(pos);
    spawnChips(ov.paths[pos - 1], 6 + pos * 2);
    shake += 0.06 * pos;
  } else if (stage < 3) {
    drawText(STAGE_TEXTS[stage]);
    crumbleShell();
    ov.fadeT = 0; ov.healing = true; hs.squash = 0.7;
    ov.textTarget = 1; ov.shownAt = now;
    lockUntil = performance.now() + 2000; setTimeout(updateHint, 2050);
    flashA = 0.6; shake = 0.35; hs.glow = 1;
    burst(heartGroup.position.clone(), 0);
  } else {
    finale();
  }
  updateHint();
}
function updateHeartOverlay(dt, now) {
  ov.textA += (ov.textTarget - ov.textA) * Math.min(1, dt * 6);
  textPlane.material.opacity = ov.textA; textPlane.visible = ov.textA > 0.01;
  if (ov.healing) { ov.crackA = Math.max(0, ov.crackA - dt * 1.5); if (ov.crackA === 0) { ov.healing = false; ov.crackN = 0; } }
  if (ov.fadeT >= 0) {
    ov.fadeT += dt; heartMat.opacity = Math.max(0, 1 - ov.fadeT / 0.7);
    if (ov.fadeT >= 0.7) { ov.fadeT = -1; heartShell.visible = false; heartMat.opacity = 1; }
  }
  if (ov.regrowT >= 0) {
    ov.regrowT += dt; const k = Math.min(ov.regrowT / 0.7, 1);
    heartShell.scale.setScalar(0.7 + 0.3 * elastic(k));
    if (k >= 1) { ov.regrowT = -1; heartShell.scale.setScalar(1); }
  }
  crackPlane.material.opacity = ov.crackA; crackPlane.visible = ov.crackA > 0.01;
  if (ov.textTarget && now - ov.shownAt > 14) hideText();
}

// ───────────────────────── финал: взрыв, букет, лепестки ─────────────────────────
const heartGeo = heartGroup.children[0].geometry;
const FINAL_TEXT = 'С днём рождения, Зарина! 🌹';
let finaleDone = false;
function setBanner(text) {
  const old = document.querySelector('.banner:not(.out)');
  if (old) { old.classList.add('out'); setTimeout(() => old.remove(), 450); }
  if (!text) return;
  const el = document.createElement('div');
  el.className = 'banner'; el.textContent = text;
  $('ui').appendChild(el);
}

// букет из 101 розы
const ROSES = 101;
const bouquet = new THREE.Group(); bouquet.visible = false; scene.add(bouquet);
const bouquetInner = new THREE.Group(); bouquetInner.rotation.x = 0.28; bouquet.add(bouquetInner);
function mergeGeos(list) {
  let vc = 0, ic = 0;
  list.forEach((g) => { vc += g.attributes.position.count; ic += g.index.count; });
  const pos = new Float32Array(vc * 3), nor = new Float32Array(vc * 3), col = new Float32Array(vc * 3), idx = new Uint32Array(ic);
  let vo = 0, io = 0;
  list.forEach((g) => {
    pos.set(g.attributes.position.array, vo * 3); nor.set(g.attributes.normal.array, vo * 3); col.set(g.attributes.color.array, vo * 3);
    for (let k = 0; k < g.index.count; k++) idx[io + k] = g.index.array[k] + vo;
    io += g.index.count; vo += g.attributes.position.count;
  });
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.BufferAttribute(pos, 3)); m.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  m.setAttribute('color', new THREE.BufferAttribute(col, 3)); m.setIndex(new THREE.BufferAttribute(idx, 1));
  return m;
}
// лепесток — кусок сферы вокруг оси розы, верхний край отгибается наружу
function rosePetalGeo(R, sy, y0, width, flare, angle, shade) {
  const g = new THREE.SphereGeometry(R, 12, 8, Math.PI / 2 - width / 2, width, Math.PI * 0.3, Math.PI * 0.34);
  const p = g.attributes.position, col = new Float32Array(p.count * 3), ca = Math.cos(angle), sa = Math.sin(angle);
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const yn = (y + 0.43 * R) / (1.02 * R), f = 1 + flare * yn * yn;
    x *= f; z *= f; y = y * sy + y0;
    p.setXYZ(i, x * ca + z * sa, y, -x * sa + z * ca);
    const c = shade * (0.72 + 0.4 * yn); col[i * 3] = c; col[i * 3 + 1] = c * 0.93; col[i * 3 + 2] = c * 0.96;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
function roseGeometry() {
  const rings = [
    { n: 3, R: 0.07, sy: 1.6, y: 0.1, w: 2.5, f: -0.15, sh: 0.5 }, { n: 4, R: 0.1, sy: 1.5, y: 0.085, w: 2.2, f: 0.05, sh: 0.62 },
    { n: 5, R: 0.135, sy: 1.4, y: 0.06, w: 1.85, f: 0.25, sh: 0.76 }, { n: 6, R: 0.17, sy: 1.3, y: 0.03, w: 1.55, f: 0.5, sh: 0.9 },
    { n: 7, R: 0.205, sy: 1.2, y: -0.005, w: 1.35, f: 0.85, sh: 1.0 },
  ];
  const list = [];
  rings.forEach((r, ri) => { for (let k = 0; k < r.n; k++) list.push(rosePetalGeo(r.R, r.sy, r.y, r.w, r.f, ri * 0.95 + k * 6.283 / r.n + (Math.random() - 0.5) * 0.2, r.sh)); });
  const cap = new THREE.SphereGeometry(0.085, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5); cap.scale(1, 1.5, 1); cap.translate(0, 0.09, 0);
  const cc = new Float32Array(cap.attributes.position.count * 3).fill(0.46); cap.setAttribute('color', new THREE.BufferAttribute(cc, 3));
  list.push(cap);
  return mergeGeos(list);
}
(function buildBouquet() {
  const R = 1.55, ALPHA = THREE.MathUtils.degToRad(70);
  const pinks = [0xff8fb4, 0xff9cc0, 0xf577a6, 0xffb0cd, 0xee6a9c, 0xff86b0, 0xffc1d6];
  const roseMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide, sheen: 1, sheenColor: new THREE.Color(0xffc4da), sheenRoughness: 0.45 });
  const roses = new THREE.InstancedMesh(roseGeometry(), roseMat, ROSES);
  const sepalG = new THREE.SphereGeometry(0.11, 12, 8); sepalG.scale(1, 0.55, 1); sepalG.translate(0, -0.06, 0);
  const sepals = new THREE.InstancedMesh(sepalG, new THREE.MeshStandardMaterial({ color: 0x2f7a3e, roughness: 0.6 }), ROSES);
  bouquetInner.add(roses, sepals);
  const d = new THREE.Object3D(), up = new V3(0, 1, 0), dir = new V3(), q = new THREE.Quaternion(), qr = new THREE.Quaternion(), col = new THREE.Color();
  for (let i = 0; i < ROSES; i++) {
    const t = (i + 0.5) / ROSES, cosT = 1 - t * (1 - Math.cos(ALPHA)), sinT = Math.sqrt(1 - cosT * cosT), phi = i * 2.399963;
    dir.set(sinT * Math.cos(phi), cosT, sinT * Math.sin(phi));
    d.position.copy(dir).multiplyScalar(R);
    q.setFromUnitVectors(up, dir); qr.setFromAxisAngle(up, Math.random() * 6.28);
    d.quaternion.copy(q).multiply(qr).multiply(qr.setFromEuler(new THREE.Euler((Math.random() - 0.5) * 0.35, 0, (Math.random() - 0.5) * 0.35)));
    d.scale.setScalar(0.82 + Math.random() * 0.16); d.updateMatrix();
    roses.setMatrixAt(i, d.matrix); sepals.setMatrixAt(i, d.matrix);
    col.setHex(pinks[(Math.random() * pinks.length) | 0]).offsetHSL((Math.random() - 0.5) * 0.015, 0, (Math.random() - 0.5) * 0.05);
    roses.setColorAt(i, col);
  }
  // листья
  const ls = new THREE.Shape(); ls.moveTo(0, 0); ls.quadraticCurveTo(0.2, 0.22, 0, 0.78); ls.quadraticCurveTo(-0.2, 0.22, 0, 0);
  const leafG = new THREE.ShapeGeometry(ls, 10); const lp = leafG.attributes.position;
  for (let i = 0; i < lp.count; i++) lp.setZ(i, -0.35 * lp.getX(i) * lp.getX(i) + 0.12 * lp.getY(i) * lp.getY(i));
  leafG.computeVertexNormals();
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f8048, roughness: 0.5, side: THREE.DoubleSide });
  const LEAVES = 34, leaves = new THREE.InstancedMesh(leafG, leafMat, LEAVES), dir2 = new V3(), axis = new V3();
  for (let i = 0; i < LEAVES; i++) {
    const th = ALPHA - 0.05 + Math.random() * 0.1, ph = (i / LEAVES) * 6.283 + Math.random() * 0.15;
    dir.set(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph));
    dir2.set(Math.sin(th + 0.7) * Math.cos(ph), Math.cos(th + 0.7), Math.sin(th + 0.7) * Math.sin(ph));
    axis.copy(dir2).sub(dir).normalize();
    d.position.copy(dir).multiplyScalar(R * 1.0);
    const zA = dir.clone().addScaledVector(axis, -dir.dot(axis)).normalize(), xA = axis.clone().cross(zA).normalize();
    zA.copy(xA).cross(axis);
    d.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xA, axis, zA));
    d.scale.setScalar(0.7 + Math.random() * 0.3); d.updateMatrix();
    leaves.setMatrixAt(i, d.matrix);
  }
  bouquetInner.add(leaves);
  // гипсофила
  const gyp = new THREE.InstancedMesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshStandardMaterial({ color: 0xfff6fa, roughness: 0.8 }), 160);
  for (let i = 0; i < 160; i++) {
    const th = Math.random() * (ALPHA + 0.12), ph = Math.random() * 6.283;
    dir.set(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph));
    d.position.copy(dir).multiplyScalar(R * (1.04 + Math.random() * 0.08)); d.quaternion.identity(); d.scale.setScalar(0.7 + Math.random() * 0.8); d.updateMatrix();
    gyp.setMatrixAt(i, d.matrix);
  }
  bouquetInner.add(gyp);
  // гофрированная обёртка
  const paperG = new THREE.CylinderGeometry(1.42, 0.1, 2.5, 72, 14, true), pp = paperG.attributes.position;
  for (let i = 0; i < pp.count; i++) {
    const x = pp.getX(i), z = pp.getZ(i), y = pp.getY(i), a = Math.atan2(z, x), k = (y + 1.25) / 2.5;
    const f = 1 + 0.045 * Math.sin(a * 11) * (0.4 + k);
    pp.setX(i, x * f); pp.setZ(i, z * f);
    if (k > 0.99) pp.setY(i, y + 0.07 * Math.sin(a * 11 + 1));
  }
  paperG.computeVertexNormals();
  const paperOut = new THREE.Mesh(paperG, new THREE.MeshStandardMaterial({ color: 0xfff1f4, roughness: 0.8, emissive: 0x3a1a24, side: THREE.FrontSide }));
  const paperIn = new THREE.Mesh(paperG, new THREE.MeshStandardMaterial({ color: 0xe79ab8, roughness: 0.7, side: THREE.BackSide }));
  paperOut.position.y = paperIn.position.y = -0.7;
  bouquetInner.add(paperOut, paperIn);
  // атласная лента с бантом
  const ribMat = new THREE.MeshPhysicalMaterial({ color: 0xd81b60, roughness: 0.25, sheen: 1, sheenColor: new THREE.Color(0xff80ab) });
  const rib = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.07, 10, 56), ribMat); rib.rotation.x = Math.PI / 2; rib.scale.set(1, 1, 1.4); rib.position.y = -0.5; bouquetInner.add(rib);
  const bow = new THREE.Group(); bow.position.set(0, -0.48, 0.98); bouquetInner.add(bow);
  [-1, 1].forEach((sd) => {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.055, 10, 28), ribMat); loop.scale.set(1.15, 1.35, 0.55); loop.position.set(sd * 0.23, 0.04, 0); loop.rotation.z = sd * 0.5; bow.add(loop);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.55, 0.025), ribMat); tail.position.set(sd * 0.14, -0.3, 0); tail.rotation.z = sd * 0.22; bow.add(tail);
  });
  bow.add(new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), ribMat));
})();
const bq = { t: 0 };

// лепестки
const NP = 280;
const petalGeo = new THREE.SphereGeometry(0.1, 10, 8); petalGeo.scale(1, 0.12, 0.72);
const petals = new THREE.InstancedMesh(petalGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }), NP);
petals.visible = false; petals.frustumCulled = false; scene.add(petals);
const pData = [];
(function () {
  const pinks = [0xff6fa5, 0xff8fb8, 0xf0508f, 0xffa6c9, 0xffc2d9];
  const c = new THREE.Color();
  for (let i = 0; i < NP; i++) {
    petals.setColorAt(i, c.setHex(pinks[i % pinks.length]));
    pData.push({ p: new V3(), v: new V3(), r: new V3(), s: new V3(), ph: Math.random() * 6.28, sc: 0.8 + Math.random() * 0.9 });
  }
})();
const dummy = new THREE.Object3D();

// осколки-сердечки и ударная волна
const shards = [];
const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 64), new THREE.MeshBasicMaterial({ color: 0xff7aa8, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
ring.visible = false; scene.add(ring);
let ringT = 0;

function finale() {
  if (finaleDone) return;
  finaleDone = true;
  const c = heartGroup.position.clone();
  heartGroup.visible = false;
  for (let i = 0; i < 40; i++) {
    const m = new THREE.Mesh(heartGeo, heartMat);
    const sc = 0.04 + Math.random() * 0.09; m.scale.setScalar(sc);
    m.position.copy(c).add(new V3((Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.4));
    const v = new V3(Math.random() - 0.5, Math.random() - 0.35, Math.random() * 0.4).normalize().multiplyScalar(3 + Math.random() * 6);
    scene.add(m);
    shards.push({ m, v, spin: new V3(Math.random() * 6, Math.random() * 6, Math.random() * 6), life: 0, sc });
  }
  petals.visible = true;
  pData.forEach((d) => {
    d.p.copy(c).add(new V3((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.4));
    d.v.set(Math.random() - 0.5, Math.random() - 0.4, Math.random() * 0.9 - 0.1).normalize().multiplyScalar(3 + Math.random() * 11);
    d.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    d.s.set((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
  });
  ring.visible = true; ringT = 0; ring.position.copy(c); ring.position.z += 0.3;
  for (let i = 0; i < 3; i++) burst(c.clone(), 0);
  bq.t = 0; bouquet.visible = true;
  shake = 0.7; flashA = 1;
  setBanner(FINAL_TEXT);
  $('again').style.display = 'block';
  $('frames').classList.add('on');
  updateHint();
}

function resetAll() {
  lockUntil = 0;
  finaleDone = false; hits = 0; combo = 0; started = true;
  $('count').textContent = '0'; $('combo').classList.remove('on');
  heartGroup.visible = true; bouquet.visible = false; petals.visible = false; ring.visible = false;
  shards.forEach((p) => scene.remove(p.m)); shards.length = 0;
  hs.off.set(0, 0, 0); hs.vel.set(0, 0, 0);
  ov.textTarget = 0; ov.textA = 0; ov.crackA = 0; ov.crackN = 0; ov.healing = false; ov.regrowT = -1; ov.fadeT = -1; heartMat.opacity = 1;
  heartShell.visible = true; heartShell.scale.setScalar(1);
  setBanner(''); $('again').style.display = 'none'; $('frames').classList.remove('on'); updateHint();
}
$('again').addEventListener('pointerdown', (e) => e.stopPropagation());
$('again').addEventListener('click', (e) => { e.stopPropagation(); resetAll(); });

const elastic = (x) => (x >= 1 ? 1 : Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * (2 * Math.PI) / 3) + 1);
function updateFinale(dt, now) {
  updateHeartOverlay(dt, now);
  // осколки
  for (let i = shards.length - 1; i >= 0; i--) {
    const s = shards[i];
    if (s.delay > 0) { s.delay -= dt; s.m.visible = s.delay <= 0; continue; }
    s.life += dt;
    s.v.y -= 6 * dt; s.m.position.addScaledVector(s.v, dt);
    s.m.rotation.x += s.spin.x * dt; s.m.rotation.y += s.spin.y * dt; s.m.rotation.z += s.spin.z * dt;
    const k = Math.max(0, 1 - Math.max(0, s.life - 1.1) / 0.7);
    s.m.scale.setScalar(s.sc * k);
    if (k <= 0) { scene.remove(s.m); shards.splice(i, 1); }
  }
  if (ring.visible) {
    ringT += dt;
    const k = ringT / 0.7;
    ring.scale.setScalar(0.3 + k * 9); ring.material.opacity = Math.max(0, 1 - k);
    if (k >= 1) ring.visible = false;
  }
  if (!finaleDone) return;
  // букет
  bq.t += dt;
  const sc = elastic(Math.min(bq.t / 1.4, 1)) * 0.88 * (1 - 0.08 * hs.squash);
  bouquet.scale.setScalar(Math.max(sc, 0.001));
  bouquet.position.set(heartGroup.position.x, heartGroup.position.y - 0.5, heartGroup.position.z);
  bouquet.rotation.z = hs.rot;
  bouquetInner.rotation.y = Math.sin(now * 0.6) * 0.35;
  // лепестки
  for (let i = 0; i < NP; i++) {
    const d = pData[i];
    d.v.y -= 1.4 * dt;
    const drag = Math.max(0, 1 - 0.9 * dt); d.v.multiplyScalar(drag);
    if (d.v.y < -1.1) d.v.y = -1.1 + (d.v.y + 1.1) * 0.9;
    d.p.x += (d.v.x + Math.sin(now * 2 + d.ph) * 0.5) * dt;
    d.p.y += d.v.y * dt;
    d.p.z += d.v.z * dt;
    d.r.addScaledVector(d.s, dt);
    if (d.p.y < -4.2 || d.p.z > 9 || Math.abs(d.p.x) > 14) {
      d.p.set((Math.random() - 0.5) * 12, 4.6 + Math.random() * 1.5, (Math.random() - 0.5) * 4);
      d.v.set((Math.random() - 0.5) * 0.6, -0.3 - Math.random() * 0.5, 0);
    }
    dummy.position.copy(d.p); dummy.rotation.set(d.r.x, d.r.y, d.r.z); dummy.scale.setScalar(d.sc);
    dummy.updateMatrix(); petals.setMatrixAt(i, dummy.matrix);
  }
  petals.instanceMatrix.needsUpdate = true;
}

// ───────────────────────── милые минипиги на чёрных мини-BMW ─────────────────────────
const PINK = new THREE.MeshStandardMaterial({ color: 0xffa9c6, roughness: 0.6 });
const PINK_D = new THREE.MeshStandardMaterial({ color: 0xff86ae, roughness: 0.6 });
const BLACK_CAR = new THREE.MeshPhysicalMaterial({ color: 0x0c0c10, metalness: 0.55, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05 });
const CHROME = new THREE.MeshStandardMaterial({ color: 0xdfe3ea, metalness: 1, roughness: 0.15 });
const TIRE = new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.9 });
const GLASS = new THREE.MeshPhysicalMaterial({ color: 0x5a7aa8, transparent: true, opacity: 0.16, roughness: 0.05, side: THREE.DoubleSide });
const BLK = new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.5 });

// дорога позади
(function () {
  const road = new THREE.Mesh(new THREE.PlaneGeometry(48, 5.8), new THREE.MeshStandardMaterial({ color: 0x2b2336, roughness: 0.85, emissive: 0x120a1c }));
  road.rotation.x = -Math.PI / 2; road.position.set(0, FLOOR_Y + 0.004, -5.2); road.receiveShadow = true; scene.add(road);
  const edge = new THREE.MeshBasicMaterial({ color: 0xff6aa2 });
  [-2.3, -8.1].forEach((z) => { const e = new THREE.Mesh(new THREE.PlaneGeometry(48, 0.07), edge); e.rotation.x = -Math.PI / 2; e.position.set(0, FLOOR_Y + 0.008, z); scene.add(e); });
  const dash = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.8, 0.07), new THREE.MeshBasicMaterial({ color: 0xeee6f8, transparent: true, opacity: 0.75 }), 64);
  const d = new THREE.Object3D(); let n = 0;
  [-4.27, -6.13].forEach((z) => { for (let i = 0; i < 32; i++) { d.position.set(-24 + i * 1.5 + 0.4, FLOOR_Y + 0.008, z); d.rotation.set(-Math.PI / 2, 0, 0); d.updateMatrix(); dash.setMatrixAt(n++, d.matrix); } });
  scene.add(dash);
})();

function buildPigCar(kind) {
  const car = new THREE.Group();
  // кузов: профиль, выдавленный по ширине
  const sh = new THREE.Shape();
  const P = [[-0.58, 0.12], [0.58, 0.12], [0.64, 0.22], [0.63, 0.34], [0.34, 0.43], [-0.2, 0.46], [-0.52, 0.47], [-0.64, 0.38], [-0.65, 0.22]];
  sh.moveTo(P[0][0], P[0][1]); P.slice(1).forEach(([x, y]) => sh.lineTo(x, y)); sh.closePath();
  const bg = new THREE.ExtrudeGeometry(sh, { depth: 0.8, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.07, bevelSegments: 6, curveSegments: 8 });
  bg.translate(0, 0, -0.4); bg.rotateY(-Math.PI / 2);
  const body = new THREE.Mesh(bg, BLACK_CAR); body.castShadow = true; car.add(body);
  const box = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; car.add(b); return b; };
  // салон, сиденье, приборка, руль, лобовое стекло
  box(0.62, 0.03, 0.55, BLK, 0, 0.485, -0.1);
  const seatM = new THREE.MeshStandardMaterial({ color: 0x5a2f2f, roughness: 0.7 });
  box(0.56, 0.22, 0.09, seatM, 0, 0.6, -0.4);
  box(0.66, 0.1, 0.12, BLK, 0, 0.5, 0.25);
  const wheelS = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.016, 8, 20), BLK); wheelS.position.set(0, 0.64, 0.16); wheelS.rotation.x = -0.9; car.add(wheelS);
  const ws = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.24), GLASS); ws.position.set(0, 0.6, 0.22); ws.rotation.x = -0.85; car.add(ws);
  box(0.8, 0.025, 0.025, CHROME, 0, 0.71, 0.14).rotation.x = -0.85;
  // колёса
  const wheels = [];
  [[-0.5, 0.4], [0.5, 0.4], [-0.5, -0.4], [0.5, -0.4]].forEach(([x, z]) => {
    const piv = new THREE.Group(); piv.position.set(x, 0.22, z); car.add(piv);
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.17, 28), TIRE); t.rotation.z = Math.PI / 2; t.castShadow = true; piv.add(t);
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.18, 14), CHROME); r.rotation.z = Math.PI / 2; piv.add(r);
    wheels.push(piv);
  });
  // BMW-стиль: «ноздри» решётки и фары с «ангельскими глазками»
  [-1, 1].forEach((sd) => {
    box(0.16, 0.13, 0.02, CHROME, sd * 0.09, 0.27, 0.735);
    box(0.13, 0.1, 0.03, BLK, sd * 0.09, 0.27, 0.745);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 10), new THREE.MeshStandardMaterial({ color: 0xfff4c2, emissive: 0xffe48a, emissiveIntensity: 1.2 }));
    hl.scale.set(1, 0.8, 0.5); hl.position.set(sd * 0.34, 0.33, 0.7); car.add(hl);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.012, 6, 20), new THREE.MeshBasicMaterial({ color: 0xffffff })); ring.position.set(sd * 0.34, 0.33, 0.745); car.add(ring);
    box(0.16, 0.06, 0.02, new THREE.MeshStandardMaterial({ color: 0xff2a2a, emissive: 0xaa0000, emissiveIntensity: 0.8 }), sd * 0.34, 0.33, -0.72);
  });
  // поросёнок за рулём
  const pig = new THREE.Group(); pig.position.set(0, 0.5, -0.1); pig.scale.setScalar(1.12); car.add(pig);
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.19, 20, 14), PINK); torso.scale.set(1, 1.05, 0.9); torso.position.y = 0.12; pig.add(torso);
  const head = new THREE.Group(); head.position.set(0, 0.46, 0.06); pig.add(head);
  const hm = new THREE.Mesh(new THREE.SphereGeometry(0.25, 28, 20), PINK); hm.scale.set(1.05, 0.95, 0.95); head.add(hm);
  const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.08, 20), PINK_D); snout.rotation.x = Math.PI / 2; snout.position.set(0, -0.04, 0.23); head.add(snout);
  [-1, 1].forEach((sd) => {
    const n = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), new THREE.MeshBasicMaterial({ color: 0x7a2a45 })); n.scale.set(0.8, 1.3, 0.5); n.position.set(sd * 0.04, -0.04, 0.275); head.add(n);
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.034, 12, 10), new THREE.MeshBasicMaterial({ color: 0x111111 })); e.position.set(sd * 0.1, 0.07, 0.2); head.add(e);
    const gl = new THREE.Mesh(new THREE.SphereGeometry(0.01, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffffff })); gl.position.set(sd * 0.1 + 0.01, 0.085, 0.228); head.add(gl);
    const ch = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff6f9c, transparent: true, opacity: 0.5 })); ch.scale.set(1, 0.6, 0.3); ch.position.set(sd * 0.16, -0.03, 0.18); head.add(ch);
    const hoof = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), PINK_D); hoof.position.set(sd * 0.1, 0.2, 0.2); pig.add(hoof);
  });
  const ears = [-1, 1].map((sd) => {
    const g = new THREE.Group(); g.position.set(sd * 0.14, 0.2, 0.0); head.add(g);
    const c = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.15, 12), PINK_D); c.position.y = 0.06; g.add(c);
    g.rotation.set(0.5, 0, -sd * 0.7); return g;
  });
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.007, 6, 14, Math.PI), new THREE.MeshBasicMaterial({ color: 0x7a2a45 })); smile.position.set(0, -0.12, 0.2); smile.rotation.z = Math.PI; head.add(smile);
  // аксессуары
  if (kind === 0) {                                                  // бантик
    const bm = new THREE.MeshStandardMaterial({ color: 0xff3d7f, roughness: 0.4 });
    [-1, 1].forEach((sd) => { const c = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.11, 10), bm); c.rotation.z = -sd * Math.PI / 2; c.position.set(0.2 + sd * 0.06 - 0.06 + 0.06, 0.22, 0.1); head.add(c); });
    const k = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), bm); k.position.set(0.2, 0.22, 0.1); head.add(k);
  } else if (kind === 1) {                                           // очки
    const gm = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.1, metalness: 0.5 });
    [-1, 1].forEach((sd) => { const l = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.085, 0.02), gm); l.position.set(sd * 0.1, 0.07, 0.235); head.add(l); });
    const br = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.012, 0.012), gm); br.position.set(0, 0.085, 0.24); head.add(br);
  } else if (kind === 2) {                                           // праздничный колпак
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.26, 16), new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.5 }));
    hat.position.set(0, 0.3, 0.02); hat.rotation.x = 0.15; head.add(hat);
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), new THREE.MeshStandardMaterial({ color: 0xff3d7f })); pom.position.set(0, 0.44, 0.06); head.add(pom);
  } else {                                                           // красный шарфик
    const sc = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.05, 10, 24), new THREE.MeshStandardMaterial({ color: 0xd81b60, roughness: 0.8 })); sc.rotation.x = Math.PI / 2; sc.position.y = -0.2; head.add(sc);
  }
  return { car, wheels, head, ears, pig };
}

const pigCars = [];
const carLanes = [-3.33, -5.2, -7.07];
[
  { lane: 0, dir: 1, speed: 1.5, kind: 0, x: -9 }, { lane: 1, dir: -1, speed: 1.1, kind: 1, x: 6 },
  { lane: 2, dir: 1, speed: 1.9, kind: 2, x: 1 }, { lane: 1, dir: -1, speed: 1.1, kind: 3, x: -8 },
].forEach((c, i) => {
  const o = buildPigCar(c.kind), g = o.car;
  g.scale.setScalar(1.75);
  g.rotation.y = c.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
  g.position.set(c.x, FLOOR_Y + 0.01, carLanes[c.lane]);
  scene.add(g);
  pigCars.push(Object.assign(o, c, { phase: i * 1.7, heartT: 0.6 * i }));
});
function updatePigCars(dt, now) {
  pigCars.forEach((c) => {
    const g = c.car;
    g.position.x += c.dir * c.speed * dt;
    if (g.position.x > 15) g.position.x = -15; else if (g.position.x < -15) g.position.x = 15;
    c.wheels.forEach((w) => { w.rotation.x += c.speed * dt / 0.385; });
    const t = now * 6 + c.phase;
    g.position.y = FLOOR_Y + 0.01 + Math.abs(Math.sin(t)) * 0.025;
    g.rotation.z = Math.sin(t * 0.5) * 0.01;
    c.head.rotation.z = Math.sin(t * 0.8) * 0.07; c.head.position.y = 0.46 + Math.sin(t) * 0.012;
    c.ears.forEach((e, k) => { e.rotation.x = 0.5 + Math.sin(t * 1.4 + k) * 0.25; });
    c.heartT -= dt;
    if (c.heartT <= 0) {
      c.heartT = 1.2 + Math.random() * 1.2;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.heart, transparent: true, depthWrite: false }));
      sp.position.set(g.position.x, g.position.y + 1.7, g.position.z); sp.scale.set(0.32, 0.32, 1);
      scene.add(sp); sprites.push({ s: sp, v: new V3(-c.dir * 0.4, 2.2, 0), life: 0, max: 1.0 });
    }
  });
}

// ───────────────────────── кадр ─────────────────────────
const clock = new THREE.Clock();
const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
window.addEventListener('pointermove', (e) => { mouse.tx = e.clientX / innerWidth - 0.5; mouse.ty = e.clientY / innerHeight - 0.5; });

const vS = new V3(), vT = new V3(), vE = new V3(), vW = new V3(), vD = new V3(), vP = new V3(), vA = new V3(), vB = new V3();
const mat4 = new THREE.Matrix4();
function orient(obj, A, B, zref) {
  const y = vA.copy(B).sub(A).normalize();
  const x = vB.copy(y).cross(zref).normalize();
  const z = new V3().copy(x).cross(y);
  mat4.makeBasis(x, y, z);
  obj.quaternion.setFromRotationMatrix(mat4);
  obj.position.copy(A).add(B).multiplyScalar(0.5);
}

function updateArm(arm, now) {
  const p = arm.p;
  // плечо в мире
  vS.set(arm.side * 1.07, 1.34, 0); torso.localToWorld(vS);
  // поза «стойка»: кулаки у подбородка
  const guard = new V3(arm.side * 0.66, 1.18, 0.62).clone();
  torso.localToWorld(guard);
  // цель удара — поверхность сердца
  const contact = new V3(1.75, 0.3 + (arm.side === 1 ? 0.12 : -0.12), arm.side * 0.28 + 0.05).add(heartGroup.position);
  vT.copy(guard).lerp(contact, p);
  // полюс (куда смотрит локоть): вниз и наружу, при ударе — вниз/наружу чуть меньше
  vP.set(arm.side * 0.9, -1.0, -0.15 + 0.4 * p);
  vP.transformDirection(torso.matrixWorld);
  // IK
  vD.copy(vT).sub(vS);
  const dist = Math.min(vD.length(), L1 + L2 - 0.002);
  vD.normalize();
  const a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(L1 * L1 - a * a, 0));
  const perp = vP.sub(vD.clone().multiplyScalar(vP.dot(vD))).normalize();
  vE.copy(vS).addScaledVector(vD, a).addScaledVector(perp, h);
  vW.copy(vS).addScaledVector(vD, dist);
  // подтягиваем запястье к L2 от локтя (на случай численных погрешностей)
  const out = new V3(arm.side, 0, 0).transformDirection(torso.matrixWorld);
  orient(arm.upper, vS, vE, perp);
  orient(arm.fore, vE, vW, out);
  arm.joint.position.copy(vE);
  // момент попадания
  if (arm.t >= 0 && !arm.hit && arm.t >= T_EXT * 0.92) { arm.hit = true; onHit(arm, now); }
}

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const needW = 3.7, needH = 3.7;
  camera.userData.dist = Math.max(needH / t, needW / (t * camera.aspect));
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const now = clock.elapsedTime;

  mouse.x += (mouse.tx - mouse.x) * 0.05; mouse.y += (mouse.ty - mouse.y) * 0.05;
  // удары
  let pmax = 0;
  arms.forEach((a) => {
    if (a.t >= 0) { if (!hold) a.t += dt; if (a.t > T_TOTAL) { a.t = -1; } }
    a.p = punchCurve(a.t);
    pmax = Math.max(pmax, a.p);
  });
  const twist = -0.5 * (armL.p - armR.p);
  torso.rotation.y = twist + Math.sin(now * 1.3) * 0.02;
  torso.rotation.x = 0.1 * pmax + 0.04;
  hips.rotation.y = twist * -0.25;
  const idleBob = Math.sin(now * 3.2) * 0.035;
  root.position.copy(ROOT_BASE).addScaledVector(FACE_DIR, 0.62 * pmax);
  root.position.y += idleBob - 0.1 * pmax;
  hips.position.y = 1.6;
  chestBreath.scale.set(1 + Math.sin(now * 1.6) * 0.006, 1 + Math.sin(now * 1.6) * 0.012, 1);
  head.rotation.y = 0.62 - twist * 0.9 + Math.sin(now * 0.9) * 0.03;
  head.rotation.x = -0.02 + 0.05 * pmax;

  root.updateMatrixWorld(true);
  arms.forEach((a) => updateArm(a, now));

  // сердце: пружинная физика
  const bu = finaleDone ? 0 : THREE.MathUtils.clamp((hits - 15) / 5, 0, 1);
  const beat = 1 + (0.045 + 0.04 * bu) * Math.pow(Math.max(0, Math.sin(now * (5.2 + 9 * bu))), 6) + 0.02 * Math.sin(now * 2);
  hs.vel.addScaledVector(hs.off, -70 * dt).multiplyScalar(1 - 3.2 * dt);
  hs.off.addScaledVector(hs.vel, dt);
  hs.rotV += (-hs.rot * 60 - hs.rotV * 3.5) * dt; hs.rot += hs.rotV * dt;
  hs.squashV += (-hs.squash * 220 - hs.squashV * 11) * dt; hs.squash += hs.squashV * dt;
  hs.glow = Math.max(0, hs.glow - dt * 2.4);
  heartGroup.position.copy(heartBase).add(hs.off);
  heartGroup.position.y += Math.sin(now * 1.4) * 0.07;
  heartGroup.position.x += (Math.random() - 0.5) * 0.07 * bu; heartGroup.position.y += (Math.random() - 0.5) * 0.07 * bu;
  heartGroup.rotation.z = hs.rot; heartGroup.rotation.y = Math.sin(now * 0.8) * 0.18 + hs.off.x * -0.2;
  const sq = hs.squash;
  const HS = 1.2;
  heartGroup.scale.set(HS * beat * (1 - 0.2 * sq), HS * beat * (1 + 0.1 * sq), HS * beat * (1 + 0.1 * sq));
  heartMat.emissiveIntensity = 0.12 + hs.glow * 1.2 + (beat - 1) * 2 + bu * 0.6;
  heartLight.intensity = 4 + hs.glow * 30;
  heartLight.position.set(heartGroup.position.x, heartGroup.position.y + 0.5, 2);

  // частицы
  for (let i = sprites.length - 1; i >= 0; i--) {
    const p = sprites[i];
    p.life += dt;
    p.v.y -= 7 * dt;
    p.s.position.addScaledVector(p.v, dt);
    p.s.material.opacity = Math.max(0, 1 - p.life / p.max);
    if (p.life > p.max) { scene.remove(p.s); p.s.material.dispose(); sprites.splice(i, 1); }
  }

  updateFinale(dt, now);
  updatePigCars(dt, now);
  // комбо гаснет
  if (combo && now - lastHit > 1.2) { combo = 0; $('combo').classList.remove('on'); }
  // вспышка
  flashA = Math.max(0, flashA - dt * 3);
  $('flash').style.opacity = flashA;

  // камера
  shake = Math.max(0, shake - dt * 1.2);
  const d = camera.userData.dist;
  camera.position.set(mouse.x * 1.6 + (Math.random() - 0.5) * shake, 0.2 - mouse.y * 0.6 + (Math.random() - 0.5) * shake, d);
  camera.lookAt(0.5, -0.5, 0);

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
let hold = false;
updateHint();
window.__game = { hold: (v) => { hold = v; }, arms, punch, hits: () => hits };
requestAnimationFrame(frame);
})();
