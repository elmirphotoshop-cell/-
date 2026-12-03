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
key.shadow.mapSize.set(1024, 1024);
key.shadow.camera.left = -7; key.shadow.camera.right = 7;
key.shadow.camera.top = 7; key.shadow.camera.bottom = -7;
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
  color: 0xe0123f, roughness: 0.22, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.1,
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

const gloveBtn = $('gloves');
let glovesOn = true;
function applyGloves() {
  arms.forEach((a) => { a.glove.visible = glovesOn; a.fist.visible = !glovesOn; });
  gloveBtn.textContent = glovesOn ? '🥊 Перчатки: вкл' : '🥊 Перчатки: выкл';
}
gloveBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
gloveBtn.addEventListener('click', (e) => { e.stopPropagation(); glovesOn = !glovesOn; applyGloves(); });
applyGloves();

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
const musicBtn = $('musicBtn');
function paintMusicBtn() { musicBtn.textContent = musicOn ? '🔊 Музыка' : '🔇 Музыка'; }
musicBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
musicBtn.addEventListener('click', (e) => {
  e.stopPropagation(); musicOn = !musicOn;
  if (musicOn) { if (!musicStarted) startMusic(); else music.play(); } else music.pause();
  paintMusicBtn();
});
paintMusicBtn();
let nextSide = 1;
let hits = 0, combo = 0, lastHit = -10, started = false;
function punch() {
  const arm = nextSide === 1 ? armL : armR;
  nextSide *= -1;
  arm.t = 0; arm.hit = false;
  startMusic();
  if (typeof ov !== 'undefined' && ov.textTarget) hideText();
  if (!started) { started = true;  }
}
window.addEventListener('pointerdown', (e) => { if (e.target === gloveBtn || e.target === musicBtn) return; punch(); });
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
  'Желаю тебе всего наилучшего, чтоб ты получила всё, чего ты хочешь добиться',
];
const ov = { regrowT: -1, crackN: 0, crackA: 0, healing: false, textA: 0, textTarget: 0, shownAt: 0, paths: [] };
function makeOverlay(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { c, g: c.getContext('2d'), t };
}
const crackO = makeOverlay(512, 512), textO = makeOverlay(1024, 1024);
function overlayPlane(o, size, y, z) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: o.t, transparent: true, depthWrite: false, opacity: 0, toneMapped: false }));
  m.position.set(0, y, z); m.renderOrder = 3; m.visible = false; heartGroup.add(m); return m;
}
const crackPlane = overlayPlane(crackO, 2.9, 0, 0.63);
const textPlane = overlayPlane(textO, 2.0, 0.1, 0.64);

function genCracks() {
  const spots = [[-0.55, 0.45], [0.55, 0.5], [0.05, -0.15], [-0.4, -0.45], [0.5, -0.3]];
  for (let i = spots.length - 1; i > 0; i--) { const k = (Math.random() * (i + 1)) | 0; [spots[i], spots[k]] = [spots[k], spots[i]]; }
  return spots.map(([x, y]) => {
    x += (Math.random() - 0.5) * 0.2; y += (Math.random() - 0.5) * 0.2;
    const r = 0.27 + Math.random() * 0.1, n = 9, rot = Math.random() * 6.28, pts = [];
    for (let i = 0; i < n; i++) {
      const a = rot + (i / n) * 6.283, rr = r * (0.65 + Math.random() * 0.5);
      pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
    }
    return { x, y, r, pts };
  });
}
function drawCracks(n) {          // выбоины на месте отколовшейся корочки
  const g = crackO.g, U = 512 / 2.9; g.clearRect(0, 0, 512, 512);
  g.lineJoin = 'round';
  for (let i = 0; i < n; i++) {
    const h = ov.paths[i], cx = 256 + h.x * U, cy = 256 - h.y * U;
    const path = () => { g.beginPath(); h.pts.forEach(([px, py], k) => (k ? g.lineTo : g.moveTo).call(g, cx + px * U, cy - py * U)); g.closePath(); };
    g.save();
    path(); g.shadowColor = 'rgba(255,255,255,.8)'; g.shadowBlur = 10; g.strokeStyle = 'rgba(255,225,235,.95)'; g.lineWidth = 7; g.stroke();   // светлый скол по краю
    g.restore();
    path(); const gr = g.createRadialGradient(cx, cy, 2, cx, cy, h.r * U * 1.1);
    gr.addColorStop(0, '#ffc9de'); gr.addColorStop(0.7, '#ff94bd'); gr.addColorStop(1, '#f0629a');
    g.fillStyle = gr; g.fill();
    path(); g.strokeStyle = 'rgba(120,0,40,.9)'; g.lineWidth = 3; g.stroke();
    // мелкие трещинки от выбоины
    g.strokeStyle = 'rgba(130,10,55,.75)'; g.lineWidth = 2;
    for (let k = 0; k < 4; k++) {
      const a = Math.random() * 6.28, l0 = h.r * U * 0.9, l1 = l0 + 10 + Math.random() * 22;
      g.beginPath(); g.moveTo(cx + Math.cos(a) * l0, cy + Math.sin(a) * l0);
      g.lineTo(cx + Math.cos(a + 0.2) * (l0 + l1) / 2, cy + Math.sin(a + 0.2) * (l0 + l1) / 2);
      g.lineTo(cx + Math.cos(a - 0.1) * l1, cy + Math.sin(a - 0.1) * l1); g.stroke();
    }
  }
  crackO.t.needsUpdate = true;
}
// осколки корочки, которые отваливаются от сердца
const chipGeos = [new THREE.TetrahedronGeometry(1), new THREE.IcosahedronGeometry(1, 0), new THREE.OctahedronGeometry(1)].flatMap((g0) =>
  [0, 1].map(() => { const g = g0.clone(); g.scale(0.8 + Math.random() * 0.5, 0.35 + Math.random() * 0.3, 0.7 + Math.random() * 0.5); return g; }));
const chipMat = new THREE.MeshPhysicalMaterial({ color: 0xe0123f, roughness: 0.28, clearcoat: 1, emissive: 0x550010, emissiveIntensity: 0.5 });
function spawnChips(hole, n, big) {
  const c = new V3(hole ? hole.x : 0, hole ? hole.y : 0.1, 0.62);
  heartGroup.localToWorld(c);
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(chipGeos[(Math.random() * chipGeos.length) | 0], chipMat);
    const sc = (big ? 0.05 : 0.06) + Math.random() * (big ? 0.09 : 0.1); m.scale.setScalar(sc);
    const off = new V3((Math.random() - 0.5) * (big ? 1.6 : 0.5), (Math.random() - 0.5) * (big ? 1.4 : 0.5), 0);
    m.position.copy(c).add(off);
    const v = new V3(off.x * 2 + (Math.random() - 0.5) * 3, 0.5 + Math.random() * 3, 0.5 + Math.random() * 2);
    m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    scene.add(m);
    shards.push({ m, v, spin: new V3(Math.random() * 9, Math.random() * 9, Math.random() * 9), life: 0, sc });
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
  const W = 760, H = 620; let fs = 120, lines = [];
  for (; fs >= 30; fs -= 4) {
    g.font = '400 ' + fs + 'px Pacifico, "Marck Script", "Segoe Script", cursive';
    lines = wrapLines(g, text, W);
    if (lines.length * fs * 1.3 <= H && lines.every((l) => g.measureText(l).width <= W + 20)) break;
  }
  const lh = fs * 1.3, y0 = 512 - (lines.length - 1) * lh / 2;
  g.lineJoin = 'round'; g.lineWidth = Math.max(6, fs * 0.13); g.strokeStyle = 'rgba(176,30,98,.9)'; g.fillStyle = '#fff'; g.shadowColor = 'rgba(120,0,50,.45)'; g.shadowBlur = 10;
  lines.forEach((l, i) => { g.strokeText(l, 512, y0 + i * lh); g.fillText(l, 512, y0 + i * lh); });
  textO.t.needsUpdate = true;
}
function regrowShell() {
  if (heartShell.visible) return;
  heartShell.visible = true; heartShell.scale.setScalar(0.7); ov.regrowT = 0;
  burst(heartGroup.position.clone(), 0);
}
function hideText() { ov.textTarget = 0; regrowShell(); updateHint(); }

if (document.fonts && document.fonts.load) document.fonts.load('40px Pacifico', 'Зарина');
const pipsEl = $('pips');
for (let i = 0; i < 5; i++) pipsEl.appendChild(document.createElement('i'));
const plural = (n) => (n === 1 ? 'удар' : n < 5 ? 'удара' : 'ударов');
function updateHint() {
  const h = $('hint'), textShowing = ov.textTarget > 0;
  let msg, filled;
  const pos = hits ? (hits - 1) % 5 + 1 : 0;
  if (finaleDone) { msg = 'С днём рождения! 🌹 Кликай по букету — полетят лепестки. <b>«↺ Заново»</b> — начать сначала'; filled = 5; }
  else if (!hits) { msg = '👆 <b>Кликай или тапай по экрану</b> (или жми пробел) — боксёр будет бить по сердцу'; filled = 0; }
  else if (textShowing) { msg = '💌 Послание внутри сердца. <b>Кликни ещё раз</b>, чтобы продолжить'; filled = 5; }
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
    spawnChips(ov.paths[pos - 1], 7 + pos * 2, false);
    shake += 0.06 * pos;
  } else if (stage < 3) {
    drawText(STAGE_TEXTS[stage]);
    ov.paths.forEach((h) => spawnChips(h, 9, true)); spawnChips(null, 20, true);
    heartShell.visible = false; ov.crackA = 0; ov.crackN = 0; ov.healing = false; hs.squash = 1;
    ov.textTarget = 1; ov.shownAt = now;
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
  if (ov.healing) { ov.crackA = Math.max(0, ov.crackA - dt * 0.9); if (ov.crackA === 0) { ov.healing = false; ov.crackN = 0; } }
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
(function buildBouquet() {
  const R = 1.55, ALPHA = THREE.MathUtils.degToRad(70);
  const pinks = [0xff6fa5, 0xff8fb8, 0xf0508f, 0xffa6c9, 0xe83a7e, 0xff7eb0, 0xffb7d3];
  const layer = (r, th, sy, y, tint) => {
    const g = new THREE.SphereGeometry(r, 18, 10, 0, Math.PI * 2, 0, th);
    g.scale(1, sy, 1); g.translate(0, y, 0);
    const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: tint, roughness: 0.45, side: THREE.DoubleSide }), ROSES);
    bouquetInner.add(m); return m;
  };
  const layers = [
    layer(0.26, Math.PI * 0.62, 0.38, -0.07, 0xd9d9d9),
    layer(0.2, Math.PI * 0.58, 0.55, -0.03, 0xededed),
    layer(0.14, Math.PI * 0.55, 0.8, 0.0, 0xffffff),
    layer(0.075, Math.PI * 0.5, 1.2, 0.04, 0xffffff),
  ];
  const d = new THREE.Object3D(), up = new V3(0, 1, 0), dir = new V3(), q = new THREE.Quaternion(), qr = new THREE.Quaternion();
  const col = new THREE.Color();
  for (let i = 0; i < ROSES; i++) {
    const t = (i + 0.5) / ROSES;
    const cosT = 1 - t * (1 - Math.cos(ALPHA)), sinT = Math.sqrt(1 - cosT * cosT), phi = i * 2.399963;
    dir.set(sinT * Math.cos(phi), cosT, sinT * Math.sin(phi));
    d.position.copy(dir).multiplyScalar(R);
    q.setFromUnitVectors(up, dir);
    qr.setFromAxisAngle(up, Math.random() * 6.28);
    d.quaternion.copy(q).multiply(qr);
    d.scale.setScalar(0.9 + Math.random() * 0.2);
    d.updateMatrix();
    col.setHex(pinks[(Math.random() * pinks.length) | 0]).offsetHSL(0, 0, (Math.random() - 0.5) * 0.06);
    layers.forEach((m) => { m.setMatrixAt(i, d.matrix); m.setColorAt(i, col); });
  }
  // зелёные листья по краю
  const leafG = new THREE.SphereGeometry(0.3, 12, 8); leafG.scale(1, 0.12, 0.45);
  const leaves = new THREE.InstancedMesh(leafG, new THREE.MeshStandardMaterial({ color: 0x2f7a46, roughness: 0.6 }), 30);
  for (let i = 0; i < 30; i++) {
    const th = ALPHA + 0.14 + Math.random() * 0.1, ph = (i / 30) * 6.283 + Math.random() * 0.2;
    dir.set(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph));
    d.position.copy(dir).multiplyScalar(R * 1.02);
    q.setFromUnitVectors(new V3(0, 1, 0), dir);
    qr.setFromAxisAngle(new V3(0, 1, 0), ph);
    d.quaternion.copy(q).multiply(qr); d.scale.setScalar(1); d.updateMatrix();
    leaves.setMatrixAt(i, d.matrix);
  }
  bouquetInner.add(leaves);
  // обёртка и лента
  const paper = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 0.08, 2.4, 48, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xf7dbe6, roughness: 0.6, side: THREE.DoubleSide }));
  paper.position.y = -0.7; bouquetInner.add(paper);
  const ribbon = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.07, 10, 40), new THREE.MeshStandardMaterial({ color: 0xc2185b, roughness: 0.3 }));
  ribbon.rotation.x = Math.PI / 2; ribbon.position.y = -0.55; bouquetInner.add(ribbon);
  [-1, 1].forEach((sd) => { const b = new THREE.Mesh(sphere(0.2, 14, 10), ribbon.material); b.scale.set(1.3, 0.8, 0.6); b.position.set(sd * 0.22, -0.5, 0.82); bouquetInner.add(b); });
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
  finaleDone = false; hits = 0; combo = 0; started = true;
  $('count').textContent = '0'; $('combo').classList.remove('on');
  heartGroup.visible = true; bouquet.visible = false; petals.visible = false; ring.visible = false;
  shards.forEach((p) => scene.remove(p.m)); shards.length = 0;
  hs.off.set(0, 0, 0); hs.vel.set(0, 0, 0);
  ov.textTarget = 0; ov.textA = 0; ov.crackA = 0; ov.crackN = 0; ov.healing = false; ov.regrowT = -1;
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
    const s = shards[i]; s.life += dt;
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
