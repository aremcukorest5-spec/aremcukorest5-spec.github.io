// NPCs: civilians, customers, police (foot + cars), supplier; blood effects
import { ARMS } from './arms.js';
import { fuse, G, THREE, model, mat, clamp, lerp, pick, uid, resolve, los, hourOf, STRAINS, FXNAME, toast, tr } from './core.js';
import { MYHOMES, NODES, ADJ, STANDS, roadW, corner, nearestNode as nodeAt, pathNodes, POSTS, HIDES, districtAt, propAt, HOMES, TURF, lineAt, PROPS } from './world.js';
import { rigged, animate, stride, walkBody, walkArms, restArms } from './rig.js';
import { stepAct, startAct, stopAct, gaitOf } from './acts.js';
import { prepare, W } from './gore.js';
import { CIV, Kit, cbox } from './models.js';
import { roadKind, steer, jammed, escape, snap, stepNav } from './nav.js';
import { carGeo } from './cars.js';
import { glossy } from './gfx.js';

let scene;
const NAMES = ['Гоша', 'Боря', 'Тоша', 'Шимпа', 'Вася', 'Кинг', 'Рыжий', 'Зубастый', 'Лёха', 'Мартын', 'Банан', 'Коко', 'Хрум', 'Пахан', 'Чика', 'Бонго', 'Тарзан', 'Валера', 'Жорик', 'Кузя', 'Санёк', 'Гиббон', 'Макар', 'Толик', 'Ашот', 'Дрон', 'Хома', 'Сеня', 'Митя', 'Лысый', 'Пушок', 'Абу', 'Цезарь', 'Фил', 'Гром', 'Чак'];
const AGG = new Set(['mandrill', 'gorilla', 'silver', 'punk', 'boxer', 'worker', 'ape', 'baboon']), BARE = new Set(['gorilla', 'orangutan', 'silver']); // who hits back; whose head is free for a hat
// everybody is tough: health and the force of a punch
const HP = { civ: 160, cop: 280, thug: 260, sup: 999 }, hpOf = n => n.boss ? 460 : (HP[n.kind] || 160) * (AGG.has(n.m) && n.kind === 'civ' ? 1.25 : 1);
const ST = { walk: 0, wait: 1, flee: 2, attack: 3, ko: 4, home: 5, chase: 6, post: 7, gohome: 8, drive: 9, hang: 10, guard: 11, rob: 12, fetch: 13, seize: 14, scene: 15 };
const FXBIT = { red: 2, trippy: 4, hyper: 8, crazy: 16, sleepy: 32, chill: 64 };
export const NPCS = []; G.npcs = NPCS;

// ---------------- build ----------------
function copCap() { const cap = new THREE.Group(), C = (r1, r2, hh, m, y, z = 0, a0 = 0, a1 = Math.PI * 2) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, hh, 24, 1, false, a0, a1), mat(m)); o.position.set(0, y, z); cap.add(o); return o; }; // peaked police cap
      C(.205, .215, .1, '#141a2c', 0); C(.3, .21, .085, '#22356e', .09); C(.285, .3, .03, '#2a4080', .147); C(.209, .209, .022, '#d9b23c', -.028); const br = C(.27, .27, .018, '#0b0d12', -.045, .05, -.95, 1.9); br.rotation.x = .16;
      const st = new THREE.Mesh(new THREE.CylinderGeometry(.045, .045, .014, 6), mat('#f0cf5a', { emissive: '#6a5310' })); st.rotation.x = Math.PI / 2 - .55; st.position.set(0, .085, .262); cap.add(st); return cap; }
G.copCap = copCap;
// ---------------- outfits: hats, glasses, bags. One mesh each ----------------
const CL = ['#b5362c', '#264a80', '#23573c', '#c9921c', '#6a3a80', '#2b2f33', '#d8d2c2', '#c25a9a', '#2aa39a', '#7a4a2a'];
export function headwear(kind, c) { const g = new THREE.Group(), add = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, mat(m)); o.position.set(x, y, z); g.add(o); return o; }, cy = (a, b, h, m, y, n = 18) => add(new THREE.CylinderGeometry(a, b, h, n), m, 0, y, 0);
  const dome = (rr, m, y, q = Math.PI / 2) => add(new THREE.SphereGeometry(rr, 18, 9, 0, 6.3, 0, q), m, 0, y, 0);
  if (kind === 'cap' || kind === 'back') { dome(.215, c, -.05).scale.y = .8; const b = add(new THREE.CylinderGeometry(.17, .18, .02, 18, 1, false, -1.3, 2.6), c, 0, -.045, .1); b.scale.z = 1.25; add(new THREE.SphereGeometry(.022, 8, 6), '#e8e4da', 0, .12, 0); if (kind === 'back') g.rotation.y = Math.PI; }
  if (kind === 'beanie') { dome(.22, c, -.06).scale.y = 1.05; cy(.226, .228, .075, '#e8e4da', -.06); add(new THREE.IcosahedronGeometry(.055, 1), '#e8e4da', 0, .19, 0); }
  if (kind === 'fedora') { cy(.16, .2, .17, c, .05); cy(.33, .33, .018, c, -.035, 24); cy(.206, .208, .035, '#15181b', -.01); }
  if (kind === 'bandana') { dome(.219, c, -.07).scale.y = .78; cy(.222, .222, .05, '#efeae0', -.06); add(new THREE.ConeGeometry(.05, .16, 5), c, .05, -.1, -.22).rotation.set(-2.5, 0, .3); add(new THREE.ConeGeometry(.05, .16, 5), c, -.05, -.1, -.22).rotation.set(-2.5, 0, -.3); }
  if (kind === 'phones') { const t = add(new THREE.TorusGeometry(.225, .018, 8, 20, Math.PI), '#1b1d20', 0, -.1, 0); void t; for (const q of [-1, 1]) add(new THREE.CylinderGeometry(.062, .062, .05, 14), c, q * .235, -.12, 0).rotation.z = Math.PI / 2; }
  if (kind === 'crown') { cy(.2, .18, .09, '#e2b52e', 0); for (let i = 0; i < 7; i++) add(new THREE.ConeGeometry(.045, .11, 4), '#e2b52e', Math.cos(i / 7 * 6.28) * .175, .09, Math.sin(i / 7 * 6.28) * .175); add(new THREE.SphereGeometry(.028, 8, 6), '#c0271f', 0, .01, .195); }
  if (kind === 'doc') { dome(.222, '#eef5f2', -.05).scale.y = .7; cy(.224, .224, .06, '#2fae7c', -.055); add(cbox(.09, .03, .02), '#d23a2a', 0, .03, .2); add(cbox(.03, .09, .02), '#d23a2a', 0, .03, .2); }
  if (kind === 'mohawk') for (let i = 0; i < 6; i++) add(new THREE.ConeGeometry(.045, .2 - Math.abs(i - 2.5) * .02, 5), c, 0, .06 - Math.abs(i - 2) * .02, .13 - i * .055).rotation.x = -.35 + i * .16;
  return fuse(g); }
export function bodywear(kind, c) { const g = new THREE.Group(), B = (w, h, d, m, x, y, z, rx = 0) => { const o = new THREE.Mesh(cbox(w, h, d), mat(m)); o.position.set(x, y, z); o.rotation.x = rx; g.add(o); };
  if (kind === 'pack') { B(.34, .4, .17, c, 0, 0, -.27); B(.26, .16, .06, '#2b2f33', 0, -.08, -.37); for (const q of [-1, 1]) B(.05, .4, .03, '#2b2f33', q * .13, .02, -.17); }
  if (kind === 'chain') { const t = new THREE.Mesh(new THREE.TorusGeometry(.17, .016, 6, 20), mat('#e2b52e')); t.position.set(0, .1, .1); t.rotation.x = -1.05; g.add(t); const m = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, .015, 14), mat('#e2b52e')); m.rotation.x = Math.PI / 2; m.position.set(0, -.02, .25); g.add(m); }
  if (kind === 'coat' || kind === 'gown') { const M0 = kind === 'gown' ? c : '#f4f7f6'; const t = new THREE.Mesh(new THREE.CylinderGeometry(.2, .33, .62, 20, 1, false, .28, 5.72), mat(M0)); t.scale.z = .86; t.position.set(0, -.12, -.01); g.add(t); for (const q of [-1, 1]) { B(.12, .3, .03, '#ffffff', q * .1, .06, .2, -.2); const s = new THREE.Mesh(new THREE.SphereGeometry(.125, 14, 10), mat(M0)); s.position.set(q * .235, .1, 0); s.scale.set(1, 1.25, 1); g.add(s); } if (kind === 'coat') { const st = new THREE.Mesh(new THREE.TorusGeometry(.12, .012, 6, 20, Math.PI), mat('#2b3036')); st.position.set(0, .12, .21); st.rotation.z = Math.PI; g.add(st); B(.045, .045, .02, '#c9d0d6', 0, -.02, .25); B(.11, .07, .012, c, .13, -.06, .27); } }
  if (kind === 'scarf') { const t = new THREE.Mesh(new THREE.TorusGeometry(.17, .055, 8, 18), mat(c)); t.position.set(0, .16, .04); t.rotation.x = -1.35; g.add(t); B(.09, .3, .04, c, .09, 0, .22, -.15); }
  return fuse(g); }
function dress(n) { // hang things on the head and chest bones of the rig
  const R = n.rig; if (!R) return; const k = R.k, hd = R.bones.head, sp = R.bones.spine, on = (o, b, y, z) => { const w = new THREE.Group(); w.add(o); w.scale.setScalar(1 / k); w.position.set(0, y / k - (b === hd ? hd.position.y : 0) - sp.position.y, z / k); b.add(w); return w; };
  const look = n.look; if (look.hat) { n.cap = on(headwear(look.hat, look.col), hd, n.h - .1, .015); n.cap.scale.multiplyScalar(n.h / 1.72); } if (look.body) on(bodywear(look.body, look.col2), sp, n.h * .62, 0).scale.multiplyScalar(n.h / 1.72);
}
function npcMesh(n) {
  const g = new THREE.Group(); const body = new THREE.Group(); g.add(body);
  if (n.kind === 'car') {
    const m = new THREE.Mesh(carGeo('police', '#111111', 1), glossy(new THREE.MeshLambertMaterial({ vertexColors: true }))); m.rotation.y = -Math.PI / 2; m.add(new THREE.Mesh(m.geometry.userData.glass, G.carGlass)); body.add(m);
    const bar = new THREE.Group(); bar.position.set(0, 1.49, -.3);
    n.sirR = new THREE.Mesh(cbox(.52, .13, .24), new THREE.MeshLambertMaterial({ color: '#600', emissive: '#f00', emissiveIntensity: 0 })); n.sirR.position.x = -.28;
    n.sirB = new THREE.Mesh(cbox(.52, .13, .24), new THREE.MeshLambertMaterial({ color: '#006', emissive: '#03f', emissiveIntensity: 0 })); n.sirB.position.x = .28;
    bar.add(n.sirR, n.sirB); body.add(bar);
  } else {
    const h = n.hh || (n.kind === 'cop' ? 1.85 : 1.5 + Math.random() * .36); n.h = h;
    const name = n.m;
    try { n.rig = rigged(name, h); body.add(n.rig.g); n.mats = n.rig.mats; prepare(n); }
    catch (e) { const m = model(name, h); body.add(m); n.mats = []; m.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); n.mats.push(o.material); } }); }
    if (n.look) dress(n);
    if (n.kind === 'cop') {
      const cap = n.cap = copCap(); const hd = n.rig?.bones.head; if (hd) { const k = n.rig.g.scale.x; cap.scale.setScalar(1 / k); cap.position.set(0, (h - .1) / k - hd.position.y - n.rig.bones.spine.position.y, .015 / k); hd.add(cap); } else { cap.position.y = h - .1; body.add(cap); }
    }
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; }); scene.add(g); return { g, body };
}
export function figure(m, h, look) { const g = new THREE.Group(), rig = rigged(m, h); g.add(rig.g); const n = { rig, mats: rig.mats, h, look }; dress(n); return { g, rig }; } // somebody who is part of the story, not of the crowd
const NODE_KEYS = Object.keys(NODES);
function spawn(kind, m, extra = {}) {
  const k = pick(NODE_KEYS); const sx = Math.random() < .5 ? -1 : 1, sz = Math.random() < .5 ? -1 : 1; const [x, z] = corner(k, sx, sz);
  const n = { id: NPCS.length, kind, m, name: kind === 'cop' ? 'Офицер ' + pick(['Бабуинов', 'Гориллов', 'Макаков', 'Павианов']) : pick(NAMES), agg: AGG.has(m), x, z, y: 0, ry: 0, st: ST.walk,
    node: k, prev: null, tnode: k, sx, sz, spd: 1.2 + Math.random() * .4, hp: 100, bleed: 0, ko: 0, fx: 0, fxT: 0, tgt: null, phase: Math.random() * 9, tx: x, tz: z, ...extra };
  n.hp = n.mh = hpOf(n); Object.assign(n, npcMesh(n)); NPCS.push(n); return n;
}
export function initNPCs(sc) {
  scene = sc;
  // a small pool: people appear and disappear out of your sight
  const HAT = ['cap', '', 'beanie', 'fedora', 'back', '', 'phones', 'mohawk', '', 'cap', 'bandana', 'beanie'], BODY = ['', 'pack', 'scarf', '', 'chain', 'pack', '', 'scarf', ''];
  for (let k = 0; k < 36; k++) { const m = CIV[k % CIV.length], n = spawn('civ', m, { look: { hat: BARE.has(m) ? HAT[k % 12] : '', col: CL[k * 3 % 10], body: k % 3 === 0 ? BODY[k % 9] : '', col2: CL[(k * 7 + 2) % 10] } }); n.cust = k < 10; const HM = HOMES.filter(h => !MYHOMES.includes(h.id)); n.home = HM[k % HM.length]; n.st = ST.home; }
  for (let k = 0; k < 6; k++) { const c = spawn('cop', k % 2 ? 'copman' : 'copape', { spd: 1.2 }); if (G.policeHQ) { c.x = c.tx = G.policeHQ.x + k; c.z = c.tz = G.policeHQ.z; nearestNode(c); } }
  { const n = spawn('car', 'police', { wp: 0, spd: 8 }); const [x, z] = NODES.b2; n.x = n.tx = x + 2; n.z = n.tz = z; }
  const sup = spawn('sup', 'brad', { name: 'Бред' }); sup.x = sup.tx = G.supplierSpot.x; sup.z = sup.tz = G.supplierSpot.z; sup.st = ST.wait; sup.ry = Math.PI;
  // three gangs hold their yards
  for (const T of TURF) for (let k = 0; k < 3; k++) { const a = k / 3 * 6.28 + .6, n = spawn('thug', T.m, { gang: T.id, boss: k === 0 ? 1 : 0, name: k ? T.name.replace(/е$|ы$/, '') + ' №' + k : T.boss, hh: k ? 1.72 : 2.05, agg: true, look: { hat: k ? 'bandana' : 'crown', col: T.col, body: k ? '' : 'chain', col2: T.col } }); n.px0 = T.x + Math.cos(a) * 1.9; n.pz0 = T.z + Math.sin(a) * 1.9; n.x = n.tx = n.px0; n.z = n.tz = n.pz0; n.T = T; n.st = ST.guard; giveCrown(n); { const q = snap(n.px0, n.pz0, 8); if (q) { n.px0 = n.x = n.tx = q.x; n.pz0 = n.z = n.tz = q.z; } } }
  NPCS.filter(n => n.cust).slice(0, 3).forEach(n => G.world.contacts[n.id] = 1);
}

const curfewNow = () => { const h = hourOf(G.world.clock); return h >= 21 || h < 4 || G.frozen; };
export const isCurfew = curfewNow;
function say(n, txt, cop) { G.net?.sendFx({ k: 'say', id: n.id, txt, cop: !!cop }); showSay(n.id, txt, cop); }
const HOT = ['pack', 'buds', 'baggie', 'jar', 'joint'];
function players() { // all players incl. me: {id,x,y,z,hid}
  const a = [{ id: G.myId, x: G.player.pos.x, y: G.player.pos.y, z: G.player.pos.z, hid: G.hidden || !!G.adm?.cop, me: true, hold: G.INV?.hand.some(i => i && HOT.includes(i.t)), blade: G.INV?.hand.some(i => i?.t === 'knife') && !propAt(G.player.pos.x, G.player.pos.z), gun: G.INV?.hand.some(i => ARMS[i?.t]) && !G.inShop && !G.rangeOn && !propAt(G.player.pos.x, G.player.pos.z) }];
  for (const [id, p] of G.peers) if (p.pos) a.push({ id, x: p.pos[0], y: p.pos[1], z: p.pos[2], hid: !!(p.hid || p.nc), hold: HOT.includes(p.held) || HOT.includes(p.heldL), blade: p.held === 'knife' || p.heldL === 'knife', gun: !!(ARMS[p.held] || ARMS[p.heldL]) && !propAt(p.pos[0], p.pos[2]) });
  return a;
}
function moveTo(n, x, z, spd, dt, r = .35) {
  const D = Math.hypot(x - n.x, z - n.z); n.arr = 0; if (D < .05) return D; let tx = x, tz = z;
  if (n.side?.fast) spd = 4.6; if (n.kind !== 'car') { n.rush = n.st === ST.flee || n.st === ST.attack || n.st === ST.chase || n.st === ST.rob; if (!n.rush && kerb(n, dt)) return D; const q = steer(n, x, z, dt); if (!q) { const a = Math.atan2(x - n.x, z - n.z) - n.ry; n.ry += Math.atan2(Math.sin(a), Math.cos(a)) * Math.min(1, dt * 3); return D; } tx = q.x; tz = q.z; }
  const dx = tx - n.x, dz = tz - n.z, d = Math.hypot(dx, dz) || 1e-6, s = Math.min(d, spd * dt), ox = n.x, oz = n.z; n.x += dx / d * s; n.z += dz / d * s;
  const p = { x: n.x, y: 0, z: n.z }; resolve(p, r, 1.7); n.x = p.x; n.z = p.z;
  if (n.kind !== 'car') { n.jam = (n.x - ox) * dx / d + (n.z - oz) * dz / d < s * .35 ? (n.jam || 0) + dt : Math.max(0, (n.jam || 0) - dt * 2); if (n.jam > .45) { n.jam = 0; jammed(n, tx, tz); } }
  const ty = Math.atan2(dx, dz); let dr = ty - n.ry; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); n.ry += dr * Math.min(1, dt * 8);
  return D;
}
// At a zebra: look, let the cars pass, then go. n.kx/kz: the last step, so we know which way the feet point
function kerb(n, dt) { const h = roadKind(n.x, n.z); if (h) { n.look = 0; return false; } const s = Math.sin(n.ry), c = Math.cos(n.ry); if (roadKind(n.x + s * .75, n.z + c * .75) !== 2) { n.look = 0; return false; } n.look = (n.look || 0) + dt; if (n.look > 14 || !carComing(n.x, n.z, s, c)) return n.look < .35 ? (n.stT = 0, true) : false; n.stT = 0; return true; }
function carComing(x, z, s, c) { for (const o of [...(G.cars || []), ...NPCS.filter(q => q.kind === 'car').map(q => ({ x: q.x, z: q.z, ry: q.ry, sp: q.spd, len: 4 }))]) { if ((o.sp || 0) < .7) continue; const dx0 = x - o.x, dz0 = z - o.z; if (dx0 * dx0 + dz0 * dz0 > 900) continue; const fx = Math.sin(o.ry), fz = Math.cos(o.ry); for (let k = 1; k < 16; k += 1.5) { const dx = dx0 + s * k, dz = dz0 + c * k; const f = dx * fx + dz * fz, l = Math.abs(dx * fz - dz * fx); if (l < 1.5 && f > -o.len / 2 - .4 && f < o.len / 2 + 2.4 + o.sp * 2.1) return true; } } return false; }
// From corner to corner, only along the pavement or over a zebra: a corner has up to two streets to walk along and two to cross.
function nextNode(n) { const k = n.node, [x, z] = NODES[k], O = [], arm = (dx, dz) => ADJ[k].find(q => Math.sign(NODES[q][0] - x) === dx && Math.sign(NODES[q][1] - z) === dz), was = n.from; const go = (node, sx, sz, w) => { const id = node + sx + sz; if (id !== was) O.push([node, sx, sz, w]); };
  const ax = arm(n.sx, 0), az = arm(0, n.sz); if (ax) go(ax, -n.sx, n.sz, 1); if (az) go(az, n.sx, -n.sz, 1); const zebra = ADJ[k].length > 2; if (!ax || zebra) go(k, n.sx, -n.sz, ax ? .45 : .8); if (!az || zebra) go(k, -n.sx, n.sz, az ? .45 : .8);
  if (!O.length) { if (ax) O.push([ax, -n.sx, n.sz, 1]); else if (az) O.push([az, n.sx, -n.sz, 1]); else O.push([k, -n.sx, n.sz, 1]); } let t = Math.random() * O.reduce((a, q) => a + q[3], 0), q = O[0]; for (const o of O) { t -= o[3]; if (t <= 0) { q = o; break; } }
  n.from = k + n.sx + n.sz; n.prev = k; n.node = q[0]; n.sx = q[1]; n.sz = q[2]; n.sxp = n.x; n.szp = n.z; n.stT = 0; }
function target(n) { return corner(n.node, n.sx, n.sz); }
function nearestNode(n) { n.node = nodeAt(n.x, n.z); n.prev = n.from = null; const [x, z] = NODES[n.node]; n.sx = n.x >= x ? 1 : -1; n.sz = n.z >= z ? 1 : -1; n.path = null; }
// a moped is coming: jump aside, or fly
G.npcDodge = (x, z, fx, fz, v) => { if (v < 2.5 || !G.isHost) return; for (const n of NPCS) { if (n.kind === 'car' || n.kind === 'sup' || n.dead || [ST.home, ST.ko, ST.scene].includes(n.st)) continue; const dx = n.x - x, dz = n.z - z, f = dx * fx + dz * fz, l = dx * fz - dz * fx; if (f < -.4 || f > v * .6 + .9 || Math.abs(l) > .8) continue; const s = l >= 0 ? 1 : -1;
  if (f < .75 && Math.abs(l) < .36 && v > 4 && (n.bumpT || 0) < G.world.clock) { n.bumpT = G.world.clock + 3; n.stun = 1.3; n.hitT = .25; n.punch = 0; const p = { x: n.x + fz * s * .7 + fx * .5, y: 0, z: n.z - fx * s * .7 + fz * .5 }; resolve(p, .35, 1.7); n.x = p.x; n.z = p.z; G.sound?.('punch'); G.buzz?.('L', .7, 80); G.buzz?.('R', .7, 80); say(n, pick(['Куда прёшь?!', 'Ай! Моя нога!', 'Номер запомнил!', 'Смотри на дорогу!'])); if (n.kind === 'cop' && n.st !== ST.chase) startChase(n, G.myId); continue; }
  if (n.side?.fast) continue; if (n.st === ST.hang) { n.st = ST.walk; nearestNode(n); } for (const q of [s, -s]) { const p = snap(n.x + fz * q * 1.5, n.z - fx * q * 1.5, 1); if (p) { n.side = { x: p.x, z: p.z, t: .8, fast: 1 }; break; } } if ((n.yellT || 0) < G.world.clock && Math.random() < .5) { n.yellT = G.world.clock + 12; say(n, pick(['Ух ты!', 'Эй, потише!', 'Чуть не сбил!', 'Вот это вилли!'])); } } };
// NPCs that stop making progress (against a bin or a wall) get unstuck
function unstick(n, dt) { n.stT = (n.stT || 0) + dt; if (n.stT < 3) return; const d = Math.hypot(n.x - (n.sxp ?? 1e9), n.z - (n.szp ?? 1e9)); n.sxp = n.x; n.szp = n.z; n.stT = 0;
  if (d >= .4) { n.stuck = 0; return; } n.way = null; n.stuck = (n.stuck || 0) + 1; if (n.st === ST.hang) n.st = ST.walk; if (n.st === ST.walk) { nearestNode(n); if (n.stuck > 1) nextNode(n); }
  if (n.stuck > 2 && unseen(n.x, n.z)) { nearestNode(n); const [x, z] = target(n); n.x = x; n.z = z; n.stuck = 0; if (n.st === ST.walk) nextNode(n); } }
// is a point hidden from every player? (behind them, or behind a building)
function unseen(x, z) { const fwd = new THREE.Vector3(); G.camera.getWorldDirection(fwd);
  for (const p of players()) { const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz); if (d < 22) return false;
    if (p.me) { if ((dx * fwd.x + dz * fwd.z) / d > .1 && los(p.x, p.z, x, z)) return false; } else if (los(p.x, p.z, x, z) && d < 45) return false; }
  return true; }
function nearPlayers(x, z, r) { return players().some(p => Math.hypot(x - p.x, z - p.z) < r); }
let popT = 0;
function population(dt) {
  popT -= dt; if (popT > 0) return; popT = .9;
  const h = hourOf(G.world.clock); const night = h >= 21 || h < 6; const want = night ? 8 : 21;
  const civs = NPCS.filter(n => n.kind === 'civ'); const active = civs.filter(n => n.st !== ST.home);
  // the police keep an eye on the streets around you, the more so the hotter it gets
  { const pl = players(), cops = NPCS.filter(n => n.kind === 'cop' && n.st !== ST.ko && !n.dead), hot = Math.max(0, ...Object.values(G.world.heat || {})), wantC = hot > 60 ? 3 : hot > 25 ? 2 : 1, close = cops.filter(c => nearPlayers(c.x, c.z, 95)); if (close.length < wantC) { const c = pick(cops.filter(q => !close.includes(q) && q.st === ST.walk && unseen(q.x, q.z))); if (c) for (let t = 0; t < 14; t++) { const k = pick(NODE_KEYS), sx = Math.random() < .5 ? -1 : 1, sz = Math.random() < .5 ? -1 : 1, [x, z] = corner(k, sx, sz); if (!nearPlayers(x, z, 85) || nearPlayers(x, z, 34) || !unseen(x, z)) continue; c.x = c.tx = x; c.z = c.tz = z; c.node = k; c.prev = null; c.sx = sx; c.sz = sz; nextNode(c); break; } } }
  if (active.length < want && Math.random() < .6) { // appear somewhere you aren't looking
    const n = pick(civs.filter(c => c.st === ST.home)); if (n) for (let t = 0; t < 12; t++) {
      let x, z; if (Math.random() < .3 && STANDS.length) { const s2 = pick(STANDS); x = s2.x + (Math.random() - .5) * 3; z = s2.z + (Math.random() - .5) * 3; { const q = snap(x, z, 8); if (!q || roadKind(q.x, q.z)) continue; x = q.x; z = q.z; } n.st = ST.hang; n.hangT = 20 + Math.random() * 40; }
      else { const k = pick(NODE_KEYS); n.sx = Math.random() < .5 ? -1 : 1; n.sz = Math.random() < .5 ? -1 : 1; [x, z] = corner(k, n.sx, n.sz); n.node = k; n.prev = null; n.st = ST.walk; }
      if (!nearPlayers(x, z, 75) || !unseen(x, z)) { n.st = ST.home; continue; }
      n.x = n.tx = x; n.z = n.tz = z; n.hp = n.mh; n.fx = 0; n.w = 0; n.dead = 0; if (n.st === ST.walk) nextNode(n); break; } }
  for (const n of NPCS) if (n.dead && n.ko < 0 && !n.carry && !n.lift && unseen(n.x, n.z)) { n.w = n.dead = 0; n.hp = n.mh; n.bleed = 0; if (n.kind === 'cop') { n.st = ST.walk; const h2 = G.policeHQ || { x: n.x, z: n.z }; n.x = n.tx = h2.x; n.z = n.tz = h2.z; nearestNode(n); } else { n.st = ST.home; n.back = G.world.clock + 1440; } } // the dead are taken away when nobody looks
  for (const n of active) { // and vanish when nobody sees them
    if (Object.values(G.world.deals).some(d => d.npc === n.id) || n.st === ST.ko || n.st === ST.attack || n.st === ST.flee || n.st === ST.fetch || n.st === ST.scene || n.w) continue;
    const far = !nearPlayers(n.x, n.z, 90); if ((far || (active.length > want && Math.random() < .3) || Math.random() < .02) && unseen(n.x, n.z)) { n.st = ST.home; break; }
  }
}

export function reviveAll() { let k = 0; for (const n of NPCS) if ((n.dead || n.st === ST.ko) && !n.carry && !n.lift && n.kind !== 'car') { n.w = n.dead = 0; n.hp = n.mh; n.bleed = 0; n.ko = 0; calm(n); k++; } return k; }
const calm = n => { if (n.kind === 'thug') { n.st = ST.guard; n.tgt = null; } else { n.st = ST.walk; nearestNode(n); } };
// ---------------- a crown over everybody who owns a yard: gold means theirs, green means they are with you ----------------
const crownG = {}, crownM = {}; function crownGeo(big) { if (crownG[big]) return crownG[big]; const K = new Kit(), g = '#ffffff', r = .2; K.cyl(r, r * .92, .1, g, 0, 0, 0, 0, 0, 0, 20); K.add(new THREE.TorusGeometry(r * .96, .02, 6, 24), g, 0, -.05, 0, Math.PI / 2); K.add(new THREE.TorusGeometry(r, .016, 6, 24), g, 0, .05, 0, Math.PI / 2); const n = big ? 7 : 5; for (let i = 0; i < n; i++) { const a = i / n * 6.283; K.add(new THREE.ConeGeometry(.062, big ? .2 : .14, 4), g, Math.cos(a) * r * .97, big ? .14 : .11, Math.sin(a) * r * .97, Math.sin(a) * .16, 0, -Math.cos(a) * .16); K.ball(.026, big ? '#ff5a4a' : g, Math.cos(a) * r * 1.03, big ? .25 : .19, Math.sin(a) * r * 1.03, 1, 1, 1, 7); K.ball(.026, ['#ff4a6a', '#4ad0ff'][i % 2], Math.cos(a + .45) * r * 1.0, 0, Math.sin(a + .45) * r * 1.0, 1, 1, .8, 7); } return crownG[big] = K.geo(); }
const crownMat = (own, big) => crownM[own + '' + big] ||= (() => { const m = new THREE.MeshLambertMaterial({ vertexColors: true, color: own ? '#4be07a' : big ? '#ffc21a' : '#e8b53a', emissive: own ? '#1f9a45' : '#a86a00', emissiveIntensity: .75, fog: false }); return m; })();
function giveCrown(n) { const c = n.crown = new THREE.Mesh(crownGeo(n.boss ? 1 : 0), crownMat(0, n.boss ? 1 : 0)); c.userData.dyn = true; scene.add(c); }
function crownStep(n, t, vis) { const c = n.crown, d = Math.hypot(n.x - EYE.x, n.z - EYE.z), up = n.st === ST.ko || n.dead; c.visible = vis && !up && d < 95; if (!c.visible) return; const own = friends(n.gang) ? 1 : 0; if (c.userData.own !== own) { c.userData.own = own; c.material = crownMat(own, n.boss ? 1 : 0); } const s = (n.boss ? 1.25 : .72) * clamp(d / 14, 1, 2.6); c.scale.setScalar(s); c.position.set(n.x, n.h + (n.boss ? .42 : .24) + .1 * s + Math.sin(t * 2.4 + n.id) * .05, n.z); c.rotation.y = t * 1.3 + n.id; }
// ---------------- gangs ----------------
export const gangOf = id => ((G.world.gang ||= {})[id] ||= { until: 0, own: 0 });
export const friends = id => { const g = gangOf(id); return g.own || g.until > G.world.clock; };
function simGuard(n, dt, pl, detect) {
  const T = n.T, d = moveTo(n, n.px0, n.pz0, 1.6, dt); if (d < .3 || n.arr) { const a = Math.atan2(T.x - n.x, T.z - n.z) - n.ry; n.ry += Math.atan2(Math.sin(a), Math.cos(a)) * Math.min(1, dt * 2); }
  if (!detect) return; const p = pl.find(q => !q.hid && q.y > -1 && q.y < 3 && Math.hypot(q.x - T.x, q.z - T.z) < T.r + 4 && los(n.x, n.z, q.x, q.z)); if (!p) return;
  if (friends(n.gang)) { if (Math.random() < .02) say(n, pick(['Здорово, свои.', 'Проходи, не трогаем.', 'Всё тихо, брат.'])); return; }
  if (NPCS.some(m => m.gang === n.gang && (m.st === ST.rob || m.st === ST.attack))) return; if ((gangOf(n.gang).cool || 0) > G.world.clock) return;
  n.st = ST.rob; n.tgt = p.id; n.robT = 12; n.asked = 0; say(n, pick(['Э, стоять! Это наш двор.', 'Ты с какого района?', 'Слышь, иди сюда.']));
}
function simRob(n, dt, pl) {
  const p = pl.find(q => q.id === n.tgt), T = n.T; if (!p || friends(n.gang)) { calm(n); return; } const D = Math.hypot(p.x - T.x, p.z - T.z), d = Math.hypot(p.x - n.x, p.z - n.z);
  if (D > T.r + 13 || p.hid) { say(n, 'И чтоб я тебя тут не видел!'); gangOf(n.gang).cool = G.world.clock + 25; calm(n); return; }
  if (d > 1.7) moveTo(n, p.x, p.z, 2.7, dt); else { const a = Math.atan2(p.x - n.x, p.z - n.z) - n.ry; n.ry += Math.atan2(Math.sin(a), Math.cos(a)) * Math.min(1, dt * 6); }
  if (!n.asked && d < 3) { n.asked = 1; say(n, 'Плати за проход. Или ляжешь тут.'); G.net?.sendFx({ k: 'rob', pid: p.id, id: n.id }); if (p.me) G.onRob?.(n); }
  if (n.asked) { n.robT -= dt; if (n.robT < 5 && n.asked < 2) { n.asked = 2; say(n, 'Я жду. Пять секунд.'); } if (n.robT <= 0) angry(n.gang, p.id); } }
function angry(gang, pid) { for (const m of NPCS) if (m.gang === gang && m.st !== ST.ko && m.st !== ST.home && !m.dead) { m.st = ST.attack; m.tgt = pid; m.giveUp = 25; if (Math.random() < .6) say(m, pick(['Мочи его!', 'Сам напросился!', 'Держи его!'])); } }
G.gangPaid = (gang, pid) => { gangOf(gang).until = G.world.clock + 720; for (const m of NPCS) if (m.gang === gang && (m.st === ST.rob || m.st === ST.attack)) { calm(m); say(m, pick(['Вот это разговор.', 'Умный. Гуляй пока.'])); } G.net?.sendWorld(); };
function gangCheck(n, pid) { const g = gangOf(n.gang); if (g.own || NPCS.some(m => m.gang === n.gang && m.st !== ST.ko && m.st !== ST.home && !m.dead)) return; g.own = 1; G.net?.sendFx({ k: 'gang', gid: n.gang, pid }); G.onGangDown?.(n.gang, pid === G.myId); G.net?.sendWorld(); }
// ---------------- somebody comes to pick up a packet ----------------
G.sendClient = (job, x, z) => { // walks in from round the corner; returns false when nobody can be seen anyway
  const pl = players(); if (!pl.some(p => Math.hypot(p.x - x, p.z - z) < 70)) return null; const n = NPCS.find(c => c.kind === 'civ' && c.name === job.who && c.st === ST.home) || NPCS.find(c => c.kind === 'civ' && c.st === ST.home) || NPCS.find(c => c.kind === 'civ' && c.st === ST.walk && unseen(c.x, c.z)); if (!n) return null;
  let best = null, bs = -1; for (let i = 0; i < 40; i++) { const a = Math.random() * 6.28, d = 7 + Math.random() * 17, qx = x + Math.cos(a) * d, qz = z + Math.sin(a) * d, c = { x: qx, y: 0, z: qz }; resolve(c, .5, 1.7); if (Math.hypot(c.x - qx, c.z - qz) > .05 || !los(qx, qz, x, z, .8)) continue; const s = (unseen(qx, qz) ? 20 : 0) + d; if (s > bs) { bs = s; best = [qx, qz]; } } if (!best) return null;
  n.x = n.tx = best[0]; n.z = n.tz = best[1]; n.hp = n.mh; n.w = n.dead = n.fx = 0; n.st = ST.fetch; n.job = job.id; n.gx = x; n.gz = z; n.fp = 0; n.fT = 45; n.bx = best[0]; n.bz = best[1]; n.ry = Math.atan2(x - n.x, z - n.z); return n; };
// a policeman walks up to a packet that lies in plain sight
G.sendCop = (id, x, z) => { let n = NPCS.filter(c => c.kind === 'cop' && !c.dead && [ST.walk, ST.post, ST.hang].includes(c.st)).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0]; if (!n) return null; if (Math.hypot(n.x - x, n.z - z) > 32) { let best = null, bs = -1; for (let i = 0; i < 40; i++) { const a = Math.random() * 6.28, d = 12 + Math.random() * 14, qx = x + Math.cos(a) * d, qz = z + Math.sin(a) * d, c = { x: qx, y: 0, z: qz }; resolve(c, .5, 1.7); if (Math.hypot(c.x - qx, c.z - qz) > .05 || !los(qx, qz, x, z, .8)) continue; const s = (unseen(qx, qz) ? 30 : 0) - d; if (s > bs || !best) { bs = s; best = [qx, qz]; } } if (!best) return null; n.x = n.tx = best[0]; n.z = n.tz = best[1]; } n.st = ST.seize; n.pk = id; n.gx = x; n.gz = z; n.fp = 0; n.fT = 22; n.pauseT = 0; say(n, pick(['Так-так. А это что лежит?', 'Вижу подозрительный предмет.', 'Опа. Белый квадрат на дороге.']), true); return n; };
function simSeize(n, dt) { n.fT -= dt; if (n.fp === 0) { if (!G.world.items[n.pk]) { n.st = ST.walk; nearestNode(n); say(n, 'Показалось...', true); return; } const d = moveTo(n, n.gx, n.gz, 2.6, dt, .25); if (d < 1 || n.arr || n.fT < 1) { n.fp = 1; n.fT = 2.2; G.npcAct?.(n.id, 'pickup', 1); } } else if (n.fT <= 0) { if (n.fp === 1) { G.seize?.(n.pk); say(n, pick(['Конфисковано.', 'Это я забираю.', 'Найду, чьё, — мало не покажется.']), true); n.fp = 2; n.fT = 1.5; } else { n.st = ST.walk; nearestNode(n); } } }
function simFetch(n, dt) { n.fT -= dt;
  if (n.fp === 0) { const d = moveTo(n, n.gx, n.gz, 1.7, dt, .25), q = Math.hypot(n.px1 - n.x || 9, n.pz1 - n.z || 9); n.still = q < .004 ? (n.still || 0) + dt : 0; n.px1 = n.x; n.pz1 = n.z; if (d < 1.1 || n.arr || n.still > 4 || n.fT < 14) { n.fp = 1; n.fT = 2.2; n.ry = Math.atan2(n.gx - n.x, n.gz - n.z); G.npcAct?.(n.id, 'pickup', 1); } }
  else if (n.fp === 1) { if (n.fT <= 0) { const ok = G.jobGrab?.(n.job); say(n, ok ? pick(['Нашёл! Красава.', 'Есть. Чётко спрятал.', 'О, белый квадратик!']) : pick(['Тут пусто! Где моё?!', 'Обманщик...'])); G.npcAct?.(n.id, ok ? 'text' : 'facepalm', 1); n.fp = 1.5; n.fT = 3.2; } }
  else if (n.fp === 1.5) { if (n.fT <= 0) { const ok = G.jobTaken?.(n.job); if (ok) { say(n, 'Всё отлично. Деньги у тебя на карте.'); G.npcAct?.(n.id, 'thumbs', 1); } n.fp = 1.8; n.fT = 1.6; } } else if (n.fp === 1.8) { if (n.fT <= 0) { n.fp = 2; n.fT = 20; } }
  else { const d = moveTo(n, n.bx, n.bz, 2.2, dt, .25); if (d < .4 || n.arr || n.fT <= 0) { n.st = ST.walk; nearestNode(n); if (unseen(n.x, n.z)) n.st = ST.home; } } }
let detT = 0, dealT = 30, lastHourCheck = -1;
export function simNPCs(dt) {
  const curfew = curfewNow(); const pl = players();
  const h = Math.floor(hourOf(G.world.clock));
  if (h !== lastHourCheck) { lastHourCheck = h;
    for (const n of NPCS) if (n.kind === 'civ') {
      const deal = Object.values(G.world.deals).some(d => d.npc === n.id);
      if ((h >= 20 || h < 6) && (n.st === ST.walk || n.st === ST.hang) && !deal && n.home && Math.random() < .6) { nearestNode(n); n.st = ST.gohome; n.path = pathNodes(n.node, nodeAt(n.home.x, n.home.z)); }
      if (h >= 6 && h < 20 && n.st === ST.gohome) { n.st = ST.walk; nearestNode(n); }
    }
    for (const n of NPCS) if (n.kind === 'thug' && n.st === ST.home && !gangOf(n.gang).own && (n.back || 0) < G.world.clock && unseen(n.px0, n.pz0)) { n.st = ST.guard; n.x = n.tx = n.px0; n.z = n.tz = n.pz0; n.hp = n.mh; n.w = n.dead = 0; }
  }
  population(dt); stepNav();
  detT -= dt; const detect = detT <= 0; if (detect) detT = .25;
  for (const n of NPCS) {
    if (n.fxT > 0) { n.fxT -= dt; if (n.fxT <= 0) n.fx = 0; }
    if (n.bleed > 0) n.bleed -= dt; if (n.liftT > 0) { n.liftT -= dt; if (n.liftT <= 0 && !n.carry) n.lift = 0; }
    if (n.w && n.st !== ST.home && n.st !== ST.ko) { n.bleed = 5; n.hp -= dt * ((n.w & 1) + (n.w & 2)) * .011 * n.mh; if (n.hp <= 0) { die(n); continue; } } // open wounds bleed out
    if (n.stun > 0 && n.st !== ST.ko) { n.stun -= dt; const p = pl.find(q => q.id === n.tgt) || pl[0], a = Math.atan2(p.x - n.x, p.z - n.z) - n.ry; n.ry += Math.atan2(Math.sin(a), Math.cos(a)) * Math.min(1, dt * 5); continue; } // staggering, face to face
    if (n.kind === 'sup') { n.ry = Math.atan2(pl[0].x - n.x, pl[0].z - n.z); continue; }
    if (n.kind === 'car') { simCar(n, dt, pl, curfew, detect); continue; }
    switch (n.st) {
      case ST.home: break;
      case ST.guard: simGuard(n, dt, pl, detect); break; case ST.rob: simRob(n, dt, pl); break; case ST.fetch: simFetch(n, dt); break; case ST.seize: simSeize(n, dt); break; case ST.scene: break;
      case ST.hang: { n.hangT -= dt; const m = n.palId != null ? NPCS[n.palId] : null; if (m && m.st === ST.hang && Math.hypot(m.x - n.x, m.z - n.z) < 4) { const a = Math.atan2(m.x - n.x, m.z - n.z) - n.ry; n.ry += Math.atan2(Math.sin(a), Math.cos(a)) * Math.min(1, dt * 4); } else { n.palT = (n.palT || 0) - dt; if (n.palT <= 0) { n.palT = 1; n.palId = NPCS.find(q => q !== n && q.kind === 'civ' && q.st === ST.hang && Math.hypot(q.x - n.x, q.z - n.z) < 3.4)?.id ?? null; } } if (n.hangT <= 0) { n.st = ST.walk; nearestNode(n); } } break;
      case ST.gohome: { let tx, tz; if (n.path && n.path.length) { [tx, tz] = corner(n.path[0], n.sx, n.sz); } else { tx = n.home.x; tz = n.home.z; }
        const d = moveTo(n, tx, tz, n.spd * 1.2, dt); unstick(n, dt);
        if (d < .3 || n.arr) { if (n.path && n.path.length) n.path.shift(); else { n.st = ST.home; } } } break;
      case ST.ko: n.ko -= dt; if (n.dead || n.w) { n.dead = 1; break; } if (n.ko <= 0) { n.hp = n.mh * .6; if (n.gang && gangOf(n.gang).own) { n.hp = n.mh; calm(n); say(n, 'Всё, всё... двор твой.'); break; } n.st = ST.flee; n.fleeT = 6; say(n, 'Ох... что это было'); } break;
      case ST.wait: { const p = pl.reduce((a, b) => ((a.x - n.x) ** 2 + (a.z - n.z) ** 2 < (b.x - n.x) ** 2 + (b.z - n.z) ** 2 ? a : b)); if (Math.hypot(p.x - n.x, p.z - n.z) < 8) n.ry = lerp(n.ry, Math.atan2(p.x - n.x, p.z - n.z), dt * 3);
        if (!Object.values(G.world.deals).some(d => d.npc === n.id) && n.kind === 'civ') { n.st = ST.walk; nearestNode(n); } } break;
      case ST.flee: { const t = pl.find(p => p.id === n.tgt) || pl[0]; n.runT = (n.runT || 0) - dt; if (!n.run || n.runT <= 0 || Math.hypot(n.run.x - n.x, n.run.z - n.z) < .6) { n.run = escape(n, t.x, t.z); n.runT = 1.1; }
        const away = Math.hypot(t.x - n.x, t.z - n.z), nook = n.run && Math.hypot(n.run.x - n.x, n.run.z - n.z) < 1.4; if (away > 26) n.fleeT = Math.min(n.fleeT, .4); if (!n.run || nook && away > 9) { n.run = null; n.runT = Math.min(n.runT, .5); n.ry = Math.atan2(t.x - n.x, t.z - n.z); if (!n.act) G.npcAct?.(n.id, 'scared'); } else moveTo(n, n.run.x, n.run.z, 6, dt); n.fleeT -= dt; if (Math.random() < dt * .4) say(n, pick(['Помогите!', 'Убивают!', 'Полиция!!', 'Отстань от меня!']));
        if (n.fleeT <= 0) { n.run = null; calm(n); } } break;
      case ST.attack: { const t = pl.find(p => p.id === n.tgt); if (!t) { calm(n); break; }
        const d = moveTo(n, t.x, t.z, 5.2, dt, .5); n.atkT = (n.atkT || 0) - dt; n.giveUp = (n.giveUp || 15) - dt;
        if (d < 1.5 && n.atkT <= 0) { n.atkT = n.gang ? 1.25 : 1; n.punch = .3; hurtPlayer(t.id, n.gang ? 9 + Math.random() * 6 + (n.boss ? 9 : 0) : 15 + Math.random() * 9, n); if (Math.random() < .5) say(n, pick(['Получай!', 'Ты чё, попутал?!', 'На!', 'Иди сюда!'])); }
        if (n.giveUp <= 0 || d > 30) { n.giveUp = 15; calm(n); if (n.gang) gangOf(n.gang).cool = G.world.clock + 40; say(n, 'Ещё встретимся...'); } } break;
      case ST.chase: simChase(n, dt, pl); break;
      case ST.post: { n.scan = (n.scan || 0) + dt * .5; n.ry = n.postRy + Math.sin(n.scan) * 1.1; if (!curfew) { n.st = ST.walk; nearestNode(n); } if (detect) copDetect(n, pl, curfew); } break;
      default: { // walk
        if (n.pauseT > 0) { n.pauseT -= dt; if (n.kind === 'cop' && detect) copDetect(n, pl, curfew); break; }
        const onRoad = roadKind(n.x, n.z); if (!onRoad && n.kind === 'cop' && !curfew && Math.random() < dt * .05) { n.pauseT = 4 + Math.random() * 5; break; }
        if (!onRoad && n.kind === 'civ' && !n.fx && Math.random() < dt * .045) { n.st = ST.hang; n.hangT = 4 + Math.random() * 7; n.sxp = null; break; }
        if (!onRoad && n.kind === 'civ' && detect && (n.metT || 0) < G.world.clock) { const m = NPCS.find(q => q !== n && q.kind === 'civ' && (q.st === ST.walk || q.st === ST.hang) && !roadKind(q.x, q.z) && Math.hypot(q.x - n.x, q.z - n.z) < 2.1); if (m && Math.random() < .5) { n.metT = m.metT = G.world.clock + 60; const T0 = 7 + Math.random() * 9; for (const [a, b2] of [[n, m], [m, n]]) { a.st = ST.hang; a.hangT = T0 + Math.random(); a.palId = b2.id; a.sxp = null; } G.npcAct?.(n.id, 'wave', 1); G.npcAct?.(m.id, Math.random() < .5 ? 'fistbump' : 'wave', 1); if (Math.random() < .5) say(n, pick(['Здорово!', 'О, какие люди!', 'Как жизнь?', 'Слышал новости?'])); break; } }
        if (n.kind === 'civ' && detect && !n.fx) { const s = pl.find(q => (q.blade || q.gun) && Math.hypot(q.x - n.x, q.z - n.z) < (q.gun ? 7 : 4) && los(n.x, n.z, q.x, q.z)); if (s && (n.scT || 0) < G.world.clock) { n.scT = G.world.clock + 40; n.st = ST.flee; n.tgt = s.id; n.fleeT = 5; say(n, pick(s.gun ? ['У него пушка!', 'Не стреляй!', 'Мамочки, оружие!'] : ['У него нож!', 'Эй, убери нож!', 'Помогите, нож!'])); break; } }
        let spd = n.spd; if (n.fx & FXBIT.hyper) spd = 3.4; if (n.fx & FXBIT.sleepy) spd = .6;
        if (n.kind === 'cop' && curfew) { const post = POSTS[n.id % POSTS.length]; const d = moveTo(n, post.x, post.z, 2.2, dt); unstick(n, dt); if (d < .3 || n.arr) { n.st = ST.post; n.postRy = n.ry; } if (detect) copDetect(n, pl, curfew); break; }
        const [tx, tz] = target(n); const d = moveTo(n, tx, tz, spd, dt); unstick(n, dt);
        if (n.fx & FXBIT.crazy) { n.ry += dt * 6; }
        if (d < .3 || n.arr) nextNode(n);
        if (n.kind === 'cop' && detect) copDetect(n, pl, curfew);
      }
    }
  }
  // deals
  dealT -= dt; if (dealT <= 0) { dealT = 90 + Math.random() * 90; if (G.world.ordersOn) makeDeal(); }
  for (const id in G.world.deals) if (G.world.deals[id].exp < G.world.clock) { const d = G.world.deals[id]; delete G.world.deals[id]; G.net?.sendWorld(); const n = NPCS[d.npc]; if (n && n.st === ST.wait) { n.st = ST.walk; nearestNode(n); } }
}
function visibleTo(n, p, range, fov) {
  if (p.hid) return false; const dx = p.x - n.x, dz = p.z - n.z, d = Math.hypot(dx, dz); if (d > range) return false;
  const f = (Math.sin(n.ry) * dx + Math.cos(n.ry) * dz) / (d || 1); if (d > 5 && f < Math.cos(fov)) return false;
  if (p.y < -1) return false; // in a basement
  return los(n.x, n.z, p.x, p.z);
}
function copDetect(n, pl, curfew) {
  if ((G.world.bribe || 0) > G.world.clock) return; // paid to look away
  // daylight: goods in your hands make them curious, and a moment later angry
  const s = pl.find(p => (p.hold || p.gun) && visibleTo(n, p, 13, 1)); if (s) { n.susp = (n.susp || 0) + .25; if (n.susp >= .5 && n.susp < .75) say(n, pick(s.gun ? ['Э! Убери оружие!', 'Ствол на землю, живо!'] : ['Э! Что это у тебя в руке?', 'А ну покажи руки!']), true); if (n.susp > 2) { n.susp = 0; startChase(n, s.id); return; } } else if (n.susp > 0) n.susp -= .06;
  if (!curfew) return;
  for (const p of pl) if (visibleTo(n, p, 24, 1.05)) { startChase(n, p.id); return; }
}
function startChase(n, pid) {
  if (n.st === ST.chase || n.dead || n.st === ST.ko) return; n.st = ST.chase; n.tgt = pid; n.lost = 0;
  say(n, pick(['Стоять! Полиция!', 'Эй, ты! Стоять!', 'Комендантский час, руки вверх!']), true);
  G.net?.sendFx({ k: 'chase', pid, on: 1 }); onChase(pid, 1);
}
export function witnessSale(x, z, pid, R = 22) {
  for (const n of NPCS) if ((n.kind === 'cop' || n.kind === 'car') && n.st !== ST.chase && n.st !== ST.ko && n.st !== ST.home && Math.hypot(n.x - x, n.z - z) < R && los(n.x, n.z, x, z)) { startChase(n, pid); return true; }
  return false;
}
function simChase(n, dt, pl) {
  const t = pl.find(p => p.id === n.tgt); if (!t) { endChase(n, false); return; }
  const seen = !t.hid && los(n.x, n.z, t.x, t.z) && t.y > -1;
  if (seen) { n.lost = 0; n.lx = t.x; n.lz = t.z; } else n.lost += dt;
  const d = moveTo(n, seen ? t.x : (n.lx ?? t.x), seen ? t.z : (n.lz ?? t.z), n.kind === 'car' ? 10 : 5.7, dt, n.kind === 'car' ? 1.4 : .4);
  if (Math.random() < dt * .25) say(n, pick(['Стоять!', 'Не уйдёшь!', 'Лежать, мордой в асфальт!']), true);
  if (seen && d < (n.kind === 'car' ? 2.6 : 1.3)) { G.net?.sendFx({ k: 'arrest', pid: t.id }); if (t.me) G.onArrest?.(); else onChase(t.id, 0); endChase(n, true); return; }
  if (n.lost > (t.hid ? 3 : 8)) endChase(n, false);
}
function endChase(n, caught) {
  const pid = n.tgt; n.st = n.kind === 'car' ? ST.drive : ST.walk; n.tgt = null; if (n.kind !== 'car') nearestNode(n);
  if (!caught) say(n, pick(['Ушёл, гад...', 'Потерял его.', 'Ладно, в другой раз.']), true);
  if (!NPCS.some(m => m.st === ST.chase && m.tgt === pid)) { G.net?.sendFx({ k: 'chase', pid, on: 0 }); onChase(pid, 0); }
}
// smoke: whoever was after you loses you
G.loseCops = (pid, x, z) => { let k = 0; for (const n of NPCS) if (n.st === ST.chase && n.tgt === pid && Math.hypot(n.x - x, n.z - z) < 20) { n.st = ST.walk; n.tgt = null; n.susp = 0; n.stun = 3; nearestNode(n); k++; say(n, pick(['Кхе-кхе! Не вижу!', 'Где он?!', 'Газы! Назад!']), true); } if (k && !NPCS.some(m => m.st === ST.chase && m.tgt === pid)) { G.net?.sendFx({ k: 'chase', pid, on: 0 }); onChase(pid, 0); } };
function onChase(pid, on) { if (pid === G.myId) { G.chasedBy = on; } }
function simCar(n, dt, pl, curfew, detect) {
  if (n.st === ST.chase) { simChase(n, dt, pl); return; }
  const route = ['b2', 'c2', 'd2', 'e2', 'f2', 'f1', 'e1', 'd1', 'c1', 'b1']; // patrol loop, keeping right
  const k = route[n.wp % route.length], kn = route[(n.wp + 1) % route.length]; const [cx, cz] = NODES[k], [nx, nz] = NODES[kn]; const dx = Math.sign(nx - cx), dz = Math.sign(nz - cz);
  const lo = (dx ? roadW(cz) : roadW(cx)) > 12 ? 2.2 : 1.6, lc = (dx ? roadW(cx) : roadW(cz)) > 12 ? 2.2 : 1.6, w = [cx - dz * lo + (dz ? 0 : -dx * lc * 0), cz + dx * lo]; const d = moveTo(n, w[0], w[1], n.spd, dt, .1); if (d < 1.5) n.wp++;
  if (n.st !== ST.chase) n.st = ST.drive;
  if (detect && !curfew) { const p = pl.find(q => q.hold && visibleTo(n, q, 16, .6)); if (p) { startChase(n, p.id); return; } }
  if (detect && curfew) for (const p of pl) if (visibleTo(n, p, 30, .7)) { startChase(n, p.id); break; }
}
// player was hurt by npc (host decides)
function hurtPlayer(pid, dmg, n) { if (pid === G.myId) G.onHurt?.(dmg, n.x, n.z); else G.net?.sendFx({ k: 'dmg', pid, n: dmg, x: n.x, z: n.z }); }

// ---------------- hits (host applies) ----------------
function die(n) { if (n.kind === 'thug') { const pid = n.lastHit; setTimeout(() => gangCheck(n, pid)); G.dropCash?.(n.x, n.z, n.boss ? 400 + Math.round(Math.random() * 200) : 60 + Math.round(Math.random() * 90)); } n.dead = 1; n.hp = 0; n.st = ST.ko; stopAct(n); n.ko = 40; n.stun = 0; n.bleed = 25; if (n.tgt && n.kind === 'cop') { const pid = n.tgt; n.tgt = null; if (!NPCS.some(m => m.st === ST.chase && m.tgt === pid)) { G.net?.sendFx({ k: 'chase', pid, on: 0 }); onChase(pid, 0); } } for (const k in G.world.deals) if (G.world.deals[k].npc === n.id) { delete G.world.deals[k]; G.net?.sendWorld(); } G.net?.sendFx({ k: 'pool', x: n.x, z: n.z }); bloodPool(n.x, n.z); }
G.tornHeart = (id, pid) => { const n = NPCS[id]; if (!n || n.w & W.torn) return; n.w |= W.chest | W.torn; say(n, pick(['Моё... сердце...', 'Отдай...', 'Кх-х...'])); die(n); witnessSale(n.x, n.z, pid); };
G.tornHead = (id, pid) => { const n = NPCS[id]; if (!n || n.w & W.head) return; n.w = (n.w || 0) | W.head; if (!n.dead) die(n); n.ko = Math.max(n.ko, 40); witnessSale(n.x, n.z, pid); };
G.dragBody = d => { const n = NPCS[d.id]; if (!n || n.st !== ST.ko) return; n.x = n.tx = d.x; n.z = n.tz = d.z; n.ry = d.r; n.lift = d.y; n.ay = d.a; n.liftT = .4; };
G.holdHeart = id => { const n = NPCS[id]; if (n) n.stun = Math.max(n.stun || 0, 3); };
// zone: 'b' belly, 'c' chest
// a shot: everybody near runs, the police come, the quarter gets hot
let lastBang = 0; export function gunPanic(x, z, pid) { const now = performance.now(); if (now - lastBang < 350) return; lastBang = now; const D = districtAt(x, z)?.id; if (D) G.world.heat[D] = clamp((G.world.heat[D] || 0) + 6, 0, 100); let yell = 0; for (const n of NPCS) { if (n.dead || [ST.home, ST.ko, ST.scene].includes(n.st)) continue; const d = Math.hypot(n.x - x, n.z - z); if (n.kind === 'civ' && d < 26 && n.st !== ST.attack && n.st !== ST.wait) { if (n.st !== ST.flee && yell < 2 && Math.random() < .5) { yell++; say(n, pick(['Стреляют!!', 'Ложись!', 'А-а-а! У него пушка!', 'Бежим!'])); } n.st = ST.flee; n.tgt = pid; n.fleeT = Math.max(n.fleeT || 0, 6 + Math.random() * 3); } else if (n.kind === 'cop' && n.st !== ST.chase && (d < 20 || d < 48 && los(n.x, n.z, x, z)) && (G.world.bribe || 0) < G.world.clock) { startChase(n, pid); if (yell < 3) { yell++; say(n, pick(['Стрельба! Бросай оружие!', 'Оружие на землю!']), true); } } } }
export function hitNPC(id, dx, dz, pid, zone, knife, gun) {
  const n = NPCS[id]; if (!n || n.kind === 'car' || n.st === ST.home) return;
  if (n.kind === 'sup') { say(n, 'Э, руки убрал. Я тут по делу.'); return; } n.lastHit = pid;
  const opened = zone === 'b' && !((n.w || 0) & W.guts) ? W.guts : zone === 'c' && !((n.w || 0) & W.chest) ? W.chest : 0; if (opened) { n.w = (n.w || 0) | opened; n.stun = opened === W.chest ? 4.5 : 1.6; G.net?.sendFx({ k: 'snd', s: 'squelch', x: n.x, z: n.z }); G.sound?.('squelch'); }
  if (n.dead) { n.bleed = 10; n.hitT = .2; const f = { k: 'blood', x: n.x, y: .5, z: n.z, dx, dz, amt: 10 }; G.net?.sendFx(f); bloodBurst(f); return; }
  n.hp -= gun ? gun.d * (.9 + Math.random() * .2) : knife ? 34 + Math.random() * 14 : opened ? 12 : (30 + Math.random() * 12) * (1 + .12 * (G.world.str || 0)); n.bleed = 22; { const k = zone ? .22 : .5; n.x += dx * k * .6; n.z += dz * k * .6; } n.hitT = .25;
  const fx = { k: 'blood', x: n.x, y: n.h * (zone === 'c' ? .56 : zone === 'b' ? .4 : .8), z: n.z, dx: opened ? -dx : dx, dz: opened ? -dz : dz, amt: opened ? 30 : 18 }; G.net?.sendFx(fx); bloodBurst(fx); flashNPC(n);
  if (gun) { n.stun = Math.max(n.stun || 0, .35); if (gun.hd) { fx.amt = 34; bloodBurst(fx); } if (n.hp <= 0) { say(n, pick(['...', 'Кх...', 'Мама...'])); die(n); witnessSale(n.x, n.z, pid, 40); return; } }
  if (n.hp <= 0) { n.st = ST.ko; n.ko = 25; n.bleed = 30; say(n, '...'); G.net?.sendFx({ k: 'pool', x: n.x, z: n.z }); bloodPool(n.x, n.z); if (n.kind === 'thug') { gangCheck(n, pid); G.dropCash?.(n.x, n.z, n.boss ? 400 : 80); } return; }
  if (n.kind === 'thug') { angry(n.gang, pid); if (!opened) return; }
  if (opened) say(n, pick(opened === W.guts ? ['Мои кишки!!', 'Чё ты наделал?!', 'Они выпадают!!'] : ['Моё сердце...', 'Не трогай его!', 'Я вижу своё сердце...']));
  if (n.kind === 'cop') { startChase(n, pid); return; }
  if (n.w || gun) { n.st = ST.flee; n.tgt = pid; n.fleeT = 12; witnessSale(n.x, n.z, pid); return; } // the wounded only want to get away
  for (const m of NPCS) if (m !== n && m.kind === 'civ' && m.agg && (m.st === ST.walk || m.st === ST.hang) && Math.hypot(m.x - n.x, m.z - n.z) < 9 && Math.random() < .35) { m.st = ST.attack; m.tgt = pid; m.giveUp = 9; say(m, pick(['Своих не трогай!', 'Эй! А ну отошёл!', 'Щас и ты получишь!'])); break; } // friends step in
  if (n.agg || Math.random() < .4) { n.agg = true; n.st = ST.attack; n.tgt = pid; n.giveUp = 15; say(n, pick(['Ты чё, бессмертный?!', 'Ну всё, тебе конец!', 'Сейчас огребёшь!'])); }
  else { n.st = ST.flee; n.tgt = pid; n.fleeT = 7; say(n, pick(['Помогите!!', 'А-а-а! Полиция!', 'Не бейте!'])); }
  // a cop who sees the beating joins in
  witnessSale(n.x, n.z, pid);
}
export function applyHigh(id, strain) {
  const n = NPCS[id]; if (!n) return; let f = 0; for (const e of STRAINS[strain].fx) f |= FXBIT[e];
  n.fx = f; n.fxT = 90; if (n.st === ST.wait) { n.st = ST.walk; nearestNode(n); }
  say(n, pick(['О-о-о, вот это тема', 'Ты лучший, братан', 'Ух, глаза горят', 'Я вижу звуки...', 'Хе-хе-хе']));
}
function makeDeal() {
  const active = Object.keys(G.world.deals).length; if (active >= 2) return;
  const listed = G.world.listed || {}; const offers = Object.keys(listed).filter(k => listed[k]); if (!offers.length) return; // nothing put up for sale
  const pool = NPCS.filter(n => n.kind === 'civ' && G.world.contacts[n.id] && nearPlayers(n.x, n.z, 200) && (n.st === ST.walk || n.st === ST.hang) && !Object.values(G.world.deals).some(d => d.npc === n.id));
  if (!pool.length) return; const n = pick(pool);
  const [t, s] = pick(offers).split(':'); const q = 1 + Math.floor(Math.random() * 3);
  const unit = STRAINS[s].price * (t === 'joint' ? .6 : t === 'jar' ? 2.8 : 1);
  const id = uid(); G.world.deals[id] = { id, npc: n.id, name: n.name, s, t, n: q, pay: Math.round(unit * q * (1.1 + Math.random() * .25)), exp: G.world.clock + 160 };
  n.st = ST.wait; G.net?.sendWorld(); G.onDeal?.(G.world.deals[id]);
}
// the very first customer waits right outside the motel
G.firstBuyer = () => { const n = NPCS.find(q => q.kind === 'civ' && G.world.contacts[q.id] && q.st !== ST.ko && !q.dead) || NPCS.find(q => q.kind === 'civ'); const o = propAt ? HOMEOUT() : null; n.x = n.tx = o.x; n.z = n.tz = o.z; n.hp = n.mh; n.w = n.dead = n.fx = 0; n.st = ST.wait; n.ry = 0; G.world.contacts[n.id] = 1; const id = uid(); G.world.deals[id] = { id, npc: n.id, name: n.name, s: 'og', t: 'baggie', n: 1, pay: 90, exp: G.world.clock + 5000, first: 1 }; G.net?.sendWorld(); return n.name; };
const HOMEOUT = () => { const p = PROPS.motel; return { x: p.out.x + 2.2, z: p.out.z - 1.6 }; };
export function dealFor(npcId) { return Object.values(G.world.deals).find(d => d.npc === npcId); }

// ---------------- snapshots ----------------
// 7 bytes for a walking neighbour, 11 for one who is hurt or carried. Whoever is near a friend goes every time, the rest take turns.
let turn = 0; const near = n => { for (const [, p] of G.peers) if (p.pos && (p.pos[0] - n.x) ** 2 + (p.pos[2] - n.z) ** 2 < 46 * 46) return true; return false; };
export function snapshot() { const L = NPCS.filter(near).slice(0, 52); for (let k = 0; k < 7; k++) { const n = NPCS[turn = (turn + 1) % NPCS.length]; if (!L.includes(n)) L.push(n); } const u = new Uint8Array(L.length * 11), d = new DataView(u.buffer); let o = 0; for (const n of L) { const fl = (n.bleed > 0 ? 1 : 0) | n.fx, w = (n.w || 0) | (n.stun > 0 ? W.stun : 0), x = fl || w || n.lift ? 1 : 0; u[o] = n.id; d.setInt16(o + 1, clamp(Math.round(n.x * 100), -32700, 32700)); d.setInt16(o + 3, clamp(Math.round(n.z * 100), -32700, 32700)); u[o + 5] = Math.round(((n.ry / 6.28318531) % 1 + 1) * 256) & 255; u[o + 6] = n.st | (n.punch > 0 ? 16 : 0) | (x ? 32 : 0); o += 7; if (x) { u[o] = fl; u[o + 1] = w; u[o + 2] = Math.min(255, Math.round((n.lift || 0) * 100)); u[o + 3] = Math.min(255, Math.round((n.ay || 0) * 100)); o += 4; } } return u.subarray(0, o); }
let SRC = null; export function applySnapshot(u, T, src) { SRC = src; const d = new DataView(u.buffer, u.byteOffset, u.byteLength); let o = 0; while (o + 7 <= u.length) { const n = NPCS[u[o]], q = { T, x: d.getInt16(o + 1) / 100, z: d.getInt16(o + 3) / 100, r: u[o + 5] / 256 * 6.28318531 }, s = u[o + 6]; o += 7; const x = s & 32; if (n) { n.st = s & 15; if (s & 16) n.punch = .3; n.fl = x ? u[o] : 0; n.w = x ? u[o + 1] : 0; if (!n.carry) { n.lift = x ? u[o + 2] / 100 : 0; if (n.lift) n.ay = u[o + 3] / 100; } const B = n.nb ||= []; if (!B.length || B.at(-1).T < T) B.push(q); if (B.length > 24) B.shift(); } if (x) o += 4; } }
// a guest shows people a blink late, gliding between the places the host told
function glide(n, dt) { const B = n.nb; if (!B?.length || !SRC) return; const at = performance.now() - SRC.off - Math.min(280, 70 + SRC.jit * 2.2); while (B.length > 2 && B[1].T <= at) B.shift(); const f = B[0], g = B[1] || f, gap = g.T - f.T, u = g === f ? 0 : clamp((at - f.T) / Math.max(1, gap), 0, 1), jump = Math.hypot(g.x - f.x, g.z - f.z) > 7; let x = g.x, z = g.z, r = g.r; if (!jump) { x = f.x + (g.x - f.x) * u; z = f.z + (g.z - f.z) * u; r = f.r + Math.atan2(Math.sin(g.r - f.r), Math.cos(g.r - f.r)) * u; } const D = Math.hypot(x - n.x, z - n.z), k = D > 5 ? 1 : Math.min(1, dt * 16); n.x += (x - n.x) * k; n.z += (z - n.z) * k; n.tx = x; n.tz = z; n.ry += Math.atan2(Math.sin(r - n.ry), Math.cos(r - n.ry)) * Math.min(1, dt * 14); }
// the host left: his people are yours now, they go on from where they stand
G.takeNPCs = () => { SRC = null; for (const n of NPCS) { n.nb = null; n.tx = n.x; n.tz = n.z; n.fx = (n.fl || 0) & 126; n.fxEnd = G.world.clock + 30; if (n.st === ST.ko && !(n.ko > 0)) n.ko = 20; if (![ST.ko, ST.home, ST.guard, ST.hang, ST.post, ST.drive, ST.scene].includes(n.st)) { n.st = n.kind === 'thug' ? ST.guard : n.kind === 'car' ? ST.drive : ST.walk; if (n.kind !== 'thug') nearestNode(n); } } };

// ---------------- visuals (all clients) ----------------
const bubbles = new Map(), EYE = new THREE.Vector3(), FW = new THREE.Vector3();
export function showSay(id, txt, cop, who, sec) { bubbles.set(id, { txt: tr(txt), cop, who, until: performance.now() + (sec ? sec * 1000 : 2600) }); }
export function updateNPCVisuals(dt, t) {
  const host = G.isHost; G.camera.getWorldPosition(EYE); G.camera.getWorldDirection(FW); { const l = Math.hypot(FW.x, FW.z) || 1; FW.x /= l; FW.z /= l; }
  for (const n of NPCS) {
    if (!host && !n.carry) { // interpolate toward host state
      glide(n, dt);
    }
    const fl = host ? ((n.bleed > 0 ? 1 : 0) | n.fx) : (n.fl || 0);
    n.g.visible = n.st !== ST.home; if (n.crown) crownStep(n, t, n.g.visible); if (!n.g.visible) continue;
    { const ddx = n.x - EYE.x, ddz = n.z - EYE.z, dd = Math.hypot(ddx, ddz), back = !G.tabletOn && !G.lens && dd > 4 && (ddx * FW.x + ddz * FW.z) / dd < -.15; n.body.visible = dd < 80 && !back; if (dd > 70 || back) { n.g.position.set(n.x, 0, n.z); n.px = n.x; n.pz = n.z; if (back && n.punch > 0) n.punch -= dt; continue; } } // far away or behind you: no drawing, no animation
    const vx = n.x - (n.px ?? n.x), vz = n.z - (n.pz ?? n.z); const sp = Math.hypot(vx, vz) / Math.max(dt, 1e-3); n.px = n.x; n.pz = n.z;
    { const e = Math.atan2(Math.sin(n.ry - (n.vy ?? n.ry)), Math.cos(n.ry - (n.vy ?? n.ry))), q = n.st === ST.ko || Math.abs(e) > 2.6 && sp < .2 ? 1 : Math.min(1, dt * 9); n.vy = (n.vy ?? n.ry) + e * q; n.tr = (n.tr || 0) + (e * q / Math.max(dt, .004) - (n.tr || 0)) * Math.min(1, dt * 6); } n.g.position.set(n.x, 0, n.z); n.g.rotation.y = n.vy;
    const b = n.body;
    if (n.kind === 'car') { b.position.y = Math.sin(t * 20) * .01 * Math.min(sp, 1); const on = n.st === ST.chase; const ph = Math.sin(t * 14) > 0; n.sirR.material.emissiveIntensity = on && ph ? 3 : (G.dark > .4 ? .3 : 0); n.sirB.material.emissiveIntensity = on && !ph ? 3 : (G.dark > .4 ? .3 : 0); continue; }
    if (n.rig) { const dd = Math.hypot(n.x - EYE.x, n.z - EYE.z), hiQ = G.lens || G.tabletOn ? 14 : 8.5; if (n.rig.lo) { const lo = dd > (n.isLo ? hiQ : hiQ + 1.5); if (lo !== n.isLo) { n.isLo = lo; n.rig.mesh.geometry = lo ? n.rig.lo : n.rig.full; } } n.spS = (n.spS || 0) + (Math.min(sp, 9) - (n.spS || 0)) * Math.min(1, dt * 10); n.phase = stride(n.rig, n.spS, dt);
      if (n.st === ST.ko) { // falls over, can be lifted by the point you hold
        const q = n.pose ||= { a: 0, y: 0 }, lift = n.lift || 0, up = lift ? clamp((lift - .3) / .75, 0, 1) : 0, wa = -Math.PI / 2 + up * 1.32, ay = n.ay || n.h * .45, az = n.az || 0; q.a += (wa - q.a) * Math.min(1, dt * (lift ? 16 : 7)); const lie = .17 * n.h * Math.abs(Math.sin(q.a)), wy = lift ? Math.max(lie * .7, lift - ay * Math.cos(q.a) + az * Math.sin(q.a)) : lie; q.y += (wy - q.y) * Math.min(1, dt * (lift ? 22 : 9)); b.rotation.set(q.a, 0, 0); b.position.set(0, q.y, 0); } else { n.pose = null; b.rotation.set(0, 0, 0); b.position.set(0, (fl & FXBIT.crazy) ? Math.abs(Math.sin(t * 7 + n.id)) * .35 : 0, 0); }
      if (n.punch > 0) { n.punchK = (n.punchK || 0) + dt * 3.4; n.punchSide = n.punchSide ?? 0; } else { n.punchK = 0; }
      if (n.punchK > 1) { n.punchK = 0; n.punchSide = n.punchSide ? 0 : 1; }
      const stunned = host ? n.stun > 0 : n.w & W.stun; const mode = n.st === ST.ko ? 'ko' : stunned ? 'sleepy' : n.st === ST.flee ? 'flee' : (fl & FXBIT.crazy) ? 'crazy' : (fl & FXBIT.sleepy) ? 'sleepy' : 'walk';
      const gait = mode === 'walk' ? gaitOf(n) : ''; animate(n.rig, { ph: n.phase, speed: sp, punch: n.punch > 0 ? n.punchK : 0, punchSide: n.punchSide, mode, t: t + n.id * 1.7, gait }); n.spA = (n.spA || 0) + (sp - (n.spA || 0)) * Math.min(1, dt * 6); const real = dd < 17 && !n.lift && (mode === 'walk' || mode === 'flee') && gait !== 'gallop' && gait !== 'hop'; if (real) walkBody(n.rig, n.spS, n.tr); else if (n.real) restArms(n.rig); n.real = real;
      const busy = n.st === ST.ko || stunned || n.st === ST.flee || n.st === ST.attack || n.st === ST.chase || n.punch > 0 || (n.w & 3) || (n.st === ST.rob && n.act && !n.act.forced && n.spA > .5), still = n.spA < .4; stepAct(n, dt, t, n.spA, busy ? null : setOf(n, still), busy); if (real) { lookAtMe(n, dt, dd); const w = n.act ? n.act.w : 0, wv = w > 0 && !(n.spA > .3 && !n.act.forced) ? 1 - w : 1; const pu = n.punch > 0 ? 0 : 1; n.rig.g.updateWorldMatrix(true, false); walkArms(n.rig, n.g.position, n.vy, vx, vz, n.spS, dt, Math.min(1 - w, n.punchSide ? 1 : pu), Math.min(wv, n.punchSide ? pu : 1)); }
    }
    else if (n.st === ST.ko) { b.rotation.set(-Math.PI / 2, 0, 0); b.position.set(0, .35, -n.h * .45); }
    else {
      n.phase += dt * clamp(sp, 0, 7) * 3.2;
      const a = clamp(sp / 1.4, 0, 2.2);
      b.position.set(0, Math.abs(Math.sin(n.phase)) * .06 * a, 0);
      b.rotation.set(.05 * a + (n.punch > 0 ? .35 : 0), 0, Math.sin(n.phase) * .07 * Math.min(a, 1.3));
      if (fl & FXBIT.crazy) { b.position.y += Math.abs(Math.sin(t * 7 + n.id)) * .35; }
      if (fl & FXBIT.sleepy) b.rotation.z += Math.sin(t * .8) * .12;
      if (sp < .1 && n.st !== ST.ko) b.scale.y = 1 + Math.sin(t * 2 + n.id) * .012;
    }
    if (n.punch > 0) n.punch -= dt;
    // tint: hit flash > trippy rainbow > red eyes glow
    if (n.mats) { let e = null, ei = 0; if (n.hitT > 0) { n.hitT -= dt; e = '#ff2020'; ei = .7; } else if (fl & FXBIT.trippy) { e = new THREE.Color().setHSL((t * .3 + n.id * .1) % 1, 1, .5); ei = .35; } else if (fl & FXBIT.red) { e = '#ff1a1a'; ei = .12 + Math.sin(t * 3) * .05; }
      for (const m of n.mats) { if (e) { m.emissive.set(e); m.emissiveIntensity = ei; } else m.emissiveIntensity = 0; } }
    // bleeding drips
    if (fl & 1) { n.dripT = (n.dripT || 0) - dt; if (n.dripT <= 0) { n.dripT = .35 + Math.random() * .3; bloodDecal(n.x + (Math.random() - .5) * .3, n.z + (Math.random() - .5) * .3, .08 + Math.random() * .12); if (Math.random() < .5) dripParticle(n); } }
  }
}
// people notice you: the head follows for a moment when you are close
function lookAtMe(n, dt, d) { const a = Math.atan2(EYE.x - n.x, EYE.z - n.z) - n.vy, y = Math.atan2(Math.sin(a), Math.cos(a)), see = d < 4.5 && Math.abs(y) < 1.5 && !G.hidden && (n.id * 7 + Math.floor(performance.now() / 5200)) % 3 !== 0 && !(n.act?.w > .3); n.lk = (n.lk || 0) + ((see ? 1 : 0) - (n.lk || 0)) * Math.min(1, dt * 4); if (n.lk < .01) return; n.lky = (n.lky || 0) + (clamp(y, -1.05, 1.05) - (n.lky || 0)) * Math.min(1, dt * 6); const h = n.rig.bones.head, p = clamp(Math.atan2(n.h * .88 - EYE.y, d), -.5, .5); h.rotation.y += (n.lky - h.rotation.y - n.rig.bones.spine.rotation.y) * n.lk * .9; h.rotation.x += (p - n.rig.bones.spine.rotation.x - h.rotation.x) * n.lk * .8; }
// which kind of performance suits the moment
function setOf(n, still) { if (n.kind === 'cop') return still ? 'cop' : null; if (n.kind === 'thug') return still && n.st !== ST.rob ? 'thug' : null; if (n.kind === 'sup') return 'sup'; if (n.st === ST.fetch) return null; if (!still) return n.st === ST.walk && n.kind === 'civ' && n.id % 3 === 0 ? 'walk' : null; if (n.st === ST.wait) return 'wait';
  n.pairT = (n.pairT || 0) - 1; if (n.pairT <= 0) { n.pairT = 40; n.pal = NPCS.some(m => m !== n && m.kind === 'civ' && m.st === ST.hang && Math.hypot(m.x - n.x, m.z - n.z) < 2.6); } return n.pal ? 'talk' : 'civ'; }
G.npcAct = (id, a, send) => { const n = NPCS[id]; if (!n || n.st === ST.ko || n.st === ST.home) return; startAct(n, a); if (n.act) n.act.forced = 1; if (send) G.net?.sendFx({ k: 'act', id, a }); };
export function flashNPC(n) { n.hitT = .25; }
// 3D labels above heads: speech bubbles and deal tags (visible inside the headset)
const labels = new Map(); // npc id -> {sprite, ctx, tex, text}
function label3d(key, text, kind) {
  let L = labels.get(key);
  if (!L) { const c = document.createElement('canvas'); c.width = 1024; c.height = 128; const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, toneMapped: false })); sprite.renderOrder = 30; sprite.scale.set(2.4, .3, 1); scene.add(sprite);
    L = { sprite, ctx: c.getContext('2d'), tex, text: '' }; labels.set(key, L); }
  if (L.text !== text + kind) { L.text = text + kind; const x = L.ctx; x.clearRect(0, 0, 1024, 128); x.font = '700 52px Rubik, sans-serif'; const w = Math.min(1010, x.measureText(text).width + 50);
    x.fillStyle = kind === 'cop' ? '#2b49ff' : kind === 'deal' ? '#8be05a' : kind === 'peer' ? '#101923cc' : '#ffffff'; x.beginPath(); x.roundRect((1024 - w) / 2, 14, w, 92, 26); x.fill();
    x.fillStyle = kind === 'say' ? '#111' : kind === 'deal' ? '#102010' : '#fff'; x.textAlign = 'center'; x.fillText(text, 512, 78, 980); L.tex.needsUpdate = true; }
  L.sprite.visible = true; L.used = true; return L.sprite;
}
export function drawOverlays() {
  const now = performance.now(); for (const L of labels.values()) L.used = false;
  const me = G.player.pos;
  for (const [id, b] of bubbles) { if (b.until < now) { bubbles.delete(id); continue; } const n = b.who || NPCS[id]; if (!n || !n.g.visible) continue; const X = b.who ? n.g.position.x : n.x, Z = b.who ? n.g.position.z : n.z, D = Math.hypot(X - me.x, Z - me.z); if (D > 30) continue;
    const s = label3d('n' + id, b.txt, b.cop ? 'cop' : 'say'); s.position.set(X, (n.h || 1.8) + .4 + (b.who ? n.g.position.y : 0), Z); const k = clamp(D / 4.5, b.txt.length > 34 ? 1.15 : .8, 3); s.scale.set(2.4 * k, .3 * k, 1); }
  for (const d of Object.values(G.world.deals)) { const n = NPCS[d.npc]; if (!n || !n.g.visible || bubbles.has(d.npc)) continue; const dist = Math.hypot(n.x - me.x, n.z - me.z); if (dist > 70) continue;
    const s = label3d('n' + d.npc, `${d.name}: ${d.n}× ${STRAINS[d.s].name} · ${Math.round(dist)}м`, 'deal'); s.position.set(n.x, (n.h || 1.8) + .45, n.z); const k = clamp(dist / 12, 1, 4); s.scale.set(2.4 * k, .3 * k, 1); }
  for (const L of labels.values()) if (!L.used) L.sprite.visible = false;
}

// ---------------- blood ----------------
const splatTex = [];
function makeSplats() {
  for (let k = 0; k < 4; k++) { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
    const grd = (cx, cy, r) => { const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, '#6a0000'); g.addColorStop(.7, '#8f0a0a'); g.addColorStop(1, '#8f0a0a00'); x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); };
    grd(64, 64, 26 + Math.random() * 10); for (let i = 0; i < 14; i++) { const a = Math.random() * 6.28, d = 20 + Math.random() * 36; grd(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 3 + Math.random() * 9); }
    for (let i = 0; i < 5; i++) { const a = Math.random() * 6.28; x.strokeStyle = '#7a0505'; x.lineWidth = 3 + Math.random() * 4; x.beginPath(); x.moveTo(64, 64); x.lineTo(64 + Math.cos(a) * 55, 64 + Math.sin(a) * 55); x.stroke(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; splatTex.push(t); }
}
const decals = []; const parts = []; const DUP = new THREE.Vector3(0, 1, 0), DV = new THREE.Vector3(); // drops stretch along their flight
let decalGeo, partGeo, partMat;
export function initBlood() { makeSplats(); decalGeo = new THREE.PlaneGeometry(1, 1); decalGeo.rotateX(-Math.PI / 2); partGeo = new THREE.SphereGeometry(.0085, 7, 5); partMat = new THREE.MeshLambertMaterial({ color: '#560000', emissive: '#2a0000' }); }
export function bloodDecal(x, z, s, y) {
  const gy = y ?? G.groundAt(x, z, 0.5) + .02 + decals.length * .00002;
  let d; if (decals.length > 180) { d = decals.shift(); } else d = new THREE.Mesh(decalGeo, new THREE.MeshLambertMaterial({ color: '#8c8c8c', map: pick(splatTex), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  d.material.map = pick(splatTex); d.material.opacity = .95; d.position.set(x, gy, z); d.rotation.y = Math.random() * 6.28; d.scale.setScalar(s); d.userData.born = G.world.clock; d.userData.grow = 0; d.receiveShadow = true; scene.add(d); decals.push(d); return d;
}
export function bloodBurst(f) {
  for (let i = 0; i < f.amt; i++) {
    const m = parts.length > 220 ? parts.shift().m : new THREE.Mesh(partGeo, partMat); m.scale.setScalar(.7 + Math.random() * 1.9); m.userData.s = 0;
    m.position.set(f.x, f.y, f.z); scene.add(m);
    const sp = 1.5 + Math.random() * 3.5; parts.push({ m, vx: f.dx * sp + (Math.random() - .5) * 2.4, vy: Math.random() * 3 + .5, vz: f.dz * sp + (Math.random() - .5) * 2.4, life: 2 });
  }
  bloodDecal(f.x + f.dx * .6, f.z + f.dz * .6, .5 + Math.random() * .4);
}
export function bloodDrop(x, y, z, vx, vy, vz, s = 1) { const m = parts.length > 220 ? parts.shift().m : new THREE.Mesh(partGeo, partMat); m.scale.setScalar(s * 1.2); m.userData.s = 0; m.position.set(x, y, z); scene.add(m); parts.push({ m, vx, vy, vz, life: 2 }); }
G.bloodDecal = (x, z, s) => bloodDecal(x, z, s);
function dripParticle(n) { const m = new THREE.Mesh(partGeo, partMat); m.scale.setScalar(1.3); m.position.set(n.x + (Math.random() - .5) * .2, (n.h || 1.7) * .75, n.z + (Math.random() - .5) * .2); scene.add(m); parts.push({ m, vx: 0, vy: 0, vz: 0, life: 2 }); }
export function bloodPool(x, z) { const d = bloodDecal(x, z, .3); d.userData.grow = 1.6; }
export function stepBlood(dt) {
  for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.vy -= 9.8 * dt; p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt; { const k = p.m.userData.s ||= p.m.scale.x, v = Math.hypot(p.vx, p.vy, p.vz); p.m.scale.set(k, k * (1 + Math.min(v, 6) * .3), k); if (v > .1) p.m.quaternion.setFromUnitVectors(DUP, DV.set(p.vx / v, p.vy / v, p.vz / v)); } p.life -= dt;
    const gy = G.groundAt(p.m.position.x, p.m.position.z, p.m.position.y);
    if (p.m.position.y <= gy + .02 || p.life <= 0) { if (p.life > 0 && Math.random() < .6) bloodDecal(p.m.position.x, p.m.position.z, .06 + Math.random() * .16); scene.remove(p.m); parts.splice(i, 1); } }
  for (const d of decals) { if (d.userData.grow > 0) { const k = Math.min(d.userData.grow, dt * .12); d.scale.addScalar(k); d.userData.grow -= k; }
    const age = G.world.clock - d.userData.born; if (age > 300) d.material.opacity = Math.max(0, .95 - (age - 300) / 200); }
}
export function onFx(f) { G.onMoreFx?.(f);
  if (f.k === 'blood') bloodBurst(f);
  else if (f.k === 'snd') { if (Math.hypot(f.x - G.player.pos.x, f.z - G.player.pos.z) < 14) G.sound?.(f.s); }
  else if (f.k === 'pool') bloodPool(f.x, f.z);
  else if (f.k === 'dog') G.dogFx?.(f); else if (f.k === 'shot') G.onShotFx?.(f);
  else if (f.k === 'five') G.fiveFx?.(f);
  else if (f.k === 'act') G.npcAct(f.id, f.a);
  else if (f.k === 'say') showSay(f.id, f.txt, f.cop);
  else if (f.k === 'chase') onChase(f.pid, f.on);
  else if (f.k === 'rob') { if (f.pid === G.myId) G.onRob?.(NPCS[f.id]); } else if (f.k === 'gang') G.onGangDown?.(f.gid, f.pid === G.myId);
  else if (f.k === 'arrest' && f.pid === G.myId) G.onArrest?.();
  else if (f.k === 'dmg' && f.pid === G.myId) G.onHurt?.(f.n, f.x, f.z);
}
export { ST };
