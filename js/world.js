// City generation: ground, roads, buildings from Meshy models, procedural properties, props, sky
import { updateGfx, glossy } from './gfx.js';
import { carGeo, softBox, cbox, crown } from './models.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as F from './furn.js';
import { buildCity } from './city.js';
import { skyHigh, SKY_PARS } from './high.js';
import { fuse, G, THREE, lam, model, mat, canvasTex, noise, addCollider, removeCollider, restoreCollider, nearColliders, hourOf, clamp, lerp, rng, pick, tr } from './core.js';
import { solid, solidAt } from './fit.js';

// ---------------- road network: wide avenues and streets in a New York style grid ----------------
const COL = { a: -180, b: -120, c: -60, d: 0, e: 60, f: 120, g: 180 }, ROW = [-156, -84, 0, 72, 132], HAS = ['cde', 'abcdef', 'abcdefg', 'abcdefg', 'abcd'];
export const NODES = {}, EDGES = [];
HAS.forEach((cs, r) => { for (const c of cs) NODES[c + r] = [COL[c], ROW[r]]; });
HAS.forEach((cs, r) => { for (let i = 0; i < cs.length; i++) { if (i + 1 < cs.length) EDGES.push([cs[i] + r, cs[i + 1] + r]); if (HAS[r + 1]?.includes(cs[i])) EDGES.push([cs[i] + r, cs[i] + (r + 1)]); } });
// Broadway (x = 0) and Main Street (z = 0) are wider
export const roadW = c => c === 0 ? 15 : 10, WALK = 4; export const walkAt = c => roadW(c) / 2 + 1.95; export const lineAt = c => roadW(c) / 2 + WALK + .3;
export const ADJ = {}; for (const k in NODES) ADJ[k] = []; for (const [a, b] of EDGES) { ADJ[a].push(b); ADJ[b].push(a); }
export const STANDS = []; // places where people hang out (alleys, courtyards, plaza)
export const DOORS = [];  // grabbable doors
export const HOMES = [];
export const MYHOMES = ['motel', 'home4', 'home7', 'home3', 'home6'], HOMEKIT = {}; // up to five players, and each has a house: where you wake up, where the locker stands
export const SHOPS = [];     // {id,kind,name,x,z,fx,fz}
export const PROPS = {};     // properties {id,name,price,rect,door,...}
export const DROPS = [];     // dead drop boxes
export const HIDES = [];     // dumpsters
export const POSTS = [];     // police night posts
export const BEDS = [], ROLLS = []; // ROLLS: tables for rolling
export const STASH = [];    // places where a packet can be hidden {id,x,y,z,kind,d}
export const ATMS = [], TURF = [], TALK = []; // cash machines, gang yards, people to talk to
export const DISTRICTS = []; // {id,name,rects:[[x0,z0,x1,z1]],col}
G.mapRects = [];

const R = rng(7);
let scene;
const tmpV = new THREE.Vector3();

// ---------------- textures ----------------
const T = {};
function makeTextures() {
  T.grass = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#5c9a3c'; x.fillRect(0, 0, w, h); noise(x, w, h, ['#4f8a33', '#6aac46', '#78b84f', '#467a2c'], 5000, 3); }, [120, 120]);
  T.asphalt = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#3b3e44'; x.fillRect(0, 0, w, h); noise(x, w, h, ['#2f3237', '#474a50', '#55585e'], 6000, 2); });
  T.road = canvasTex(128, 512, (x, w, h) => {
    x.fillStyle = '#3b3e44'; x.fillRect(0, 0, w, h); noise(x, w, h, ['#2f3237', '#474a50', '#55585e'], 5000, 2);
    x.fillStyle = '#e8e2d0'; x.fillRect(4, 0, 4, h); x.fillRect(w - 8, 0, 4, h);
    x.fillStyle = '#f2c230'; for (let y = 0; y < h; y += 64) x.fillRect(w / 2 - 3, y + 8, 6, 36);
  });
  T.side = canvasTex(128, 128, (x, w, h) => { x.fillStyle = '#b9b5aa'; x.fillRect(0, 0, w, h); noise(x, w, h, ['#a9a59a', '#c6c2b8'], 1500, 2); x.strokeStyle = '#8f8b81'; x.lineWidth = 2; x.strokeRect(0, 0, w, h); });
  T.wall = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#e8dcc2'; x.fillRect(0, 0, w, h); x.fillStyle = '#dccfb2'; for (let i = 0; i < w; i += 32) x.fillRect(i, 0, 14, h); noise(x, w, h, ['#d2c4a6', '#f1e7d2'], 800, 2); });
  T.wood = canvasTex(256, 256, (x, w, h) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#8d5e37' : '#9a6a40'; x.fillRect(0, i * 32, w, 32); } noise(x, w, h, ['#7a4f2c', '#a87a4e'], 2500, 4); x.fillStyle = '#5a3a20'; for (let i = 0; i < 8; i++) x.fillRect(0, i * 32, w, 2); });
  T.concrete = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#8d8f91'; x.fillRect(0, 0, w, h); noise(x, w, h, ['#7d7f81', '#9c9ea0', '#6e7072'], 4000, 4); });
  T.metal = canvasTex(128, 128, (x, w, h) => { const g = x.createLinearGradient(0, 0, w, 0); for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, i % 2 ? '#3d7a8c' : '#2c5e6d'); x.fillStyle = g; x.fillRect(0, 0, w, h); noise(x, w, h, ['#8a5a3a', '#24505d'], 400, 3); });
  T.brick = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#9e9486'; x.fillRect(0, 0, w, h); for (let r = 0; r < 16; r++) for (let c = 0; c < 9; c++) { x.fillStyle = pick(['#b0583f', '#a24f38', '#bb6248', '#954631']); x.fillRect(c * 32 - (r % 2) * 16 + 1, r * 16 + 1, 30, 14); } });
  T.carpet = canvasTex(128, 128, (x, w, h) => { x.fillStyle = '#6d2f3a'; x.fillRect(0, 0, w, h); noise(x, w, h, ['#5b2630', '#7d3a45'], 3000, 2); });
  T.garage = canvasTex(128, 128, (x, w, h) => { x.fillStyle = '#e8e4da'; x.fillRect(0, 0, w, h); for (let i = 0; i < 8; i++) { x.fillStyle = '#c9c4b8'; x.fillRect(0, i * 16 + 13, w, 3); } });
  T.tile = canvasTex(128, 128, (x, w, h) => { x.fillStyle = '#dfe3e6'; x.fillRect(0, 0, w, h); x.strokeStyle = '#b4babf'; x.lineWidth = 2; for (let i = 0; i <= w; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.moveTo(0, i); x.lineTo(w, i); x.stroke(); } });
}
const M = {};
function makeMats() {
  M.road = lam({ map: T.road, roughness: .95 });
  M.asph = lam({ map: T.asphalt, roughness: .95 });
  M.side = lam({ map: T.side, roughness: .9 });
  M.grass = lam({ map: T.grass, roughness: 1 });
  M.wall = lam({ map: T.wall, roughness: .9 });
  M.wood = lam({ map: T.wood, roughness: .8 });
  M.conc = lam({ map: T.concrete, roughness: .95 });
  M.metal = lam({ map: T.metal, roughness: .6, metalness: .3 });
  M.brick = lam({ map: T.brick, roughness: .9 });
  M.carpet = lam({ map: T.carpet, roughness: 1 });
  M.tile = lam({ map: T.tile, roughness: .5 });
  M.garage = lam({ map: T.garage });
  M.lampOn = lam({ color: '#fff3c4', emissive: '#ffd77a', emissiveIntensity: 0 });
}
G.M = M; G.T = T;

// ---------------- helpers ----------------
function uvBox(w, h, d, tw = 12, th = 3, wx, wy = 0, wz = 0) { const g = new THREE.BoxGeometry(w, h, d); const uv = g.attributes.uv, n = g.attributes.normal, p = g.attributes.position;
  for (let i = 0; i < uv.count; i++) { const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)); if (ny > .5) { uv.setXY(i, (p.getX(i) + (wx || 0)) / tw, (p.getZ(i) + wz) / tw); continue; } const a = nx > .5 ? p.getZ(i) : p.getX(i); if (wx !== undefined) uv.setXY(i, (a + (nx > .5 ? wz : wx)) / tw, (p.getY(i) + wy) / th); else uv.setXY(i, (a + (nx > .5 ? d : w) / 2) / tw, (p.getY(i) + h / 2) / th); }
  return g; }
function box(w, h, d, m, x, y, z, opts = {}) {
  const t = (Array.isArray(m) ? m[0] : m).map ? 2.4 : 0;
  const o = new THREE.Mesh(t ? uvBox(w, h, d, t, t, x, y, z) : Math.max(w, h, d) < 2.6 && Math.min(w, h, d) > .03 && !Array.isArray(m) ? softBox(w, h, d, Math.min(.025, Math.min(w, h, d) * .2)) : new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = !opts.noShadow; o.receiveShadow = true; scene.add(o);
  if (opts.col) addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y - h / 2, y + h / 2, opts.tag);
  return o;
}
const FACE = { S: 0, N: Math.PI, E: Math.PI / 2, W: -Math.PI / 2 };
const FDIR = { S: [0, 1], N: [0, -1], E: [1, 0], W: [-1, 0] };
// a real sign board: thick frame, lettering on both sides
const SIGNS = []; export const repaintSigns = () => SIGNS.forEach(f => f()); // language change
const SFONT = '900 64px Rubik, sans-serif', sheets = []; // all signs share big sheets: one draw call instead of a hundred
function signSlot(text) {
  let q = sheets[sheets.length - 1]; const h = 108, mk = () => { const c = document.createElement('canvas'); c.width = 2048; c.height = 1080; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; q = { ctx: c.getContext('2d'), t, m: new THREE.MeshBasicMaterial({ map: t }), x: 0, y: 0 }; sheets.push(q); }; if (!q) mk(); q.ctx.font = SFONT; const w = Math.ceil(q.ctx.measureText(text).width + 64);
  if (q.x + w > 2048) { q.x = 0; q.y += h; if (q.y + h > 1080) { mk(); q.ctx.font = SFONT; } } const s = { ctx: q.ctx, t: q.t, m: q.m, x: q.x, y: q.y, w, h: h - 2 }; q.x += w + 2; return s;
}
function label(text, x, y, z, opts = {}) {
  const S = signSlot(text); const { ctx, x: sx, y: sy, w: sw, h: sh } = S;
  const paint = () => { ctx.save(); ctx.beginPath(); ctx.rect(sx, sy, sw, sh); ctx.clip(); ctx.fillStyle = (opts.bg || '#14202b').slice(0, 7); ctx.fillRect(sx, sy, sw, sh); ctx.strokeStyle = opts.fg || '#8be05a'; ctx.lineWidth = 4; ctx.strokeRect(sx + 8, sy + 8, sw - 16, sh - 16);
    ctx.font = SFONT; ctx.fillStyle = opts.fg || '#8be05a'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.fillText(tr(text), sx + sw / 2, sy + sh / 2 + 4, sw - 40); ctx.restore(); S.t.needsUpdate = true; }; paint(); SIGNS.push(paint);
  const c = { width: sw, height: sh };
  const h = (opts.size || 1.4) * .9, w = h * c.width / c.height; const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = FACE[opts.face || 'S']; if (opts.dyn) g.userData.dyn = true;
  const fr = mat('#22282e'); const add = (bw, bh, bd, px, py) => { const m = new THREE.Mesh(cbox(bw, bh, bd), fr); m.position.set(px, py, 0); g.add(m); };
  add(w, h, .14, 0, 0); add(w + .16, .08, .22, 0, h / 2 + .04); add(w + .16, .08, .22, 0, -h / 2 - .04); add(.08, h, .22, w / 2 + .04, 0); add(.08, h, .22, -w / 2 - .04, 0);
  if (opts.posts) { add(.1, y - h / 2, .1, -w / 2 + .15, -y / 2 - h / 4); add(.1, y - h / 2, .1, w / 2 - .15, -y / 2 - h / 4); }
  for (const s of [1, -1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), S.m); { const uv = p.geometry.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, (sx + uv.getX(i) * sw) / 2048, 1 - (sy + (1 - uv.getY(i)) * sh) / 1080); } p.position.z = s * .075; if (s < 0) p.rotation.y = Math.PI; g.add(p); }
  scene.add(g); return g;
}
// hitboxes that follow the model's real shape: a 0.5 m grid of what is between knee and head height
const voxCache = {};
function voxels(name, h) {
  const key = name + h; if (voxCache[key]) return voxCache[key];
  const m = G.models[name]; const k = h / m.size.y; const C = .5, y0 = .3, y1 = 2.1; const cells = new Set();
  let src = null; m.scene.traverse(o => { if (o.isMesh && !src) src = o; }); if (!src) return voxCache[key] = [];
  const p = src.geometry.attributes.position, idx = src.geometry.index; const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), q = new THREE.Vector3();
  const nT = idx ? idx.count / 3 : p.count / 3;
  for (let t = 0; t < nT; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3, i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    a.fromBufferAttribute(p, i0).multiplyScalar(k); b.fromBufferAttribute(p, i1).multiplyScalar(k); c.fromBufferAttribute(p, i2).multiplyScalar(k);
    const ymin = Math.min(a.y, b.y, c.y), ymax = Math.max(a.y, b.y, c.y); if (ymax < y0 || ymin > y1) continue;
    const L = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)); const n = Math.max(1, Math.ceil(L / .3));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, v = j / n; q.copy(a).multiplyScalar(1 - u - v).addScaledVector(b, u).addScaledVector(c, v);
      if (q.y < y0 || q.y > y1) continue; cells.add(Math.floor(q.x / C) + ',' + Math.floor(q.z / C)); }
  }
  // merge cells into row runs
  const rows = {}; for (const s2 of cells) { const [i, j] = s2.split(',').map(Number); (rows[j] ||= []).push(i); }
  const rects = []; for (const j in rows) { const r = rows[j].sort((u, v) => u - v); let st = r[0], pr = r[0]; for (let q2 = 1; q2 <= r.length; q2++) { if (q2 < r.length && r[q2] === pr + 1) { pr = r[q2]; continue; } rects.push([st * C, (pr + 1) * C, +j * C, (+j + 1) * C]); if (q2 < r.length) { st = pr = r[q2]; } } }
  return voxCache[key] = rects;
}
function placeModel(name, h, x, z, face = 'S', opts = {}) {
  const o = model(name, h); o.rotation.y = FACE[face]; o.position.set(x, 0, z); scene.add(o);
  o.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(o);
  if (!opts.nocol) { const rot = FACE[face], cs = Math.round(Math.cos(rot)), sn = Math.round(Math.sin(rot));
    for (const [ax0, ax1, az0, az1] of voxels(name, h)) { // rotate the local rect by a multiple of 90 degrees
      const pts = [[ax0, az0], [ax1, az1]].map(([px, pz]) => [x + px * cs + pz * sn, z - px * sn + pz * cs]);
      addCollider(pts[0][0], pts[1][0], pts[0][1], pts[1][1], -1, b.max.y); } }
  G.mapRects.push({ x0: b.min.x, x1: b.max.x, z0: b.min.z, z1: b.max.z, c: opts.mc || '#6b7480' });
  o.userData.box = b; return o;
}

// ---------------- props ----------------
export const lamps = [];
function lamp(x, z, rot) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.08, .12, 6, 8), mat('#2e3438', { metalness: .4 })); pole.position.y = 3; g.add(pole);
  const arm = new THREE.Mesh(cbox(.1, .1, 1.6), mat('#2e3438')); arm.position.set(0, 5.9, .7); g.add(arm);
  const head = new THREE.Mesh(cbox(.4, .15, .7), mat('#2e3438')); head.position.set(0, 5.85, 1.4); g.add(head);
  const bulb = new THREE.Mesh(new THREE.BoxGeometry(.32, .05, .6), M.lampOn); bulb.position.set(0, 5.76, 1.4); g.add(bulb);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  scene.add(g); addCollider(x - .15, x + .15, z - .15, z + .15, 0, 6);
  g.updateMatrixWorld(); lamps.push(bulb.getWorldPosition(new THREE.Vector3()));
}
const treeMats = ['#3f8a2f', '#4f9a35', '#5aa83c', '#2f7a2a'].map(c => mat(c, { flatShading: true }));
let leafM = null; function tree(x, z, s = 1) {
  const g = new THREE.Group(); g.position.set(x, 0, z); const k = s * (.8 + R() * .5); g.scale.setScalar(k);
  const tr = new THREE.Mesh(new THREE.CylinderGeometry(.18, .28, 2.6, 7), mat('#6b4a2e', { flatShading: true })); tr.position.y = 1.3; g.add(tr);
  for (let i = 0; i < 3; i++) { const a = i * 2.1 + R(), l = 1.1 + R() * .4, q = new THREE.Mesh(new THREE.CylinderGeometry(.05, .1, l, 5), tr.material); q.position.set(Math.cos(a) * .32, 2.55 + l * .3, Math.sin(a) * .32); q.rotation.set(Math.sin(a) * .65, 0, -Math.cos(a) * .65); g.add(q); }
  { const sd = R() * 9, L = crown(sd, 1.5); for (let i = 0; i < 29; i++) R(); // the dice keep their old order: the town stays the same
     for (const q of L) q.translate(0, 3.25, 0); const lo = crown(sd, 1.5, 1); for (const q of lo) q.translate(0, 3.25, 0); const b = new THREE.Mesh(mergeGeometries(L, false), leafM ||= new THREE.MeshLambertMaterial({ vertexColors: true })); b.geometry.userData.lod = mergeGeometries(lo, false); g.add(b); }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); scene.add(g);
  addCollider(x - .24, x + .24, z - .24, z + .24, 0, 2.4); for (const [dx, dz] of [[-.95, 0], [.95, 0], [0, -.95], [0, .95]]) addCollider(x + (dx - .72) * k, x + (dx + .72) * k, z + (dz - .72) * k, z + (dz + .72) * k, 2.5 * k, 4.2 * k); addCollider(x - .85 * k, x + .85 * k, z - .85 * k, z + .85 * k, 3.4 * k, 5.5 * k);
}
function bench(x, z, rot) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot;
  for (let i = 0; i < 3; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(2, .08, .14), M.wood); p.position.set(0, .48, -.2 + i * .17); g.add(p); }
  for (let i = 0; i < 2; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(2, .14, .06), M.wood); p.position.set(0, .7 + i * .2, -.3); g.add(p); }
  for (const sx of [-.85, .85]) { const l = new THREE.Mesh(new THREE.BoxGeometry(.08, .5, .5), mat('#2e3438')); l.position.set(sx, .24, 0); g.add(l); }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; }); scene.add(g); solid(g);
}
function dumpster(x, z, rot) {
  rot = Math.round(rot / (Math.PI / 2)) * Math.PI / 2; const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot; const c = pick(['#2f6b3a', '#2b5a7a', '#6a3a2a']), B = (w, h, d, m, px, py, pz, rx = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(m)); o.position.set(px, py, pz); o.rotation.x = rx; g.add(o); return o; };
  B(1.9, 1.02, 1.12, c, 0, .72, 0); B(1.98, .1, 1.2, c, 0, 1.2, 0); for (const q of [-1, 1]) { B(.06, 1, .08, '#1f3a28', q * .55, .72, .58); B(.14, .12, .7, '#5b636a', q * 1.0, .82, 0); B(.93, .05, 1.24, '#1b1e20', q * .475, 1.29, -.02, .06); for (let i = 0; i < 3; i++) B(.05, .03, 1.18, '#2a2e31', q * .475 + (i - 1) * .27, 1.325, -.02, .06); for (const s of [-1, 1]) { const w2 = new THREE.Mesh(new THREE.CylinderGeometry(.09, .09, .07, 12), mat('#121416')); w2.rotation.z = Math.PI / 2; w2.position.set(q * .78, .1, s * .42); g.add(w2); B(.04, .12, .12, '#5b636a', q * .78, .18, s * .42); } } B(.5, .3, .012, '#f0ead6', -.35, .8, .566); B(.4, .05, .014, '#c0392b', -.35, .86, .568); B(.3, .04, .014, '#2b2f33', -.35, .78, .568); for (let i = 0; i < 5; i++) B(.09 + i % 2 * .05, .07, .01, '#7a4a2a', -.8 + i * .37, .34 + (i * 7 % 5) * .1, .566);
  scene.add(g); solid(g); HIDES.push({ x, z, lid: new THREE.Object3D(), g });
}
// parked car: extruded side profile, glass cabin, round wheels
function car(x, z, rot, col, kind) { const k = typeof kind === 'string' ? kind : ['sedan', 'hatch', 'pickup'][kind] || 'sedan', a = Math.round(rot / (Math.PI / 2)) * Math.PI / 2 + Math.PI / 2, o = new THREE.Mesh(carG[k + col] ||= carGeo(k, col), carM);  o.position.set(x, .02, z); o.rotation.y = a; scene.add(o); o.updateMatrixWorld(true); o.userData.sol = 1; solidAt(o.geometry, x, .02, z, a, { as: k, s: .01, tag: 'parked' }); const gl = new THREE.Mesh(o.geometry.userData.glass, G.carGlass ||= glossy(new THREE.MeshLambertMaterial({ color: '#a9c4d2', transparent: true, depthWrite: false }), 1, 1)); gl.userData.glass = 1; gl.position.copy(o.position); gl.rotation.copy(o.rotation); scene.add(gl); return o; }
const carM = new THREE.MeshLambertMaterial({ vertexColors: true }), carG = {}; carM.userData.gloss = 1;
function fence(x0, z0, x1, z1) {
  const len = Math.hypot(x1 - x0, z1 - z0); const n = Math.ceil(len / 2.5);
  for (let i = 0; i <= n; i++) { const t = i / n; const p = new THREE.Mesh(new THREE.BoxGeometry(.12, 1.8, .12), mat('#7a7f84')); p.position.set(lerp(x0, x1, t), .9, lerp(z0, z1, t)); scene.add(p); }
  const net = new THREE.Mesh(new THREE.PlaneGeometry(len, 1.6), (M.wire ||= lam({ map: canvasTex(64, 64, (x, W, H) => { x.clearRect(0, 0, W, H); x.strokeStyle = '#c4cbd2'; x.lineWidth = 5; x.beginPath(); x.moveTo(0, 0); x.lineTo(W, H); x.moveTo(W, 0); x.lineTo(0, H); x.stroke(); }), alphaTest: .5, side: THREE.DoubleSide })));
  { const uv = net.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len / .25, uv.getY(i) * 1.6 / .25); }
  net.position.set((x0 + x1) / 2, 1, (z0 + z1) / 2); net.rotation.y = -Math.atan2(z1 - z0, x1 - x0); scene.add(net);
  addCollider(x0 - .1, x1 + .1, z0 - .1, z1 + .1, 0, 2);
}
function hydrant(x, z) { const h = new THREE.Mesh(new THREE.CylinderGeometry(.15, .18, .7, 10), mat('#d23a2a')); h.position.set(x, .35, z); h.castShadow = true; scene.add(h); }
function pallets(x, z) { for (let i = 0; i < 3; i++) box(1.2, .15, 1, M.wood, x, .08 + i * .16, z, { col: i === 0 }); }

// ---------------- dead drop box ----------------
function deadDrop(id, x, z, face, name) {
  const g = new THREE.Group(); g.userData.dyn = true; g.position.set(x, 0, z); g.rotation.y = FACE[face];
  const b = new THREE.Mesh(new THREE.BoxGeometry(.7, .55, .3), mat('#6f777e', { metalness: .6, roughness: .45 })); b.position.y = 1.1; g.add(b);
  const lid = new THREE.Group(); lid.position.set(0, 1.375, .15);
  const lm = new THREE.Mesh(new THREE.BoxGeometry(.72, .05, .32), mat('#59606a', { metalness: .6, roughness: .4 })); lm.position.z = -.15; lid.add(lm); g.add(lid);
  const slot = new THREE.Mesh(new THREE.BoxGeometry(.4, .04, .02), mat('#111')); slot.position.set(0, 1.2, .16); g.add(slot);
  fuse(lid); lid.userData.keep = 1; fuse(g); scene.add(g);
  const f = FDIR[face]; DROPS.push({ id, x: x + f[0] * .4, z: z + f[1] * .4, lid, name });
  if (!G.world.drops[id]) G.world.drops[id] = { slots: Array(6).fill(null) };
}

// ---------------- procedural properties ----------------
// walls around rect with door on side; returns door info
export const DW = 1.24, DH = 2.16; // size of every door
function walls(p, x0, z0, x1, z1, y0, h, doorSide, doorAt, wm, im, doorW = DW) {
  const t = .2, wins = p.wins || {}, inner = (o, s) => { if (im) { const m = [wm, wm, wm, wm, wm, wm]; m[{ W: 0, E: 1, N: 4, S: 5 }[s]] = im; o.material = m; } return o; };
  const seg = (s, fixed, a0, a1) => { const al = s === 'N' || s === 'S', put = (a, b, q0, q1) => { if (b - a > .01 && q1 - q0 > .01) inner(al ? box(b - a, q1 - q0, t, wm, (a + b) / 2, (q0 + q1) / 2, fixed) : box(t, q1 - q0, b - a, wm, fixed, (q0 + q1) / 2, (a + b) / 2), s); };
    if (al) addCollider(a0, a1, fixed - t / 2, fixed + t / 2, y0, y0 + h); else addCollider(fixed - t / 2, fixed + t / 2, a0, a1, y0, y0 + h);
    const L = (wins[s] || []).filter(q => q.c - q.w / 2 > a0 && q.c + q.w / 2 < a1), cols = [...new Set(L.map(q => q.c))].sort((a, b) => a - b); let at = a0; for (const c of cols) { const Q = L.filter(q => q.c === c).sort((a, b) => a.y - b.y), hw = Q[0].w / 2; put(at, c - hw, y0, y0 + h); let y = y0; for (const q of Q) { put(c - hw, c + hw, y, q.y - q.h / 2); y = q.y + q.h / 2; } put(c - hw, c + hw, y, y0 + h); at = c + hw; } put(at, a1, y0, y0 + h); };
  const side = (s, a0, a1, fixed) => { if (doorSide !== s) { seg(s, fixed, a0, a1); return; } const c = lerp(a0, a1, doorAt), al = s === 'N' || s === 'S'; seg(s, fixed, a0, c - doorW / 2); seg(s, fixed, c + doorW / 2, a1); inner(al ? box(doorW, h - DH, t, wm, c, y0 + DH + (h - DH) / 2, fixed) : box(t, h - DH, doorW, wm, fixed, y0 + DH + (h - DH) / 2, c), s); if (al) addCollider(c - doorW / 2, c + doorW / 2, fixed - t / 2, fixed + t / 2, y0 + DH, y0 + h); else addCollider(fixed - t / 2, fixed + t / 2, c - doorW / 2, c + doorW / 2, y0 + DH, y0 + h); return al ? { x: c, z: fixed } : { x: fixed, z: c }; };
  const d1 = side('N', x0, x1, z0), d2 = side('S', x0, x1, z1), d3 = side('W', z0, z1, x0), d4 = side('E', z0, z1, x1);
  for (const s in wins) for (const q of wins[s]) { const al = s === 'N' || s === 'S', f = { N: z0, S: z1, W: x0, E: x1 }[s], g = new THREE.Group(); g.position.set(al ? q.c : f, q.y, al ? f : q.c); g.rotation.y = FACE[s]; scene.add(g); g.add(new THREE.Mesh(F.winGeo(q.w, q.h, q.sh), kitM)); if (M.glass) { const pane = new THREE.Mesh(new THREE.PlaneGeometry(q.w - .1, q.h - .1), M.glass); pane.position.z = .012; pane.userData.glass = 1; g.add(pane); } }
  return d1 || d2 || d3 || d4;
}
const kitM = new THREE.MeshLambertMaterial({ vertexColors: true }); kitM.name = 'kit';
// a piece of furniture from furn.js
function piece(geo, x, y, z, rot = 0, col = .04) { const o = new THREE.Mesh(geo, kitM); o.position.set(x, y, z); o.rotation.y = rot; scene.add(o); if (col !== null) solid(o); return o; }
// where the windows of a house go: every three metres, not over a door or behind a tall thing
function winPlan(x0, z0, x1, z1, ds, at, skip = [], rows = [1.62], sh = null, w = 1.16, h = 1.16) { const W = { N: [], S: [], W: [], E: [] }; for (const s of 'NSWE') { const al = s === 'N' || s === 'S', a = al ? x0 : z0, b = al ? x1 : z1, dc = ds === s ? lerp(a, b, at) : 1e9, n = Math.max(1, Math.round((b - a - 1) / 3)); for (let i = 0; i < n; i++) { const c = a + (i + .5) * (b - a) / n, X = al ? c : s === 'W' ? x0 : x1, Z = al ? (s === 'N' ? z0 : z1) : c; for (const y of rows) { if (y < 3 && Math.abs(c - dc) < 1.55) continue; if (skip.some(q => Math.hypot(q[0] - X, q[1] - Z) < q[2])) continue; W[s].push({ c, y, w, h, sh }); } } } return W; }
// a real door: grab the handle and pull or push it. Homes are unlocked, bought properties open only once they're yours.
const OPEN_SIGN = { N: -1, S: 1, W: 1, E: -1 }, D0 = { N: [1, 0], S: [1, 0], W: [0, 1], E: [0, 1] }, D90 = { N: [0, 1], S: [0, -1], W: [1, 0], E: [-1, 0] };
function door(p, d, side) {
  const alongX = side === 'N' || side === 'S', hx = alongX ? d.x - DW / 2 + .02 : d.x, hz = alongX ? d.z : d.z - DW / 2 + .02, y = p.floorY ?? .12, w = DW - .03, h = DH - y - .02;
  const g = new THREE.Group(); g.userData.dyn = true; g.position.set(hx, y + .01, hz); if (!alongX) g.rotation.y = -Math.PI / 2;
  const hinge = new THREE.Group(); g.add(hinge); const pan = new THREE.Mesh(F.doorGeo(+w.toFixed(3), +h.toFixed(3), p.doorCol || '#8a4f2a', p.solidDoor ? 1 : 0), kitM); pan.position.set(w / 2, h / 2, 0); hinge.add(pan); if (!p.solidDoor) { const gl = new THREE.Mesh(F.doorPane(+w.toFixed(3), +h.toFixed(3)), paneM ||= new THREE.MeshLambertMaterial({ color: '#b5d4e2', transparent: true, opacity: .34, depthWrite: false, side: THREE.DoubleSide })); pan.add(gl); } scene.add(g);
  { const fr = new THREE.Mesh(F.doorFrame(DW, DH - y, 1), kitM); fr.position.set(d.x, y, d.z); fr.rotation.y = FACE[side]; scene.add(fr); }
  const f0 = FDIR[side]; p.doorPos = d; p.out = { x: d.x + f0[0] * 1.4, z: d.z + f0[1] * 1.4 };
  const col = alongX ? addCollider(d.x - DW / 2, d.x + DW / 2, d.z - .1, d.z + .1, 0, DH) : addCollider(d.x - .1, d.x + .1, d.z - DW / 2, d.z + DW / 2, 0, DH);
  const D = { p, side, hinge, pan, hx, hz, w, a: 0, v: 0, col, blocking: true, d0: D0[side], d90: D90[side], sign: OPEN_SIGN[side],
    shut: () => !p.open && !G.world.owned[p.id], locked: () => D.shut() || !!G.homeLock?.(p.id), handle: new THREE.Vector3() };
  DOORS.push(D); p.door_ = D;
  if (!p.open && p.price) p.sign = label('Продаётся · $' + p.price.toLocaleString('ru-RU'), d.x + f0[0] * .45, 3.05, d.z + f0[1] * .45, { bg: '#c0392b', fg: '#ffffff', size: .5, face: side, dyn: true });
}
let paneM = null;
export function setDoor(D, a) { D.a = clamp(a, -1.95, 1.95); D.hinge.rotation.y = D.sign * D.a; const block = Math.abs(D.a) < .4; if (block !== D.blocking) { D.blocking = block; if (block) restoreCollider(D.col); else removeCollider(D.col); } }
export function doorHandle(D) { return D.pan.localToWorld(D.handle.set(D.w / 2 - .12, -.1, 0)); }
// angle that puts the panel toward a hand position
export function doorAngleFor(D, x, z) { const vx = x - D.hx, vz = z - D.hz; return Math.atan2(vx * D.d90[0] + vz * D.d90[1], vx * D.d0[0] + vz * D.d0[1]); }
export function refreshOwned() {
  for (const p of Object.values(PROPS)) { if (p.open) continue; const own = !!G.world.owned[p.id]; if (p.sign) p.sign.visible = !own; if (!own && p.door_) setDoor(p.door_, 0); }
  for (const D of DOORS) if (G.world.doors?.[D.p.id] != null && !D.shut()) setDoor(D, G.world.doors[D.p.id]);
}
function interiorLight(x, y, z) { roomSpots.push(new THREE.Vector3(x, y, z));
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(.12), new THREE.MeshBasicMaterial({ color: '#fff3d0' })); bulb.position.set(x, y + .1, z); scene.add(bulb); }

function bed(x, z, rot) { const g = piece(F.bedGeo(), x, .12, z, rot, .08); BEDS.push({ x, z, rot, g }); }
export const TOPS = [], KIT = []; // solid table tops; things that move in your homes: taps, wardrobes, mirrors
function table(x, z, w = 1.6, d = .9, deco, rid, ry) { TOPS.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, y: .615 });
  piece(F.tableGeo(w, d, .495), x, .12, z, 0, null);
  addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, 0, .62);
  if (deco === 'plain') return;
  if (deco === 'roll') { ROLLS.push({ id: rid || 'r' + ROLLS.filter(r => r.id[0] === 'r').length, x, y: .617, z, w, d, ry }); return; }
  if (deco) { const o = model(deco, deco === 'smoking' ? .35 : .45); o.position.set(x, .615, z); scene.add(o); }
}
function rug(x, z, w, d, y = .015) { piece(F.rugGeo(w, d), x, y, z, 0, null); }

// ---------------- my own house models: gable roof, windows, furniture ----------------
const CEIL = () => mat('#efe9dc', { side: THREE.DoubleSide, emissive: '#efe9dc', emissiveIntensity: .22 });
function lid(x0, x1, z0, z1, y, t = .3) { addCollider(x0, x1, z0, z1, y, y + t, 'lid'); }
function ceiling(x, z, w, d, y) { const c = new THREE.Mesh(new THREE.PlaneGeometry(w, d), CEIL()); c.rotation.x = Math.PI / 2; c.position.set(x, y, z); scene.add(c); }
function gableRoof(x, z, w, d, y, col) {
  const along = w >= d; const span = along ? d : w, len = along ? w : d; const h = span * .38;
  const sh = new THREE.Shape([new THREE.Vector2(-span / 2 - .35, 0), new THREE.Vector2(span / 2 + .35, 0), new THREE.Vector2(0, h)]);
  const g = new THREE.ExtrudeGeometry(sh, { depth: len + .6, bevelEnabled: false }); g.translate(0, 0, -(len + .6) / 2);
  const m = new THREE.Mesh(g, mat(col, { flatShading: true })); m.position.set(x, y, z); if (along) m.rotation.y = Math.PI / 2; m.castShadow = true; m.receiveShadow = true; scene.add(m);
  // ceiling so the inside is closed
  const c = new THREE.Mesh(new THREE.PlaneGeometry(w, d), CEIL()); c.rotation.x = Math.PI / 2; c.position.set(x, y - .01, z); scene.add(c);
}
function sofa(x, z, rot, col = '#4a6fa5', w = 2.1) { return piece(F.sofaGeo(col, w), x, .12, z, rot, .06); }
export const TVS = []; // screens that show the cartoon
function tv(x, z, rot) { piece(F.tvGeo(), x, .12, z, rot, .03); const s = new THREE.Mesh(new THREE.PlaneGeometry(1.55, .87), G.tvMat ||= new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false })); const c = Math.cos(rot), n = Math.sin(rot), q = -.001; s.position.set(x + n * q, 1.19, z + c * q); s.rotation.y = rot; s.userData.dyn = true; scene.add(s); TVS.push({ x, z, rot, s }); }
function fridge(x, z, rot) { piece(F.fridgeGeo(), x, .12, z, rot, .02); }
function counter(x, z, rot, w = 1.8) { piece(F.kitchenGeo(w), x, .12, z, rot, .03); }
function chair(x, z, rot, y = .12) { piece(F.chairGeo(), x, y, z, rot, null); }
function furnish(p) { // every house has a living corner, a kitchen and a place to eat, seen from the door
  const { x0, x1, z0, z1 } = p.rect, f = FDIR[p.door], al = f[0] === 0, w = al ? x1 - x0 : z1 - z0, d = al ? z1 - z0 : x1 - x0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, R2 = rng(p.seed || 3), ry = Math.atan2(f[0], f[1]); // local: +z towards the door, x along the front
  const P = (lx, lz) => [cx + lx * Math.cos(ry) + lz * Math.sin(ry), cz - lx * Math.sin(ry) + lz * Math.cos(ry)], B = -d / 2 + .12, q = R2() < .5 ? -1 : 1, one = (L, k) => L[((p.seed || 0) * 7 + k) % L.length], S = one(['#4a6fa5', '#a5584a', '#5a8a4a', '#7a5aa5', '#c08a3a'], 1), W = w / 2 - .12;
  { const a = P(q * (W - 2.4), B + .3); tv(a[0], a[1], ry); const b = P(q * (W - 2.4), B + 2.75); sofa(b[0], b[1], ry + Math.PI, S); const c = P(q * (W - 2.4), B + 1.7); piece(F.coffeeGeo(), c[0], .12, c[1], ry, .03); const e = P(q * (W - 2.4), B + 1.75); piece(F.rugGeo(2.6, 1.9, one(['#7a2f3f', '#2f4f6a', '#4a5a2f'], 2)), e[0], .12, e[1], ry, null); }
  { const k = P(-q * (W - 1), B + .34); counter(k[0], k[1], ry, 1.8); const r = P(-q * (W - 2.35), B + .36); if (w > 8) fridge(r[0], r[1], ry); const t = P(-q * (W - 1.2), B + 2.7); piece(F.tableGeo(1.1, .8), t[0], .12, t[1], ry, .02); for (const s of [-1, 1]) { const c = P(-q * (W - 1.2), B + 2.7 + s * .62); chair(c[0], c[1], ry + (s > 0 ? Math.PI : 0)); } }
  { const l = P(q * (W - .3), B + 2.9); piece(F.lampGeo(), l[0], .12, l[1], 0, .05); const s = P(-q * (W - .22), d / 2 - 2.2); piece(F.shelfGeo(1.1, p.seed || 1), s[0], .12, s[1], ry + (q > 0 ? Math.PI / 2 : -Math.PI / 2), .02); const g = P(q * (W - .35), d / 2 - .5); piece(F.plantGeo(p.seed || 0), g[0], .12, g[1], 0, .06); const m = P(-q * (W - .35), d / 2 - .5); piece(F.plantGeo((p.seed || 0) + 1), m[0], .12, m[1], 1, .06); }
  const me = MYHOMES.indexOf(p.id); if (me > 0) { // a player lives here: bed, table for rolling, tap, wardrobe, locker
    const a = P(q * (W - .95), d / 2 - 2.15); bed(a[0], a[1], ry); const r = P(-q * 2.5, d / 2 - .6); table(r[0], r[1], 1.6, .8, 'roll', 'h' + me, ry + Math.PI); const t = P(-q * 1.28, B + .3); KIT.push({ k: 'tap', id: p.id, x: t[0], z: t[1], ry }); const c = P(q * .15, B + .3); KIT.push({ k: 'closet', x: c[0], z: c[1], ry });
    const l = P(-q * (W - .28), .55), s = P(0, 1.3), g = P(.25 * q, .15); HOMEKIT[me] = { spot: [s[0], .12, s[1], ry], locker: { x: l[0], y: .12, z: l[1], ry: ry + (q > 0 ? Math.PI / 2 : -Math.PI / 2) }, plant: g }; }
}

// ---------------- house styles (so a street never looks like copy-paste) ----------------
const sidingCache = {};
export function siding(col) { if (sidingCache[col]) return sidingCache[col];
  const t = canvasTex(128, 128, (x, w, h) => { x.fillStyle = col; x.fillRect(0, 0, w, h); for (let i = 0; i < 8; i++) { x.fillStyle = '#00000018'; x.fillRect(0, i * 16 + 13, w, 3); x.fillStyle = '#ffffff14'; x.fillRect(0, i * 16, w, 2); } }, [1, 1]);
  return sidingCache[col] = lam({ map: t, roughness: .85 }); }
function hipRoof(x, z, w, d, y, col) { const r = Math.hypot(w, d) / 2 + .4; const g = new THREE.ConeGeometry(r, Math.min(w, d) * .4, 4, 1); g.rotateY(Math.PI / 4); g.scale(w / Math.min(w, d), 1, d / Math.min(w, d));
  const m = new THREE.Mesh(g, mat(col, { flatShading: true })); m.position.set(x, y + Math.min(w, d) * .2, z); m.castShadow = true; scene.add(m);
  const c = new THREE.Mesh(new THREE.PlaneGeometry(w, d), CEIL()); c.rotation.x = Math.PI / 2; c.position.set(x, y - .01, z); scene.add(c); }
function solidBox(w, h, d, m, x, y, z) { box(w, h, d, m, x, y + h / 2, z, { col: true }); }
function houseExterior(p, x, z, w, d, h) {
  const st = p.style || 'ranch', roofC = p.roof || '#7a3b2e', ext = p.ext || M.brick; const f = FDIR[p.door];
  const side = f[0] ? [0, 1] : [1, 0]; // direction along the facade
  if (st === 'two') { box(w, 3, d, ext, x, h + 1.5, z, {}); windowsUp(p.rect, h + .4, p.shut); gableRoof(x, z, w, d, h + 3, roofC); const c = new THREE.Mesh(new THREE.PlaneGeometry(w, d), CEIL()); c.rotation.x = Math.PI / 2; c.position.set(x, h, z); scene.add(c); }
  else if (st === 'modern') { box(w + 1.2, .35, d + 1.2, mat('#2c2f33'), x, h + .17, z, {}); box(w + 1.25, .08, d + 1.25, mat('#c9a23a'), x, h + .02, z, {}); ceiling(x, z, w - .2, d - .2, h - .06); }
  else if (st === 'cottage') hipRoof(x, z, w, d, h, roofC);
  else gableRoof(x, z, w, d, h, roofC);
  if (p.wing) { // L-shape: a closed wing beside the house that sticks out to the back
    const along = side[0] ? w : d, deep = side[0] ? d : w; const wa = along * .5, wd = deep * 1.25;
    const cx = x + side[0] * (along / 2 + wa / 2) * p.wing - f[0] * (wd - deep) / 2, cz = z + side[1] * (along / 2 + wa / 2) * p.wing - f[1] * (wd - deep) / 2;
    const W2 = side[0] ? wa : wd, D2 = side[0] ? wd : wa; solidBox(W2, h, D2, ext, cx, 0, cz); gableRoof(cx, cz, W2, D2, h, roofC); }
  if (p.garage) { const gw = 4, gd = 6; const gx = x + side[0] * (w / 2 + gw / 2) * -p.garage, gz = z + side[1] * (d / 2 + gw / 2) * -p.garage;
    const W2 = side[0] ? gw : gd, D2 = side[0] ? gd : gw; solidBox(W2, 2.8, D2, ext, gx, 0, gz); box(W2 + .3, .2, D2 + .3, mat('#3a3f45'), gx, 2.9, gz, {});
    const gdoor = new THREE.Mesh(new THREE.BoxGeometry(3, 2.3, .16), M.garage); gdoor.position.set(gx + f[0] * (W2 / 2 + .02), 1.15, gz + f[1] * (D2 / 2 + .02)); gdoor.rotation.y = Math.atan2(f[0], f[1]); scene.add(gdoor);
    const drive = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 6), M.conc); drive.rotation.x = -Math.PI / 2; drive.rotation.z = -Math.atan2(f[0], f[1]); drive.position.set(gx + f[0] * (W2 / 2 + 3), .025, gz + f[1] * (D2 / 2 + 3)); scene.add(drive); }
  if (p.porch) { const dr = p.doorPos; const px = dr.x + f[0] * 1.3, pz = dr.z + f[1] * 1.3; box(side[0] ? 4 : 2.6, .15, side[0] ? 2.6 : 4, M.wood, px, .07, pz, {});
    box(side[0] ? 4.3 : 2.7, .12, side[0] ? 2.7 : 4.3, mat(roofC), px + f[0] * .13, 2.75, pz + f[1] * .13, {});
    for (const s2 of [-1, 1]) box(.14, 2.7, .14, mat('#f4f1ea'), px + side[0] * 1.9 * s2 + f[0] * 1.1, 1.35, pz + side[1] * 1.9 * s2 + f[1] * 1.1, { col: true }); }
  if (p.chimney) box(.7, 2.4, .7, M.brick, x - side[0] * w * .3, h + 1.5 + (st === 'two' ? 3 : 0), z - side[1] * d * .3, {});
  // little front yard: mailbox + lawn edging
  const mbx = (p.out?.x ?? x) + side[0] * 2.4 + f[0] * 2.5, mbz = (p.out?.z ?? z) + side[1] * 2.4 + f[1] * 2.5;
  box(.08, 1, .08, mat('#5a4a3a'), mbx, .5, mbz, {}); box(.45, .3, .25, mat(pick(['#2a4a8a', '#8a2a2a', '#2a6a3a', '#222'])), mbx, 1.1, mbz, {});
}
function windowsUp(r, y, sh) { const put = (x, z, s) => { const g = new THREE.Group(); g.position.set(x, y + 1.15, z); g.rotation.y = FACE[s]; scene.add(g); g.add(new THREE.Mesh(F.winGeo(1.16, 1.16, sh), kitM)); const o = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.05, .02), G.winGlass ||= (() => { const m = mat('#2b4252', { emissive: '#ffd890', emissiveIntensity: 0 }); m.userData.gloss = 1; (G.winMats ||= new Set()).add(m); return m; })()); o.position.z = .1; g.add(o); };
  const n = Math.max(1, Math.round((r.x1 - r.x0 - 1) / 3)), k = Math.max(1, Math.round((r.z1 - r.z0 - 1) / 3)); for (let i = 0; i < n; i++) { const x = r.x0 + (i + .5) * (r.x1 - r.x0) / n; put(x, r.z0, 'N'); put(x, r.z1, 'S'); } for (let i = 0; i < k; i++) { const z = r.z0 + (i + .5) * (r.z1 - r.z0) / k; put(r.x0, z, 'W'); put(r.x1, z, 'E'); } }

// posters, curtains, string lights, a shelf with odds and ends: a room somebody lives in
function decor(p) { const { x0, x1, z0, z1 } = p.rect, y = .12, pane = (w, h, draw, x, py, z, ry) => { const m = lam({ map: canvasTex(256, Math.round(256 * h / w), draw) }); const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(x, py, z); o.rotation.y = ry; scene.add(o); }; const F = (x, px, w = 900) => { x.font = `${w} ${px}px Rubik, sans-serif`; x.textAlign = 'center'; };
  pane(.8, 1.1, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#ff7a3a'); g.addColorStop(1, '#7a2f5c'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = '#ffe14a'; x.beginPath(); x.arc(w / 2, h * .46, 70, 0, 7); x.fill(); x.fillStyle = '#1b1024'; for (const [a, b, c] of [[20, 130, 60], [70, 180, 46], [120, 110, 56], [180, 150, 60]]) x.fillRect(a, h - b, c, b); F(x, 40); x.fillStyle = '#fff'; x.fillText('DISTRICT', w / 2, 44); }, x0 + .115, 1.95, z0 + 3.1, Math.PI / 2);
  pane(1.1, .75, (x, w, h) => { x.fillStyle = '#12323f'; x.fillRect(0, 0, w, h); x.strokeStyle = '#ffd35a'; x.lineWidth = 8; x.strokeRect(8, 8, w - 16, h - 16); F(x, 46); x.fillStyle = '#ffd35a'; x.fillText('BANANA', w / 2, h * .46); F(x, 30, 700); x.fillStyle = '#9ef7a8'; x.fillText('hip-hop · 1994', w / 2, h * .72); }, x0 + 5, 2.28, z0 + .115, 0);
  pane(.62, .82, (x, w, h) => { x.fillStyle = '#f3ead6'; x.fillRect(0, 0, w, h); x.fillStyle = '#c0392b'; x.fillRect(0, 0, w, 58); F(x, 34); x.fillStyle = '#fff'; x.fillText('МАМА', w / 2, 42); x.fillStyle = '#2b3036'; F(x, 22, 600); x.fillText('позвонить!', w / 2, 100); for (let i = 0; i < 20; i++) { x.strokeStyle = '#b9b2a0'; x.strokeRect(24 + (i % 5) * 42, 130 + Math.floor(i / 5) * 44, 38, 38); } x.strokeStyle = '#d23a2a'; x.lineWidth = 6; x.beginPath(); x.arc(127, 193, 24, 0, 7); x.stroke(); }, x1 - .115, 1.75, z0 + 3.3, -Math.PI / 2);
  for (const [cx, cz, along] of [[x1 - .24, z0 + 1.8, 0], [x1 - .24, z0 + 4.76, 0], [x0 + .24, z0 + 4.6, 0], [x0 + 4.9, z1 - .24, 1]]) { box(along ? 1.9 : .035, .035, along ? .035 : 1.9, mat('#5d3a20'), cx, y + 2.24, cz, {}); for (const q of [-1, 1]) for (let i = 0; i < 4; i++) { const o = q * (.6 + i * .075), c = i % 2 ? '#8a3b52' : '#a24a63', m = new THREE.Mesh(new THREE.CylinderGeometry(.042, .055, 1.5, 9), mat(c)); m.position.set(cx + (along ? o : 0), y + 1.48, cz + (along ? 0 : o)); scene.add(m); } }
  const cols = ['#ff5a4a', '#ffd35a', '#5ec8ff', '#8be05a', '#ff9ad0']; for (let i = 0; i < 30; i++) { const t = i / 29, x = lerp(x0 + 1, x1 - 1, t), dy = Math.abs(Math.sin(t * Math.PI * 5)) * -.16; const b = new THREE.Mesh(new THREE.SphereGeometry(.028, 6, 5), mat(cols[i % 5], { emissive: cols[i % 5], emissiveIntensity: .9 })); b.position.set(x, 2.98 + dy, z1 - .2); scene.add(b); if (i) { const w = box(.42, .008, .008, mat('#22282e'), x - .17, 3.02 + dy * .8, z1 - .2, {}); w.rotation.z = 0; } }
  box(1.3, .04, .24, M.wood, x0 + 2.2, 1.62, z0 + .24, {}); for (let i = 0; i < 8; i++) box(.05, .2 + (i * 37 % 7) * .012, .15, mat(['#c0392b', '#264a80', '#23573c', '#c9921c', '#6a3a80'][i % 5]), x0 + 1.7 + i * .058, 1.75, z0 + .22, {}); { const r = new THREE.Mesh(new THREE.CylinderGeometry(.05, .06, .14, 12), mat('#c9a23a')); r.position.set(x0 + 2.45, 1.71, z0 + .24); scene.add(r); const s = new THREE.Mesh(new THREE.SphereGeometry(.07, 12, 9), mat('#c9a23a')); s.position.set(x0 + 2.45, 1.84, z0 + .24); scene.add(s); }
  for (let i = 0; i < 3; i++) box(.42 - i * .04, .3, .36, mat(i % 2 ? '#a07a4a' : '#b98f5a'), x0 + .5, y + .15 + i * .3, z0 + 5.05, { col: true }); }
function property(def) {
  const p = { ...def }; PROPS[p.id] = p; const { x, z, w, d } = p; const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
  p.rect = { x0, x1, z0, z1 }; G.mapRects.push({ x0, x1, z0, z1, c: '#c49a3c', prop: p.id });
  if (p.kind === 'container') {
    const h = 2.7; box(w, .1, d, M.conc, x, .05, z, {}); // floor
    const mm = M.metal; const t = .12;
    box(w, h, t, mm, x, h / 2, z0, { col: true }); box(w, h, t, mm, x, h / 2, z1, { col: true }); box(w, t, d, mm, x, h, z, {}); lid(x0, x1, z0, z1, h - .06, .16);
    const ds = p.door; // E or W open end
    const fx = ds === 'E' ? x0 : x1; box(t, h, d, mm, fx, h / 2, z, { col: true });
    const ex = ds === 'E' ? x1 : x0; box(t, h - 2.3, d, mm, ex, 2.3 + (h - 2.3) / 2, z, {});
    // side flaps
    box(t, h, .5, mm, ex, h / 2, z0 + .25, { col: true }); box(t, h, .5, mm, ex, h / 2, z1 - .25, { col: true });
    door(p, { x: ex, z }, ds); interiorLight(x, 2.3, z); table(fx + (ds === 'E' ? 1 : -1), z, .9, 1.6, 'tools');
    G.floors.push({ x0, x1, z0, z1, y0: .1 });
    return p;
  }
  const h = p.hh || 3.2; const ext = p.ext || M.brick; const finish2 = () => { p.h = h; return p; };
  box(w, .12, d, p.floor || M.wood, x, .06, z, { noShadow: true });
  if (p.kind === 'motel') { KIT.push({ k: 'tap', id: 'motel', x: x1 - .42, z: z0 + 4.76, ry: -Math.PI / 2 }, { k: 'closet', x: x0 + 7.55, z: z1 - .42, ry: Math.PI }, { k: 'mirror', x: x0 + 9.35, z: z1 - .125, ry: Math.PI }); const q = (c, y = 1.62) => ({ c, y, w: 1.16, h: 1.16 }); p.wins = { S: [q(x0 + 4.9)], W: [q(z0 + 4.6)], E: [q(z0 + 1.8), q(z0 + 4.76)] }; }
  else if (p.kind === 'hospital') { const q = (c, y) => ({ c, y, w: 1.4, h: 1.4 }), D0 = lerp(x0, x1, p.doorAt); p.wins = { N: [], S: [], W: [], E: [] }; for (const y of [1.85, 5.05]) { for (let i = 0; i < 6; i++) { const c = x0 + (i + .5) * w / 6; if (y > 3 || Math.abs(c - D0) > 2) p.wins.N.push(q(c, y)); if (y > 3 || c > x0 + 10.6) p.wins.S.push(q(c, y)); } for (const c of [z0 + 2.4, z0 + 6.2, z0 + 10.6]) { p.wins.W.push(q(c, y)); p.wins.E.push(q(c, y)); } } }
  else if (p.kind !== 'pizza') { p.shut = p.kind === 'home' ? ['#2f5a46', '#7a2f28', '#2f4f7a', '#5a4632', null][((p.seed || 0) * 3 + 1) % 5] : null; const e = p.wing || p.garage ? 1 : 0; p.wins = winPlan(x0, z0, x1, z1, p.door, p.doorAt ?? .5, p.kind === 'big' ? [[x + w / 4 + 1, z0, 1.4], [x + w / 4 + 2.4, z0, 1.5], [x1, z1 - 2.4, 1]] : p.kind === 'basement' ? [[x1, z0 + 2.7, .1]] : [], [1.62], p.shut); void e; }
  const dr = walls(p, x0, z0, x1, z1, 0, h, p.door, p.doorAt ?? .5, ext, p.kind === 'hospital' ? mat('#dfe9e4') : M.wall);
  door(p, dr, p.door); interiorLight(x, h - .4, z); G.floors.push({ x0, x1, z0, z1, y0: .12 }); if (p.kind !== 'hospital') lid(x0, x1, z0, z1, h - .04, .34);
  if (p.kind === 'hospital') return finish2(); if (p.kind === 'motel' || p.kind === 'pizza') box(w + .4, .3, d + .4, mat('#4a4f55'), x, h + .15, z, {}), ceiling(x, z, w - .2, d - .2, h - .06); else houseExterior(p, x, z, w, d, h);
  // porch step + mailbox for houses
  if (p.kind !== 'motel' && p.kind !== 'pizza') { const f = FDIR[p.door]; box(2.2, .16, 1.2, M.conc, dr.x + f[0] * .7, .08, dr.z + f[1] * .7, { noShadow: true }); }
  if (p.kind === 'home') { furnish(p); HOMES.push({ id: p.id, x: p.out.x, z: p.out.z, rect: p.rect }); }
  if (p.kind === 'big') furnish(p);
  if (p.kind === 'motel') { bed(x0 + 1.4, z0 + 1.4, 0); table(x1 - 1.2, z0 + 1, 1.6, .8, 'roll'); fridge(x0 + .6, z1 - .5, Math.PI); counter(x0 + 2.2, z1 - .5, Math.PI, 1.8); table(x1 - .56, z0 + 3, .82, 1.7, 'plain');
    tv(x0 + 5, z0 + .4, 0); piece(F.rugGeo(2.7, 2.1), x0 + 5, .12, z0 + 2.15, 0, null); piece(F.coffeeGeo(), x0 + 5, .12, z0 + 1.72, 0, .03); sofa(x0 + 5, z0 + 2.95, Math.PI, '#5a4fa0'); piece(F.sofaGeo('#c08a3a', 1.02), x0 + 7, .12, z0 + 2, -Math.PI / 2, .08); // the cartoon corner
    piece(F.shelfGeo(1.1, 4), x0 + 6.1, .12, z1 - .26, Math.PI, .02); piece(F.lampGeo(), x0 + 3.5, .12, z0 + 3.1, 0, .06); piece(F.plantGeo(1), x0 + 4.6, .12, z1 - .4, 0, .06); decor(p); }
  if (p.kind === 'big') {
    // inner divider with doorway
    const t = .2; box(t, h, d / 2 - .8, M.wall, x, h / 2, z0 + (d / 2 - .8) / 2, { col: true }); box(t, h, d / 2 - .8, M.wall, x, h / 2, z1 - (d / 2 - .8) / 2, { col: true });
    rug(x - w / 4, z, 4, 3, .13); table(x + w / 4, z0 + 1.2, 2, 1, 'tools'); table(x + w / 4 - 1.6, z1 - 1.1, 1.5, .8, 'roll'); KIT.push({ k: 'tap', id: p.id, x: x1 - .42, z: z1 - 2.4, ry: -Math.PI / 2 }, { k: 'mirror', x: x + w / 4 + 1, z: z0 + .125, ry: 0 }, { k: 'closet', x: x + w / 4 + 2.4, z: z0 + .42, ry: 0 }); interiorLight(x - w / 4, h - .4, z); interiorLight(x + w / 4, h - .4, z);
    // garage-like tiled half
    const tl = new THREE.Mesh(new THREE.PlaneGeometry(w / 2 - .2, d - .2), M.tile); tl.rotation.x = -Math.PI / 2; tl.position.set(x + w / 4, .125, z); scene.add(tl);
  }
  if (p.kind === 'basement') {
    // hole in ground + stairs ramp + basement room
    const by = -3.2; G.groundHoles = G.groundHoles || []; G.groundHoles.push({ x0, x1, z0, z1 });
    const rx0 = x0 + 1, rx1 = x0 + 6.5, rz0 = z1 - 1.8, rz1 = z1 - .3; // stair opening along x
    // replace floor: remove the solid one we added and build slab with opening
    scene.children.filter(o => o.isMesh && o.position.x === x && o.position.z === z && o.position.y === .06).forEach(o => scene.remove(o));
    G.floors.pop();
    const slab = (ax0, ax1, az0, az1) => { box(ax1 - ax0, .25, az1 - az0, M.wood, (ax0 + ax1) / 2, 0, (az0 + az1) / 2, {}); G.floors.push({ x0: ax0, x1: ax1, z0: az0, z1: az1, y0: .12 }); addCollider(ax0, ax1, az0, az1, -.14, .1, 'lid'); };
    slab(x0, x1, z0, rz0); slab(x0, rx0, rz0, z1); slab(rx1, x1, rz0, z1);
    G.floors.push({ x0, x1, z0, z1, hole: true });
    G.floors.push({ x0: rx0, x1: rx1, z0: rz0, z1: rz1, y0: .12, y1: by + .1, ramp: 'x' });
    G.floors.push({ x0, x1, z0, z1, y0: by + .1 });
    // stair steps visual
    const n = 12; for (let i = 0; i < n; i++) { const t0 = i / n; box((rx1 - rx0) / n, .2, rz1 - rz0, M.wood, rx0 + (i + .5) * (rx1 - rx0) / n, lerp(0, by, t0) - .1, (rz0 + rz1) / 2, { noShadow: true }); }
    // stair rail wall (inner side) so you don't fall in from the side
    box(rx1 - rx0, 1, .1, M.wall, (rx0 + rx1) / 2, .5, rz0, { col: false }); addCollider(rx0 + .5, rx1, rz0 - .05, rz0 + .05, -.5, 1.2);
    // basement shell
    box(w, .2, d, M.conc, x, by, z, {});
    const bw = (a, b, c, e) => box(Math.abs(c - a) || .2, -by, Math.abs(e - b) || .2, M.conc, (a + c) / 2, by / 2, (b + e) / 2, { col: true });
    bw(x0, z0, x1, z0); bw(x0, z1, x1, z1); bw(x0, z0, x0, z1); bw(x1, z0, x1, z1);
    // walls above ground were created by walls() with y from 0; extend colliders downward already (y0 -10)
    interiorLight(x + 2, by + 2.6, z - 1); table(x1 - 1.2, z0 + 1, 1.6, .8, 'roll'); KIT.push({ k: 'tap', id: p.id, x: x1 - .42, z: z0 + 2.7, ry: -Math.PI / 2 }); G.basementLight = true;
    p.basement = { x0, x1, z0, z1, y: by };
  }
  return p;
}

// ---------------- sky ----------------
// tiling cloud noise, drawn once
function cloudTex() { const N = 256, d = new Uint8Array(N * N * 4), G0 = []; for (let o = 0; o < 5; o++) { const n = 4 << o, a = new Float32Array(n * n); for (let i = 0; i < n * n; i++) a[i] = Math.random(); G0.push([n, a]); } for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let v = 0, w = .5; for (const [n, a] of G0) { const fx = x / N * n, fy = y / N * n, ix = Math.floor(fx), iy = Math.floor(fy), s = t => t * t * (3 - 2 * t), u = s(fx - ix), q = s(fy - iy), at = (i, j) => a[((j % n) * n) + (i % n)]; v += w * lerp(lerp(at(ix, iy), at(ix + 1, iy), u), lerp(at(ix, iy + 1), at(ix + 1, iy + 1), u), q); w *= .5; } const c = clamp(v * 1.03, 0, 1) * 255, k = (y * N + x) * 4; d[k] = d[k + 1] = d[k + 2] = c; d[k + 3] = 255; } const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; }
let sky, sun, hemi, stars, lampLights = [], roomLight; const roomSpots = [];
function makeSky() {
  const geo = new THREE.SphereGeometry(230, 32, 16);
  sky = new THREE.Mesh(geo, new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color('#4a9be0') }, bot: { value: new THREE.Color('#cfe7f5') }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color('#fff4d0') }, uHigh: skyHigh, uT: { value: 0 }, cl: { value: .5 }, dk: { value: 0 }, nz: { value: cloudTex() } },
    vertexShader: 'varying vec3 vP;void main(){vP=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: SKY_PARS + 'uniform sampler2D nz;uniform float uT,cl,dk;uniform vec3 top,bot,sunDir,sunCol;varying vec3 vP;void main(){float h=clamp(vP.y*1.4+.1,0.,1.);vec3 c=mix(bot,top,h);float s=max(dot(vP,sunDir),0.);c+=sunCol*(pow(s,900.)*2.4+pow(s,60.)*.35+pow(s,8.)*.22)*(1.-dk*.85);float mo=max(dot(vP,-sunDir),0.);c+=vec3(.86,.9,1.)*smoothstep(.9992,.9995,mo)*dk;c+=vec3(.3,.36,.55)*pow(mo,90.)*.35*dk;if(vP.y>.015){vec2 q=vP.xz/(vP.y+.13);float n=texture2D(nz,q*.055+vec2(uT*.0007,0.)).r*.62+texture2D(nz,q*.16-vec2(uT*.0011,uT*.0004)).r*.38;float d=smoothstep(1.-cl,1.-cl+.26,n);float e=smoothstep(1.-cl,1.-cl+.26,n-.09);vec3 lit=mix(mix(vec3(1.),bot,.35),bot*1.15+.03,dk);vec3 shd=mix(bot,top,.45)*.82;c=mix(c,mix(lit,shd,e*.75)+sunCol*pow(s,6.)*.18*(1.-dk),d*.9*smoothstep(.015,.16,vP.y));}gl_FragColor=vec4(c,1.);\n#include <colorspace_fragment>\nif(uHigh.x>.001)gl_FragColor.rgb=hiRain(gl_FragColor.rgb,vP.y*26.+vP.x*6.);}' }));
  sky.userData.dyn = true; scene.add(sky);
  const sp = []; for (let i = 0; i < 900; i++) { const v = new THREE.Vector3().randomDirection(); if (v.y < .05) v.y = -v.y + .05; sp.push(v.x * 220, v.y * 220, v.z * 220); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#fff', size: 1.6, sizeAttenuation: false, transparent: true, fog: false })); scene.add(stars);
  hemi = new THREE.HemisphereLight('#dcecff', '#9a9a86', 1.2); scene.add(hemi);
  sun = new THREE.DirectionalLight('#fff1d6', 2.6); 
  const sc = sun.shadow.camera; sc.left = sc.bottom = -60; sc.right = sc.top = 60; sc.near = 1; sc.far = 260; sun.shadow.bias = -.0004; sun.shadow.normalBias = .04;
  scene.add(sun); scene.add(sun.target);
  for (let i = 0; i < 2; i++) { const l = new THREE.PointLight('#ffcf7a', 0, 22, 1.4); scene.add(l); lampLights.push(l); }
  roomLight = new THREE.PointLight('#ffe2b0', 0, 12, 1.6); scene.add(roomLight);
  scene.fog = new THREE.Fog('#cfe7f5', 60, 215);
}
const C = (a) => new THREE.Color(a), _gr = new THREE.Color(), _wh = new THREE.Color('#ffffff');
const SKY = [ // hour, top, bottom, sunI, hemiI, fog
  [0, C('#050a1a'), C('#0c1630'), 0, .25], [5, C('#0b1430'), C('#2a2a48'), 0, .3], [6.5, C('#3a5a9a'), C('#f2a36a'), .9, .6],
  [9, C('#3f8fe0'), C('#cfe7f5'), 2.6, 1.15], [17, C('#3f8fe0'), C('#d8ecf5'), 2.4, 1.1], [19.5, C('#3a4a8a'), C('#f08a50'), .9, .6],
  [21, C('#0d1538'), C('#2c2a50'), .05, .32], [24, C('#050a1a'), C('#0c1630'), 0, .25]];
export function updateSky(clock, px, pz, py = 0) {
  const h = hourOf(clock); let i = 0; while (i < SKY.length - 2 && SKY[i + 1][0] <= h) i++;
  const a = SKY[i], b = SKY[i + 1], t = clamp((h - a[0]) / (b[0] - a[0]), 0, 1);
  const top = a[1].clone().lerp(b[1], t), bot = a[2].clone().lerp(b[2], t);
  sky.material.uniforms.top.value.copy(top); sky.material.uniforms.bot.value.copy(bot); scene.fog.color.copy(bot);
  const ang = (h - 6) / 12 * Math.PI; const sd = new THREE.Vector3(Math.cos(ang) * .8, Math.sin(ang), .45).normalize();
  const night = sd.y < -.05; const md = night ? sd.clone().negate() : sd; // moon light at night
  sky.material.uniforms.sunDir.value.copy(sd);
  sun.intensity = lerp(a[3], b[3], t) + (night ? .22 : 0); sun.color.set(night ? '#8aa4ff' : '#fff1d6');
  hemi.intensity = lerp(a[4], b[4], t) * 1.9; hemi.color.set(night ? '#7f93d6' : '#dcecff');
  sun.position.set(px + md.x * 120, md.y * 120 + 10, pz + md.z * 120); sun.target.position.set(px, 0, pz);
  sky.position.set(px, py, pz); stars.position.set(px, py, pz);
  const dark = clamp(1 - lerp(a[4], b[4], t) / .9, 0, 1); stars.material.opacity = dark;
  M.lampOn.emissiveIntensity = dark > .35 ? 2.2 : 0;
  const wi = dark > .35 ? 1.4 : 0; if (G._wi !== wi) { G._wi = wi; if (G.cityNight) G.cityNight.value = wi; for (const m of G.nightMats) m.emissiveIntensity = wi; for (const m of G.winMats || []) m.emissiveIntensity = wi * .6; }
  // nearest lamps light up
  if (dark > .35) { const ls = lamps.map(p => [p, (p.x - px) ** 2 + (p.z - pz) ** 2]).sort((u, v) => u[1] - v[1]); lampLights.forEach((l, k) => { l.position.copy(ls[k][0]); l.position.y -= .3; l.intensity = 30; }); }
  else lampLights.forEach(l => l.intensity = 0);
  let rs = null, rd = 400; for (const v of roomSpots) { const d = (v.x - px) ** 2 + (v.z - pz) ** 2; if (d < rd) { rd = d; rs = v; } }
  if (rs) { roomLight.position.copy(rs); roomLight.intensity = 7; } else roomLight.intensity = 0;
  G.dark = dark; updateGfx(h, dark, lerp(a[3], b[3], t), bot); if (G.bolt) { hemi.intensity += G.bolt * 3.4; hemi.color.set('#dfe8ff'); }
  { const u = sky.material.uniforms, w = G.rain || 0; u.uT.value += .016; u.cl.value = .57 + w * .36; u.dk.value = dark; if (w > .02) { const g = _gr.setRGB(.42, .46, .52).multiplyScalar(1 - dark * .86); top.lerp(g, w * .72); bot.lerp(g, w * .6); u.top.value.copy(top); u.bot.value.copy(bot); scene.fog.color.copy(bot); sun.intensity *= 1 - w * .55; hemi.intensity *= 1 - w * .1; } scene.fog.near = 60 - 25 * w; scene.fog.far = 215 - 60 * w; if (G.bolt) { u.top.value.lerp(_wh, G.bolt * .5); u.bot.value.lerp(_wh, G.bolt * .5); } }
}


// ---------------- procedural city buildings (my own models) ----------------
const FAC = {}; G.nightMats = G.nightMats || [];
function facade(key, draw) { // texture tile = 4 window bays x 1 floor (12 m x 3 m), plus a night version with random lit windows
  if (FAC[key]) return FAC[key];
  const map = canvasTex(256, 64, (x, w, h) => draw(x, w, h, false), [1, 1]);
  const em = canvasTex(256, 64, (x, w, h) => { x.fillStyle = '#000'; x.fillRect(0, 0, w, h); for (let i = 0; i < 4; i++) if (Math.random() < .45) { x.fillStyle = pick(['#ffd68a', '#ffe9b8', '#bfe0ff', '#ffc070']); x.fillRect(i * 64 + 12, 14, 40, 36); } }, [1, 1]);
  const m = lam({ map, emissiveMap: em, emissive: '#ffffff', emissiveIntensity: 0, roughness: .7 }); m.userData.mask = em.image; G.nightMats.push(m);
  return FAC[key] = m;
}
const FACADES = {
  glass: (x, w, h) => { x.fillStyle = '#2f5f86'; x.fillRect(0, 0, w, h); for (let i = 0; i < 4; i++) { const g = x.createLinearGradient(i * 64, 0, i * 64 + 64, 64); g.addColorStop(0, '#5f9fd0'); g.addColorStop(1, '#2a557a'); x.fillStyle = g; x.fillRect(i * 64 + 3, 4, 58, 56); } x.fillStyle = '#c8d4dc'; x.fillRect(0, 0, w, 4); },
  office: (x, w, h) => { x.fillStyle = '#c9c2b4'; x.fillRect(0, 0, w, h); x.fillStyle = '#34495e'; x.fillRect(0, 14, w, 36); x.fillStyle = '#c9c2b4'; for (let i = 0; i <= 4; i++) x.fillRect(i * 64 - 3, 14, 6, 36); },
  brick: (x, w, h) => { x.fillStyle = '#a24f38'; x.fillRect(0, 0, w, h); x.fillStyle = '#8f4330'; for (let r = 0; r < 8; r++) for (let c = 0; c < 16; c++) x.fillRect(c * 16 + (r % 2) * 8, r * 8, 15, 1); for (let i = 0; i < 4; i++) { x.fillStyle = '#e8dcc2'; x.fillRect(i * 64 + 10, 10, 44, 42); x.fillStyle = '#3a4a5a'; x.fillRect(i * 64 + 13, 13, 38, 36); x.fillStyle = '#e8dcc2'; x.fillRect(i * 64 + 31, 13, 2, 36); } },
  panel: (x, w, h) => { x.fillStyle = '#d8d6cf'; x.fillRect(0, 0, w, h); x.strokeStyle = '#a9a69c'; x.lineWidth = 2; for (let i = 0; i < 4; i++) x.strokeRect(i * 64 + 1, 1, 62, 62); for (let i = 0; i < 4; i++) { x.fillStyle = '#3d4a56'; x.fillRect(i * 64 + 14, 12, 36, 30); if (i % 2) { x.fillStyle = '#b9b4a6'; x.fillRect(i * 64 + 8, 42, 48, 16); x.fillStyle = pick(['#c94a3a', '#3a7ac9', '#d8b23a', '#5aa04a']); x.fillRect(i * 64 + 8, 42, 48, 4); } } },
  stucco: (x, w, h) => { x.fillStyle = '#e9d3a8'; x.fillRect(0, 0, w, h); noise(x, w, h, ['#e0c898', '#f2dfb8'], 300, 3); for (let i = 0; i < 4; i++) { x.fillStyle = '#5d4a3a'; x.fillRect(i * 64 + 16, 12, 32, 36); x.fillStyle = '#8fb8d8'; x.fillRect(i * 64 + 19, 15, 26, 30); } },
};
const roofMat = () => mat('#55585c');
function tower(x, z, w, d, h, style, mc) {
  const m = facade(style, FACADES[style]); const g = uvBox(w, h, d); const o = new THREE.Mesh(g, [m, m, roofMat(), roofMat(), m, m]); o.position.set(x, h / 2, z); o.castShadow = true; o.receiveShadow = true; scene.add(o);
  addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, 0, h);
  // parapet + rooftop units
  box(w + .3, .8, .3, roofMat(), x, h + .4, z - d / 2, {}); box(w + .3, .8, .3, roofMat(), x, h + .4, z + d / 2, {}); box(.3, .8, d, roofMat(), x - w / 2, h + .4, z, {}); box(.3, .8, d, roofMat(), x + w / 2, h + .4, z, {});
  box(2.5, 1.6, 2, mat('#8a8f96'), x - w * .2, h + .8, z, {}); if (h > 30) { const t = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 2.5, 10), mat('#7a6a5a')); t.position.set(x + w * .25, h + 2.2, z + d * .2); scene.add(t); }
  // ground floor lobby band
  box(w + .1, 3.4, d + .1, mat(style === 'glass' ? '#1f3a52' : '#4a4f55'), x, 1.7, z, {});
  G.mapRects.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, c: mc || '#7f8a99' });
}
// Soviet-style panel block with an arch you can walk through into the courtyard
function panelBlock(x, z, len, dep, floors, alongX, arch = .5) {
  const h = floors * 3; const m = facade('panel', FACADES.panel); const aw = 4.2, ah = 3.6;
  const L = alongX ? len : dep, D = alongX ? dep : len; const a0 = (alongX ? x - len / 2 : z - len / 2) + len * arch - aw / 2;
  const seg = (s0, s1) => { const l = s1 - s0; const c = (s0 + s1) / 2; const W = alongX ? l : dep, Dd = alongX ? dep : l; const cx = alongX ? c : x, cz = alongX ? z : c;
    const o = new THREE.Mesh(uvBox(W, h, Dd), [m, m, roofMat(), roofMat(), m, m]); o.position.set(cx, h / 2, cz); o.castShadow = true; o.receiveShadow = true; scene.add(o); addCollider(cx - W / 2, cx + W / 2, cz - Dd / 2, cz + Dd / 2, 0, h); };
  const s0 = alongX ? x - len / 2 : z - len / 2, s1 = alongX ? x + len / 2 : z + len / 2;
  seg(s0, a0); seg(a0 + aw, s1);
  const bridge = new THREE.Mesh(uvBox(alongX ? aw : dep, h - ah, alongX ? dep : aw), [m, m, roofMat(), roofMat(), m, m]); bridge.position.set(alongX ? a0 + aw / 2 : x, ah + (h - ah) / 2, alongX ? z : a0 + aw / 2); scene.add(bridge);
  addCollider(alongX ? a0 + aw / 2 - aw / 2 : x - dep / 2, alongX ? a0 + aw : x + dep / 2, alongX ? z - dep / 2 : a0, alongX ? z + dep / 2 : a0 + aw, ah, h);
  // entrance canopies
  for (let k = .2; k < 1; k += .3) { const ex = alongX ? s0 + len * k : x + dep / 2 + .6, ez = alongX ? z + dep / 2 + .6 : s0 + len * k; if (Math.abs((alongX ? ex : ez) - (a0 + aw / 2)) < 4) continue; box(alongX ? 2.4 : 1.2, .15, alongX ? 1.2 : 2.4, mat('#7a7f84'), ex, 2.6, ez, {}); }
  G.mapRects.push({ x0: x - L / 2, x1: x + L / 2, z0: z - D / 2, z1: z + D / 2, c: '#9a9890' });
  STANDS.push({ x: alongX ? a0 + aw / 2 : x, z: alongX ? z + dep / 2 + 3 : a0 + aw / 2 });
}
const SHOPNAMES = ['Аптека', 'Пекарня', 'Ломбард', 'Тату', 'Кебаб', 'Барбершоп', 'Пиво', 'Ремонт телефонов', 'Цветы', 'Шаурма'];
function shopRow(x, z, len, dep, face) {
  const f = FDIR[face]; const alongX = face === 'N' || face === 'S'; const W = alongX ? len : dep, D = alongX ? dep : len; const h = 7;
  const m = facade('stucco', FACADES.stucco); const o = new THREE.Mesh(uvBox(W, h, D), [m, m, roofMat(), roofMat(), m, m]); o.position.set(x, h / 2, z); o.castShadow = true; scene.add(o);
  addCollider(x - W / 2, x + W / 2, z - D / 2, z + D / 2, 0, h);
  const n = Math.max(1, Math.round(len / 8)); for (let i = 0; i < n; i++) { const t = (i + .5) / n - .5; const sx = x + (alongX ? t * len : f[0] * (W / 2 + .05)), sz = z + (alongX ? f[1] * (D / 2 + .05) : t * len);
    if (!M.shopWin) { M.shopWin = lam({ color: '#3f5b72', emissive: '#ffcf8a', emissiveIntensity: 0 }); G.nightMats.push(M.shopWin); }
    const win = new THREE.Mesh(new THREE.BoxGeometry(len / n - 1.2, 2.6, .1), M.shopWin); const bw = len / n - 1.2; for (const [fw, fh, fx, fy] of [[bw + .2, .12, 0, 1.33], [bw + .2, .3, 0, -1.4], [.12, 2.8, bw / 2 + .04, 0], [.12, 2.8, -bw / 2 - .04, 0], [.08, 2.6, 0, 0]]) { const q = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, .24), mat('#2a2f35')); q.position.set(fx, fy, 0); win.add(q); }
    win.position.set(sx, 1.6, sz); win.rotation.y = Math.atan2(f[0], f[1]); scene.add(win);
    const aw = new THREE.Mesh(new THREE.BoxGeometry(alongX ? len / n - .6 : 1.4, .12, alongX ? 1.4 : len / n - .6), mat(pick(['#c0392b', '#2c7a4b', '#2a5ca8', '#d68a1a', '#7a3a8a']))); aw.position.set(sx + f[0] * .7, 3.3, sz + f[1] * .7); aw.rotation[alongX ? 'x' : 'z'] = (alongX ? f[1] : -f[0]) * .25; scene.add(aw);
    label(pick(SHOPNAMES), sx + f[0] * .12, 4.5, sz + f[1] * .12, { size: .9, face, bg: '#1d2a35ee', fg: pick(['#ffd35a', '#8be05a', '#ff8a7a', '#9fd8ff']) }); }
  G.mapRects.push({ x0: x - W / 2, x1: x + W / 2, z0: z - D / 2, z1: z + D / 2, c: '#b08a5a' });
}
function warehouse(x, z, w, d, h, face) {
  const o = new THREE.Mesh(uvBox(w, h, d, 6, 6), M.metal); o.position.set(x, h / 2, z); o.castShadow = true; o.receiveShadow = true; scene.add(o); addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, 0, h);
  box(w + .6, .3, d + .6, mat('#6a6f75'), x, h + .15, z, {}); const f = FDIR[face]; const alongX = face === 'N' || face === 'S';
  for (const t of [-.25, .25]) { const dx = alongX ? t * w : 0, dz = alongX ? 0 : t * d; const gd = new THREE.Mesh(new THREE.BoxGeometry(4, 4.2, .2), M.garage); gd.position.set(x + dx + f[0] * (w / 2 + .02), 2.1, z + dz + f[1] * (d / 2 + .02)); gd.rotation.y = Math.atan2(f[0], f[1]); scene.add(gd); }
  G.mapRects.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, c: '#4f7a86' });
}
function garages(x0, z, n, face) { for (let i = 0; i < n; i++) { const x = x0 + i * 3.2; box(3.1, 2.6, 6, mat(pick(['#9a9a92', '#8f8a80', '#a8a49a'])), x, 1.3, z, { col: true }); const f = FDIR[face];
  const gd = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, .16), mat(pick(['#6a7a5a', '#7a5a4a', '#5a6a8a', '#8a8a8a']))); gd.position.set(x, 1.1, z + f[1] * 3.02); gd.rotation.y = f[1] > 0 ? 0 : Math.PI; scene.add(gd); } }
function policeStation(x, z, face) {
  const w = 16, d = 12, h = 7; const m = facade('office', FACADES.office); const o = new THREE.Mesh(uvBox(w, h, d), [m, m, roofMat(), roofMat(), m, m]); o.position.set(x, h / 2, z); scene.add(o); addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, 0, h);
  const f = FDIR[face]; box(w + .1, .6, d + .1, mat('#2b49ff'), x, 3.4, z, {}); label('ПОЛИЦИЯ', x + f[0] * (w / 2 + .12), 5.6, z + f[1] * (d / 2 + .12), { face, bg: '#1b2a5aee', fg: '#ffffff', size: 1.5 });
  G.policeHQ = { x: x + f[0] * (d / 2 + 3), z: z + f[1] * (d / 2 + 3) }; G.mapRects.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, c: '#2b49ff' });
}
function playground(x, z) { const fr = mat('#d8b23a'); box(.12, 2.4, .12, fr, x - 1.4, 1.2, z, {}); box(.12, 2.4, .12, fr, x + 1.4, 1.2, z, {}); box(3, .12, .12, fr, x, 2.4, z, {});
  for (const s2 of [-.6, .6]) { box(.04, 1.6, .04, mat('#888'), x + s2, 1.6, z, {}); box(.5, .06, .25, mat('#c0392b'), x + s2, .8, z, {}); }
  const sb = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, .3, 16), mat('#d8c89a')); sb.position.set(x + 4, .15, z); scene.add(sb); }

// ---------------- ground, roads from the graph, water ----------------
const SEA = { x0: 24, z0: 88, x1: 290, z1: 290 };
function ground() {
  const S = 300; const sh = new THREE.Shape([new THREE.Vector2(-S, -S), new THREE.Vector2(S, -S), new THREE.Vector2(S, S), new THREE.Vector2(-S, S)]);
  for (const h of [...(G.groundHoles || []), SEA]) sh.holes.push(new THREE.Path([new THREE.Vector2(h.x0, -h.z0), new THREE.Vector2(h.x0, -h.z1), new THREE.Vector2(h.x1, -h.z1), new THREE.Vector2(h.x1, -h.z0)]));
  const g = new THREE.ShapeGeometry(sh); g.rotateX(-Math.PI / 2);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 2 / S + .5, uv.getY(i) / 2 / S + .5);
  T.grass.repeat.set(150, 150); const m = new THREE.Mesh(g, M.grass); m.receiveShadow = true; scene.add(m);
  const flat = (w, d, mt, x, y, z, tw, td) => { const q = new THREE.PlaneGeometry(w, d); const u = q.attributes.uv; for (let i = 0; i < 4; i++) u.setXY(i, u.getX(i) * w / tw, u.getY(i) * d / td); const o = new THREE.Mesh(q, mt); o.rotation.x = -Math.PI / 2; o.position.set(x, y, z); o.receiveShadow = true; scene.add(o); return o; };
  const dash = mat('#e6b52c'), white = mat('#d9d6cb');
  for (const [a, b] of EDGES) { const [ax, az] = NODES[a], [bx, bz] = NODES[b], alongX = az === bz, W = roadW(alongX ? az : ax), e0 = roadW(alongX ? ax : az) / 2, e1 = roadW(alongX ? bx : bz) / 2, L = Math.hypot(bx - ax, bz - az), cx = (ax + bx) / 2, cz = (az + bz) / 2, wide = W > 12;
    flat(alongX ? L : W, alongX ? W : L, M.asph, cx, .02, cz, 5, 5);
    // lane markings: a double yellow line, white dashes on the wide avenues, all from thin strips
    const from = e0 + 4, len = L - e0 - e1 - 8, mid = from + len / 2, strip = (o, w, l, at, mt) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(alongX ? l : w, alongX ? w : l), mt); q.rotation.x = -Math.PI / 2; q.position.set(alongX ? ax + at : ax + o, .034, alongX ? az + o : az + at); scene.add(q); };
    strip(-.14, .12, len, mid, dash); strip(.14, .12, len, mid, dash); if (wide) for (const o of [-3.7, 3.7]) for (let t = from + 1.5; t < from + len; t += 5) strip(o, .13, 2.2, t, white); for (const o of [-W / 2 + .25, W / 2 - .25]) strip(o, .1, len, mid, white);
    for (const s2 of [-1, 1]) { const c0 = W / 2 + WALK / 2, w = alongX ? L - e0 - e1 : WALK, d = alongX ? WALK : L - e0 - e1, o = new THREE.Mesh(uvBox(w, .15, d, 2, 2), M.side), mx = (alongX ? (ax + e0 + bx - e1) / 2 : cx) + (alongX ? 0 : s2 * c0), mz = (alongX ? cz : (az + e0 + bz - e1) / 2) + (alongX ? s2 * c0 : 0); o.position.set(mx, .075, mz); scene.add(o);
      const k = new THREE.Mesh(new THREE.BoxGeometry(alongX ? w : .16, .17, alongX ? .16 : d), mat('#8f8c84')); k.position.set(alongX ? mx : ax + s2 * (W / 2 + .08), .085, alongX ? az + s2 * (W / 2 + .08) : mz); scene.add(k); }
    const n = Math.floor(L / 20); for (let i = 1; i < n; i++) { const t = i / n, lx = lerp(ax, bx, t), lz = lerp(az, bz, t), q = i % 2 ? 1 : -1, o = W / 2 + .7; if (alongX) lamp(lx, lz + q * o, q > 0 ? Math.PI : 0); else lamp(lx + q * o, lz, q > 0 ? -Math.PI / 2 : Math.PI / 2); }
  }
  for (const k in NODES) { const [x, z] = NODES[k], wx = roadW(x), wz = roadW(z); flat(wx, wz, M.asph, x, .025, z, 5, 5); // corners of the sidewalks, zebra crossings
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const o = new THREE.Mesh(uvBox(WALK, .15, WALK, 2, 2), M.side); o.position.set(x + sx * (wx / 2 + WALK / 2), .075, z + sz * (wz / 2 + WALK / 2)); scene.add(o); }
    if (ADJ[k].length > 2) for (const nb of ADJ[k]) { const [nx, nz] = NODES[nb], dx = Math.sign(nx - x), dz = Math.sign(nz - z), W = dx ? wz : wx, o = (dx ? wx : wz) / 2 + 2; for (let i = -W / 2 + .8; i <= W / 2 - .6; i += 1.35) { const st = new THREE.Mesh(new THREE.PlaneGeometry(dx ? 3 : .62, dx ? .62 : 3), white); st.rotation.x = -Math.PI / 2; st.position.set(x + dx * o + (dz ? i : 0), .036, z + dz * o + (dx ? i : 0)); scene.add(st); } } }
  // the harbour: water in a real basin with a stone quay
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(SEA.x1 - SEA.x0, SEA.z1 - SEA.z0), lam({ color: '#23566e' })); sea.rotation.x = -Math.PI / 2; sea.position.set((SEA.x0 + SEA.x1) / 2, -1.1, (SEA.z0 + SEA.z1) / 2); scene.add(sea); G.sea = sea;
  box(SEA.x1 - SEA.x0, 2.4, .6, M.conc, (SEA.x0 + SEA.x1) / 2, -1, SEA.z0 - .3, {}); box(.6, 2.4, SEA.z1 - SEA.z0, M.conc, SEA.x0 - .3, -1, (SEA.z0 + SEA.z1) / 2, {}); addCollider(SEA.x0, 138.05, SEA.z0, SEA.z1, -5, 1.2); addCollider(141.95, SEA.x1, SEA.z0, SEA.z1, -5, 1.2); addCollider(138.05, 141.95, 120.9, SEA.z1, -5, 1.2);
  box(4, .3, 34, M.wood, 140, .1, 104, {}); for (let i = 0; i < 7; i++) for (const q of [-1.8, 1.8]) box(.3, 2.6, .3, M.wood, 140 + q, -.9, 90 + i * 5, {}); G.floors.push({ x0: 138, x1: 142, z0: 87, z1: 121, y0: .25 });
  for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2; if (Math.sin(a) > .2 && Math.cos(a) > -.1) continue; const hgt = 26 + R() * 34, q = new THREE.Mesh(new THREE.ConeGeometry(52 + R() * 26, hgt, 7), mat('#4a6b3c', { flatShading: true })); q.position.set(Math.cos(a) * 300, hgt / 2 - 6, Math.sin(a) * 285); scene.add(q); }
}

// ---------------- the town ----------------
let homeN = 0;
const HC = ['#e8c9a0', '#bcd3e0', '#d9e2c4', '#efd3d3', '#d8cbe8', '#f0e3b0', '#c9d8d0', '#f2f0ea', '#a8c4a0'], HR = ['#7a3b2e', '#3c4a5a', '#5a3b2a', '#2f4a3a', '#6a2f2f', '#4a4a4a'];
function home(x, z, door, style, o = {}) { homeN++; const w = o.w || 9, d = o.d || 8;
  const ext = style === 'modern' ? mat(pick(['#f2f0ea', '#d9d4cc', '#c8c2b8'])) : (homeN % 3 === 0 ? M.brick : siding(HC[homeN % HC.length]));
  return property({ id: 'home' + homeN, name: 'Дом', kind: 'home', open: true, price: 0, x, z, w, d, door, doorAt: o.at ?? (.3 + (homeN % 3) * .2), ext, roof: HR[homeN % HR.length], style, seed: homeN, doorCol: ['#7a4a2a', '#2a4a7a', '#8a2a2a', '#2a5a3a', '#f2f0ea'][homeN % 5], ...o }); }
export function buildWorld(sc) {
  scene = sc; makeTextures(); makeMats(); makeSky();
  buildCity({ scene, M, T, R, box, uvBox, label, placeModel, property, home, shopRow, warehouse, garages, lamp, tree, bench, dumpster, car, fence, hydrant, pallets, deadDrop, ground, playground, interiorLight, siding, bed, table, rug, sofa, tv, fridge, counter, chair, facade, FDIR, FACE, roomSpots, SEA, walls, door, lid, piece, winPlan, F, kitM });
  for (const [x, z] of G.fires || []) lamps.push(new THREE.Vector3(x, 1.9, z));
  refreshOwned();
}
export function propAt(x, z, y = 0) { for (const p of Object.values(PROPS)) { const r = p.rect; if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) return p; } return null; }
// sidewalk corner of a node for a walker on quadrant (sx, sz)
export function corner(k, sx, sz) { const [x, z] = NODES[k]; return [x + sx * walkAt(x), z + sz * walkAt(z)]; }
export function districtAt(x, z) { return DISTRICTS.find(d => d.rects.some(r => x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3])) || null; }
export function nearestNode(x, z) { let best = null, bd = 1e9; for (const k in NODES) { const [nx, nz] = NODES[k]; const d = (nx - x) ** 2 + (nz - z) ** 2; if (d < bd) { bd = d; best = k; } } return best; }
export function pathNodes(a, b) { const prev = { [a]: null }; const q = [a]; while (q.length) { const c = q.shift(); if (c === b) break; for (const n of ADJ[c]) if (!(n in prev)) { prev[n] = c; q.push(n); } } const p = []; let c = b; while (c) { p.unshift(c); c = prev[c]; } return p; }
