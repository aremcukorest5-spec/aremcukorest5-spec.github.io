// Item meshes, inventory logic and synced world objects (plants, dropped items, lockers)
import { armMesh, boxMesh } from './arms.js';
import { stuffMesh, mixerTop } from './stuff.js';
import { TIPS, softBox, cbox } from './models.js';
import { fuse, G, THREE, ITEMS, STRAINS, mat, lam, model, sameStack, uid, addCollider, removeCollider, clamp, lerp, canvasTex } from './core.js';

// ---------------- inventory ----------------
export const INV = { pocket: Array(5).fill(null), bag: Array(15).fill(null), hand: [null, null], sel: 0 }; // hand: [left, right]: a thing is either in a slot or in a hand, never in both
G.INV = INV;
export const hi = k => k === 'L' ? 0 : 1; export const held = (k = 'R') => INV.hand[hi(k)]; const LISTS = [INV.hand, INV.pocket, INV.bag];
export const itKey = it => it ? it.t + (it.s || '') + (it.m || '') + (it.cop || '') + (it.perm ? 'p' : '') + (it.open ? 'o' + (it.u ?? '') : '') + (it.cut || '') + (it.gift ? 'g' : '') + (it.t === 'money' ? (it.n > 5000 ? 3 : it.n > 1000 ? 2 : 1) : '') : '';
export function cloneIt(it) { return it ? JSON.parse(JSON.stringify(it)) : null; }
export function stackMax(it) { return ITEMS[it.t].max; }
// add to a specific list; returns leftover or null
function addTo(list, it) {
  const max = stackMax(it);
  for (let i = 0; i < list.length && it.n > 0; i++) { const s = list[i]; if (s && sameStack(s, it) && s.n < max) { const k = Math.min(max - s.n, it.n); s.n += k; it.n -= k; } }
  for (let i = 0; i < list.length && it.n > 0; i++) if (!list[i]) { const k = Math.min(max, it.n); list[i] = { ...cloneIt(it), n: k }; it.n -= k; }
  return it.n > 0 ? it : null;
}
export function addItem(it, prefer = 'pocket') {
  it = cloneIt(it);
  if (it.t === 'money') prefer = 'bag';
  const order = prefer === 'bag' ? [INV.bag, INV.pocket] : [INV.pocket, INV.bag];
  for (const l of order) { it = addTo(l, it); if (!it) break; }
  if (it) dropItem(it); // no space: falls at feet
  G.onInv?.();
  return !it;
}
export function allSlots() { return [...INV.hand, ...INV.pocket, ...INV.bag]; }
export function count(t, s) { return allSlots().reduce((a, it) => a + (it && !it.perm && it.t === t && (!s || it.s === s) ? it.n : 0), 0); }
export function cash() { return count('money'); }
export function find(t, s) { for (const l of LISTS) for (let i = 0; i < l.length; i++) if (l[i] && !l[i].perm && l[i].t === t && (!s || l[i].s === s)) return [l, i]; return null; }
export function removeN(t, n, s) {
  if (count(t, s) < n) return false;
  for (const l of LISTS) for (let i = 0; i < l.length && n > 0; i++) { const it = l[i]; if (it && !it.perm && it.t === t && (!s || it.s === s)) { const k = Math.min(it.n, n); it.n -= k; n -= k; if (it.n <= 0) l[i] = null; } }
  G.onInv?.(); return true;
}
export function pay(amount) {
  if (cash() < amount) return false;
  // take from smallest stacks first
  const st = []; for (const l of [INV.bag, INV.pocket, INV.hand]) l.forEach((it, i) => { if (it && it.t === 'money') st.push([l, i]); });
  st.sort((a, b) => a[0][a[1]].n - b[0][b[1]].n);
  for (const [l, i] of st) { if (amount <= 0) break; const k = Math.min(l[i].n, amount); l[i].n -= k; amount -= k; if (l[i].n <= 0) l[i] = null; }
  G.onInv?.(); return true;
}
export function earn(amount) { addItem({ t: 'money', n: Math.round(amount) }, 'bag'); }
// use a durability point of item in slot
export function wear(l, i) { const it = l[i]; if (!it) return; const d = ITEMS[it.t]; if (!d.uses) return; it.u = (it.u ?? d.uses) - 1; if (it.u <= 0) l[i] = null; G.onInv?.(); }
export function usesLeft(it) { const d = ITEMS[it.t]; return d.uses ? (it.u ?? d.uses) : null; }

// ---------------- item meshes (real 3D everywhere: hand, belt, backpack, shelves, ground) ----------------
const tex = {};
function label(key, w, h, draw) { return tex[key] ||= lam({ map: canvasTex(w, h, draw) }); }
const font = (x, px, w = 900) => { x.font = `${w} ${px}px Rubik, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; };
const PLACE = {}, baked = {}; function geoOf(n) { if (baked[n]) return baked[n]; let q; const s = G.models[n].scene; s.updateMatrixWorld(true); s.traverse(o => { if (o.isMesh) q = o; }); const geometry = q.geometry.clone(); geometry.applyMatrix4(q.matrixWorld); const o = PLACE[n]; if (o) { geometry.computeBoundingBox(); const b = geometry.boundingBox, c = b.getCenter(new THREE.Vector3()); geometry.translate(o[0] - c.x, o[1] - b.min.y, o[2] - c.z); } return baked[n] = { geometry, material: q.material }; } // the files are packed: positions need the node's transform
function bud(col, r = .025, seed = 1) { // your own Meshy bud, tinted for the strain
  const m = G.models.bud, g = new THREE.Group(), src = geoOf('bud'); const o = new THREE.Mesh(src.geometry, budMat(col)); const k = r * 2.9 / m.size.x, c = m.box.getCenter(new THREE.Vector3()); o.scale.setScalar(k); o.position.copy(c).multiplyScalar(-k); const w = new THREE.Group(); w.add(o); w.rotation.set(seed * 1.7, seed * 2.3, Math.PI / 2 + seed * .4); g.add(w); return g;
}
export const budModel = bud; const budM = {}; function budMat(col) { return budM[col] ||= (() => { let src; G.models.bud.scene.traverse(o => { if (o.isMesh) src = o; }); const m = src.material.clone(); m.color = new THREE.Color('#ffffff').lerp(new THREE.Color(col), .68).multiplyScalar(1.7); return m; })(); }
// a Meshy prop, centred, its long side `len`, turned by ry
function prop(name, len, ry = 0, axis = 'x') { const src = G.models[name]; const o = src.scene.clone(true); const k = len / src.size[axis]; const c = src.box.getCenter(new THREE.Vector3()); o.position.copy(c).multiplyScalar(-k); o.scale.setScalar(k); const g = new THREE.Group(); g.add(o); g.rotation.y = ry; const w = new THREE.Group(); w.add(g); return w; }
function ring(r, z) { const t = new THREE.Mesh(new THREE.TorusGeometry(r, .0016, 6, 16), mat('#e8b93a', { emissive: '#7a5a10' })); t.position.z = z; return t; }
const own = n => { const s = geoOf(n); return new THREE.Mesh(s.geometry, s.material); }; // one of your Meshy tools, already in the game's own axes
export function itemMesh(it) {
  const g = new THREE.Group(); const sc = it.s ? STRAINS[it.s].color : ITEMS[it.t].col;
  const add = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
  const B = (w, h, d, c, x, y, z) => add(Math.min(w, h, d) > .008 ? softBox(w, h, d, Math.min(w, h, d) * .2) : cbox(w, h, d), typeof c === 'string' ? mat(c) : c, x, y, z);
  const Cy = (rt, rb, h, c, x, y, z, n = 18) => add(new THREE.CylinderGeometry(rt, rb, h, n), typeof c === 'string' ? mat(c) : c, x, y, z);
  switch (it.t) {
    case 'money': { const bill = label('bill', 256, 120, (x, w, h) => { x.fillStyle = '#7fbf78'; x.fillRect(0, 0, w, h); x.strokeStyle = '#2f6b34'; x.lineWidth = 7; x.strokeRect(9, 9, w - 18, h - 18); x.fillStyle = '#d7ecc9'; x.beginPath(); x.ellipse(w / 2, h / 2, 36, 40, 0, 0, 7); x.fill(); x.fillStyle = '#2f6b34'; font(x, 52); x.fillText('$', w / 2, h / 2 + 3); font(x, 24); for (const [a, b] of [[34, 30], [w - 34, 30], [34, h - 28], [w - 34, h - 28]]) x.fillText('100', a, b); });
      const edge = label('bedge', 64, 64, (x, w, h) => { for (let i = 0; i < h; i += 4) { x.fillStyle = i % 8 ? '#e6efd9' : '#8fbf86'; x.fillRect(0, i, w, 4); } });
      const n = it.n > 5000 ? 3 : it.n > 1000 ? 2 : 1; for (let i = 0; i < n; i++) { const o = add(new THREE.BoxGeometry(.16, .026, .075), [edge, edge, bill, bill, edge, edge], (i % 2) * .006, .013 + i * .028, 0); o.rotation.y = (i - 1) * .07; const b = B(.03, .028, .077, '#f2ead0', (i % 2) * .006, .013 + i * .028, 0); b.rotation.y = (i - 1) * .07; } } break;
    case 'seed': { const face = label('seed' + it.s, 128, 176, (x, w, h) => { x.fillStyle = '#f1e2bd'; x.fillRect(0, 0, w, h); x.fillStyle = sc; x.fillRect(0, 0, w, 40); x.beginPath(); x.arc(w / 2, 100, 34, 0, 7); x.fill(); x.fillStyle = '#fff'; font(x, 22); x.fillText('SEEDS', w / 2, 22); x.fillStyle = '#2b3a1c'; for (let i = 0; i < 7; i++) { x.save(); x.translate(w / 2, 108); x.rotate((i - 3) * .5); x.beginPath(); x.ellipse(0, -20, 4.5, 20, 0, 0, 7); x.fill(); x.restore(); } });
      const c = mat('#d9c393'), H = .108; add(new THREE.BoxGeometry(.085, H, .014), [c, c, c, c, face, face], 0, H / 2, 0); if (it.open) { for (const q of [-1, 1]) { const w = B(.083, .014, .002, '#c4ab74', 0, H + .005, q * .008); w.rotation.x = q * .6; } } else { for (let i = it.cut || 0; i < 2; i++) B(.0415, .018, .016, '#c4ab74', -.021 + i * .042, H + .008, 0); for (let i = (it.cut || 0) * 3; i < 6; i++) B(.008, .003, .0168, '#fff', -.035 + i * .014, H, 0); } for (let i = 0; i < 3; i++) { const q = add(new THREE.SphereGeometry(.006, 8, 6), mat('#6b5233'), -.02 + i * .02, it.open ? H - .001 : .006, it.open ? 0 : .016); q.scale.set(1, .8, 1.3); } } break;
    case 'pot': { const o = prop('gpot', .3); o.position.y = .118; g.add(o); const c = add(new THREE.CylinderGeometry(.122, .108, .2, 18, 1, true), mat('#17181c', { side: THREE.BackSide })); c.position.y = .11; const f = add(new THREE.CircleGeometry(.108, 18), mat('#1d1e22')); f.rotation.x = -Math.PI / 2; f.position.y = .014; } break;
    case 'soil': { const cut = it.cut || 0, face = label('soil', 160, 220, (x, w, h) => { x.fillStyle = '#5b7a3a'; x.fillRect(0, 0, w, h); x.fillStyle = '#3a2716'; x.fillRect(0, 130, w, 90); for (let i = 0; i < 260; i++) { x.fillStyle = ['#5a3d26', '#2a1b0e', '#6b4a2e'][i % 3]; x.fillRect((i * 37) % w, 130 + (i * 53) % 90, 5, 4); } x.fillStyle = '#fff'; font(x, 38); x.fillText('SOIL', w / 2, 52); font(x, 20, 700); x.fillText('10 L', w / 2, 92); });
      const c = mat('#4c6630'), H = .222; const o = add(new THREE.BoxGeometry(.19, H, .09, 4, 6, 3), [c, c, c, c, face, face], 0, H / 2, 0); const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) / (H / 2), x = p.getX(i) / .095; const k = 1 - (y > 0 && it.open ? .1 : .7) * y * y * y * y; p.setZ(i, p.getZ(i) * k * (1 - .25 * x * x) * 1.25); } o.geometry.computeVertexNormals();
      if (it.open) { const n = (it.u ?? 3) / 3; const e = add(new THREE.CylinderGeometry(.088, .088, .006, 18), mat('#4a301c'), 0, H - .004, 0); e.scale.z = .56; for (let i = 0; i < 9; i++) { const a = i * 2.4, q = add(new THREE.IcosahedronGeometry(.011, 0), mat(i % 2 ? '#3a2716' : '#5d3f26', { flatShading: true }), Math.cos(a) * .06 * Math.sqrt(i / 9), H + .002 + n * .006, Math.sin(a) * .034 * Math.sqrt(i / 9)); void q; } for (const q of [-1, 1]) { const w = B(.185, .03, .003, '#5f7d3e', 0, H + .008, q * .052); w.rotation.x = q * .7; } }
      else { for (let i = cut; i < 3; i++) B(.0615, .034, .016, '#5f7d3e', -.0625 + i * .0625, H + .014, 0); for (let i = 0; i < 9; i++) if (i >= cut * 3) B(.012, .004, .0175, '#ffffff', -.084 + i * .021, H + .002, 0); } } break;
    case 'can': { const b = own('can'); b.rotation.y = Math.PI / 2; g.add(b); // the spout looks forward
      const wm = mat('#4fb4ff', { emissive: '#1f6fb8', emissiveIntensity: .5 }), top = add(new THREE.CylinderGeometry(.062, .06, .004, 22), wm), fr = '#e9f4ea', fill = []; for (const q of [-1, 1]) { const w = new THREE.Group(); w.position.set(q * .0835, .035, .012); w.rotation.z = q * .07; g.add(w); const bx = (a, h, d, c, y, x = 0) => { const o = new THREE.Mesh(cbox(a, h, d), typeof c === 'string' ? mat(c) : c); o.position.set(x, y, 0); w.add(o); return o; }; bx(.006, .104, .026, fr, .046); bx(.0075, .092, .016, '#12303f', .046); const f = bx(.009, 1, .0135, wm, 0); f.userData.keep = 1; fill.push(f); for (let i = 1; i < 4; i++) bx(.0098, .0014, .008, fr, .092 * i / 4); }
      top.userData.keep = 1; g.userData.update = () => { const v = clamp(it.w ?? 0, 0, 1); top.visible = v > .02; top.position.y = .03 + v * .118; for (const f of fill) { f.visible = v > .02; f.scale.y = Math.max(.001, v * .09); f.position.y = .001 + v * .045; } }; g.userData.update(); } break;
    case 'spray': g.add(own('spray')); break;
    case 'fert': g.add(own('fert')); break;
    case 'scissors': { const o = own('snips'); o.scale.setScalar(1); g.add(o); g.userData.snip = o; } break; // your secateurs
    case 'knife': { const st = mat('#98a3ad'), dk = mat('#23272b'); const sh = new THREE.Shape([[0, 0], [.03, 0], [.031, .1], [.022, .15], [0, .182]].map(q => new THREE.Vector2(q[0] - .014, q[1]))); const e = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: .0035, bevelEnabled: true, bevelSize: .0012, bevelThickness: .0012, bevelSegments: 1 }), st); e.rotation.x = -Math.PI / 2; e.position.set(0, -.002, -.02); g.add(e); B(.042, .012, .014, '#8e969c', 0, 0, -.014); const h = add(new THREE.CapsuleGeometry(.0135, .085, 5, 12), dk, 0, 0, .05); h.rotation.x = Math.PI / 2; h.scale.set(1.15, 1, .8); for (const z of [.025, .05, .075]) { const r = add(new THREE.CylinderGeometry(.0035, .0035, .025, 8), mat('#c9d0d6'), 0, 0, z); void r; } } break;
    case 'camera': { const bd = mat('#23272c'), lt = mat('#3b2f28'); B(.135, .085, .045, bd, 0, .045, 0); B(.137, .04, .047, lt, 0, .036, 0); B(.05, .02, .04, bd, 0, .096, 0); B(.03, .016, .012, '#e8eef2', -.045, .078, -.024); const r = (a, b, h, z, c) => { const o = add(new THREE.CylinderGeometry(a, b, h, 22), mat(c), .012, .044, z); o.rotation.x = Math.PI / 2; return o; }; r(.033, .035, .03, -.036, '#15181b'); r(.029, .029, .022, -.055, '#2b3036'); r(.022, .022, .004, -.0665, '#1c3a5e'); r(.007, .007, .005, -.068, '#9fd0ff'); r(.036, .036, .004, -.03, '#c9a23a'); const sb = add(new THREE.CylinderGeometry(.008, .008, .012, 12), mat('#d23a2a'), -.05, .094, .004); void sb; B(.1, .066, .003, '#0c0f12', 0, .044, .0235);
      const s = new THREE.Mesh(new THREE.PlaneGeometry(.094, .06), G.lensMat ||= new THREE.MeshBasicMaterial({ color: '#8fa6b6', toneMapped: false })); s.position.set(0, .044, .0258); g.add(s); g.userData.lens = 1; } break;
    case 'bags': for (let i = 0; i < 4; i++) { const o = B(.075, .003, .095, mat('#e4f1fb', { transparent: true, opacity: .6 }), i * .004, .004 + i * .006, i * .003); o.rotation.y = i * .06; const z = B(.075, .005, .006, '#3f9fd0', i * .004, .004 + i * .006, -.043 + i * .003); z.rotation.y = i * .06; } break;
    case 'jarE': { const gl = mat('#d8eef4', { transparent: true, opacity: .38 }); const pts = [[0, .002], [.045, .002], [.05, .01], [.05, .085], [.043, .097], [.043, .105]].map(p => new THREE.Vector2(p[0], p[1])); add(new THREE.LatheGeometry(pts, 22), gl); Cy(.047, .047, .024, '#161616', 0, .117, 0, 24); } break;
    case 'jar': { const o = prop('jar', .12, 0, 'y'); o.position.y = .06; g.add(o); add(new THREE.CylinderGeometry(.0515, .0515, .007, 24, 1, true), mat(sc, { side: THREE.DoubleSide }), 0, .093, 0); } break;
    case 'pack': { const w = '#fbfbf7'; for (let i = 0; i < Math.min(3, it.n || 1); i++) { const y = .012 + i * .024, a = i * .16; const o = B(.088, .022, .088, w, 0, y, 0); o.rotation.y = a; for (const q of [0, 1]) { const s = B(q ? .012 : .09, .0235, q ? .09 : .012, '#d9dcd8', 0, y, 0); s.rotation.y = a; } const d = B(.02, .002, .02, sc, .026, y + .0125, .026); d.rotation.y = a; } } break; // a white square
    case 'buds': { const b1 = bud(sc, .026, 1), b2 = bud(sc, .022, 3), b3 = bud(sc, .02, 5); b1.position.set(-.016, .03, 0); b2.position.set(.03, .024, .012); b3.position.set(.006, .02, .04); b2.rotation.z = -.5; b3.rotation.x = 1; g.add(b1, b2, b3); } break;
    case 'baggie': { const b = bud(sc, .019, 2), b2 = bud(sc, .015, 4); b.position.set(-.008, .028, 0); b2.position.set(.016, .02, .003); g.add(b, b2); const o = add(new THREE.BoxGeometry(.075, .095, .03, 4, 5, 2), mat('#e6f3fd', { transparent: true, opacity: .42 }), 0, .0475, 0); const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const y = (p.getY(i) + .0475) / .095; p.setZ(i, p.getZ(i) * (1 - y * .92)); } o.geometry.computeVertexNormals(); B(.077, .008, .007, '#2fa05a', 0, .088, 0); } break;
    case 'cig': case 'mycig': { g.add(prop('cig', .115, Math.PI / 2)); if (it.perm) g.add(ring(.0062, .022)); g.userData.tip = -.058; } break;
    case 'joint': case 'myjoint': { g.add(prop('joint', .125, -Math.PI / 2)); if (it.perm) g.add(ring(.0066, .032)); g.userData.tip = -.06; } break;
    case 'papers': { const face = label('papers', 160, 100, (x, w, h) => { x.fillStyle = '#c8402f'; x.fillRect(0, 0, w, h); x.fillStyle = '#f7e6b8'; x.fillRect(0, 62, w, 8); font(x, 30); x.fillText('ROLLS', w / 2, 36); }); const c = mat('#a83224'); add(new THREE.BoxGeometry(.078, .012, .046), [c, c, face, c, c, c], 0, .006, 0); const p = B(.07, .001, .03, '#fdf6e4', .004, .013, -.024); p.rotation.x = .25; } break;
    case 'hammer': { const h = add(new THREE.CylinderGeometry(.012, .016, .25, 12), mat('#9a6b3c'), 0, 0, .045); h.rotation.x = Math.PI / 2; const st = mat('#aab2ba'), d = mat('#7d868f'); B(.03, .034, .034, d, 0, 0, -.09); const a = add(new THREE.CylinderGeometry(.021, .021, .045, 16), st, .036, 0, -.09); a.rotation.z = Math.PI / 2; const w = add(new THREE.CylinderGeometry(.004, .017, .055, 4), st, -.04, 0, -.09); w.rotation.z = Math.PI / 2; } break;
    case 'lighter': { const o = prop('lighter', .09, 0, 'y'); o.position.y = .045; g.add(o); if (it.perm) { const r = add(cbox(.0275, .006, .0185), mat('#e8b93a', { emissive: '#7a5a10' }), 0, .02, 0); } g.userData.flame = .094; } break;
    case 'locker': { const m = mat('#7d8a96'); B(.1, .19, .062, m, 0, .095, 0); B(.09, .18, .006, '#93a0ab', 0, .095, .034); for (let i = 0; i < 4; i++) B(.05, .004, .004, '#4a545c', 0, .165 - i * .009, .038); B(.006, .024, .008, '#22282e', .032, .1, .04); } break;
    case 'head': g.add(G.headLying(it)); break;
    case 'heart': g.add(prop('heart', .12, 0, 'y')); break;
    case 'pizza': { B(.36, .045, .36, '#efe2c8', 0, .022, 0); B(.365, .006, .365, '#dcc9a4', 0, .046, 0); const c = Cy(.11, .11, .003, '#d8362a', 0, .051, 0, 24); void c; Cy(.085, .085, .004, '#ffd25a', 0, .052, 0, 24); for (let i = 0; i < 5; i++) Cy(.016, .016, .005, '#c0271f', Math.cos(i * 1.26) * .05, .0525, Math.sin(i * 1.26) * .05, 10); B(.12, .012, .004, '#b89a68', 0, .03, .181); } break;
    case 'news': { const pg = label('news', 256, 128, (x, w, h) => { x.fillStyle = '#efeade'; x.fillRect(0, 0, w, h); x.fillStyle = '#2b2b2b'; font(x, 30); x.fillText('КОНГ ТАЙМС', w / 2, 22); for (let i = 0; i < 9; i++) { x.fillStyle = '#8a877e'; x.fillRect(12, 44 + i * 9, 110 - (i % 3) * 12, 3); x.fillRect(136, 44 + i * 9, 108 - (i % 4) * 9, 3); } x.fillStyle = '#6a8a5a'; x.fillRect(140, 46, 60, 40); }), r = add(new THREE.CylinderGeometry(.026, .026, .2, 18), [pg, mat('#d9d3c2'), mat('#d9d3c2')], 0, .026, 0); r.rotation.z = Math.PI / 2; for (const q of [0, 1]) { const e = add(new THREE.TorusGeometry(.0135, .003, 5, 14), mat('#a8a294'), q ? .1005 : -.1005, .026, 0); e.rotation.y = Math.PI / 2; } const b = add(new THREE.TorusGeometry(.0272, .0024, 6, 20), mat('#c8322a'), 0, .026, 0); b.rotation.y = Math.PI / 2; } break;
    case 'slice': { const s = new THREE.Shape([[0, -.1], [.062, .06], [-.062, .06]].map(p => new THREE.Vector2(...p))), e = new THREE.ExtrudeGeometry(s, { depth: .012, bevelEnabled: true, bevelSize: .004, bevelThickness: .004, bevelSegments: 2 }); e.rotateX(-Math.PI / 2); const o = new THREE.Mesh(e, mat('#ffcf5a')); o.position.y = .012; g.add(o); const c = Cy(.014, .014, .135, '#c9843f', 0, .02, -.066, 12); c.rotation.z = Math.PI / 2; for (const [x, z] of [[-.02, -.03], [.024, -.02], [0, .03]]) Cy(.015, .015, .006, '#c0271f', x, .031, z, 12); } break;
    case 'soda': { const c = { cola: '#8c1f1a', lime: '#3fae3a', orange: '#ff8a1a' }[it.m] || '#8c1f1a'; Cy(.031, .031, .1, c, 0, .058, 0, 22); Cy(.0265, .031, .008, '#d9dfe3', 0, .112, 0, 22); Cy(.031, .0265, .008, '#d9dfe3', 0, .004, 0, 22); Cy(.0315, .0315, .02, '#f6f3ea', 0, .062, 0, 22); B(.012, .002, .02, '#aab2b8', 0, .118, .004); Cy(.0318, .0318, .006, '#ffd35a', 0, .04, 0, 22); } break;
    case 'chips': { const o = B(.1, .14, .04, '#ffb02e', 0, .07, 0); void o; B(.102, .03, .0405, '#d8362a', 0, .1, 0); B(.104, .008, .02, '#e8c04a', 0, .143, 0); B(.104, .008, .02, '#e8c04a', 0, -.002, 0); Cy(.026, .026, .042, '#fff3cf', 0, .055, 0, 18).rotation.x = Math.PI / 2; } break;
    case 'banana': { for (let i = 0; i < 8; i++) { const a = i * .24 - .85; const q = Cy(.0165 - Math.abs(i - 3.5) * .0012, .0165 - Math.abs(i - 3.5) * .0012, .036, '#ffd83a', Math.cos(a) * .1 - .08, .075 + Math.sin(a) * .1, 0, 8); q.rotation.z = a; } Cy(.006, .008, .03, '#5a3d1a', -.018, .165, 0, 7).rotation.z = .9; } break;
    case 'gpistol': case 'grevolver': case 'gsmg': case 'gshotgun': case 'grifle': g.add(g.userData.arm = armMesh(it.t)); break;
    case 'ammo': case 'shells': case 'vest': g.add(boxMesh(it.t)); break;
    case 'chili': case 'honey': case 'choco': case 'ice': case 'glit': case 'salute': case 'smokeb': g.add(stuffMesh(it.t)); break;
    case 'mixer': g.add(stuffMesh('mixer'), mixerTop()); break;
    case 'energy': { const face = label('energy', 256, 160, (x, w, h) => { const q = x.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#0d3b45'); q.addColorStop(1, '#15c7b4'); x.fillStyle = q; x.fillRect(0, 0, w, h); x.fillStyle = '#ffe14a'; for (const c of [64, 192]) { x.beginPath(); x.moveTo(c + 12, 14); x.lineTo(c - 22, 86); x.lineTo(c, 86); x.lineTo(c - 12, 146); x.lineTo(c + 26, 66); x.lineTo(c + 4, 66); x.closePath(); x.fill(); } }); const st = mat('#c9d0d6'); add(new THREE.CylinderGeometry(.031, .031, .105, 22), [face, st, st], 0, .06, 0); Cy(.026, .031, .008, st, 0, .116, 0); Cy(.031, .026, .008, st, 0, .004, 0); } break;
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
// ready-to-show copy of an item, centred and scaled so that its largest side is `size`
const tpl = {}, litC = new Map();
function lit(m) { if (m.isMeshBasicMaterial || m.transparent && m.opacity < .6) return m; let q = litC.get(m); if (!q) { q = m.clone(); q.emissive = new THREE.Color(m.map ? '#ffffff' : m.color); q.emissiveMap = m.map || null; q.emissiveIntensity = .4; if (m.vertexColors && !m.map) q.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n totalEmissiveRadiance *= vColor;\n#endif'); }; litC.set(m, q); } return q; } // things in windows and pockets stay visible at night
export function itemIcon(it, size) {
  const k = itKey(it); if (it.t === 'head') return G.headIcon(it, size);
  if (!tpl[k]) { const m = itemMesh(it); const b = new THREE.Box3().setFromObject(m); const s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()); m.position.sub(c); const w = new THREE.Group(); w.add(m); w.userData.max = Math.max(s.x, s.y, s.z); w.userData.gun = !!m.userData.arm; w.userData.long = s.z > s.x * 2 && s.z > s.y * 2; m.traverse(o => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(lit) : lit(o.material); }); fuse(m, 1); tpl[k] = w; }
  const t = tpl[k]; const o = new THREE.Group(); const c = t.clone(true); c.scale.setScalar(size / t.userData.max); if (t.userData.gun) { c.rotation.set(.12, 1.25, .1, 'ZXY'); c.scale.multiplyScalar(1.12); } else if (t.userData.long) c.rotation.set(.5, .9, 0); o.add(c); return o;
}

// ---------------- world objects ----------------
const vis = { plants: {}, items: {}, lockers: {} };
let scene;
export function initItems(sc) { scene = sc; }
export function setObj(kind, id, data, broadcast = true) {
  if (!G.world[kind]) G.world[kind] = {};
  if (data == null) delete G.world[kind][id]; else G.world[kind][id] = data;
  syncOne(kind, id);
  if (broadcast) G.net?.sendObj(kind, id, data);
}
export function syncAll() { for (const k of ['plants', 'items', 'lockers']) { for (const id in vis[k]) if (!G.world[k][id]) syncOne(k, id); for (const id in G.world[k]) syncOne(k, id); } }
function syncOne(kind, id) {
  if (!vis[kind]) return;
  const d = G.world[kind][id]; let v = vis[kind][id];
  if (!d) { if (v) { scene.remove(v.g); if (v.col) removeCollider(v.col); delete vis[kind][id]; } return; }
  if (!v) { v = vis[kind][id] = { g: new THREE.Group() }; scene.add(v.g); if (kind === 'lockers') buildLocker(v); if (kind === 'items') { const m = d.it.t === 'can' ? itemMesh(d.it) : fuse(itemMesh(d.it)); m.scale.setScalar(1.35); v.g.add(m); v.m = m; v.still = 1; m.rotation.y = d.ry || 0; } if (kind === 'plants') buildPot(v); }
  if (kind === 'items' && d.it.t === 'can' && v.src !== d.it) { v.src = d.it; const q = itemMesh(d.it); q.scale.setScalar(1.35); q.rotation.copy(v.m.rotation); v.g.remove(v.m); v.g.add(q); v.m = q; }
  v.g.position.set(d.x, d.y, d.z); if (d.ry != null && kind !== 'items') v.g.rotation.y = d.ry;
  if (kind === 'plants') updatePlant(v, d);
  if (kind === 'plants' && !v.col) v.col = addCollider(d.x - .15, d.x + .15, d.z - .15, d.z + .15, d.y, d.y + .4);
  if (kind === 'lockers' && !v.col) v.col = addCollider(d.x - .45, d.x + .45, d.z - .45, d.z + .45, d.y, d.y + 1.9);
}
function buildLocker(v) {
  const g = v.g; const m = mat('#7d8a96'), m2 = mat('#939fab'), dk = mat('#56616b');
  const add = (w, h, d, x, y, z, mm = m, p = g) => { const o = new THREE.Mesh(cbox(w, h, d), mm); o.position.set(x, y, z); p.add(o); return o; };
  add(.9, 1.9, .04, 0, .95, -.255, dk); add(.04, 1.9, .55, -.43, .95, 0); add(.04, 1.9, .55, .43, .95, 0); add(.9, .05, .55, 0, .06, 0); add(.9, .05, .55, 0, 1.875, 0); for (const y of [.5, .95, 1.4]) add(.84, .03, .5, 0, y, 0, m2);
  const hinge = new THREE.Group(); hinge.position.set(-.44, 0, .285); g.add(hinge); add(.88, 1.86, .035, .44, .95, 0, m2, hinge); for (let i = 0; i < 5; i++) add(.5, .022, .014, .44, 1.68 - i * .055, .02, dk, hinge); add(.045, .17, .05, .78, 1, .035, mat('#22282e'), hinge); add(.3, .1, .012, .44, 1.32, .022, mat('#f0ead6'), hinge);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); v.hinge = hinge; v.shelf = new THREE.Group(); g.add(v.shelf);
}
// the things inside really stand on the shelves
export function lockerContents(id) { const v = vis.lockers[id], d = G.world.lockers[id]; if (!v || !d) return; v.shelf.clear(); d.slots.forEach((it, i) => { if (!it) return; const o = itemIcon(it, .17); o.position.set(-.3 + (i % 4) * .2, [1.52, 1.07, .62][Math.floor(i / 4)], .05); v.shelf.add(o); }); }
export function setLockerOpen(id, open) { const v = vis.lockers[id]; if (v) { if (!open && v.keep) return; if (open && !v.want) G.sound?.('creak'); v.want = open ? 1 : 0; if (open) lockerContents(id); } }
export function toggleLocker(id) { const v = vis.lockers[id]; if (!v) return; v.keep = v.want ? 0 : 1; setLockerOpen(id, v.keep); }
G.lockerVis = id => vis.lockers[id];
// ---------------- the pot: your Meshy model split into pot, soil and plant ----------------
export const BUDS = 6, plantVis = id => vis.plants[id]; const PK = .44, PY = .9514;
let tips = null; const mats = {};
function plantMat(dry) { return mats[dry] ||= (() => { let src; G.models.gplant.scene.traverse(o => { if (o.isMesh) src = o; }); const m = src.material.clone(); m.side = THREE.DoubleSide; m.color.set(dry ? '#c2a565' : '#ffffff'); return m; })(); }

function budTips() { return tips ||= TIPS.map(t => [t[0], t[1] - .02, t[2]]); const p = geoOf('gplant').geometry.attributes.position, L = []; for (let i = 0; i < p.count; i++) if (p.getY(i) > .12) L.push([p.getX(i), p.getY(i), p.getZ(i)]); L.sort((a, b) => b[1] - a[1]); tips = []; for (const q of L) { if (tips.length >= BUDS) break; if (tips.every(t => Math.hypot(t[0] - q[0], t[1] - q[1], t[2] - q[2]) > .4)) tips.push(q); } tips = tips.map(t => [t[0] * .86, t[1] - .08, t[2] * .8]); return tips; }
function buildPot(v) {
  const g = v.g, r = v.pot = new THREE.Group(); r.scale.setScalar(PK); r.position.y = PY * PK; g.add(r); const ps = geoOf('gpot'), pm = mats.pot ||= (() => { const m = ps.material.clone(); m.side = THREE.DoubleSide; m.color.set('#ffffff'); return m; })(); r.add(new THREE.Mesh(ps.geometry, pm));
  const c = new THREE.Mesh(new THREE.CylinderGeometry(.425, .335, .7, 20, 1, true), mat('#17181c', { side: THREE.BackSide })); c.position.y = -.51; r.add(c); const f = new THREE.Mesh(new THREE.CircleGeometry(.336, 20), mat('#1d1e22')); f.rotation.x = -Math.PI / 2; f.position.y = -.85; r.add(f);
  const sg = new THREE.CircleGeometry(.448, 26, 0, 6.2832), sp = sg.attributes.position; for (let i = 1; i < sp.count; i++) sp.setZ(i, Math.sin(i * 2.1) * .012 - .02); sp.setZ(0, .035); sg.rotateX(-Math.PI / 2); sg.computeVertexNormals(); const st = label('soiltop', 256, 256, (x, w, h) => { x.fillStyle = '#4d331f'; x.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { x.fillStyle = ['#2f1d10', '#6b4a2e', '#3d2816', '#7d5a3a', '#241509'][i % 5]; x.beginPath(); x.arc(Math.random() * w, Math.random() * h, 1.5 + Math.random() * 5, 0, 7); x.fill(); } }).clone(); v.soil = new THREE.Mesh(sg, st); r.add(v.soil);
  { const s = v.seed = new THREE.Group(), e = new THREE.Mesh(new THREE.SphereGeometry(.05, 14, 10), mat('#a9793f')); e.scale.set(1, .72, .74); s.add(e); for (let i = -1; i < 2; i++) { const l = new THREE.Mesh(new THREE.TorusGeometry(.0405, .0035, 5, 18), mat('#5a3a1c')); l.scale.set(1.22 - Math.abs(i) * .12, .9, 1); l.rotation.y = i * .5; s.add(l); } s.position.y = -.15; s.rotation.set(.2, .6, .25); r.add(s); const h = v.hole = new THREE.Mesh(new THREE.TorusGeometry(.1, .038, 8, 22), v.soil.material); h.rotation.x = -Math.PI / 2; h.scale.z = .8; h.position.y = -.175; r.add(h); const m = v.mound = new THREE.Mesh(new THREE.SphereGeometry(.2, 20, 10, 0, 6.2832, 0, 1.5), v.soil.material); m.position.y = -.19; r.add(m); }
  const b = v.bush = new THREE.Group(); b.position.y = -.2; r.add(b); v.leaf = new THREE.Mesh(geoOf('gplant').geometry, plantMat(0)); v.leaf.position.y = .2; b.add(v.leaf); v.clusters = null;
}
const wet = new THREE.Color('#7a6a60'), dryC = new THREE.Color('#ffffff');
function updatePlant(v, d) {
  const lv = clamp(d.soil || 0, 0, 1); v.soil.visible = lv > .01; v.soil.position.y = lerp(-.78, -.2, Math.pow(lv, .8)); const q = lerp(.76, .95, Math.pow(lv, .8)); v.soil.scale.set(q, 1, q); v.soil.material.color.copy(dryC).lerp(wet, clamp((d.w || 0) / 45, 0, 1));
  { const open = d.s && d.bu < 1, bu = open ? d.bu : 1; v.seed.visible = !!open; v.hole.visible = !!open && bu < .7; v.mound.visible = !!d.s && d.bu !== undefined && d.g < .5 && bu > .02; v.mound.scale.set(.5 + bu * .5, (.12 + bu * .3) * (1 - clamp(d.g || 0, 0, .5) * 1.6), .5 + bu * .5); }
  const on = !!d.s && !(d.bu < 1); v.bush.visible = on; if (!on) { if (v.clusters) { v.clusters.forEach(c => v.bush.remove(c)); v.clusters = null; } return; }
  const e = Math.pow(clamp(d.g, 0, 1), .75); v.bush.scale.setScalar(lerp(.09, 1.55, e)); v.leaf.material = plantMat(d.w <= 0 && d.g < 1 && d.g > .02 ? 1 : 0);
  if (d.g > .55 && (!v.clusters || v.cs !== d.s)) { v.clusters?.forEach(c => v.bush.remove(c)); v.cs = d.s; v.clusters = budTips().map((t, i) => { const c = new THREE.Group(); const m = bud(STRAINS[d.s].color, .118, 0); m.rotation.y = i * 1.3; c.add(m); const m2 = bud(STRAINS[d.s].color, .08, .3); m2.position.set(.04, -.14, .02); c.add(m2); c.position.set(t[0], t[1] + .2, t[2]); v.bush.add(c); return c; }); }
  v.clusters?.forEach((c, i) => { c.visible = !((d.cut || 0) & (1 << i)); c.scale.setScalar(lerp(.25, 1, clamp((d.g - .55) / .45, 0, 1))); });
}
let lastT = 0;
export function animateWorld(t) { const dt = Math.min(.05, Math.max(0, t - lastT)); lastT = t;
  for (const id in vis.lockers) { const v = vis.lockers[id]; if (!v.hinge) continue; const a = v.oa || 0, w = v.want || 0; if (a !== w) { v.oa = Math.abs(w - a) < .004 ? w : a + (w - a) * Math.min(1, dt * 5); v.hinge.rotation.y = -2.5 * v.oa * v.oa * (3 - 2 * v.oa); v.shelf.visible = v.oa > .02; if (v.oa === 0) v.shelf.clear(); } if (v.want && v.keep && Math.hypot(v.g.position.x - G.player.pos.x, v.g.position.z - G.player.pos.z) > 5) { v.keep = 0; v.want = 0; } }
  for (const id in vis.plants) { const v = vis.plants[id]; if (v.bush && v.bush.visible) v.bush.rotation.z = Math.sin(t * 1.3 + v.g.position.x) * .015; }
  const P = G.player.pos; for (const id in vis.plants) { const g = vis.plants[id].g; g.visible = Math.hypot(g.position.x - P.x, g.position.z - P.z) < 34; } for (const id in vis.lockers) { const g = vis.lockers[id].g; g.visible = Math.hypot(g.position.x - P.x, g.position.z - P.z) < 34; }
  for (const id in vis.items) { const v = vis.items[id], d2 = Math.hypot(v.g.position.x - P.x, v.g.position.z - P.z); v.g.visible = d2 < 24; if (!v.g.visible) continue; v.m?.userData.update?.(0); if (!v.still) v.m.rotation.y = t * .8; else if (v.ring) { const k = 1 + Math.sin(t * 3) * .12; v.ring.scale.set(k, 1, k); } }
}

// drop item in front of the player with a small physics arc
const falling = [];
export function dropItem(it, from, v) { // v: thrown with this velocity
  const p = G.player; const dir = new THREE.Vector3(); G.camera.getWorldDirection(dir);
  const pos = from ? from.clone() : new THREE.Vector3(p.pos.x + dir.x * .6, p.pos.y + 1.2, p.pos.z + dir.z * .6);
  const id = uid(); const d = { x: pos.x, y: pos.y, z: pos.z, it: cloneIt(it) };
  d.ry = Math.random() * 6; falling.push(v ? { id, vy: v.y, vx: v.x, vz: v.z, w: 4 + Math.random() * 5 } : { id, vy: 1.5, vx: dir.x * 2.2, vz: dir.z * 2.2, w: 6 });
  setObj('items', id, d, false);
  return id;
}
export function stepFalling(dt, groundAt) {
  for (let i = falling.length - 1; i >= 0; i--) {
    const f = falling[i]; const d = G.world.items[f.id]; if (!d) { falling.splice(i, 1); continue; }
    f.vy -= 9.8 * dt; { const P0 = { x: d.x + f.vx * dt, y: d.y - .1, z: d.z + f.vz * dt }, ax = P0.x, az = P0.z; G.resolve?.(P0, .08, .15); if (P0.x !== ax) f.vx *= -.3; if (P0.z !== az) f.vz *= -.3; d.x = P0.x; d.z = P0.z; } d.y += f.vy * dt; f.vx *= .98; f.vz *= .98;
    const gy = groundAt(d.x, d.z, d.y) + .016;
    { const q = vis.items[f.id]; if (q?.m) { q.m.rotation.x += f.w * dt; q.m.rotation.z += f.w * .6 * dt; } }
    if (d.y <= gy && f.vy < -1.6 && !f.b) { f.b = 1; d.y = gy; f.vy *= -.32; f.vx *= .5; f.vz *= .5; f.w *= -.6; G.sound?.('tap'); syncOne('items', f.id); continue; }
    if (d.y <= gy) { d.y = gy; falling.splice(i, 1); { const q = vis.items[f.id]; if (q?.m) q.m.rotation.set(0, d.ry || 0, 0); } setObj('items', f.id, d, true); if (d.it.t === 'pack') G.packLanded?.(f.id); if (d.it.t === 'pot') G.potLanded?.(f.id); if (d.it.t === 'mixer') G.mixerLanded?.(f.id); if (d.it.t === 'news') G.newsLanded?.(f.id); if (d.it.t === 'heart' || d.it.t === 'head') { G.bloodDecal?.(d.x, d.z, .35 + Math.random() * .2); G.sound?.('squelch'); } } else syncOne('items', f.id);
  }
}

// always with you: infinite lighter, infinite cigarette, infinite joint (pocket slots 3-5)
const PERMS = [[-1, { t: 'camera', n: 1, perm: 1 }], [2, { t: 'lighter', n: 1, perm: 1 }], [3, { t: 'mycig', n: 1, perm: 1 }], [4, { t: 'myjoint', s: 'og', n: 1, q: 1, perm: 1 }]];
export function ensureMyJoint() { // they can lie in any slot, they just never get lost
  const has = {}; for (const l of LISTS) l.forEach((it, i) => { if (it?.perm) { if (has[it.t]) l[i] = null; has[it.t] = 1; } });
  for (const [i, it] of PERMS) { if (has[it.t]) continue; if (i < 0) { const j = INV.bag.findIndex(x => !x); if (j >= 0) INV.bag[j] = { ...it }; continue; } const occ = INV.pocket[i]; INV.pocket[i] = { ...it }; if (occ) addItem(occ, 'bag'); }
  G.onInv?.();
}

G.toBag = it => addItem(it, 'bag') || true; G.worldItem = id => vis.items[id]; G.heldKey = itKey;
// push a thing that lies around: every item is solid for your hands
export function nudge(id, x, z, dt) { const d = G.world.items[id], v = vis.items[id]; if (!d || !v || falling.some(f => f.id === id)) return; d.x += x; d.z += z; const g = G.itemFloor(d.x, d.z, d.y + .05); if (g < d.y - .06) { falling.push({ id, vy: 0, vx: x / Math.max(dt, .004) * .4, vz: z / Math.max(dt, .004) * .4, w: 3 }); } syncOne('items', id); v.netT = (v.netT || 0) - dt; if (v.netT <= 0) { v.netT = .15; G.net?.sendObj('items', id, d); } }
export const isFalling = id => falling.some(f => f.id === id);
