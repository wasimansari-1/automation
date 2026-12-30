import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createScreen } from './tv.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';

const BG = '#dfe3e6', CORRIDOR = 1, SPEED = 1.75;
const ROOMS = {
  ceo: { x: [-11, -1], z: [-7, 0], door: -2.4, seat: [-6.2, -5.1] },
  prerna: { x: [-1, 5], z: [-7, 0], door: 4.1, seat: [1.4, -4.7] },
  wasim: { x: [5, 11], z: [-7, 0], door: 6, seat: [8.4, -4.7] },
  varun: { x: [-11, -3.7], z: [2, 8], door: -4.8, seat: [-7.7, 4.4] },
  pratham: { x: [-3.7, 3.7], z: [2, 8], door: 2.6, seat: [-0.4, 4.4] },
  saloni: { x: [3.7, 11], z: [2, 8], door: 4.8, seat: [7.8, 4.4] },
};
const SLOTS = [0, 0.84, -0.84, 1.68, -1.68]; // CEO ke saamne khade hone ki jagah, beech se shuru
const HUDDLE = { wasim: 0.1, varun: 1, pratham: 1.9, saloni: 2.8 }; // manager ki meeting

const mats = new Map(), geos = new Map();
const mat = (color, o = {}) => { const k = color + JSON.stringify(o); if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o })); return mats.get(k); };
const unit = new THREE.BoxGeometry(1, 1, 1);
function put(parent, geo, m, x, y, z, shadow = true) { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = shadow; o.receiveShadow = true; parent.add(o); return o; }
function box(parent, w, h, d, x, y, z, m, shadow = true) { const b = put(parent, unit, m, x, y, z, shadow); b.scale.set(w, h, d); return b; }
function soft(parent, w, h, d, x, y, z, m, r = 0.03) { const k = [w, h, d, r].join(); if (!geos.has(k)) geos.set(k, new RoundedBoxGeometry(w, h, d, 3, Math.min(r, h / 2.01, w / 2.01, d / 2.01))); return put(parent, geos.get(k), m, x, y, z); }
const tube = (parent, r, h, x, y, z, m, r2 = r) => put(parent, new THREE.CylinderGeometry(r2, r, h, 20), m, x, y, z);

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const planks = (base, spread) => (x, w, h) => {
  const rows = 8, rh = h / rows;
  for (let r = 0; r < rows; r++) { let px = -rnd() * 260; while (px < w) { const pw = 240 + rnd() * 160, l = base[2] + (rnd() - 0.5) * spread; x.fillStyle = `hsl(${base[0]} ${base[1]}% ${l}%)`; x.fillRect(px, r * rh, pw, rh);
    for (let i = 0; i < 7; i++) { x.fillStyle = `hsl(${base[0]} ${base[1]}% ${l - 4 * rnd()}% / .35)`; x.fillRect(px, r * rh + rnd() * rh, pw, 1 + rnd() * 1.5); }
    x.fillStyle = `hsl(${base[0]} ${base[1]}% ${base[2] - 14}% / .55)`; x.fillRect(px, r * rh, 1.5, rh); px += pw; } x.fillStyle = `hsl(${base[0]} ${base[1]}% ${base[2] - 14}% / .55)`; x.fillRect(0, r * rh, w, 1.5); }
};
const carpet = (l) => (x, w, h) => { x.fillStyle = `hsl(210 7% ${l}%)`; x.fillRect(0, 0, w, h); for (let i = 0; i < 9000; i++) { x.fillStyle = `hsl(210 7% ${l + (rnd() - 0.5) * 9}% / .6)`; x.fillRect(rnd() * w, rnd() * h, 2, 2); } };

// ---------- Log: asli human model (Microsoft Rocketbox, MIT) ----------
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), tl = new THREE.TextureLoader();
let moves = null;
const getMoves = () => (moves ??= Promise.all(['m', 'f'].map((s) => loader.loadAsync(`/people/moves-${s}.glb`))).then(([m, f]) => ({ m: m.animations, f: f.animations })));
async function loadPerson(k, female) {
  const [g, mv] = await Promise.all([loader.loadAsync(`/people/${k}.glb`), getMoves()]);
  const root = new THREE.Group(), body = clone(g.scene); body.scale.setScalar(0.01); root.add(body);
  const tex = (n, color) => { const t = tl.load(`/people/${k}_${n}.webp`); if (color) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  const made = {}, faces = [];
  body.traverse((o) => {
    if (!o.isMesh) return;
    const n = o.material.name;
    made[n] ??= n === 'opacity' ? new THREE.MeshStandardMaterial({ map: tex(n, true), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.75 })
      : new THREE.MeshStandardMaterial({ map: tex(n, true), normalMap: tex(`${n}_n`), roughness: n === 'head' ? 0.62 : 0.82 });
    o.material = made[n]; o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; o.userData.who = k;
    if (o.morphTargetDictionary) faces.push(o);
  });
  const mixer = new THREE.AnimationMixer(body), acts = {};
  for (const c of mv[female ? 'f' : 'm']) acts[c.name] = mixer.clipAction(c);
  acts.walk.timeScale = SPEED / (female ? 1.295 : 1.402); // kadam zameen par phisle nahi
  let head = null; body.traverse((o) => { if (o.isBone && /head$/i.test(o.name)) head ??= o; });
  root.updateWorldMatrix(true, true); // khade pose mein chehra +z ki taraf hai: wahi head ki apni disha mein yaad rakho
  const nose = head ? new THREE.Vector3(0, 0, 1).applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()).invert()) : null;
  return { root, mixer, acts, faces, head, nose, look: 0 };
}

export function createOffice(host, team, { onPick, onTv, level }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  let ratio = Math.min(devicePixelRatio, 2);
  renderer.setPixelRatio(ratio);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 0.92;
  host.append(renderer.domElement);
  const labels = document.createElement('div'); labels.className = 'labels'; host.append(labels);

  const scene = new THREE.Scene(); scene.background = new THREE.Color(BG); scene.fog = new THREE.Fog(BG, 70, 130);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.42; pm.dispose();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 140), controls = new OrbitControls(camera, renderer.domElement);
  Object.assign(controls, { enableDamping: true, minDistance: 5, maxDistance: 90, maxPolarAngle: 1.4, minPolarAngle: 0.25, enablePan: false });
  const sun = new THREE.DirectionalLight('#fff1dd', 2.6); sun.position.set(8, 17, 12); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 12, bottom: -12, near: 4, far: 42 }); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.025; sun.shadow.radius = 5; scene.add(sun);
  scene.add(new THREE.HemisphereLight('#ffffff', '#b9ab98', 0.6));

  // ---------- Building ----------
  const wall = mat('#f1efea', { roughness: 0.95 }), black = mat('#1c1f21', { roughness: 0.45, metalness: 0.6 }), walnut = mat('#5b3b27', { roughness: 0.5 }), oak = mat('#b98f63', { roughness: 0.55 }), white = mat('#f7f7f5', { roughness: 0.5 });
  const steel = mat('#b9bec2', { roughness: 0.3, metalness: 0.85 }), leather = mat('#26211e', { roughness: 0.5 }), fabric = mat('#3c4247', { roughness: 0.95 });
  const glass = new THREE.MeshStandardMaterial({ color: '#dcebea', transparent: true, opacity: 0.13, roughness: 0.05, metalness: 0.2, depthWrite: false });
  const frosted = new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.32, roughness: 0.9, depthWrite: false });
  const glow = new THREE.MeshBasicMaterial({ color: '#fff3dc', toneMapped: false });
  box(scene, 200, 0.1, 200, 0, -0.5, 0, new THREE.MeshBasicMaterial({ color: BG }), false).receiveShadow = false;
  box(scene, 22.9, 0.44, 15.9, 0, -0.235, 0.5, mat('#c9c6bf', { roughness: 0.9 }));
  const floor = (x1, x2, z1, z2, draw, rep) => { const m = new THREE.MeshStandardMaterial({ map: canvasTex(1024, 512, draw, rep), roughness: 0.6 }), f = put(scene, new THREE.PlaneGeometry(x2 - x1, z2 - z1), m, (x1 + x2) / 2, 0.002, (z1 + z2) / 2, false); f.rotation.x = -Math.PI / 2; };
  floor(-11, 11, 0, 2, planks([32, 26, 62], 7), [5, 0.9]);
  floor(-11, -1, -7, 0, planks([24, 34, 32], 7), [2.6, 3]);
  for (const k of Object.keys(ROOMS)) if (k !== 'ceo') { const r = ROOMS[k]; floor(r.x[0], r.x[1], r.z[0], r.z[1], carpet(k === 'prerna' ? 38 : 44), [3, 6]); }
  box(scene, 22.6, 3.1, 0.24, 0, 1.55, -7.12, wall); box(scene, 0.24, 3.1, 15.24, -11.12, 1.55, 0.5, wall);
  box(scene, 22, 0.1, 0.03, 0, 0.05, -6.985, black, false); box(scene, 0.03, 0.1, 15, -10.985, 0.05, 0.5, black, false);

  const pane = (x1, z1, x2, z2, h = 2.5) => {
    const len = Math.hypot(x2 - x1, z2 - z1); if (len < 0.05) return;
    const g = new THREE.Group(); g.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2); g.rotation.y = x1 === x2 ? Math.PI / 2 : 0; scene.add(g);
    for (const [m, hh, y] of [[glass, h, h / 2], [frosted, 0.55, 0.95]]) { const p = box(g, len, hh, 0.02, 0, y, 0, m, false); p.receiveShadow = false; }
    box(g, len, 0.04, 0.05, 0, h, 0, black); box(g, len, 0.06, 0.05, 0, 0.03, 0, black, false);
    const n = Math.max(1, Math.round(len / 1.5)); for (let i = 0; i <= n; i++) box(g, 0.028, h, 0.045, -len / 2 + (len * i) / n, h / 2, 0, black);
  };
  for (const r of Object.values(ROOMS)) {
    const z = r.z[0] < 0 ? r.z[1] : r.z[0]; pane(r.x[0], z, r.door - 0.55, z); pane(r.door + 0.55, z, r.x[1], z);
    box(scene, 1.1, 0.04, 0.05, r.door, 2.5, z, black); // khula glass door
    const d = new THREE.Group(); d.position.set(r.door + 0.55, 0, z); d.rotation.y = r.z[0] < 0 ? -1.75 : 1.75; scene.add(d);
    const p = box(d, 1, 2.42, 0.02, -0.5, 1.22, 0, glass, false); p.receiveShadow = false; box(d, 0.03, 0.5, 0.06, -0.92, 1.05, 0, steel, false); for (const x of [0, -1]) box(d, 0.03, 2.42, 0.035, x, 1.22, 0, black);
  }
  pane(-1, -7, -1, 0); pane(5, -7, 5, 0); pane(-3.7, 2, -3.7, 8); pane(3.7, 2, 3.7, 8);

  // Chhat, lights aur saamne ki deewar: sirf cabin se dekhne par, upar se dekhte waqt hata dete hain
  const indoor = new THREE.Group(); indoor.visible = false; scene.add(indoor);
  const ceil = new THREE.MeshBasicMaterial({ color: '#dcdad4' }); box(indoor, 22.6, 0.05, 15.6, 0, 3.12, 0.5, ceil, false).receiveShadow = false;
  const outer = new THREE.MeshBasicMaterial({ color: '#d9d5cd' }), day = new THREE.MeshBasicMaterial({ color: '#e6f0f5', toneMapped: false });
  box(indoor, 22.6, 0.95, 0.1, 0, 0.47, 8.05, outer, false); box(indoor, 22.6, 0.5, 0.1, 0, 2.87, 8.05, outer, false); box(indoor, 22.6, 1.7, 0.02, 0, 1.78, 8.1, day, false); for (let i = 0; i <= 14; i++) box(indoor, 0.06, 1.7, 0.08, -11 + i * 1.571, 1.78, 8.04, black, false); box(indoor, 0.1, 3.1, 15.4, 11.05, 1.55, 0.5, outer, false);
  const key = new THREE.SpotLight('#fff4e6', 42, 12, 0.95, 0.8, 1.6); key.position.set(-6.2, 2.7, -6.2); key.target.position.set(-6.2, 1.1, -1.9); indoor.add(key, key.target, new THREE.HemisphereLight('#ffffff', '#cdbfae', 0.9));
  for (const x of [-8.4, -6.2, -4]) for (const z of [-3.6, -1.4]) box(indoor, 1.1, 0.02, 0.28, x, 3.09, z, glow, false);
  for (let x = -9; x < 11; x += 3) box(indoor, 1.4, 0.02, 0.12, x, 3.09, 1, glow, false);

  // CEO: lakdi ki patti wali deewar, company ka naam
  for (let i = 0; i < 52; i++) box(scene, 0.075, 2.95, 0.05, -10.1 + i * 0.152, 1.5, -6.96, walnut);
  box(scene, 8, 2.95, 0.02, -6.2, 1.5, -6.99, mat('#2a1c13'), false);
  const sign = put(scene, new THREE.PlaneGeometry(4.2, 0.62), new THREE.MeshStandardMaterial({ transparent: true, metalness: 0.5, roughness: 0.35, map: canvasTex(1344, 198, (x, w, h) => { x.fillStyle = '#f3e3c2'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '700 118px Mukta, sans-serif'; x.fillText('CHIMNEY SOLUTIONS', w / 2, h / 2 + 8, w - 20); }) }), -6.2, 2.42, -6.915, false); sign.receiveShadow = false;
  // Khidkiyan: baayi deewar par
  const sky = new THREE.MeshBasicMaterial({ toneMapped: false, map: canvasTex(256, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#a9cbe6'); g.addColorStop(0.62, '#e4eef3'); g.addColorStop(1, '#f2efe6'); x.fillStyle = g; x.fillRect(0, 0, w, h); for (let i = 0; i < 13; i++) { const bw = 14 + rnd() * 22, bh = 30 + rnd() * 78; x.fillStyle = `hsl(208 16% ${68 + rnd() * 12}%)`; x.fillRect(i * 20 - 4, h - bh, bw, bh); } }) });
  for (const z of [-5.4, -3.4, -1.4, 3.6, 5.8]) { const w = put(scene, new THREE.PlaneGeometry(1.6, 1.7), sky, -10.985, 1.72, z, false); w.rotation.y = Math.PI / 2; w.receiveShadow = false; for (const s of [-0.8, 0, 0.8]) box(scene, 0.05, 1.74, 0.04, -10.97, 1.72, z + s, black, false); for (const y of [0.86, 2.58]) box(scene, 0.06, 0.04, 1.64, -10.97, y, z, black, false); }

  // TV: CEO ki kursi se saamne dikhta hai, aur peeche ki taraf se poore office ko
  const screen = createScreen(), tv = new THREE.Group(), tvPost = new THREE.Group(), tvAt = { x: -8.85, y: 1.72, z: -0.32, w: 2.4, h: 1.35 }; scene.add(tv, tvPost);
  { const face = new THREE.MeshBasicMaterial({ map: screen.texture, toneMapped: false }), g = new THREE.PlaneGeometry(2.4, 1.35); box(tv, 2.47, 1.42, 0.05, 0, 0, 0, black); for (const s of [-1, 1]) { const f = put(tv, g, face, 0, 0, s * 0.028, false); f.receiveShadow = false; if (s < 0) f.rotation.y = Math.PI; } }
  const tvRod = box(tvPost, 0.06, 1, 0.04, 0, 0, 0, black), tvBase = soft(tvPost, 0.95, 0.03, 0.42, 0, 0.02, 0, black, 0.01);
  /** Chaudi screen: ek taraf stand par. Phone aur patli screen: logon ke upar, chhat se latka. */
  function placeTv(a) {
    const over = a < 1.55, s = over ? 0.78 : 1; Object.assign(tvAt, over ? { x: -6.2, y: 2.52 } : { x: -8.85, y: 1.72 }, { w: 2.4 * s, h: 1.35 * s }); tv.position.set(tvAt.x, tvAt.y, tvAt.z); tv.scale.setScalar(s);
    tvBase.visible = !over; tvPost.position.set(tvAt.x, 0, tvAt.z); const y1 = over ? tvAt.y + tvAt.h / 2 : 0, y2 = over ? 3.1 : tvAt.y - tvAt.h / 2; tvRod.scale.y = Math.max(0.01, y2 - y1); tvRod.position.y = (y1 + y2) / 2;
  }

  const art = (x, y, z, w, h, hue, ry = 0) => {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; scene.add(g); box(g, w + 0.06, h + 0.06, 0.035, 0, 0, 0, black, false);
    const t = canvasTex(256, 340, (c, W, H) => { c.fillStyle = '#f4f1ea'; c.fillRect(0, 0, W, H); for (let i = 0; i < 4; i++) { c.fillStyle = `hsl(${hue + i * 14} ${30 + i * 5}% ${38 + i * 12}%)`; c.beginPath(); const y0 = H * (0.42 + i * 0.13); c.moveTo(0, y0); c.bezierCurveTo(W * 0.3, y0 - 60 * rnd(), W * 0.6, y0 + 50 * rnd(), W, y0 - 30 * rnd()); c.lineTo(W, H); c.lineTo(0, H); c.fill(); } c.fillStyle = `hsl(${hue + 18} 55% 62%)`; c.beginPath(); c.arc(W * 0.68, H * 0.25, 26, 0, 7); c.fill(); });
    put(g, new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }), 0, 0, 0.02, false);
  };
  const shelf = (x, z, w = 1.9) => { // file aur kitabein
    const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g); soft(g, w, 0.72, 0.42, 0, 0.38, 0, white, 0.015); for (let i = 1; i < 3; i++) box(g, 0.012, 0.66, 0.01, -w / 2 + (w * i) / 3, 0.38, 0.212, mat('#cfcdc6'), false); soft(g, w + 0.04, 0.035, 0.45, 0, 0.755, 0, oak, 0.01);
    let bx = -w / 2 + 0.14; for (let i = 0; i < 9; i++) { const bw = 0.03 + rnd() * 0.03, bh = 0.2 + rnd() * 0.09; box(g, bw, bh, 0.17, bx, 0.775 + bh / 2, 0, mat(['#2e4a5f', '#8c3b2e', '#d5c7a8', '#3f5d4c', '#c9ccce'][i % 5])); bx += bw + 0.004; }
    return g;
  };
  const leafGeo = (() => { const g = new THREE.PlaneGeometry(0.16, 0.75, 4, 8); g.translate(0, 0.375, 0); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 0.75, x = p.getX(i); p.setX(i, x * Math.sin(Math.PI * Math.min(1, 0.12 + y * 0.9)) * 1.1); p.setZ(i, y * y * 0.34 + Math.abs(x) * 0.5); p.setY(i, y * 0.75 - y * y * 0.13); } g.computeVertexNormals(); return g; })();
  const plant = (x, z, s = 1) => { const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s); scene.add(g); tube(g, 0.15, 0.42, 0, 0.21, 0, mat('#e9e6df', { roughness: 0.6 }), 0.2); tube(g, 0.17, 0.02, 0, 0.415, 0, mat('#3a2b20'), 0.17);
    for (let i = 0; i < 22; i++) { const l = put(g, leafGeo, mat(['#2f6b43', '#3d7f50', '#275a39'][i % 3], { side: THREE.DoubleSide, roughness: 0.55 }), 0, 0.4 + (i % 4) * 0.09, 0); l.rotation.set(0.12 + (i % 5) * 0.15, i * 2.4, 0, 'YXZ'); l.scale.setScalar(0.75 + rnd() * 0.5); } };

  const desk = (x, z, big) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g); const w = big ? 2.5 : 1.75, d = big ? 0.95 : 0.78;
    soft(g, w, 0.045, d, 0, 0.735, 0, big ? walnut : oak, 0.012);
    if (big) { soft(g, w - 0.24, 0.66, 0.03, 0, 0.38, d / 2 - 0.08, walnut, 0.01); for (const s of [-1, 1]) soft(g, 0.42, 0.66, d - 0.16, s * (w / 2 - 0.27), 0.36, 0, walnut, 0.012); box(g, w - 0.24, 0.012, 0.034, 0, 0.6, d / 2 - 0.078, steel, false); }
    else { for (const s of [-1, 1]) { for (const q of [-1, 1]) box(g, 0.035, 0.71, 0.035, s * (w / 2 - 0.06), 0.355, q * (d / 2 - 0.05), black); box(g, 0.035, 0.03, d - 0.1, s * (w / 2 - 0.06), 0.03, 0, black, false); } soft(g, 0.38, 0.5, 0.55, w / 2 - 0.3, 0.3, 0, white, 0.012); }
    // laptop: chehra na chhupe isliye chhota aur ek taraf
    const lap = new THREE.Group(); lap.position.set(big ? -0.75 : -0.02, 0.76, big ? -0.02 : 0.1); lap.rotation.y = big ? 0.35 : 0; g.add(lap); soft(lap, 0.33, 0.014, 0.23, 0, 0.007, -0.03, steel, 0.006);
    const lid = new THREE.Group(); lid.position.set(0, 0.014, 0.085); lid.rotation.x = 0.28; lap.add(lid); soft(lid, 0.33, 0.215, 0.009, 0, 0.107, 0, steel, 0.004); const scr = box(lid, 0.31, 0.19, 0.002, 0, 0.11, -0.006, new THREE.MeshBasicMaterial({ color: '#cfe3f3' }), false); scr.receiveShadow = false;
    if (!big) { const m = new THREE.Group(); m.position.set(-0.6, 0.76, 0.14); m.rotation.y = 0.55; g.add(m); tube(m, 0.1, 0.012, 0, 0.006, 0, steel); box(m, 0.03, 0.2, 0.02, 0, 0.1, 0.01, steel); soft(m, 0.52, 0.31, 0.02, 0, 0.33, 0, black, 0.008); const s = box(m, 0.5, 0.285, 0.002, 0, 0.33, -0.0115, new THREE.MeshBasicMaterial({ color: '#dbe9f2' }), false); s.receiveShadow = false; }
    tube(g, 0.036, 0.09, big ? 0.5 : 0.36, 0.805, big ? -0.1 : 0.02, white, 0.04); // chai ka cup
    for (let i = 0; i < 3; i++) box(g, 0.21, 0.006, 0.297, (big ? 0.85 : 0.6) + i * 0.006, 0.761 + i * 0.006, 0.02, mat(i === 2 ? '#fdfdfb' : '#e9e7e1'), false).rotation.y = 0.12 * i;
    if (big) { tube(g, 0.09, 0.015, 1.02, 0.767, 0.25, black); box(g, 0.02, 0.34, 0.02, 1.02, 0.93, 0.25, black); tube(g, 0.13, 0.12, 1.02, 1.12, 0.25, mat('#f6e7c8', { emissive: '#f3d9a4', emissiveIntensity: 0.6 }), 0.08); }
  };
  const chair = (x, z, big) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g); const m = big ? leather : fabric;
    soft(g, 0.52, 0.09, 0.5, 0, 0.44, 0.02, m, 0.04); const b = soft(g, 0.5, big ? 0.82 : 0.6, 0.08, 0, big ? 0.92 : 0.8, -0.27, m, 0.04); b.rotation.x = -0.1; for (const s of [-1, 1]) { box(g, 0.03, 0.2, 0.03, s * 0.28, 0.54, -0.05, black); soft(g, 0.05, 0.03, 0.27, s * 0.28, 0.65, -0.03, black, 0.012); }
    tube(g, 0.028, 0.3, 0, 0.25, 0, steel); for (let i = 0; i < 5; i++) { const a = (i * Math.PI * 2) / 5, l = box(g, 0.3, 0.028, 0.045, Math.cos(a) * 0.15, 0.085, Math.sin(a) * 0.15, black); l.rotation.y = -a; tube(g, 0.028, 0.05, Math.cos(a) * 0.29, 0.03, Math.sin(a) * 0.29, black); }
    return g;
  };
  const guest = (x, z) => { const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g); const m = mat('#8a9691', { roughness: 0.95 }); soft(g, 0.52, 0.1, 0.52, 0, 0.43, 0, m, 0.045); soft(g, 0.52, 0.42, 0.09, 0, 0.7, -0.24, m, 0.045).rotation.x = -0.14; for (const a of [-1, 1]) for (const c of [-1, 1]) tube(g, 0.014, 0.4, a * 0.21, 0.2, c * 0.2, oak, 0.018); return g; };
  const people = {}; let ceoChair = null;
  for (const [k, r] of Object.entries(ROOMS)) {
    const [x, z] = r.seat, big = k === 'ceo', ch = chair(x, z - 0.05, big); if (big) ceoChair = ch; desk(x, z + (big ? 0.92 : 0.84), big);
    if (!big) { for (const q of [-1, 1]) box(indoor, 0.012, 0.7, 0.012, x + q * 0.5, 2.75, z + 0.7, black, false); soft(indoor, 1.3, 0.045, 0.07, x, 2.4, z + 0.7, black, 0.01).castShadow = false; box(indoor, 1.24, 0.008, 0.045, x, 2.374, z + 0.7, glow, false); }
    if (!big && k !== 'prerna') { const g = guest(x + (r.door > x ? -0.55 : 0.55), z + 2.05); g.rotation.y = Math.PI + (r.door > x ? -0.25 : 0.25); } // milne wale ki kursi
    const el = document.createElement('button'); el.className = 'tag'; el.innerHTML = '<b></b><span></span>'; el.firstChild.textContent = team[k].name; el.lastChild.textContent = team[k].role; el.onclick = () => onPick(k); labels.append(el);
    people[k] = { k, el, root: new THREE.Group(), pos: new THREE.Vector3(x, 0, z), rot: 0, at: 'desk', mode: 'sit', path: [], done: null, promise: null, talking: false, busy: false, slot: 0, blink: 1 + rnd() * 4, jaw: 0, nextIdle: 6 + rnd() * 12 };
  }
  // CEO ka kamra: sofa, table, kaaleen
  const sofa = new THREE.Group(); sofa.position.set(-10.2, 0, -2.6); sofa.rotation.y = Math.PI / 2; scene.add(sofa); const sf = mat('#7d8b87', { roughness: 0.95 });
  soft(sofa, 2.3, 0.26, 0.85, 0, 0.27, 0, sf, 0.06); for (const s of [-0.54, 0.54]) { soft(sofa, 1.02, 0.16, 0.66, s, 0.45, 0.06, sf, 0.06); soft(sofa, 1.02, 0.42, 0.2, s, 0.68, -0.29, sf, 0.08).rotation.x = -0.15; } for (const s of [-1, 1]) soft(sofa, 0.18, 0.48, 0.85, s * 1.13, 0.38, 0, sf, 0.06); soft(sofa, 0.4, 0.36, 0.13, 0.78, 0.68, -0.1, mat('#c98a4b', { roughness: 0.95 }), 0.06).rotation.set(-0.3, 0, 0.12);
  const rug = put(scene, new THREE.PlaneGeometry(3, 4.2), mat('#c8bfae', { roughness: 1 }), -8.7, 0.008, -2.4, false); rug.rotation.x = -Math.PI / 2; tube(scene, 0.42, 0.035, -8.8, 0.4, -2.6, walnut); tube(scene, 0.03, 0.38, -8.8, 0.2, -2.6, black); tube(scene, 0.25, 0.02, -8.8, 0.02, -2.6, black);
  shelf(3.3, -6.72); shelf(9.7, -6.72, 1.6); shelf(-9.8, 7.7, 1.6); shelf(2.4, 7.7, 1.5); shelf(9.6, 7.7, 1.6);
  art(1.4, 1.85, -6.97, 0.85, 1.15, 160); art(2.5, 1.85, -6.97, 0.85, 1.15, 200); art(8.4, 1.85, -6.97, 1.5, 1.05, 18); 
  plant(-10.4, -6.3, 1.25); plant(-1.5, -6.4, 1.15); plant(4.5, -0.6); plant(10.4, -0.6, 1.15); plant(-10.4, 2.6); plant(3.1, 7.4); plant(10.4, 2.6, 1.1); plant(-3.2, 7.4, 1.05); plant(-10.3, 1, 1.15);

  // Log load hote hain
  const loadOne = async (k) => {
    const p = people[k], m = await loadPerson(k === 'ceo' ? 'vikrant' : k, Boolean(team[k].f)); if (dead) return;
    Object.assign(p, { ...m, ready: true }); p.root.position.copy(p.pos); scene.add(p.root); p.acts.sit.play(); p.act = p.acts.sit; p.mixer.update(rnd() * 12); shadows = 4;
  };
  let dead = false, shadows = 4;
  const ready = Promise.all(Object.keys(ROOMS).map(loadOne));
  const play = (p, name, fade = 0.35) => { const a = p.acts?.[name]; if (!a || p.act === a) return; a.reset().setEffectiveWeight(1).fadeIn(fade).play(); if (name === 'think') a.setLoop(THREE.LoopOnce).clampWhenFinished = true; p.act?.fadeOut(fade); p.act = a; };

  // ---------- Chalna: hamesha darwaze se, deewar ke aar-paar nahi ----------
  const inside = (r) => (r.z[0] < 0 ? -0.75 : 2.75);
  function enter(k, to) {
    if (to === 'desk') { const r = ROOMS[k], [x, z] = r.seat, side = x + (r.door > x ? 1.2 : -1.2); return [ROOMS[k], [...(r.z[0] < 0 ? [[side, z + 1.7]] : []), [side, z - (r.z[0] < 0 ? 0 : 0.55)], [x, z - 0.02]]]; }
    return to === 'cabin' ? [ROOMS.ceo, [[-6.2 + people[k].slot, -1.95]]] : [ROOMS.prerna, [[HUDDLE[k], -2.1]]];
  }
  function pathTo(p, to) {
    const { x, z } = p.root.position, [room, tail] = enter(p.k, to), now = Object.values(ROOMS).find((r) => x > r.x[0] && x < r.x[1] && z > r.z[0] && z < r.z[1]);
    const out = [];
    if (now && now !== room) { if (p.at === 'desk' && p.mode === 'sit') out.push(...enter(p.k, 'desk')[1].slice(0, -1).reverse()); out.push([now.door, inside(now)], [now.door, CORRIDOR]); }
    if (now !== room) out.push([room.door, CORRIDOR], [room.door, inside(room)]);
    else if (p.at === 'desk' && p.mode === 'sit') out.push(...enter(p.k, 'desk')[1].slice(0, -1).reverse());
    return [...out, ...tail];
  }
  function move(k, to) {
    const p = people[k];
    if (!p?.ready || k === 'ceo' || (k === 'prerna' && to === 'manager')) return Promise.resolve();
    if (p.at === to) return p.promise ?? Promise.resolve();
    p.done?.(); if (to === 'cabin') { const used = Object.values(people).filter((o) => o !== p && o.at === 'cabin').map((o) => o.slot); p.slot = SLOTS.find((x) => !used.includes(x)); }
    p.path = pathTo(p, to); p.at = to; p.mode = 'walk'; play(p, 'walk', 0.3);
    return (p.promise = new Promise((res) => { p.done = res; }));
  }
  const turn = (p, a, k) => { const d = ((a - p.root.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI; p.root.rotation.y += d * Math.min(1, k); };
  function walk(p, dt) {
    const [x, z] = p.path[0], pos = p.root.position, dx = x - pos.x, dz = z - pos.z, d = Math.hypot(dx, dz), step = dt * SPEED;
    if (d <= step) {
      pos.x = x; pos.z = z; p.path.shift();
      if (!p.path.length) { p.mode = p.at === 'desk' ? 'sit' : 'stand'; play(p, p.mode === 'sit' ? 'sit' : 'idle', p.mode === 'sit' ? 0.7 : 0.35); const f = p.done; p.done = null; p.promise = null; f?.(); }
      return;
    }
    pos.x += (dx / d) * step; pos.z += (dz / d) * step; turn(p, Math.atan2(dx, dz), dt * 7);
  }

  // ---------- Camera ----------
  let view = 'office', fly = 1; const from = { p: new THREE.Vector3(), a: new THREE.Vector3() }, to = { p: new THREE.Vector3(), a: new THREE.Vector3() };
  // jitne log saamne, utna chauda nazariya: koi kinare se na kate
  function cabinFov() { const far = Math.max(0, ...Object.values(people).filter((p) => p.at === 'cabin').map((p) => Math.abs(p.slot))), a = camera.aspect, half = Math.atan((far + 0.62) / 3.6); return Math.min(88, Math.max(a < 1 ? 58 : 42, (Math.atan(Math.tan(half) / a) * 360) / Math.PI)); }
  function shot(v) {
    const a = camera.aspect;
    if (v === 'tv') { const fov = a < 1 ? 58 : 42, d = Math.max(tvAt.h / 0.62, tvAt.w / 0.93 / a) / (2 * Math.tan((fov * Math.PI) / 360)), y = tvAt.y - 0.17; return { pos: [tvAt.x, y, Math.max(-6.4, tvAt.z - d)], at: [tvAt.x, y, tvAt.z], fov }; }
    if (v === 'cabin') return { pos: [-6.2, 1.56, a < 1 ? -5.9 : -5.6], at: [-6.2, a < 1 ? 1.02 : 1.14, -1.5], fov: cabinFov() };
    if (a < 1) { const d = 29.5 / Math.max(0.42, a); return { pos: [d * 0.6 + 1, d * 0.8, -0.1 + d * 0.03], at: [1, 0, -0.1], fov: 34 }; } // phone: lambai upar-neeche
    const d = 29 * Math.max(1, 1.68 / a); return { pos: [d * 0.14, d * 0.62, 0.9 + d * 0.77], at: [0, 0, 1], fov: 34 };
  }
  function setView(v, instant) {
    view = v; const t = shot(v); const inside = v !== 'office'; host.classList.toggle('close', inside); host.classList.toggle('tv', v === 'tv'); for (const p of Object.values(people)) p.half = 0; from.p.copy(camera.position); from.a.copy(controls.target); to.p.set(...t.pos); to.a.set(...t.at);
    camera.fov = t.fov; camera.updateProjectionMatrix(); controls.enabled = !inside; people.ceo.root.visible = ceoChair.visible = !inside; indoor.visible = inside; shadows = 4;
    fly = instant || matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0; if (fly === 1) { camera.position.copy(to.p); controls.target.copy(to.a); }
  }
  let down = null; const ray = new THREE.Raycaster(), cv = renderer.domElement;
  cv.addEventListener('pointerdown', (e) => { if (controls.enabled) fly = 1; down = [e.clientX, e.clientY]; });
  cv.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const r = cv.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    let best = null; for (const p of Object.values(people)) { v3.copy(p.root.position); v3.y = 1; const d = ray.ray.distanceToPoint(v3); if (p.root.visible && d < 0.55 && (!best || d < best.d)) best = { k: p.k, d }; } if (best) onPick(best.k); else if (ray.intersectObject(tv, true).length) onTv?.();
  });
  let sized = false;
  function resize() { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; const was = camera.aspect < 1; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); placeTv(camera.aspect); if (!sized || view !== 'office' || was !== camera.aspect < 1) setView(view, true); sized = true; }
  const ro = new ResizeObserver(resize); ro.observe(host); 

  // ---------- Loop ----------
  let raf = 0, last = 0, slow = 0, frames = 0; const v3 = new THREE.Vector3(), low = () => ratio < 1.1;
  function face(p, dt) {
    if (!p.faces) return;
    p.blink -= dt; const shut = p.blink < 0.12 ? 1 - Math.abs(p.blink - 0.06) / 0.06 : 0; if (p.blink < 0) p.blink = 2 + Math.random() * 4;
    const want = p.talking ? Math.min(0.75, level() * 5) : 0; p.jaw += (want - p.jaw) * Math.min(1, dt * 22);
    for (const f of p.faces) { const d = f.morphTargetDictionary, m = f.morphTargetInfluences; m[d.blinkL] = m[d.blinkR] = shut; m[d.jaw] = p.jaw * 0.6; m[d.oh] = p.jaw * (0.25 + 0.25 * Math.sin(last / 90)); m[d.smileL] = m[d.smileR] = p.at === 'desk' ? 0.12 : 0.28; m[d.brow] = p.talking ? 0.2 + 0.2 * Math.sin(last / 700) : 0; }
  }
  // Cabin mein aankh milakar baat: animation sar idhar-udhar ghumati hai, use zyadatar CEO ki taraf laao
  const g1 = new THREE.Vector3(), g2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), eye = new THREE.Vector3(-6.2, 1.5, -5.6), none = new THREE.Quaternion();
  function gaze(p, dt) {
    if (!p.head) return;
    p.look += ((p.mode === 'stand' && p.at === 'cabin' ? (p.talking || listening ? 0.9 : 0.75) : 0) - p.look) * Math.min(1, dt * 3); if (p.look < 0.01) return;
    p.head.updateWorldMatrix(true, false); p.head.getWorldQuaternion(q1); g1.copy(p.nose).applyQuaternion(q1); g2.copy(eye).sub(p.head.getWorldPosition(v3)).normalize();
    q2.setFromUnitVectors(g1, g2).slerp(none, 1 - p.look).multiply(q1); p.head.quaternion.copy(p.head.parent.getWorldQuaternion(q1).invert().multiply(q2));
  }
  function tick(now) {
    raf = requestAnimationFrame(tick);
    const real = (now - last) / 1000 || 0.016; last = now; const dt = Math.min(real, 0.05);
    if (++frames > 90 && real < 0.5) { slow = slow * 0.97 + real * 0.03; if (slow > 0.034 && ratio > 0.8) { ratio = Math.max(0.75, ratio - 0.35); renderer.setPixelRatio(ratio); frames = 0; slow = 0; } }
    if (fly < 1) { fly = Math.min(1, fly + dt / 1.5); const e = fly < 0.5 ? 4 * fly ** 3 : 1 - (-2 * fly + 2) ** 3 / 2; camera.position.lerpVectors(from.p, to.p, e); controls.target.lerpVectors(from.a, to.a, e); }
    if (view === 'cabin') { const f = cabinFov(); if (Math.abs(f - camera.fov) > 0.05) { camera.fov += (f - camera.fov) * Math.min(1, dt * 2); camera.updateProjectionMatrix(); } }
    for (const p of Object.values(people)) {
      if (!p.ready) continue;
      if (p.mode === 'walk') walk(p, dt);
      else if (p.mode === 'stand') { const c = p.at === 'cabin' ? [-6.2, -5.6] : ROOMS.prerna.seat; turn(p, Math.atan2(c[0] - p.root.position.x, c[1] - p.root.position.z), dt * 5); play(p, p.talking ? 'talk' : listening && p.at === 'cabin' ? 'listen' : 'idle', 0.5); }
      else { turn(p, 0, dt * 5); p.nextIdle -= dt; if (p.nextIdle < 0) { const think = p.act === p.acts.sit && !p.busy; play(p, think ? 'think' : 'sit', 0.8); p.nextIdle = think ? 14 : 12 + Math.random() * 25; } }
      if (p.root.visible) { p.mixer.update(dt); gaze(p, dt); } face(p, dt);
    }
    renderer.shadowMap.autoUpdate = shadows-- > 0 || frames % (low() ? 12 : 2) === 0;
    if (view === 'tv') camera.lookAt(controls.target); else controls.update(); renderer.render(scene, camera);
    const w = host.clientWidth, h = host.clientHeight;
    for (const p of Object.values(people)) {
      v3.copy(p.root.position); if (!p.ready) v3.copy(p.pos); v3.y = p.mode === 'sit' ? 1.52 : 1.98; v3.project(camera);
      const show = view !== 'tv' && v3.z < 1 && Math.abs(v3.x) < 1.02 && Math.abs(v3.y) < 1.02 && p.root.visible && !(view === 'cabin' && (p.at !== 'cabin' || p.mode === 'walk'));
      p.el.style.display = show ? '' : 'none'; if (show && (!p.half || frames % 60 === 0)) p.half = p.el.offsetWidth / 2; if (show) p.el.style.transform = `translate(-50%,-100%) translate(${Math.min(w - p.half - 4, Math.max(p.half + 4, ((v3.x + 1) / 2) * w))}px,${((1 - v3.y) / 2) * h}px)`;
    }
  }
  let listening = false;
  const vis = () => { cancelAnimationFrame(raf); if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick); } };
  resize(); document.addEventListener('visibilitychange', vis); vis();

  return {
    ready, move, setView, camera, controls,
    talk(k) { for (const p of Object.values(people)) { p.talking = p.k === k; p.el.classList.toggle('talking', p.talking); } },
    listen(on) { listening = on; },
    status(k, on) { if (people[k]) people[k].busy = Boolean(on); },
    screen: screen.show,
    where: (k) => people[k]?.at,
    destroy() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', vis); controls.dispose(); screen.destroy(); renderer.dispose(); host.replaceChildren(); },
    stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, ratio, ms: slow * 1000 }),
  };
}
