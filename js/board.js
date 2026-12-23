// Solid 3D windows: backpack, locker, drop box, shop counter, keypad, rolling tray.
// ui.js describes a board (columns of trays with cells and buttons), this file builds it from real geometry,
// puts real item models into the cells and turns laser / hand input into clicks.
import { cbox } from './models.js';
import { G, THREE, mat, tr, clamp } from './core.js';
import { itemIcon } from './items.js';

let scene, cam, root = null, body = null, spec = null, rects = [], items = [], hover = null, size = [1, 1], overlay = null, glow, holdOn = null;
const C = .108, GAP = .012, PAD = .03, TOP = .075, BTN = .062, Z = .05; // metres
const PX = 1500; // text pixels per metre
export const isOpen = () => !!spec;
export function initBoard(sc, c) { scene = sc; cam = c; glow = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#8be05a', transparent: true, opacity: .28, depthWrite: false })); }

// windows glow a little so that they stay readable at night
const bm = c => mat(c, { emissive: c, emissiveIntensity: .42 });
const bx = (g, w, h, d, m, x, y, z) => { const o = new THREE.Mesh(cbox(w, h, d), typeof m === 'string' ? bm(m) : m); o.position.set(x, y, z); g.add(o); return o; };
function rounded(w, h, r, d, m) { const s = new THREE.Shape(); const x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: .008, bevelThickness: .008, bevelSegments: 2, curveSegments: 6 }), typeof m === 'string' ? bm(m) : m); }
const LOOK = { bag: ['#5d6d45', '#46552f', '#36422a'], locker: ['#7d8a96', '#5d6872', '#454e57'], box: ['#6f777e', '#545b62', '#3d4349'], shop: ['#9a6b40', '#7a5230', '#5a3b22'], wood: ['#8d5e37', '#6d4729', '#4d321d'], pad: ['#2a333c', '#1f272e', '#161c22'] };

// ---------------- build ----------------
let shrink = 1; export function show(s) { // same key = refresh in place
  const fresh = !spec || spec.key !== s.key; spec = s; if (fresh || !root) { if (root) scene.remove(root); root = new THREE.Group(); scene.add(root); shrink = 1; }
  build(); if (fresh) place();
}
export function close() { if (!spec) return; spec = null; clearBody(); if (root) scene.remove(root); root = null; hover = null; }
export function place() { if (!root) return; const p = cam.getWorldPosition(new THREE.Vector3()), f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.getWorldQuaternion(new THREE.Quaternion())); f.y = 0; f.normalize();
  const h = size[1] * root.scale.y / shrink;
  const far = Math.max(.74, h * .8), wall = G.trace ? G.trace(p.clone().setY(p.y - .16), f, far + .5, 0) : null, d = wall?.hit ? Math.max(.36, Math.min(far, wall.t - .16)) : far; root.scale.multiplyScalar(d / far / shrink); shrink = d / far; // close to a shelf the window comes nearer and gets smaller, it never sinks into the wall
  root.position.copy(p).addScaledVector(f, d); root.position.y -= .16 * d / far; root.lookAt(p.x, root.position.y + .16, p.z); }
function clearBody() { if (!body) return; body.remove(glow); for (const e of items) body.remove(e.o); for (const r of rects) if (r.stage) body.remove(r.stage); // shared models stay
  body.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); overlay?.material.map.dispose(); overlay?.material.dispose(); root.remove(body); body = null; items = []; rects = []; }
const secSize = s => { const n = Math.ceil(s.cells.length / s.cols), lip = s.lip || .026, ch = (s.ch || C) + lip; return { w: s.cols * ((s.cw || C) + GAP) + GAP, h: n * (ch + GAP) + GAP + (s.title ? .034 : 0), ch, lip }; };
let mctx = null; function wrapSay(s, w) { mctx ||= document.createElement('canvas').getContext('2d'); mctx.font = '600 100px Rubik, sans-serif'; const out = []; let l = ''; for (const q of tr(s).split(' ')) { const n = l ? l + ' ' + q : q; if (mctx.measureText(n).width * .000255 > w && l) { out.push(l); l = q; } else l = n; } out.push(l); return out; }
function build() {
  clearBody(); body = new THREE.Group(); root.add(body); const L = LOOK[spec.look || 'pad'];
  const cols = spec.cols.map(c => c.map(s => ({ s, ...(s.stage ? { w: s.w, h: s.h + (s.title ? .034 : 0) } : secSize(s)) })));
  const cw = cols.map(c => Math.max(...c.map(q => q.w))); const chh = cols.map(c => c.reduce((a, q) => a + q.h + PAD * .6, -PAD * .6));
  const btnW = b => Math.max(.12, .035 + tr(b.label).length * .0125); const bw = (spec.buttons || []).reduce((a, b) => a + btnW(b) + GAP, 0);
  const talk = spec.say ? wrapSay(spec.say, .66) : [], sayH = talk.length ? talk.length * .036 + .03 : 0, stack = spec.stack ? spec.buttons.length : 0;
  const W = Math.max(cw.reduce((a, b) => a + b + PAD, PAD), stack ? 0 : bw + PAD * 2, talk.length ? .74 : .5), notes = spec.notes || [], bigH = (spec.big != null ? .085 : 0) + sayH;
  const H = TOP + bigH + Math.max(...chh, 0) + PAD * 1.4 + (stack ? stack * (BTN + GAP) + GAP : spec.buttons?.length ? BTN + GAP * 2 : 0) + notes.length * .027 + (notes.length ? .016 : 0); size = [W, H]; root.scale.setScalar(shrink * Math.min(1.45, Math.max(1, Math.min(.86 / W, .74 / H)))); // small windows are drawn bigger so that they read well
  // shell
  const plate = rounded(W, H, .03, .018, L[0]); plate.position.z = -.012; body.add(plate); decor(W, H, L);
  const cv = document.createElement('canvas'); cv.width = Math.min(2048, W * PX); cv.height = cv.width * H / W; const x = cv.getContext('2d'), k = cv.width / W; const X = u => (u + W / 2) * k, Y = v => (H / 2 - v) * k;
  const text = (s, u, v, px, col = '#fff', al = 'center', wt = 800, max) => { x.font = `${wt} ${px * k}px Rubik, sans-serif`; x.textAlign = al; x.textBaseline = 'middle'; x.fillStyle = col; x.fillText(tr(String(s)), X(u), Y(v), max ? max * k : undefined); };
  // title bar
  bx(body, W - .03, TOP - .014, .046, L[2], 0, H / 2 - TOP / 2 - .003, .026); text(spec.title, -W / 2 + .035, H / 2 - TOP / 2 + (spec.sub ? .008 : -.003), .028, '#ffffff', 'left', 900, W * .75); if (spec.sub) text(spec.sub, -W / 2 + .035, H / 2 - TOP / 2 - .019, .0155, '#c9d6c2', 'left', 600, W * .8);
  let y0 = H / 2 - TOP; if (sayH) { bx(body, W - .05, sayH - .008, .046, '#0e1613', 0, y0 - sayH / 2, .026); talk.forEach((l, i) => text(l, -W / 2 + .045, y0 - .033 - i * .036, .0255, '#f3f6ef', 'left', 600)); y0 -= sayH; } else if (bigH) { bx(body, W - .06, bigH - .012, .046, '#0c1410', 0, y0 - bigH / 2, .026); text(spec.big, 0, y0 - bigH / 2, .056, '#8be05a', 'center', 900, W * .9); y0 -= bigH; }
  let cx = -W / 2 + PAD + Math.max(0, (W - cw.reduce((a, b) => a + b + PAD, PAD)) / 2);
  cols.forEach((col, ci) => { let y = y0 - PAD * .5; for (const q of col) { const s = q.s, lx = cx + (cw[ci] - q.w) / 2; if (s.title) { text(s.title, lx + .008, y - .017, .018, '#dfe8d8', 'left', 700, q.w); y -= .034; }
      if (s.stage) { const st = new THREE.Group(); st.position.set(lx + s.w / 2, y - s.h / 2, .004); body.add(st); s.stage(st); rects.push({ x0: lx, x1: lx + s.w, y0: y - s.h, y1: y, c: s, stage: st }); y -= s.h + PAD * .6; continue; }
      const h = q.h - (s.title ? .034 : 0), n = Math.ceil(s.cells.length / s.cols), w1 = s.cw || C, h1 = q.ch; const SL = LOOK[s.look] || L;
      bx(body, q.w, h, .012, SL[2], lx + q.w / 2, y - h / 2, .0125);
      if (!s.keys) { for (let i = 0; i <= s.cols; i++) bx(body, GAP, h, .044, SL[1], lx + GAP / 2 + i * (w1 + GAP), y - h / 2, .028); for (let j = 0; j <= n; j++) bx(body, q.w, GAP, .044, SL[1], lx + q.w / 2, y - GAP / 2 - j * (h1 + GAP), .028); }
      s.cells.forEach((c, i) => { if (!c) return; const a = lx + GAP + (i % s.cols) * (w1 + GAP), b = y - GAP - Math.floor(i / s.cols) * (h1 + GAP); const r = { x0: a, x1: a + w1, y0: b - h1, y1: b, c }; rects.push(r); const mx = a + w1 / 2;
        if (s.keys) { const cap = rounded(w1 - .008, h1 - .008, .014, .028, c.cls === 'good' ? '#5fae34' : c.cls === 'bad' ? '#b5382c' : '#46535f'); cap.position.set(mx, b - h1 / 2, .008); body.add(cap); text(c.text, mx, b - h1 / 2, s.fs || .045, '#ffffff', 'center', 900, w1 * .85); return; }
        bx(body, w1, q.lip, .04, c.sel ? '#5fae34' : SL[0], mx, b - h1 + q.lip / 2, .026);
        if (c.it) { const o = itemIcon(c.it, (s.ch || C) * .8); o.userData.icon = 1; o.position.set(mx, b - (h1 - q.lip) / 2, .042); body.add(o); items.push({ o, r, i: items.length }); }
        if (c.mesh) { const o = c.mesh(); o.position.set(mx, b - (h1 - q.lip) / 2, .03); body.add(o); items.push({ o, r, i: items.length }); }
        if (c.label) text(c.label, mx, b - h1 + q.lip * (c.price ? .72 : .5), c.price ? .0145 : .0165, c.sel ? '#0d1a06' : '#ffffff', 'center', 800, w1 * .94); if (c.price) text(c.price, mx, b - h1 + q.lip * .27, .017, '#a8f07a', 'center', 900, w1 * .94); });
      y -= h + PAD * .6; } cx += cw[ci] + PAD; });
  let yb = y0 - PAD * .5 - Math.max(...chh, 0) - PAD * .3; notes.forEach((t, i) => text(t, -W / 2 + .035, yb - .013 - i * .027, .0165, '#dfe8d8', 'left', 600, W - .07)); yb -= notes.length * .027 + GAP + (notes.length ? .012 : 0);
  if (stack) spec.buttons.forEach((b, i) => { const w = W - PAD * 2, yy = yb - GAP / 2 - BTN / 2 - i * (BTN + GAP), col = b.cls === 'good' ? '#5fae34' : b.cls === 'bad' ? '#a8372c' : '#4a5864', cap = rounded(w, BTN - .012, .016, .03, col); cap.position.set(0, yy, .006); body.add(cap); text(b.label, 0, yy, .023, '#ffffff', 'center', 800, w * .95); rects.push({ x0: -w / 2, x1: w / 2, y0: yy - BTN / 2, y1: yy + BTN / 2, c: b, btn: 1 }); });
  let bx0 = -bw / 2 + GAP / 2; for (const b of stack ? [] : spec.buttons || []) { const w = btnW(b); const col = b.cls === 'good' ? '#5fae34' : b.cls === 'bad' ? '#a8372c' : '#4a5864'; const cap = rounded(w, BTN - .012, .016, .03, col); cap.position.set(bx0 + w / 2, yb - BTN / 2, .006); body.add(cap); text(b.label, bx0 + w / 2, yb - BTN / 2, .021, '#ffffff', 'center', 900, w * .92); rects.push({ x0: bx0, x1: bx0 + w, y0: yb - BTN, y1: yb, c: b, btn: 1 }); bx0 += w + GAP; }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; overlay = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false })); overlay.position.z = Z + .0015; overlay.renderOrder = 5; body.add(overlay);
  glow.visible = false; glow.userData.keep = 1; body.add(glow);
}
// what makes a backpack look like a backpack, a locker like a locker...
function decor(W, H, L) {
  const k = spec.look; const tor = (r, t, arc, m, px, py, pz, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(new THREE.TorusGeometry(r, t, 8, 20, arc), mat(m)); o.position.set(px, py, pz); o.rotation.set(rx, ry, rz); body.add(o); return o; };
  if (k === 'bag') { const back = rounded(W + .05, H + .05, .08, .12, L[1]); back.position.z = -.14; body.add(back); tor(.055, .011, Math.PI, '#2b3420', 0, H / 2 + .03, -.07); for (const s of [-1, 1]) { const st = tor(H * .36, .017, Math.PI, '#2b3420', s * (W / 2 - .01), 0, -.1, 0, 0, -s * Math.PI / 2); st.scale.set(1, .42, 2.2); bx(body, .05, .035, .02, '#b8923a', s * W * .3, H / 2 + .012, .02); } const flap = rounded(W + .02, .1, .03, .1, L[0]); flap.position.set(0, H / 2 + .075, -.17); flap.rotation.x = -.35; body.add(flap); }
  if (k === 'locker') { bx(body, .03, H + .06, .34, L[1], -W / 2 - .02, 0, -.13); bx(body, .03, H + .06, .34, L[1], W / 2 + .02, 0, -.13); bx(body, W + .07, .03, .34, L[1], 0, H / 2 + .02, -.13); bx(body, W + .07, .03, .34, L[1], 0, -H / 2 - .02, -.13); const d = new THREE.Group(); d.position.set(-W / 2 - .03, 0, .03); d.rotation.y = -1.9; body.add(d); bx(d, W * .55, H + .05, .02, L[0], W * .275, 0, 0); for (let i = 0; i < 4; i++) bx(d, W * .3, .008, .03, L[2], W * .275, H * .4 - i * .024, 0); bx(d, .02, .08, .05, '#22282e', W * .5, 0, .01); }
  if (k === 'box') { bx(body, W + .05, H + .05, .2, L[1], 0, 0, -.13); const lid = bx(body, W + .06, .24, .02, L[0], 0, H / 2 + .12, -.1); lid.rotation.x = -.5; for (const s of [-1, 1]) for (const v of [-1, 1]) { const b = new THREE.Mesh(new THREE.SphereGeometry(.009, 8, 6), mat('#c9d0d6')); b.position.set(s * (W / 2 - .014), v * (H / 2 - .014), .014); body.add(b); } }
  if (k === 'shop') { for (const s of [-1, 1]) bx(body, .035, H + .2, .035, L[2], s * (W / 2 + .03), .04, 0); const n = Math.round(W / .09); for (let i = 0; i < n; i++) { const o = bx(body, W / n * 1.08, .012, .2, i % 2 ? '#f4efe2' : '#c8402f', (i + .5) / n * W * 1.08 - W * .54, H / 2 + .095, .05); o.rotation.x = .45; } bx(body, W + .1, .025, .16, L[1], 0, -H / 2 - .015, .05); }
  if (k === 'wood') { bx(body, W + .05, .03, .14, L[1], 0, -H / 2 - .015, .03); bx(body, W + .05, .03, .06, L[1], 0, H / 2 + .015, 0); }
  if (k === 'pad') { const b = rounded(W + .03, H + .03, .04, .03, '#11161b'); b.position.z = -.045; body.add(b); }
}

// ---------------- input ----------------
const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion();
const at = (x, y) => rects.find(r => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1);
// ray from a controller; returns the world point on the board, or null
export function aim(ray) {
  hover = null; if (!spec || !root || !ray) return null; root.updateMatrixWorld(true); ray.getWorldPosition(_o); _d.set(0, 0, -1).applyQuaternion(ray.getWorldQuaternion(_q)).add(_o); root.worldToLocal(_o); root.worldToLocal(_d); _d.sub(_o);
  if (_d.z >= -1e-4 || _o.z < Z) return null; const t = (Z - _o.z) / _d.z, x = _o.x + _d.x * t, y = _o.y + _d.y * t; if (Math.abs(x) > size[0] / 2 + .04 || Math.abs(y) > size[1] / 2 + .06) return null;
  hover = at(x, y); return root.localToWorld(new THREE.Vector3(x, y, Z));
}
// a fist that is physically inside a cell counts as pointing at it
export function touch(p) { if (!spec || !root) return null; _o.copy(p); root.worldToLocal(_o); if (Math.abs(_o.z - .05) > .13) return null; const r = at(_o.x, _o.y); if (r) hover = r; return r; }
export function click(alt) { const c = hover?.c; if (!c) return false; const f = c.onClick; if (f) { G.sound?.('tap'); f(alt); } return true; }
export function hold(on, dt) { const c = hover?.c; if (holdOn && (!on || c !== holdOn)) { holdOn.onHold(0, false); holdOn = null; } if (on && c?.onHold) { holdOn = c; c.onHold(dt, true); } }
export function hovered() { return hover; }
export function stageOf() { return rects.find(r => r.stage); }
export function boardLocal(p, out) { return root ? root.worldToLocal(out.copy(p)) : null; }
export function facing(out) { return root ? out.copy(root.quaternion) : null; }

export function update(dt, t) {
  if (!spec || !root) return; const p = cam.getWorldPosition(_o); if (p.distanceTo(root.position) > 2.2) place(); // walked away: the board follows
  for (const e of items) { const hov = hover === e.r; e.o.rotation.y = hov ? e.o.rotation.y + dt * 2.6 : Math.sin(t * .9 + e.i * .7) * .35 + .25; const s = hov ? 1.18 : 1; e.o.scale.setScalar(e.o.scale.x + (s - e.o.scale.x) * Math.min(1, dt * 12)); e.o.position.z += ((hov ? .07 : .042) - e.o.position.z) * Math.min(1, dt * 12); }
  const r = hover && (hover.c.onClick || hover.c.onHold) ? hover : null; glow.visible = !!r && !r.stage; if (r) { glow.position.set((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, .03); glow.scale.set(r.x1 - r.x0 + .008, r.y1 - r.y0 + .008, .056); }
  spec.tick?.(dt, t);
}
export function debugRects() { return rects; }
export function toWorld(x, y) { return root.localToWorld(new THREE.Vector3(x, y, Z)); }
