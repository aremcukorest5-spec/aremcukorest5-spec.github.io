// Things that live around you in VR: wrist watch, belt with five 3D pockets, prompts, messages, screen effects.
import { cbox } from './models.js';
import { G, THREE, mat, money, hhmm, clamp, tr, fuse } from './core.js';
import { INV, cash, itemIcon, usesLeft, itKey } from './items.js';
import { isCurfew } from './npc.js';
import { getTarget, hands, bodyYawNow } from './player.js';
import * as Board from './board.js';
import { buildPhone, aimPhone, tickPhone } from './phone.js';

let scene, cam, watch, watchCtx, watchTex, prompt, promptCtx, promptTex, toastMesh, toastCtx, toastTex, fx, phone, toasts = [];
const V = new THREE.Vector3(), V2 = new THREE.Vector3(), Q = new THREE.Quaternion();
function canvasPlane(w, h, mw, order = 20) { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(new THREE.PlaneGeometry(mw, mw * h / w), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthTest: order < 10 })); m.renderOrder = order; return [m, c.getContext('2d'), t]; }

// ---------------- watch ----------------
function buildWatch() {
  watch = new THREE.Group(); const add = (g, m, x, y, z) => { const o = new THREE.Mesh(g, mat(m)); o.position.set(x, y, z); watch.add(o); return o; };
  add(cbox(.142, .092, .018), '#20262c', 0, 0, -.011); add(cbox(.15, .1, .008), '#c9a23a', 0, 0, -.013); add(new THREE.CylinderGeometry(.006, .006, .01, 10), '#c9a23a', .078, .015, -.011).rotation.z = Math.PI / 2; add(new THREE.CylinderGeometry(.006, .006, .01, 10), '#c9a23a', .078, -.015, -.011).rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) { const b = add(cbox(.06, .035, .012), '#2b2018', 0, s * .06, -.02); b.rotation.x = s * -.6; }
  let p; [p, watchCtx, watchTex] = canvasPlane(420, 260, .134, 0); p.material.transparent = false; watch.add(p); fuse(watch); scene.add(watch); watch.visible = false;
}
function drawWatch() {
  const x = watchCtx, W = 420, H = 260; x.fillStyle = '#0c1410'; x.fillRect(0, 0, W, H); const f = (px, w = 900) => { x.font = `${w} ${px}px Rubik, sans-serif`; };
  x.fillStyle = '#f3f6ef'; f(92); x.textAlign = 'left'; x.fillText(hhmm(G.world.clock), 20, 92); x.textAlign = 'right'; f(30, 700); x.fillStyle = '#a9b6a4'; x.fillText(tr('День ') + G.world.day, W - 20, 46);
  x.textAlign = 'left'; x.fillStyle = '#8be05a'; f(50); x.fillText(money(cash()), 20, 152, W - 40);
  const st = G.chasedBy ? ['#2b49ff', tr('Погоня!')] : G.frozen ? ['#3b5bd6', tr('Пора спать')] : isCurfew() ? ['#c0392b', tr('Комендантский час')] : null; if (st) { x.fillStyle = st[0]; x.fillRect(0, 172, W, 44); x.fillStyle = '#fff'; f(28, 800); x.textAlign = 'center'; x.fillText(st[1], W / 2, 204, W - 20); }
  x.fillStyle = '#3a1512'; x.fillRect(20, 230, W - 40, 14); x.fillStyle = '#e84b4b'; x.fillRect(20, 230, (W - 40) * clamp(G.player.hp / 100, 0, 1), 14); if (G.player.armor > 0) { x.fillStyle = '#5ec8ff'; x.fillRect(20, 246, (W - 40) * clamp(G.player.armor / 100, 0, 1), 7); } watchTex.needsUpdate = true;
}

// ---------------- belt: five open pouches around your waist. Grip at a pouch takes the thing out, grip (or letting go) at a pouch puts it back ----------------
let belt, slots = [], popT = 0; const CW = .098, BR = .33, STEP = .335;
function buildBelt() {
  belt = new THREE.Group(); const lt = mat('#6b4a2e'), dk = mat('#33241a'), br = mat('#c9a23a'), inn = mat('#22170f'), th = mat('#c9a679'); const add = (geo, m, p, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); p.add(o); return o; }, box = (w, h, d) => cbox(w, h, d);
  { // the strap itself, a band bent around you
    const N = 28, A = STEP * 3.1, pos = [], ix = [], r0 = BR + .034, r1 = BR + .042; for (let i = 0; i <= N; i++) { const a = -A + 2 * A * i / N, s = Math.sin(a), c = -Math.cos(a); for (const [r, y] of [[r0, .026], [r1, .026], [r1, -.026], [r0, -.026]]) pos.push(s * r, y - .012, c * r); if (i < N) for (let k = 0; k < 4; k++) { const q = i * 4 + k, w = i * 4 + (k + 1) % 4; ix.push(q, q + 4, w, w, q + 4, w + 4); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); add(g, mat('#33241a', { side: THREE.DoubleSide }), belt); }
  for (let i = 0; i < 5; i++) { const a = (i - 2) * STEP, g = new THREE.Group(); g.position.set(Math.sin(a) * BR, 0, -Math.cos(a) * BR); g.rotation.set(-.72, -a, 0, 'YXZ'); belt.add(g); const h = CW / 2;
    add(box(CW, CW, .008), inn, g, 0, 0, -.03); for (const [w, hh, x, y] of [[.009, CW + .009, -h, 0], [.009, CW + .009, h, 0], [CW + .009, .009, 0, -h], [CW + .009, .009, 0, h]]) { add(box(w, hh, .05), lt, g, x, y, -.008); add(box(w + .002, hh + .002, .005), dk, g, x, y, .018); }
    for (const x of [-1, 1]) for (const y of [-1, 1]) { const s = add(new THREE.SphereGeometry(.0045, 8, 6), br, g, x * h, y * h, .021); s.scale.z = .6; } for (let k = -3; k <= 3; k++) { add(box(.007, .0016, .001), th, g, k * .0125, -h, .0212); add(box(.007, .0016, .001), th, g, k * .0125, h, .0212); }
    add(box(CW - .004, .024, .006), dk, g, 0, -h + .014, .019); const glow = new THREE.Mesh(box(CW + .022, CW + .022, .006), new THREE.MeshBasicMaterial({ color: '#8be05a' })); glow.position.z = -.037; glow.visible = false; g.add(glow);
    const [txt, ctx, tex] = canvasPlane(128, 34, CW - .012, 6); txt.position.set(0, -h + .014, .0225); txt.material.depthWrite = false; g.add(txt); slots.push({ g, glow, ctx, tex, icon: null, key: null, label: null }); }
  fuse(belt); scene.add(belt); belt.visible = false;
}
function syncBelt() {
  G.beltDirty = 0; INV.pocket.forEach((it, i) => { const s = slots[i], k = itKey(it); if (k !== s.key) { if (s.icon) s.g.remove(s.icon); s.icon = null; s.key = k; if (it) { s.icon = itemIcon(it, .08); s.icon.position.set(0, .008, .006); s.g.add(s.icon); s.born = 0; } }
    const u = it && !it.perm ? usesLeft(it) : null, L = !it ? '' : it.perm ? '∞' : it.n > 1 ? (it.t === 'money' ? money(it.n) : '×' + it.n) : u != null ? String(u) : ''; if (L !== s.label) { s.label = L; const x = s.ctx; x.clearRect(0, 0, 128, 34); x.font = '800 28px Rubik, sans-serif'; x.textAlign = 'center'; x.fillStyle = '#ffe9b8'; x.fillText(L, 64, 27, 120); s.tex.needsUpdate = true; } });
}
export function popBelt() { popT = 2; } G.popBelt = popBelt;
// nearest pouch to a hand (palm or finger tips), -1 when it is not at the belt
G.beltSlot = (p, q) => { if (!belt?.visible) return -1; let b = -1, bd = .115; slots.forEach((s, i) => { s.g.getWorldPosition(V2); const d = Math.min(V2.distanceTo(p), q ? V2.distanceTo(q) : 9); if (d < bd) { bd = d; b = i; } }); return b; };
function placeBelt(dt, t) {
  cam.getWorldPosition(V); belt.visible = !Board.isOpen() && !G.phoneOpen && !G.player.ride && !G.player.inBed && !G.player.hideIn; if (!belt.visible) return; popT -= dt; const pop = popT > 0, e = G.eyeH || 1.15; const yaw = pop ? G.player.yaw : bodyYawNow(); belt.userData.y ??= yaw; const dy = Math.atan2(Math.sin(yaw - belt.userData.y), Math.cos(yaw - belt.userData.y)); belt.userData.y += dy * Math.min(1, dt * 12);
  const up = belt.userData.up = (belt.userData.up || 0) + ((pop ? 1 : 0) - (belt.userData.up || 0)) * Math.min(1, dt * 10), f = .02 + up * .2, h = -.4 * e + up * .22; belt.position.set(V.x - Math.sin(belt.userData.y) * f, Math.max(V.y + h, G.player.pos.y + .3), V.z - Math.cos(belt.userData.y) * f); belt.rotation.y = belt.userData.y; belt.updateMatrixWorld(true);
  const over = {}; for (const k of ['L', 'R']) { const q = hands()[k]; if (!q.mesh || !q.src) continue; const s = q.anchored ? -1 : G.beltSlot(q.pos, q.tip); if (s >= 0) { over[s] = 1; if (q.overSlot !== s) G.buzz?.(k, .18, 12); } q.overSlot = s; }
  slots.forEach((s, i) => { s.glow.visible = !!over[i]; if (s.icon) { s.icon.rotation.y = over[i] ? s.icon.rotation.y + dt * 2.2 : Math.sin(t + i) * .25 + .25; const z = over[i] ? 1.16 : 1; s.icon.scale.setScalar(s.icon.scale.x + (z - s.icon.scale.x) * Math.min(1, dt * 14)); } });
}

// ---------------- prompt + messages ----------------
let lastPrompt = '', lastToasts = '';
function drawPrompt(t) {
  if (!t?.label) { prompt.visible = false; lastPrompt = ''; return; } const label = tr(t.label), key = t.act ? 'A' : t.use ? (G.lang === 'en' ? 'Trigger' : 'Курок') : '', k = label + key, x = promptCtx;
  if (k !== lastPrompt) { lastPrompt = k; x.clearRect(0, 0, 1024, 128); x.font = '700 46px Rubik, sans-serif'; const kw = key ? x.measureText(key).width + 24 : 0, tw = Math.min(1010, x.measureText(label).width + (key ? kw + 22 : 0) + 50); x.fillStyle = '#101923ee'; x.beginPath(); x.roundRect((1024 - tw) / 2, 20, tw, 88, 22); x.fill(); let px = (1024 - tw) / 2 + 25;
    if (key) { x.fillStyle = '#8be05a'; x.beginPath(); x.roundRect(px, 34, kw, 60, 12); x.fill(); x.fillStyle = '#102010'; x.fillText(key, px + 12, 80); px += kw + 22; } x.fillStyle = '#fff'; x.fillText(label, px, 80, 1000 - px); promptTex.needsUpdate = true; }
  prompt.visible = true; cam.getWorldPosition(V); if (t.at) { prompt.position.copy(t.at); prompt.position.y += .42; const d = prompt.position.distanceTo(V); if (d > 1.6) prompt.position.lerp(V, 1 - 1.6 / d); } else prompt.position.copy(V).add(V2.set(0, -.3, -1).applyQuaternion(cam.getWorldQuaternion(Q)));
  prompt.lookAt(V); prompt.scale.setScalar(clamp(prompt.position.distanceTo(V) * .6, .4, 1.1));
}
function wrap(x, s, w) { const out = []; let l = ''; for (const q of s.split(' ')) { const n = l ? l + ' ' + q : q; if (x.measureText(n).width > w && l) { out.push(l); l = q; } else l = n; } out.push(l); return out; }
function drawToasts() {
  const now = performance.now(), x = toastCtx; toasts = toasts.filter(t => t.until > now); toastMesh.visible = toasts.length > 0; if (!toasts.length) { lastToasts = ''; return; } const key = toasts.map(t => t.msg).join('|'); if (key === lastToasts) return; lastToasts = key;
  x.clearRect(0, 0, 1024, 480); x.font = '700 50px Rubik, sans-serif'; x.textAlign = 'center'; let y = 470; for (const t of toasts.slice(-3).reverse()) { const L = wrap(x, t.msg, 920), h = L.length * 60 + 28; if (y - h < 0) break; const w = Math.min(1020, Math.max(...L.map(s => x.measureText(s).width)) + 64); x.fillStyle = t.cls === 'bad' ? '#6a1a14ee' : t.cls === 'good' ? '#1d4a18ee' : '#101923ee'; x.beginPath(); x.roundRect((1024 - w) / 2, y - h, w, h, 24); x.fill(); x.fillStyle = '#fff'; L.forEach((s, i) => x.fillText(s, 512, y - h + 60 + i * 60, 980)); y -= h + 12; } toastTex.needsUpdate = true;
}

export function initVRUI(sc, c) {
  scene = sc; cam = c; Board.initBoard(sc, c); buildWatch(); buildBelt(); phone = buildPhone(c); scene.add(phone);
  [prompt, promptCtx, promptTex] = canvasPlane(1024, 128, .8); prompt.visible = false; scene.add(prompt); [toastMesh, toastCtx, toastTex] = canvasPlane(1024, 480, .72); toastMesh.position.set(0, .3, -.95); cam.add(toastMesh);
  fx = new THREE.Mesh(new THREE.SphereGeometry(.12, 16, 10), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0, side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false, toneMapped: false })); fx.renderOrder = 999; fx.visible = false; cam.add(fx);
  G.hudOff = f => { const L = [prompt, toastMesh, fx].map(o => [o, o.visible]); for (const [o] of L) o.visible = false; try { f(); } finally { for (const [o, v] of L) o.visible = v; } };
  G.onToast = (msg, cls) => { if (toasts.some(t => t.msg === msg)) return; toasts.push({ msg, cls, until: performance.now() + 4200 }); };
}
// laser of the right hand over windows and the phone
export function pointer(ray, down, stickY, dt) { const b = Board.aim(ray); if (b) return { point: b, board: true }; const p = aimPhone(ray, down, stickY, dt); return p ? { point: p, phone: true } : null; }

let watchT = 0;
export function updateVRUI(dt, t) {
  const L = hands().L; cam.getWorldPosition(V);
  watch.visible = !!L.mesh && !G.phoneOpen && !L.snapQ; if (watch.visible) { watch.position.copy(L.mesh.position); V2.copy(V).sub(watch.position).normalize(); watch.position.add(V2.set(0, .035, .17 * (G.eyeH || 1.15) / 1.15).applyQuaternion(L.ray.getWorldQuaternion(Q))); V2.copy(V).sub(watch.position).normalize(); watch.position.addScaledVector(V2, .06); watch.position.y += .02; watch.lookAt(V); }
  phone.visible = G.phoneOpen && !!L.mesh; if (phone.visible) { phone.position.copy(L.mesh.position); V2.copy(V).sub(phone.position).normalize(); phone.position.addScaledVector(V2, .03); phone.position.y += .235; const d = phone.position.distanceTo(V); if (d > .62) phone.position.lerp(V, 1 - .62 / d); phone.lookAt(V); }
  if (G.beltDirty !== 0) syncBelt(); placeBelt(dt, t); Board.update(dt, t); tickPhone(dt); watchT -= dt; if (watchT <= 0) { watchT = .3; drawWatch(); }
  drawPrompt(Board.isOpen() ? null : getTarget()); drawToasts();
  const f = G.fx; let col = null, op = 0; if (G.hurtT > 0) { G.hurtT -= dt; col = '#c00000'; op = .45 * G.hurtT / .3; } else if (G.fadeTo != null) { col = '#000'; op = G.fadeOp = (G.fadeOp || 0) + (G.fadeTo - (G.fadeOp || 0)) * Math.min(1, dt * 4); } else if (G.player.hideIn) { col = '#000'; op = .8; } else if (G.highAmt > .02) { op = 0; } else if (f.trippy > 0) { fx.material.color.setHSL((t * .2) % 1, 1, .5); op = .16; } else if (f.red > 0) { col = '#b00010'; op = .13 + Math.sin(t * 2) * .03; } else if (f.sleepy > 0) { col = '#000'; op = .3; }
  fx.visible = op > .005; if (col) fx.material.color.set(col); fx.material.opacity = op;
}
