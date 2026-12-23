// Shared state, assets and helpers
import { mixOf, MIXFX } from './mixes.js';
import * as THREE from 'three';
import { buildModels } from './models.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EN2, latin } from './lang.js';
export { THREE };

export const G = {
  models: {}, colliders: [], floors: [], interact: [], npcs: [], peers: new Map(),
  world: { plants: {}, items: {}, lockers: {}, drops: {}, owned: { motel: 1 }, deals: {}, order: null, spent: 0, clock: 8 * 60, day: 1, contacts: {} },
  isHost: true, net: null, myId: 'local', name: 'Горилла',
  keys: {}, uiOpen: false, phoneOpen: false, locked: false,
  player: null, scene: null, camera: null, renderer: null,
  fx: {}, chasedBy: 0, hidden: false,
};

export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const uid = () => Math.random().toString(36).slice(2, 10);
export const pick = a => a[Math.floor(Math.random() * a.length)];
export function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const money = n => '$' + Math.round(n).toLocaleString('ru-RU');

// ---------- strains & items ----------
const STRAINS0 = {
  og:     { name: 'OG Kush',          color: '#5fae3c', seed: 30,  grow: 240, yld: [6, 9],  price: 45,  fx: ['red', 'chill'],             tier: 0, unlock: 0 },
  sour:   { name: 'Sour Diesel',      color: '#c3cf4a', seed: 60,  grow: 300, yld: [6, 10], price: 70,  fx: ['hyper', 'red'],             tier: 1, unlock: 400 },
  purple: { name: 'Purple Haze',      color: '#9a5be6', seed: 110, grow: 330, yld: [7, 11], price: 110, fx: ['trippy', 'chill'],          tier: 2, unlock: 1500 },
  green:  { name: 'Green Crack',      color: '#3ddc6a', seed: 160, grow: 360, yld: [7, 11], price: 150, fx: ['hyper', 'crazy'],           tier: 3, unlock: 4000 },
  gdp:    { name: 'Granddaddy Purple',color: '#6b2aa0', seed: 240, grow: 420, yld: [8, 12], price: 210, fx: ['sleepy', 'red', 'trippy'],  tier: 4, unlock: 9000 },
  banana: { name: 'Banana Gorilla',   color: '#f0d040', seed: 400, grow: 480, yld: [9, 14], price: 320, fx: ['crazy', 'trippy', 'red'],   tier: 5, unlock: 20000 },
};
// a mixed strain is worked out from its key the first time somebody asks for it
export const STRAINS = new Proxy(STRAINS0, { get: (o, k) => k in o ? o[k] : typeof k === 'string' && k.includes('+') ? mixOf(k, STRAINS0) : undefined });
export const FXNAME = { red: 'красные глаза', chill: 'расслабон', hyper: 'гиперактив', trippy: 'глюки', crazy: 'дурной', sleepy: 'сонный', ...MIXFX };

// t: type. max: stack size
export const ITEMS = {
  money:   { name: 'Пачка денег', max: 20000, col: '#5fbf5a' },
  seed:    { name: 'Семена', max: 20, col: '#d9b56b', strain: 1 },
  pot:     { name: 'Горшок', max: 5, col: '#c4683c', place: 'pot' },
  soil:    { name: 'Мешок земли', max: 1, col: '#5a3d26', uses: 3 },
  can:     { name: 'Лейка', max: 1, col: '#4f9be0' },
  fert:    { name: 'Удобрение', max: 1, col: '#9be04f', uses: 3 },
  scissors:{ name: 'Ножницы', max: 1, col: '#d0d0d0' },
  knife:   { name: 'Нож', max: 1, col: '#cfd6dc' },
  spray:   { name: 'Пульверизатор', max: 1, col: '#2fa05a' },
  camera:  { name: 'Камера', max: 1, col: '#2b3036' },
  bags:    { name: 'Пустые пакетики', max: 100, col: '#e8f2ff' },
  jarE:    { name: 'Пустая банка', max: 10, col: '#bfe3ef' },
  buds:    { name: 'Шишки', max: 100, col: '#5fae3c', strain: 1, unit: 'г' },
  pack:    { name: 'Белый квадрат', max: 10, col: '#f7f7f2', strain: 1 },
  baggie:  { name: 'Пакетик 2г', max: 20, col: '#cfe8c0', strain: 1 },
  jar:     { name: 'Банка 5г', max: 10, col: '#9fd18a', strain: 1 },
  joint:   { name: 'Косяк', max: 20, col: '#f2ead8', strain: 1 },
  myjoint: { name: 'Вечный косяк', max: 1, col: '#f2ead8', strain: 1 },
  cig:     { name: 'Сигарета', max: 20, col: '#ffffff' },
  mycig:   { name: 'Вечная сигарета', max: 1, col: '#ffffff' },
  papers:  { name: 'Бумажки', max: 50, col: '#fff7e6' },
  hammer:  { name: 'Молоток', max: 1, col: '#8a6a4a' },
  lighter: { name: 'Зажигалка', max: 1, col: '#e04f4f', uses: 40 },
  locker:  { name: 'Шкафчик', max: 1, col: '#7d8a96', place: 'locker' },
  soda:    { name: 'Газировка', max: 6, col: '#e04a3a' },
  chips:   { name: 'Чипсы', max: 6, col: '#ffb02e' },
  banana:  { name: 'Банан', max: 10, col: '#ffd83a' },
  pizza:   { name: 'Коробка с пиццей', max: 4, col: '#efe2c8' },
  slice:   { name: 'Кусок пиццы', max: 6, col: '#ffd25a' },
  news:    { name: 'Газета', max: 12, col: '#efeade' },
  chili:   { name: 'Перец чили', max: 10, col: '#d8301e' },
  honey:   { name: 'Мёд', max: 10, col: '#e89a1c' },
  choco:   { name: 'Шоколад', max: 10, col: '#6b3a1e' },
  ice:     { name: 'Мятный лёд', max: 10, col: '#8fe0ee' },
  glit:    { name: 'Блёстки', max: 10, col: '#ff8af0' },
  mixer:   { name: 'Миксер', max: 1, col: '#c8322a', place: 'mixer' },
  salute:  { name: 'Салют', max: 5, col: '#e23a5a' },
  smokeb:  { name: 'Дымовуха', max: 5, col: '#6a7580' },
  gpistol:   { name: 'Пистолет «Банан-17»', max: 1, col: '#e8b820' },
  grevolver: { name: 'Револьвер «Кокос»', max: 1, col: '#8a5a34' },
  gsmg:      { name: 'Автомат «Лиана»', max: 1, col: '#3f9a4a' },
  gshotgun:  { name: 'Дробовик «Бабуин»', max: 1, col: '#a8442c' },
  grifle:    { name: 'Винтовка «Горилла»', max: 1, col: '#e07a1c' },
  ammo:    { name: 'Патроны', max: 240, col: '#e0b050' },
  shells:  { name: 'Дробь', max: 60, col: '#c8322a' },
  vest:    { name: 'Бронежилет', max: 1, col: '#3b4a3a' },
  energy:  { name: 'Энергетик', max: 5, col: '#40e0d0' },
  heart:   { name: 'Сердце', max: 5, col: '#8a1414' },
  head:    { name: 'Голова с хребтом', max: 1, col: '#8a1414' },
};
export function itemName(it) {
  if (!it) return '';
  const d = ITEMS[it.t]; let s = d.name; if (it.perm && it.t === 'lighter') s = 'Вечная зажигалка';
  if (d.strain && it.s) s += ' · ' + STRAINS[it.s].name;
  if (it.t === 'money') return money(it.n);
  return tr(s);
}
export function sameStack(a, b) { return a && b && !a.perm && !b.perm && a.t === b.t && a.s === b.s && a.m === b.m && Math.abs((a.q || 1) - (b.q || 1)) < 0.03 && !a.open && !b.open && !a.cut && !b.cut && !a.gift === !b.gift && a.w === undefined && b.w === undefined && a.u === undefined && b.u === undefined; }
export function sellPrice(it) {
  const st = STRAINS[it.s]; if (!st) return 0;
  const base = st.price * (it.q || 1);
  return it.t === 'baggie' ? base : it.t === 'joint' ? base * 0.6 : it.t === 'jar' ? base * 2.8 : it.t === 'pack' ? base * 1.7 : it.t === 'buds' ? base * .7 : 0;
}

// ---------- canvas textures ----------
export function canvasTex(w, h, draw, rep = [1, 1]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); t.anisotropy = 8; return t;
}
export function noise(x, w, h, cols, n = 3000, s = 3) { for (let i = 0; i < n; i++) { x.fillStyle = pick(cols); x.globalAlpha = .25 + Math.random() * .4; x.fillRect(Math.random() * w, Math.random() * h, s * Math.random() + 1, s * Math.random() + 1); } x.globalAlpha = 1; }
// Lambert everywhere: looks the same here and is far cheaper than PBR on a headset
export function lam(o) { const { roughness, metalness, ...r } = o; return new THREE.MeshLambertMaterial(r); }
// many small coloured pieces -> one mesh. Pieces under a node with userData.keep, textured, see-through or glowing pieces stay as they are.
const fuseM = {}; function fuseMat(lit) { if (fuseM[lit]) return fuseM[lit]; const m = fuseM[lit] = new THREE.MeshLambertMaterial({ vertexColors: true }); if (lit) m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vColor * .4;'); }; if (lit) m.customProgramCacheKey = () => 'lit'; return m; }
export function fuse(root, lit = 0) {
  root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), L = []; const walk = o => { if (o !== root && (o.userData.keep || !o.visible)) return; if (o.isMesh && !o.isSkinnedMesh && !Array.isArray(o.material)) { const m = o.material; if (m.isMeshLambertMaterial && !m.map && !m.transparent && !m.alphaTest && (lit || m.emissive.r + m.emissive.g + m.emissive.b === 0 || !m.emissiveIntensity) && (m.side === THREE.FrontSide)) L.push(o); } o.children.forEach(walk); }; walk(root); if (L.length < 2) return root;
  let n = 0; const G2 = L.map(o => { const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); if (o.material.flatShading || !g.attributes.normal) g.computeVertexNormals(); g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)); n += g.attributes.position.count; return g; });
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3); let i = 0; G2.forEach((g, k) => { const q = L[k].material.color, vc = L[k].material.vertexColors ? g.attributes.color : null; P.set(g.attributes.position.array, i * 3); N.set(g.attributes.normal.array, i * 3); for (let j = 0; j < g.attributes.position.count; j++) { C[(i + j) * 3] = q.r * (vc ? vc.getX(j) : 1); C[(i + j) * 3 + 1] = q.g * (vc ? vc.getY(j) : 1); C[(i + j) * 3 + 2] = q.b * (vc ? vc.getZ(j) : 1); } i += g.attributes.position.count; g.dispose(); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  for (const o of L) { if (o === root) continue; const kids = [...o.children]; const p = o.parent; if (kids.length) { const h = new THREE.Group(); h.position.copy(o.position); h.quaternion.copy(o.quaternion); h.scale.copy(o.scale); kids.forEach(k => h.add(k)); p.add(h); } p.remove(o); }
  if (L.includes(root)) { root.geometry = g; root.material = fuseMat(lit); return root; } const m = new THREE.Mesh(g, fuseMat(lit)); m.userData.fused = 1; root.add(m); return root;
}
const matCache = {};
export function mat(col, opts = {}) {
  const k = col + JSON.stringify(opts);
  return matCache[k] || (matCache[k] = lam({ color: col, ...opts }));
}

// ---------- models ----------
// plain float attributes: easier to merge, skin and read back
function plain(a) { const out = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) { out[i * a.itemSize] = a.getX(i); out[i * a.itemSize + 1] = a.getY(i); if (a.itemSize > 2) out[i * a.itemSize + 2] = a.getZ(i); } return new THREE.BufferAttribute(out, a.itemSize); }
export async function loadModels(prog) { // everything is built by models.js; only mum is a file, and the game goes on without it
  const mum = Promise.race([new Promise(res => new GLTFLoader().load('models/mum.glb', g => { const s = g.scene; s.traverse(o => { if (!o.isMesh) return; for (const k in o.geometry.attributes) o.geometry.setAttribute(k, plain(o.geometry.attributes[k])); const map = o.material.map; if (map) map.anisotropy = 4; o.material = new THREE.MeshLambertMaterial({ map, color: '#ffffff' }); }); const box = new THREE.Box3().setFromObject(s); G.models.mum = { scene: s, size: box.getSize(new THREE.Vector3()), box }; res(); }, undefined, () => res())), new Promise(r => setTimeout(r, 9000))]);
  await buildModels(G.models, prog); await mum; G.models.mum ||= G.models.woman;
  try { await Promise.race([document.fonts.load('900 64px Rubik'), new Promise(r => setTimeout(r, 2500))]); } catch (e) { /* system font then */ }
}
// height-normalised clone
export function model(n, height) {
  const m = G.models[n]; const o = m.scene.clone(true); const k = height / m.size.y; o.scale.setScalar(k);
  o.userData.size = m.size.clone().multiplyScalar(k); return o;
}

// ---------- collision (boxes in a spatial hash: the town has thousands of them) ----------
const CELL = 8; const hash = new Map(); const hk = (i, j) => i * 100003 + j;
function cellsOf(c, fn) { const i0 = Math.floor(c.x0 / CELL), i1 = Math.floor(c.x1 / CELL), j0 = Math.floor(c.z0 / CELL), j1 = Math.floor(c.z1 / CELL); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) fn(hk(i, j)); }
function hashAdd(c) { cellsOf(c, k => { let b = hash.get(k); if (!b) hash.set(k, b = []); b.push(c); }); }
function hashDel(c) { cellsOf(c, k => { const b = hash.get(k); if (b) { const i = b.indexOf(c); if (i >= 0) b.splice(i, 1); } }); }
let qid = 0;
export function nearColliders(x0, x1, z0, z1, fn) { qid++; const i0 = Math.floor(x0 / CELL), i1 = Math.floor(x1 / CELL), j0 = Math.floor(z0 / CELL), j1 = Math.floor(z1 / CELL);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const b = hash.get(hk(i, j)); if (b) for (const c of b) { if (c._q === qid) continue; c._q = qid; if (fn(c) === false) return; } } }
export function addCollider(x0, x1, z0, z1, y0 = -10, y1 = 50, tag) { const c = { x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), y0, y1, tag }; G.colliders.push(c); hashAdd(c); G.navDirty?.(c); return c; }
// A box may be turned (o.a) and a hitbox may be round (o.r): x0..z1 is then only the square around it.
const spanOf = o => { if (o.r) return [o.r, o.r]; o.c = Math.cos(o.a); o.s = Math.sin(o.a); const c = Math.abs(o.c), s = Math.abs(o.s); return [o.hx * c + o.hz * s, o.hx * s + o.hz * c]; };
const shaped = (o, y0, y1, tag) => { const [w, d] = spanOf(o), c = { x0: o.x - w, x1: o.x + w, z0: o.z - d, z1: o.z + d, y0, y1, tag, o }; G.colliders.push(c); hashAdd(c); G.navDirty?.(c); return c; };
export function addTurned(x, z, hx, hz, a, y0, y1, tag) { const q = Math.abs(Math.sin(2 * a)); if (q < .012) { const t = Math.abs(Math.sin(a)) > .7, w = t ? hz : hx, d = t ? hx : hz; return addCollider(x - w, x + w, z - d, z + d, y0, y1, tag); } return shaped({ x, z, hx, hz, a }, y0, y1, tag); }
export const addRound = (x, z, r, y0, y1, tag) => shaped({ x, z, r }, y0, y1, tag);
export const addMoving = (x, z, hx, hz, a, y0, y1, tag) => shaped({ x, z, hx, hz, a }, y0, y1, tag);
export function turnCollider(c, x, z, a) { const o = c.o; o.x = x; o.z = z; if (a !== undefined) o.a = a; const [w, d] = spanOf(o); moveCollider(c, x - w, x + w, z - d, z + d); }
// how far a point is from the footprint of a hitbox; minus = inside. NR gets the way out: [distance, nx, nz]
const NR = [0, 0, 0]; export function away(c, x, z) { const o = c.o; if (o?.r) { const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz) || 1e-6; NR[0] = d - o.r; NR[1] = dx / d; NR[2] = dz / d; return NR; }
  let lx, lz, hx, hz; if (o) { const dx = x - o.x, dz = z - o.z; lx = dx * o.c - dz * o.s; lz = dx * o.s + dz * o.c; hx = o.hx; hz = o.hz; } else { hx = (c.x1 - c.x0) / 2; hz = (c.z1 - c.z0) / 2; lx = x - c.x0 - hx; lz = z - c.z0 - hz; }
  const qx = Math.abs(lx) - hx, qz = Math.abs(lz) - hz, sx = lx < 0 ? -1 : 1, sz = lz < 0 ? -1 : 1; let nx = 0, nz = 0; if (qx > 0 && qz > 0) { const d = Math.hypot(qx, qz); NR[0] = d; nx = sx * qx / d; nz = sz * qz / d; } else if (qx > qz) { NR[0] = qx; nx = sx; } else { NR[0] = qz; nz = sz; }
  if (o) { NR[1] = nx * o.c + nz * o.s; NR[2] = -nx * o.s + nz * o.c; } else { NR[1] = nx; NR[2] = nz; } return NR; }
export const within = (c, x, z, m = 0) => x > c.x0 - m && x < c.x1 + m && z > c.z0 - m && z < c.z1 + m && (!c.o || away(c, x, z)[0] < m);
export function colliderFromObject(o, shrink = .3, tag) {
  o.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(o);
  return addCollider(b.min.x + shrink, b.max.x - shrink, b.min.z + shrink, b.max.z - shrink, b.min.y - 5, b.max.y, tag);
}
export function removeCollider(c) { const i = G.colliders.indexOf(c); if (i >= 0) { G.colliders.splice(i, 1); hashDel(c); G.navDirty?.(c); } }
export function moveCollider(c, x0, x1, z0, z1) { const same = Math.floor(x0 / CELL) === Math.floor(c.x0 / CELL) && Math.floor(x1 / CELL) === Math.floor(c.x1 / CELL) && Math.floor(z0 / CELL) === Math.floor(c.z0 / CELL) && Math.floor(z1 / CELL) === Math.floor(c.z1 / CELL); if (!same) hashDel(c); c.x0 = x0; c.x1 = x1; c.z0 = z0; c.z1 = z1; if (!same) hashAdd(c); }
export function restoreCollider(c) { if (!G.colliders.includes(c)) { G.colliders.push(c); hashAdd(c); G.navDirty?.(c); } }
// push circle (x,z,r) out of boxes, feet y, height h
G.groundAt = (x, z, y) => groundAt(x, z, y); G.resolve = (p, r, h) => resolve(p, r, h);
export function resolve(p, r, h = 1.7) {
  nearColliders(p.x - r, p.x + r, p.z - r, p.z + r, c => {
    if (p.y + h < c.y0 || p.y > c.y1 - .35 || p.x < c.x0 - r || p.x > c.x1 + r || p.z < c.z0 - r || p.z > c.z1 + r) return;
    const n = away(c, p.x, p.z), d = r - n[0]; if (d > 0) { p.x += n[1] * d; p.z += n[2] * d; }
  });
}
// the lowest thing above a point: ceilings, floors of the storey above, fire escapes
export function ceilAt(x, z, y, r = .16) { let c = 1e9; nearColliders(x - r, x + r, z - r, z + r, q => { if (q.y0 > y - .35 && q.y0 < c && q.y0 > .5 && within(q, x, z, r)) c = q.y0; }); return c; }
// floors: {x0,x1,z0,z1,y0,[y1,ramp:'x'|'z'],[hole]}
export function groundAt(x, z, y) {
  let g = -99, hole = false;
  for (const f of G.floors) {
    if (x < f.x0 || x > f.x1 || z < f.z0 || z > f.z1) continue;
    if (f.hole) { hole = true; continue; }
    const h = f.ramp ? f.y0 + (f.y1 - f.y0) * clamp(f.ramp === 'x' ? (x - f.x0) / (f.x1 - f.x0) : (z - f.z0) / (f.z1 - f.z0), 0, 1) : f.y0;
    if (h <= y + .6 && h > g) g = h;
  }
  if (!hole && y > -.6 && g < 0) g = 0;
  return g;
}
// line of sight on XZ (segment vs boxes taller than eye level)
export function los(ax, az, bx, bz, ey = 1.5) {
  let seen = true;
  nearColliders(Math.min(ax, bx), Math.max(ax, bx), Math.min(az, bz), Math.max(az, bz), c => {
    if (c.y1 < ey || c.y0 > ey) return;
    if (Math.max(ax, bx) < c.x0 || Math.min(ax, bx) > c.x1 || Math.max(az, bz) < c.z0 || Math.min(az, bz) > c.z1) return;
    if (c.o?.r) { const dx = bx - ax, dz = bz - az, t = clamp(((c.o.x - ax) * dx + (c.o.z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1); if (Math.hypot(ax + dx * t - c.o.x, az + dz * t - c.o.z) < c.o.r) { seen = false; return false; } return; }
    // slab test, in the frame of the box
    let t0 = 0, t1 = 1, ux = ax, uz = az, dx = bx - ax, dz = bz - az, B = [c.x0, c.x1, c.z0, c.z1]; if (c.o) { const o = c.o, px = ax - o.x, pz = az - o.z; ux = px * o.c - pz * o.s; uz = px * o.s + pz * o.c; [dx, dz] = [dx * o.c - dz * o.s, dx * o.s + dz * o.c]; B = [-o.hx, o.hx, -o.hz, o.hz]; }
    for (const [p, d, lo, hi] of [[ux, dx, B[0], B[1]], [uz, dz, B[2], B[3]]]) {
      if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) { t0 = 2; break; } continue; }
      let ta = (lo - p) / d, tb = (hi - p) / d; if (ta > tb) [ta, tb] = [tb, ta]; t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) break;
    }
    if (t0 <= t1 && t0 < 1) { seen = false; return false; }
  });
  return seen;
}

// ---------- tiny DOM helpers ----------
export const $ = id => document.getElementById(id);
export function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
export function toast(msg, cls = '') { G.onToast?.(tr(msg), cls); }
export function hhmm(clock) { const m = ((clock % 1440) + 1440) % 1440; const h = Math.floor(m / 60), mm = Math.floor(m % 60); return String(h).padStart(2, '0') + ':' + String(mm).padStart(2, '0'); }
export const hourOf = c => (((c % 1440) + 1440) % 1440) / 60;

// ---------- language: Russian strings are the source, English by phrase replacement ----------
G.lang = (() => { try { return localStorage.getItem('banana-lang') || 'ru'; } catch (e) { return 'ru'; } })();
export const EN = [
  ['Комендантский час', 'Curfew'], ['комендантский час', 'curfew'], ['Погоня!', 'Chase!'], ['время стоит, спать', 'time stopped, sleep'], ['День', 'Day'], ['День ', 'Day '],
  ['Вечная зажигалка', 'Infinite lighter'], ['Вечная сигарета', 'Infinite cigarette'], ['Вечный косяк', 'Infinite joint'], ['Сигарета', 'Cigarette'],
  ['Пачка денег', 'Cash stack'], ['Семена', 'Seeds'], ['Горшок', 'Pot'], ['Мешок земли', 'Soil bag'], ['Лейка', 'Watering can'], ['Удобрение', 'Fertilizer'], ['Ножницы', 'Scissors'],
  ['Пустые пакетики', 'Empty baggies'], ['Пустая банка', 'Empty jar'], ['Шишки', 'Buds'], ['Пакетик 2г', 'Baggie 2g'], ['Банка 5г', 'Jar 5g'], ['Косяк', 'Joint'], ['Бумажки', 'Rolling papers'],
  ['Молоток', 'Hammer'], ['Зажигалка', 'Lighter'], ['Шкафчик', 'Locker'], ['Энергетик', 'Energy drink'],
  ['Садовый маркет', 'Garden Market'], ['Оружейная «Ствол»', 'Gun Shop «Barrel»'], ['Оружейная «Горилла»', 'Gun Shop «Gorilla»'], ['Мини-маркет', 'Mini-mart'], ['АЗС', 'Gas station'], ['МОТЕЛЬ', 'MOTEL'],
  ['Сообщения', 'Messages'], ['Доставка', 'Delivery'], ['Недвижимость', 'Real estate'], ['Карта', 'Map'], ['Ферма', 'Farm'], ['Настройки', 'Settings'], ['Продажи', 'Sales'],
  ['Закрыть', 'Close'], ['Купить', 'Buy'], ['Купить «', 'Buy «'], ['Рюкзак', 'Backpack'], ['Правый карман', 'Right pocket'], ['Всего денег', 'Total cash'],
  ['Открыть шкафчик', 'Open locker'], ['Подобрать', 'Pick up'], ['Лечь спать', 'Go to sleep'], ['Встать с кровати', 'Get out of bed'], ['Спрятаться в мусорный бак', 'Hide in the dumpster'], ['Вылезти из бака', 'Climb out'],
  ['Предложить товар', 'Offer goods'], ['Отдать заказ', 'Hand over order'], ['Поговорить с Бредом', 'Talk to Brad'], ['в отключке', 'knocked out'],
  ['Сколько дать?', 'How much to give?'], ['Дать', 'Give'], ['Отмена', 'Cancel'], ['Продано', 'Sold'], ['Не хватает денег', 'Not enough money'], ['Куплено', 'Bought'],
  ['Язык', 'Language'], ['Заказы от клиентов', 'Customer orders'], ['Камера-мод', 'Camera mod'], ['Включено', 'On'], ['Выключено', 'Off'],
  ['Открыть', 'Open'], ['Открыть дверь', 'Open the door'], ['Закрыть дверь', 'Close the door'], ['Заперто', 'Locked'], ['— открыть', '— open'], ['Продаётся', 'For sale'],
  ['Полить', 'Water'], ['Удобрить', 'Fertilize'], ['Почистить листья', 'Trim leaves'], ['Собрать урожай', 'Harvest'], ['Засыпать землю', 'Add soil'], ['Посадить', 'Plant'], ['растёт', 'growing'],
  ['Рост', 'Growth'], ['Вода', 'Water'], ['Качество', 'Quality'], ['Засыхает — полей!', 'Drying out — water it!'],
  ['Подкурил. Поднеси ко рту', 'Lit. Bring it to your mouth'], ['Нужна зажигалка', 'You need a lighter'], ['В руке', 'In hand'], ['Рука пустая', 'Empty hand'],
  ['Новое сообщение', 'New message'], ['хочет', 'wants'], ['Нужно', 'Wants'], ['Плачу', 'Pays'], ['Метка на карте', 'Mark on map'], ['Метка', 'Mark'], ['Твоё', 'Yours'],
  ['Доброе утро!', 'Good morning!'], ['Тебя повязали. Товар изъяли, часть денег — «штраф».', 'Busted. Goods seized, part of your cash is a «fine».'],
  ['Стоять! Полиция!', 'Freeze! Police!'], ['Помогите!', 'Help!'], ['Ушёл, гад...', 'He got away...'], ['Не, я пас', 'Nah, I\'m good'],
  ['Ящик доставки', 'Delivery box'], ['Комната в мотеле', 'Motel room'], ['Контейнер', 'Container'], ['Дом с подвалом', 'House with basement'], ['Большой дом', 'Big house'],
];
EN.push(...EN2); EN.sort((a, b) => b[0].length - a[0].length); const EXACT = new Map(EN.slice().reverse()), CYR = /[а-яё]/i, seen = new Map();
export function tr(s) { // whole phrase first, then parts on word borders, names are spelled in Latin letters
  if (G.lang !== 'en' || !s) return s; const o0 = String(s); if (!CYR.test(o0)) return o0; if (EXACT.has(o0)) return EXACT.get(o0); if (seen.has(o0)) return seen.get(o0); let o = o0;
  for (const [r, e] of EN) { let i = o.indexOf(r); while (i >= 0) { const l = i && CYR.test(o[i - 1]) && CYR.test(r[0]), n = o[i + r.length], q = n && CYR.test(n) && CYR.test(r[r.length - 1]); if (l || q) { i = o.indexOf(r, i + 1); continue; } o = o.slice(0, i) + e + o.slice(i + r.length); i = o.indexOf(r, i + e.length); } if (!CYR.test(o)) break; }
  o = latin(o); if (seen.size > 600) seen.clear(); seen.set(o0, o); return o; }
export function setLang(l) { G.lang = l; try { localStorage.setItem('banana-lang', l); } catch (e) { } G.onLang?.(); }
