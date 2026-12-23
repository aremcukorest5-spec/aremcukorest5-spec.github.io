// VR player: Gorilla-Tag style hand locomotion, gorilla hands on Quest controllers,
// grabbing, punching, smoking (bring the joint to your mouth), laser for interaction & UI.
import { ARMS } from './arms.js';
import { cbox } from './models.js';
import { G, THREE, mat, clamp, lerp, resolve, groundAt, toast, ITEMS, STRAINS, FXNAME, hourOf, nearColliders, tr, ceilAt, away, within } from './core.js';
import { INV, held, hi, itKey, itemMesh, itemIcon, addItem, removeN, wear, setObj, dropItem, find } from './items.js';
import { moveFingers, bloodyHand } from './hand.js';
import { HOMEKIT, ATMS, STASH, SHOPS, PROPS, DROPS, HIDES, BEDS, propAt, DOORS, setDoor, doorHandle, doorAngleFor } from './world.js';
import { rigged, poseBody, fistRotation } from './rig.js';
import * as Board from './board.js';
import { pointer, popBelt } from './vrui.js';
import { carried } from './ui.js';
import { placePack, spotAt, jobs, tickMarks, canStash, placeKind, tooClose } from './jobs.js';
import { homeTargets } from './home.js';
import { shopTargets, shopGrab } from './shops.js';
import { rideTargets } from './ride.js';
import { showroomTargets } from './dealer.js';
import { critterTargets } from './street.js';
import { dogTargets } from './dog.js';
import { tvTargets } from './tv.js';
import { pizzaTargets } from './pizza.js';
import { startHigh } from './high.js';
import { talkTargets, brad } from './story.js';
import { NPCS, hitNPC, dealFor, ST, friends } from './npc.js';
import { grabGore, holdPose, goreOn, zoneAt, hitZone, heartOf, W } from './gore.js';

const P = G.player = { pos: new THREE.Vector3(-39.6, 0, 9.4), yaw: Math.PI, hp: 100, st: 100, inBed: false, hideIn: null, lit: false, puffs: 0, inhale: 0, moving: 0 };
let cam, scene, renderer, rig;
const H = { L: mkHandState('L'), R: mkHandState('R') };
function mkHandState(s) { return { side: s, grip: null, ray: null, mesh: null, src: null, pos: new THREE.Vector3(), prev: new THREE.Vector3(), vel: new THREE.Vector3(), anchored: false, anchor: new THREE.Vector3(), n: new THREE.Vector3(), btn: [], axes: [0, 0], punchT: 0 }; }
const vel = new THREE.Vector3(); const velHist = []; const lastRig = new THREE.Vector3();
const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), head = new THREE.Vector3(), fwd = new THREE.Vector3();
const HV = { L: {}, R: {} }; export const heldObj = k => HV[k].mesh; G.heldObj = heldObj; G.held = held; let laser, laserDot, ghost = null, ghostKey = '';
G.rigRef = () => rig;
// Your eyes are always at gorilla height, sitting or standing: the floor is shifted to match (see calibrate).
const EYE = .92; let BODY = 0; // a small gorilla, and everybody is the same size
// Gorilla arms: away from your face the virtual hand is ARM times farther than the real one, the same for everybody
const ARM = 1.5, HAND_R = .07;

// ---------------- setup ----------------
export function initPlayer(c, sc, r) {
  cam = c; scene = sc; renderer = r;
  rig = new THREE.Group(); rig.position.copy(P.pos); rig.position.y -= BODY; rig.rotation.y = P.yaw; scene.add(rig); rig.add(cam);
  const awake = []; for (let i = 0; i < 2; i++) {
    const grip = renderer.xr.getControllerGrip(i), ray = renderer.xr.getController(i); rig.add(grip); rig.add(ray);
    grip.addEventListener('connected', e => connect(H[e.data.handedness === 'left' ? 'L' : 'R'], grip, ray, e.data));
    grip.addEventListener('disconnected', () => { for (const k of ['L', 'R']) if (H[k].grip === grip) H[k].src = null; }); if (G.pads?.[i].data) awake.push([grip, ray, G.pads[i].data]);
  }
  laser = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: '#8be05a', transparent: true, opacity: .7 }));
  laser.scale.z = 4; laser.visible = false;
  laserDot = new THREE.Mesh(new THREE.SphereGeometry(.012, 8, 6), new THREE.MeshBasicMaterial({ color: '#8be05a', depthTest: false })); laserDot.renderOrder = 1000; scene.add(laserDot); laserDot.visible = false;
  // your body: the gorilla model without its head (you look out of it), arms driven to your hands
  buildBody(); for (const [g, r, d] of awake) connect(H[d.handedness === 'left' ? 'L' : 'R'], g, r, d);
}
const HAND0 = 1.25; // your hands are gorilla hands: this many times a human one
function buildBody() {
  G.eyeH = EYE; if (body) { scene.remove(body.g); body.mesh.skeleton.dispose(); } body = rigged('gorilla', EYE / .86, HAND0); body.mesh.geometry = body.bare; scene.add(body.g); body.g.visible = false; G.myHands = body.hands;
  G.dressMe?.(); for (const m of body.mats) { m.emissive.set('#ffffff'); m.emissiveMap = m.map; m.emissiveIntensity = m.map ? .3 : 0; if (!m.map) m.defines.SELFLIT = ''; } // you always see your own arms, even at night
}
G.myBody = () => body; G.asSeen = f => { if (!body) return f(); G.selfHead?.(1, G.myLevel?.()); const v = body.g.visible; body.mesh.geometry = body.full; if (body.wornHat) body.wornHat.visible = true; body.g.visible = !P.hideIn; const l = [laser.visible, laserDot.visible]; laser.visible = laserDot.visible = false; f(); [laser.visible, laserDot.visible] = l; body.mesh.geometry = body.bare; if (body.wornHat) body.wornHat.visible = false; body.g.visible = v; G.selfHead?.(0); };
function connect(h, grip, ray, src) { h.grip = grip; h.ray = ray; h.src = src; if (!h.mesh) { h.mesh = new THREE.Group(); scene.add(h.mesh); h.tool = new THREE.Group(); h.mesh.add(h.tool); h.rot = new THREE.Quaternion(); h.tip = new THREE.Vector3(); } if (h.side === 'R') ray.add(laser); }

// ---------------- height ----------------
let calT = 0, top = 0;
export function recalibrate() { calT = 0; top = 0; } G.recalibrate = recalibrate;
function setBody(b) { rig.position.y += BODY - b; BODY = b; }
function calibrate(dt) {
  if (!renderer.xr.isPresenting) return; const y = cam.position.y; calT += dt;
  if (calT < 2.5) { top = calT < .2 ? y : Math.max(top, y); setBody(top - EYE); } // first seconds: learn how high your head is
  else if (y > top + .1) { top += (y - top) * Math.min(1, dt * 2.5); setBody(top - EYE); } // you stood up
}

// ---------------- your body ----------------
let body = null, turning = false, bodyYaw = Math.PI; export const bodyYawNow = () => bodyYaw; const _p = new THREE.Vector3();
function updateBody(dt) {
  if (!body) return; const show = !P.inBed && !P.hideIn; body.g.visible = show; if (!show) return;
  const dy = Math.atan2(Math.sin(P.yaw - bodyYaw), Math.cos(P.yaw - bodyYaw)); if (Math.abs(dy) > .45 || P.moving) turning = true; else if (Math.abs(dy) < .04) turning = false; bodyYaw += dy * Math.min(1, dt * (turning ? 5 : .5)); // the head turns first, the chest follows
  const hd = h => h.mesh && h.src ? { pos: h.mesh.position, rot: h.rot } : null; poseBody(body, head, P.pos.y, bodyYaw, hd(H.L), hd(H.R), dt); fingers(dt); body.g.updateMatrixWorld(true);
  for (const k of ['L', 'R']) if (H[k].tip) body.hands[k].tips[1].getWorldPosition(H[k].tip);
}
// ---------------- fingers ----------------
// grip = middle, ring and little finger; trigger = index finger; A/B/X/Y and the stick = thumb. A held thing keeps the fingers around it.
export const POSES = { pinch: { t: .6, i: .5, m: .5, r: .72, p: .82 }, fist: { t: .55, i: .74, m: .78, r: .8, p: .82 }, cup: { t: .3, i: .42, m: .45, r: .48, p: .5 }, carry: { t: .05, i: .16, m: .16, r: .2, p: .24 }, hair: { t: .5, i: .6, m: .66, r: .7, p: .72 } };
const KIND = { chili: 'pinch', honey: 'cup', choco: 'pinch', ice: 'cup', glit: 'cup', salute: 'carry', smokeb: 'fist', mixer: 'carry', gpistol: 'fist', grevolver: 'fist', gsmg: 'fist', gshotgun: 'fist', grifle: 'fist', ammo: 'cup', shells: 'cup', vest: 'carry', news: 'fist', joint: 'pinch', myjoint: 'pinch', cig: 'pinch', mycig: 'pinch', papers: 'pinch', pizza: 'cup', slice: 'pinch', soda: 'fist', chips: 'cup', banana: 'fist', seed: 'pinch', bags: 'pinch', baggie: 'pinch', lighter: 'fist', hammer: 'fist', scissors: 'fist', knife: 'fist', spray: 'fist', camera: 'fist', energy: 'fist', can: 'fist', fert: 'fist', pot: 'carry', soil: 'carry', locker: 'carry', head: 'hair' };
const kindOf = it => KIND[it.t] || 'cup';
function fingers(dt) {
  for (const k of ['L', 'R']) { const h = H[k], b = body.hands[k]; if (!h.mesh) continue; const g = Math.max(h.val?.[1] || 0, h.btn?.[1] ? 1 : 0), tr = Math.max(h.val?.[0] || 0, h.btn?.[0] ? 1 : 0), th = [3, 4, 5].some(i => h.btn?.[i]) ? 1 : [3, 4, 5].some(i => h.tch?.[i]) ? .45 : 0;
    const it = held(k), base = holdPose(k) || (it ? POSES[kindOf(it)] : h.door ? POSES.fist : k === 'L' && G.phoneOpen ? POSES.cup : null), want = { t: th, i: tr, m: g, r: g, p: g }; if (base) for (const f in base) want[f] = it && kindOf(it) === 'pinch' ? base[f] + want[f] * .12 : Math.max(base[f], Math.min(want[f], base[f] + .15)); else if (h.anchored) want.flat = .7; moveFingers(b, want, dt); bloodyHand(b, h.bloody || 0); }
}
export function placeRig(x, y, z, yaw) { if (P.ride?.moped) G.leaveMoped?.(); rig.position.set(x, y - BODY, z); if (yaw != null) rig.rotation.y = yaw; vel.set(0, 0, 0); for (const k of ['L', 'R']) H[k].anchored = false; }

// ---------------- input ----------------
function readPads() {
  for (const k of ['L', 'R']) { const h = H[k]; const gp = h.src?.gamepad; const prev = h.btn; h.btn = gp ? gp.buttons.map(b => b.pressed) : []; h.val = gp ? gp.buttons.map(b => b.value) : []; h.down = h.btn.map((b, i) => b && !prev[i]); h.up = prev.map((b, i) => b && !h.btn[i]);
    h.tch = gp ? gp.buttons.map(b => b.touched) : []; const ax = gp?.axes || []; const px = h.axes; h.axes = [ax[2] || 0, ax[3] || 0]; h.flick = [Math.abs(h.axes[0]) > .7 && Math.abs(px[0]) <= .7 ? Math.sign(h.axes[0]) : 0, Math.abs(h.axes[1]) > .7 && Math.abs(px[1]) <= .7 ? Math.sign(h.axes[1]) : 0]; }
}
export function buzz(k, s = .4, ms = 30) { try { H[k].src?.gamepad?.hapticActuators?.[0]?.pulse(s, ms); } catch (e) { } }

// ---------------- surfaces for hand locomotion ----------------
export function supportAt(x, z, y) { let g = groundAt(x, z, y); nearColliders(x, x, z, z, c => { if (c.y1 <= y + .25 && c.y1 > g && within(c, x, z)) g = c.y1; }); return g; }
// The hand is a small ball. Where it gets into something it is put back onto the face it came through, and boxes that
// touch count as one body: nobody is pushed out through the seam between two of them. n: which way the surface looks.
const NB = [], PT = new THREE.Vector3(), EX = Array.from({ length: 6 }, () => ({ w: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0 })), EPS = .003;
const bottom = (c, gy) => c.y0 > gy + .16 ? c.y0 : -99, inBody = (c, x, y, z, m, gy) => y < c.y1 + m && y > (bottom(c, gy) < -9 ? gy - 9 : c.y0 - m) && within(c, x, z, m);
const rank = (deep, was) => was > -.004 ? deep / (deep + Math.max(0, was) + 1e-4) - 10 : deep; // was: how far outside of a face the hand was a moment ago; the face it crossed last is the right one
function wayOut(c, p, from, m, gy) { // every way out of one hitbox, the likeliest first
  const y0 = bottom(c, gy), o = c.o; let n = 0; const put = (w, x, y, z, nx, ny, nz) => { const e = EX[n++]; e.w = w; e.d = Math.abs(x - p.x) + Math.abs(y - p.y) + Math.abs(z - p.z); e.x = x; e.y = y; e.z = z; e.nx = nx; e.ny = ny; e.nz = nz; };
  if (o?.r) { const q = away(c, p.x, p.z), deep = m - q[0], nx = q[1], nz = q[2]; put(rank(deep, from ? away(c, from.x, from.z)[0] - m : -1), p.x + nx * deep, p.y, p.z + nz * deep, nx, 0, nz); }
  else { const hx = o ? o.hx : (c.x1 - c.x0) / 2, hz = o ? o.hz : (c.z1 - c.z0) / 2, cx = o ? o.x : c.x0 + hx, cz = o ? o.z : c.z0 + hz, co = o ? o.c : 1, si = o ? o.s : 0, lx = (p.x - cx) * co - (p.z - cz) * si, lz = (p.x - cx) * si + (p.z - cz) * co, fx = from ? (from.x - cx) * co - (from.z - cz) * si : 0, fz = from ? (from.x - cx) * si + (from.z - cz) * co : 0;
    for (const g of [-1, 1]) { const u = g * (hx + m); put(rank(hx + m - g * lx, from ? g * fx - hx - m : -1), cx + u * co + lz * si, p.y, cz - u * si + lz * co, g * co, 0, -g * si); const v = g * (hz + m); put(rank(hz + m - g * lz, from ? g * fz - hz - m : -1), cx + lx * co + v * si, p.y, cz - lx * si + v * co, g * si, 0, g * co); } }
  { const deep = c.y1 + m - p.y; put(rank(deep, from ? from.y - c.y1 - m : -1), p.x, c.y1 + m, p.z, 0, 1, 0); }
  if (y0 > -9) { const deep = p.y - (y0 - m); put(rank(deep, from ? y0 - m - from.y : -1), p.x, y0 - m, p.z, 0, -1, 0); }
  const L = EX.slice(0, n); L.sort((a, b) => a.w - b.w); return L; }
export function surfaceHit(p, out, from) {
  if (from && from.distanceToSquared(p) > 1.4) from = null; const gy = groundAt(p.x, p.z, p.y + .15), m = HAND_R; let found = false; PT.copy(p); out.n.set(0, 0, 0); if (PT.y < gy + m) { PT.y = gy + m; out.n.set(0, 1, 0); found = true; }
  NB.length = 0; nearColliders(p.x - .5, p.x + .5, p.z - .5, p.z + .5, c => { if (p.y < c.y1 + .4 && p.y > c.y0 - .5) NB.push(c); });
  for (let go = 0; go < 4; go++) { let c = null, dm = 0; for (const q of NB) if (inBody(q, PT.x, PT.y, PT.z, m - EPS, gy)) { const d = Math.min(m - away(q, PT.x, PT.z)[0], q.y1 + m - PT.y); if (d > dm) { dm = d; c = q; } } if (!c) break;
    const L = wayOut(c, PT, go ? null : from, m, gy); let e = null; for (const q of L) { if (q.y < gy + m - .01 || q.d > .62) continue; let bad = false; for (const b of NB) if (b !== c && inBody(b, q.x, q.y, q.z, m - EPS * 2, gy)) { bad = true; break; } if (!bad) { e = q; break; } } if (!e) for (const q of L) if (!e || q.d < e.d) e = q; PT.set(e.x, e.y, e.z); out.n.x += e.nx; out.n.y += e.ny; out.n.z += e.nz; found = true; }
  if (!found) return false; if (out.n.lengthSq() < .01) out.n.set(0, 1, 0); out.n.normalize(); out.p.copy(PT); return true;
}

// ---------------- update ----------------
const hit = { p: new THREE.Vector3(), n: new THREE.Vector3() };
let walkPh = 0;
export function updatePlayer(dt, t) {
  if (renderer.xr.isPresenting) { rig.updateMatrixWorld(true); renderer.xr.updateCamera(cam); } // this frame's head pose, not the last one
  readPads(); calibrate(dt);
  cam.getWorldPosition(head); cam.getWorldDirection(fwd); if (fwd.x * fwd.x + fwd.z * fwd.z > .02) P.yaw = Math.atan2(-fwd.x, -fwd.z);
  for (const k of ['L', 'R']) { const h = H[k]; h.prev.copy(h.pos); if (h.mesh && h.src) placeHand(h); h.vel.copy(h.pos).sub(h.prev).sub(rigMove).divideScalar(Math.max(dt, 1e-3)); }
  const r0 = _r0.copy(rig.position);
  const locked = P.inBed || P.hideIn || P.ride || G.iced > performance.now(); if (locked) vel.set(0, 0, 0); else if (G.adm?.fly) fly(dt); else locomotion(dt);
  if (P.inBed) rig.position.set(P.inBed.x, -.45 - BODY, P.inBed.z); if (P.hideIn) rig.position.set(P.hideIn.x, -.35 - BODY, P.hideIn.z);
  const seat = P.ride ? P.ride(rig, cam, EYE, BODY) : null; // sitting in a car or on a moped
  // snap turn (left stick)
  if (H.L.flick?.[0] && !P.ride) { const a = -H.L.flick[0] * Math.PI / 6; cam.getWorldPosition(head); tmp.copy(head).sub(rig.position); rig.position.add(tmp); rig.rotation.y += a; tmp.applyAxisAngle(tmp2.set(0, 1, 0), a); rig.position.sub(tmp); bodyYaw += a; for (const k of ['L', 'R']) H[k].anchored = false; }
  rigMove.copy(rig.position).sub(r0); rig.updateMatrixWorld(true); cam.getWorldPosition(head); P.pos.set(head.x, P.ride && seat != null ? seat : rig.position.y + BODY, head.z);
  for (const k of ['L', 'R']) { const h = H[k]; if (!h.mesh || !h.src) continue; placeHand(h); if (!h.anchored && !P.ride) G.handStop?.(h); h.mesh.position.copy(h.snap || (h.anchored ? h.anchor : h.pos)); h.ray.getWorldQuaternion(h.mesh.quaternion); fistRotation(k, h.snap && h.snapQ || h.mesh.quaternion, h.rot);
    const near = clamp((.34 - h.real.distanceTo(head)) / .16, 0, 1); h.mesh.position.y -= near * .11; } // at your mouth the hand stays out of the view
  P.moving = H.L.anchored || H.R.anchored ? rigMove.length() / Math.max(dt, 1e-3) : 0; P.st = Math.min(100, P.st + 10 * dt);
  if (!P.ride) { buttons(dt, t); doors(dt); } else laser.visible = laserDot.visible = false; updateBody(dt); updateHeld('L', dt, t); updateHeld('R', dt, t); updateGhost(); stashMarks(dt, t); tickMarks(dt); if (!P.ride) punches(dt); smoking('L', dt); smoking('R', dt); stepSmoke(dt * (G.slow || 1));
  for (const k in G.fx) if (G.fx[k] > 0) G.fx[k] -= dt;
}
const _q0 = new THREE.Quaternion(), rigMove = new THREE.Vector3(), _r0 = new THREE.Vector3();
function placeHand(h) { h.grip.getWorldPosition(tmp); h.real = (h.real || new THREE.Vector3()).copy(tmp); tmp.sub(head); const k = 1 + (ARM - 1) * clamp((tmp.length() - .24) / .3, 0, 1); h.pos.copy(head).addScaledVector(tmp, k); } // normal length near your face, long arms everywhere else
function locomotion(dt) {
  const before = rig.position.clone(); const delta = new THREE.Vector3(); let n = 0;
  for (const k of ['L', 'R']) {
    const h = H[k]; if (!h.mesh || !h.src || h.door || h.busy) { h.anchored = false; continue; }
    const p = h.pos;
    if (h.anchored) {
      tmp.copy(p).sub(h.anchor);
      if (tmp.dot(h.n) > .015 || tmp.length() > .6) { h.anchored = false; continue; } // lifted off
      delta.add(tmp2.copy(h.anchor).sub(p)); n++;
    } else if (!G.noStick?.(p, h) && surfaceHit(p, hit, h.prev)) {
      h.anchored = true; h.anchor.copy(hit.p); h.n.copy(hit.n); delta.add(tmp2.copy(hit.p).sub(p)); n++; buzz(k, .25, 20); G.sound?.('tap');
    }
  }
  if (n) { delta.divideScalar(n); if (delta.length() > .4) delta.setLength(.4); rig.position.add(delta);
    const v = delta.clone().divideScalar(Math.max(dt, 1e-3)); velHist.push(v); if (velHist.length > 5) velHist.shift(); vel.set(0, 0, 0); P.wasAnch = true; }
  else {
    if (P.wasAnch) { P.wasAnch = false; vel.set(0, 0, 0); for (const v of velHist) vel.add(v); vel.divideScalar(velHist.length || 1); const q = (G.boost || 1) * (G.adm?.spd || 1); vel.multiplyScalar(1.3 * q); if (vel.length() > 7.5 * q) vel.setLength(7.5 * q); velHist.length = 0; }
    const sd = dt * (G.slow || 1); vel.y -= 9.8 * (G.grav || 1) * (G.adm?.low ? .22 : 1) * sd; rig.position.addScaledVector(vel, sd);
  }
  bounds(before, dt);
}
// flying (admin menu): the left stick takes you where you look
const FV = new THREE.Vector3();
function fly(dt) { const A = G.adm, a = H.L.axes?.[1] || 0, s = Math.abs(a) > .12 ? -a : 0; cam.getWorldDirection(FV).multiplyScalar(s * 7 * (A.spd || 1)); vel.lerp(FV, 1 - Math.exp(-7 * dt)); P.wasAnch = false; velHist.length = 0; for (const k of ['L', 'R']) H[k].anchored = false;
  const n = Math.max(1, Math.ceil(vel.length() * dt / .25)); for (let i = 0; i < n; i++) { const b = rig.position.clone(); rig.position.addScaledVector(vel, dt / n); if (!A.clip) bounds(b, dt / n); }
  rig.position.x = clamp(rig.position.x, -190, 190); rig.position.z = clamp(rig.position.z, -190, 190); rig.position.y = clamp(rig.position.y, .02 - BODY, 60 - BODY); }
// keep head above floor / on top of things, collide body with walls
function bounds(before, dt) {
  cam.getWorldPosition(head);
  const sup = supportAt(head.x, head.z, rig.position.y + BODY);
  if (rig.position.y + BODY < sup) { rig.position.y = sup - BODY; if (vel.y < 0) vel.y = 0; vel.x *= Math.exp(-10 * dt); vel.z *= Math.exp(-10 * dt); }
  const ce = ceilAt(head.x, head.z, before.y + BODY + EYE); if (head.y + .15 > ce && ce - .15 - EYE > sup - .3) { rig.position.y -= head.y + .15 - ce; if (vel.y > 0) vel.y = 0; cam.getWorldPosition(head); } // your head stops at the ceiling
  if (rig.position.y < -60) placeRig(...homeSpot());
  tmp.set(head.x, rig.position.y + BODY, head.z); const ox = tmp.x, oz = tmp.z; resolve(tmp, .2, EYE + .06);
  if (tmp.x !== ox || tmp.z !== oz) { rig.position.x += tmp.x - ox; rig.position.z += tmp.z - oz; if (Math.sign(tmp.x - ox) === -Math.sign(vel.x)) vel.x = 0; if (Math.sign(tmp.z - oz) === -Math.sign(vel.z)) vel.z = 0; }
}

// ---------------- buttons ----------------
// Right: trigger = use / click, A = interact (half a stack in windows), B = backpack, grip = grab, stick left-right = pocket, down = drop, up = roll
// Left: Y = phone, X = close, stick = snap turn
let carryMesh = null, carryKey = '';
function carryFollow(p, t) { const it = carried(), k = it ? it.t + (it.s || '') + (it.t === 'money' ? it.n > 1000 : '') : ''; if (k !== carryKey) { carryKey = k; if (carryMesh) scene.remove(carryMesh); carryMesh = it ? itemIcon(it, .1) : null; if (carryMesh) scene.add(carryMesh); } if (carryMesh) { carryMesh.position.copy(p); tmp.copy(head).sub(p).normalize(); carryMesh.position.addScaledVector(tmp, .07); carryMesh.rotation.y = t * 1.5; } }
G.buzz = (k, s, ms) => buzz(k, s, ms);
function buttons(dt, t) {
  const R = H.R, L = H.L; if (!R.ray) return; const D = i => R.down?.[i], B = i => !!R.btn?.[i];
  if (G.inMenu) { /* only the board */ } else if (L.down?.[5]) { if (G.phoneOpen) G.ui.closePhone(); else if (G.adm) G.ui.admin(); else G.ui.phone(); } if (!G.inMenu && L.down?.[4]) { if (G.uiOpen) G.ui.closePanelX(); else if (G.phoneOpen) G.ui.closePhone(); else if (G.adm) G.ui.phone(); }
  const hit = pointer(R.ray, D(0), R.axes[1], dt), near = G.uiOpen && !hit ? Board.touch(R.pos) : null, o = R.ray.getWorldPosition(_p);
  const at = hit?.point || (!G.uiOpen && target?.at && !target.near ? target.at : null); laser.visible = !!at || (G.uiOpen && !near); laserDot.visible = !!at; if (at) { laserDot.position.copy(at); laser.scale.z = o.distanceTo(at); } else laser.scale.z = 3;
  if (G.uiOpen) { const over = hit?.board || near; carryFollow(hit ? hit.point : R.pos, t);
    if (over) { if (D(0) || D(1)) { Board.click(false); buzz('R', .3, 20); } else if (D(4)) { Board.click(true); buzz('R', .3, 20); } } else if ((D(0) || D(1)) && carried()) G.ui.dropCarry(R.pos.clone());
    Board.hold(over && (B(0) || B(1)), dt); const st = Board.stageOf(); if (st && !hit) { const q = Board.boardLocal(R.pos, tmp); if (q && q.x > st.x0 && q.x < st.x1 && q.y > st.y0 && q.y < st.y1 && q.z < .1 && q.z > -.2 && R.vel.length() > 1.4) G.ui.strike(); }
    if (D(5)) G.ui.closePanelX(); return; }
  if (carryMesh) carryFollow(R.pos, t);
  G.pointing = !!hit?.phone; if (hit?.phone) return; if (D(0)) primary('R'); if (D(4)) interact(); if (D(5)) { G.ui.backpack(); return; }
  if (L.down?.[0] && G.lens) { G.lensShoot(); return; } if (L.down?.[0] && !G.phoneOpen && held('L')) primary('L'); if (R.flick?.[0]) quickSelect(R.flick[0]); if (R.flick?.[1] > 0) dropHeld(); if (R.flick?.[1] < 0) G.ui.craft();
  for (const k of ['L', 'R']) { const h = H[k], i = hi(k); if (!h.mesh || !h.src || h.busy) continue; if (h.down?.[1]) h.had = !!INV.hand[i]; grabStep(k, h, i); if (h.btn?.[1] && h.down?.[1] && INV.hand[i]) h.had = true; }
}
function grabStep(k, h, i) { { const slot = h.anchored ? -1 : G.beltSlot?.(h.pos, h.tip) ?? -1;
    if (h.up?.[1] && INV.hand[i]) { const had = h.had; h.had = false; if (!had) return; if (slot >= 0) putBack(k, slot); else letFall(k); return; } // let go: over a pouch it goes in, anywhere else it falls
    if (h.btn?.[1] && !h.down[1] && !h.door && !h.anchored && !INV.hand[i]) grabGore(k, h, H, .24); if (!h.down?.[1]) return;
    if (!INV.hand[i] && (G.gunGrab?.(k) || G.tabletGrab?.(k) || slot < 0 && G.grabHook?.(k, h))) return;
    if (slot >= 0) { if (INV.hand[i]) putBack(k, slot, true); else if (INV.pocket[slot]) { INV.hand[i] = INV.pocket[slot]; INV.pocket[slot] = null; INV.sel = slot; h.from = slot; G.sound?.('tap'); buzz(k, .5, 30); G.onInv?.(); } return; }
    if (G.tableGrab(k) || !INV.hand[i] && G.trunkTake?.(k, h.pos)) return; if (!INV.hand[i] && grabGore(k, h, H)) return; if (itemNear(h.pos, .2) == null && (shopGrab(k) || G.homeGrab(k) || G.potGrab(k, h.pos))) return; let dd = null, dbest = .34; for (const Dr of DOORS) { const d2 = doorHandle(Dr).distanceTo(h.pos); if (d2 < dbest) { dbest = d2; dd = Dr; } }
    if (dd) { if (dd.locked()) { toast('Заперто'); buzz(k, .6, 80); } else { h.door = dd; h.doorOff = dd.a - doorAngleFor(dd, h.pos.x, h.pos.z); buzz(k, .4, 30); } return; }
    if (h.real && h.real.y > head.y - .16 && h.real.distanceTo(head) < .4 && behind(h.real)) { G.ui.backpack(); buzz(k, .5, 40); return; }
    const best = itemNear(h.pos, .38);
    if (best) { const it = G.world.items[best].it; setObj('items', best, null); if (INV.hand[i]) addItem(it); else INV.hand[i] = it; buzz(k, .5, 40); G.onInv?.(); toast(tr('Подобрано') + ': ' + tr(ITEMS[it.t].name)); } }
}
const same = (a, b) => a && b && !a.perm && !b.perm && a.t === b.t && a.s === b.s && a.m === b.m && a.u === undefined && b.u === undefined && Math.abs((a.q || 1) - (b.q || 1)) < .03;
// hand -> pouch. Pressing grip at a full pouch swaps, letting go there looks for the nearest free one
// open your fingers: the thing falls, flies, goes to a buyer, into a hiding place, or (what is always yours) back to the belt
const itemNear = (p, r) => { let best = null, bd = r; for (const id in G.world.items) { const d = G.world.items[id], q = tmp.set(d.x, d.y + .06, d.z).distanceTo(p); if (q < bd) { bd = q; best = id; } } return best; };
function letFall(k) {
  const i = hi(k), it = INV.hand[i], h = H[k]; if (!it) return; if (G.homePut?.(k, it)) { INV.hand[i] = null; G.onInv?.(); return; } if (!G.uiOpen && G.putHook?.(k, it, h)) { if (INV.hand[i]) { addItem(INV.hand[i]); INV.hand[i] = null; G.onInv?.(); } return; }
  if (it.perm) { INV.hand[i] = null; const j = !INV.pocket[h.from] && h.from != null ? h.from : it.t === 'camera' ? -1 : INV.pocket.findIndex(x => !x); h.from = null; if (j >= 0) INV.pocket[j] = it; else { const b = INV.bag.findIndex(x => !x); if (b >= 0) INV.bag[b] = it; else INV.hand[i] = it; } G.sound?.('tap'); G.onInv?.(); return; }
  if (it.t === 'pizza' && (G.trunkPut?.(k, h.pos) || G.givePizza?.(h.pos))) return;
  if (it.t === 'pack') { const buyer = !it.gift && !G.uiOpen && h.vel.length() < 4 && buyerNear(h.pos, .8); if (buyer && G.ui.give(buyer, it, k)) { if (INV.hand[i]) { addItem(INV.hand[i]); INV.hand[i] = null; } return; }
    INV.hand[i] = null; if (!canStash(h.pos.x, h.pos.z)) { const j = !INV.pocket[h.from] && h.from != null ? h.from : INV.pocket.findIndex(x => !x); if (j >= 0) INV.pocket[j] = it; else addItem(it); h.from = null; G.onInv?.(); return; }
    const m = it.gift ? it.n : 1, one = { ...it, n: m }; if (it.n > m) addItem({ ...it, n: it.n - m }); const s = spotAt(h.pos.x, h.pos.y, h.pos.z, .8); if (s && h.vel.length() < 3) placePack(one, s.x, s.y, s.z); else dropItem(one, h.pos.clone(), h.vel.clone().clampLength(0, 8)); G.onInv?.(); return; }
  const n = G.uiOpen ? null : buyerNear(h.pos, 1); if (n && h.vel.length() < 4 && SELL_OK.includes(it.t) && G.ui.give(n, it, k)) { if (INV.hand[i]) { addItem(INV.hand[i]); INV.hand[i] = null; } return; }
  INV.hand[i] = null; dropItem(it, h.pos.clone(), h.vel.clone().clampLength(0, 8)); G.onInv?.(); }
export const buyerNear = (p, r) => { let b = null, bd = r; for (const n of NPCS) { if ((n.kind !== 'civ') || !n.g.visible || n.st === ST.ko || n.st === ST.home || n.st === ST.flee || n.st === ST.attack) continue; const d = Math.hypot(n.x - p.x, n.z - p.z); if (d < bd && p.y > .2 && p.y < 2.2) { bd = d; b = n; } } return b; };
function putBack(k, slot, swap) {
  const i = hi(k), it = INV.hand[i], at = INV.pocket[slot]; if (!it) return;
  if (!at) { INV.pocket[slot] = it; INV.hand[i] = null; } else if (same(it, at) && at.n < ITEMS[at.t].max) { const n = Math.min(ITEMS[at.t].max - at.n, it.n); at.n += n; it.n -= n; if (it.n <= 0) INV.hand[i] = null; }
  else if (swap) { INV.pocket[slot] = it; INV.hand[i] = at; } else { let b = -1; for (let j = 0; j < 5; j++) if (!INV.pocket[j] && (b < 0 || Math.abs(j - slot) < Math.abs(b - slot))) b = j; if (b < 0) { toast('Все слоты заняты: нажми хват ещё раз, чтобы поменять'); return; } INV.pocket[b] = it; INV.hand[i] = null; }
  G.sound?.('tap'); buzz(k, .55, 35); G.onInv?.();
}
// a torn-out heart or head let go over the belt
G.beltPut = (it, p, q) => { const s = G.beltSlot?.(p, q) ?? -1; if (s < 0) return false; let b = !INV.pocket[s] ? s : INV.pocket.findIndex(x => !x); if (b < 0) return false; INV.pocket[b] = it; G.sound?.('squelch'); G.onInv?.(); return true; };
// right stick: next thing from the belt into the right hand (the sixth step is an empty hand)
function quickSelect(d) {
  const it = INV.hand[1]; let from = it ? INV.sel : 5; if (it) { const b = !INV.pocket[INV.sel] ? INV.sel : INV.pocket.findIndex(x => !x); INV.hand[1] = null; if (b >= 0) { INV.pocket[b] = it; from = b; } else addItem(it, 'bag'); }
  for (let n = 1; n <= 6; n++) { const j = (from + d * n + 12) % 6; if (j === 5) break; if (INV.pocket[j]) { INV.hand[1] = INV.pocket[j]; INV.pocket[j] = null; INV.sel = j; break; } } popBelt(); buzz('R', .2, 15); G.onInv?.();
}
function behind(p) { tmp2.copy(p).sub(head); tmp2.y = 0; return tmp2.normalize().dot(tmp.set(fwd.x, 0, fwd.z).normalize()) < -.1; }

// ---------------- things in your hands ----------------
const SMOKES = ['joint', 'myjoint', 'cig', 'mycig']; const isSmoke = it => !!it && SMOKES.includes(it.t);
let flameT = 0; const _b = new THREE.Box3(), _s = new THREE.Vector3(), _c = new THREE.Vector3(), _pt = new THREE.Vector3(), _pi = new THREE.Vector3(), _dir = new THREE.Vector3(), Z1 = new THREE.Vector3(0, 0, 1);
function makeFlame() { const g = new THREE.Group(); const a = new THREE.Mesh(new THREE.ConeGeometry(.007, .034, 10), new THREE.MeshBasicMaterial({ color: '#ffb02e', transparent: true, opacity: .85 })); a.position.y = .017; const b = new THREE.Mesh(new THREE.ConeGeometry(.0042, .02, 8), new THREE.MeshBasicMaterial({ color: '#fff3b0' })); b.position.y = .011; const c = new THREE.Mesh(new THREE.SphereGeometry(.004, 8, 6), new THREE.MeshBasicMaterial({ color: '#3a7bff' })); c.position.y = .002; g.add(a, b, c); return g; }
// where on the thing your fist closes (its own metres), for things with a real handle
const GRIP = { can: [0, .165, .088], spray: [0, .165, .012], camera: [.07, -.012, .03], knife: [0, -.02, .066], gpistol: [0, -.015, .012], grevolver: [0, -.012, .012], gsmg: [0, -.015, .012], gshotgun: [0, -.012, .012], grifle: [0, -.015, .012], fert: [.052, .1, 0] };
const SCALE = { pinch: 1.35, fist: 1.35, cup: 1.25, carry: 1.45, hair: 1 };
function updateHeld(k, dt, t) {
  const h = H[k], V = HV[k], m = k === 'L' ? -1 : 1, it = held(k), key = itKey(it), S = HAND0; if (!h.tool) return; h.tool.visible = !P.inBed && !P.hideIn;
  if (key !== V.key) { if (V.mesh) { h.tool.remove(V.mesh); V.mesh.userData.dispose?.(); } V.mesh = V.ember = null; V.key = key; V.lit = false; V.puffs = 0;
    if (it) { const kd = V.kind = kindOf(it), q = V.mesh = it.t === 'head' ? G.headInHand(it) : itemMesh(it); q.scale.setScalar((isSmoke(it) ? 1.75 : SCALE[kd]) * 1); if (it.t === 'hammer' || it.t === 'scissors' || it.t === 'knife') { const w = new THREE.Group(); q.rotation.x = it.t === 'hammer' ? 1.3 : it.t === 'knife' ? .3 : .55; w.add(q); w.userData.inner = q; V.mesh = w; } const q2 = V.mesh; _b.setFromObject(q2); _b.getSize(_s); _b.getCenter(_c).negate(); V.off = _c.clone(); V.size = _s.clone();
      const gp = GRIP[it.t]; if (gp) { const z = q2.scale.x * (it.t === 'camera' ? 1.35 : 1); q2.scale.setScalar(z); q2.position.set(-m * .034 * S - gp[0] * z * (it.t === 'camera' ? m : 1), -.004 * S - gp[1] * z, -.03 * S - gp[2] * z); } else if (kd === 'fist') q2.position.set(_c.x - m * .040 * S, _c.y + _s.y / 2 - (it.t === 'lighter' ? .012 : .052) * S, _c.z - .030 * S); else if (kd === 'cup') q2.position.set(_c.x - m * (.030 * S + _s.x * .42), _c.y + .006 * S, _c.z - .052 * S); else if (kd === 'carry') q2.position.set(_c.x - m * .07, _c.y - .02, _c.z - .2); else if (kd === 'hair') q2.position.set(-m * .02 * S, -.03, -.05 * S); h.tool.add(q2); } }
  const q = V.mesh; if (!q) return; q.userData.update?.(dt);
  if (V.kind === 'pinch' && body) { // between the tip of the thumb and the index finger
    const b = body.hands[k]; h.tool.worldToLocal(b.tips[0].getWorldPosition(_pt)); h.tool.worldToLocal(b.tips[1].getWorldPosition(_pi)); _pt.lerp(_pi, .5); if (isSmoke(it)) { const tip = q.userData.tip, s = Math.sign(tip) || -1; _dir.set(m * .12, .55, -.82).normalize(); q.quaternion.setFromUnitVectors(Z1, _dir.multiplyScalar(s)); q.position.copy(_pt).addScaledVector(_dir, s * Math.abs(tip) * .42 * q.scale.x); } else q.position.copy(_pt).add(V.off).add(_dir.set(-m * .01, V.size.y * .3, -V.size.z * .1)); }
  if (isSmoke(it)) { if (V.lit && !V.ember) { V.ember = new THREE.Mesh(new THREE.SphereGeometry(.0052, 10, 8), new THREE.MeshBasicMaterial({ color: '#ff5a1a' })); V.ember.scale.z = .6; V.ember.position.z = q.userData.tip; q.add(V.ember); } if (V.ember) { V.ember.visible = V.lit; V.ember.material.color.setHSL(.05, 1, V.inhale > 0 ? .62 : .45 + Math.sin(t * 6) * .05); if (V.lit && Math.random() < dt * 14) emitSmoke(q.localToWorld(tmp.set(0, 0, q.userData.tip)).clone(), .1, .9, null, null, .35); } }
  // lighter: hold the trigger for a flame; touch the cigarette in the other hand with it
  if (it?.t === 'lighter' || V.flame) { const on = it?.t === 'lighter' && (h.btn?.[0] || flameT > 0) && !G.uiOpen; if (on) V.flame ||= makeFlame(); const f = V.flame; if (f) { f.visible = on; if (on) { if (f.parent !== q) q.add(f); f.position.set(-.004, q.userData.flame || .094, 0); f.scale.set(1, .85 + Math.sin(t * 31) * .15, 1); const o = k === 'L' ? 'R' : 'L', V2 = HV[o]; if (isSmoke(held(o)) && V2.mesh && !V2.lit && f.getWorldPosition(tmp).distanceTo(V2.mesh.localToWorld(tmp2.set(0, 0, V2.mesh.userData.tip))) < .11) light(o); } } }
  if (k === 'L') flameT -= dt;
}
// where a pot or a locker would stand
function updateGhost() {
  const gk = ITEMS[held('R')?.t]?.place ? 'R' : ITEMS[held('L')?.t]?.place ? 'L' : null, h = gk && held(gk), k = h && ITEMS[h.t].place;
  if (k !== ghostKey) { if (ghost) scene.remove(ghost); ghost = null; ghostKey = k;
    if (k) { ghost = new THREE.Mesh(k === 'mixer' ? cbox(.33, .5, .33) : k === 'pot' ? new THREE.CylinderGeometry(.22, .16, .34, 16) : cbox(.9, 1.9, .55), new THREE.MeshBasicMaterial({ color: '#8be05a', transparent: true, opacity: .35, depthWrite: false })); scene.add(ghost); } }
  if (ghost) { const p = placePoint(gk); ghost.visible = !!p && !G.uiOpen; if (p) { ghost.position.set(p.x, p.y + (k === 'pot' ? .17 : k === 'mixer' ? .25 : .95), p.z); ghost.rotation.y = P.yaw; } }
}
// glowing marks over the hiding places while a white square is in your hand
let marks = null, markT = 0; const markOn = [];
function stashMarks(dt, t) { const inHand = held('R')?.t === 'pack' || held('L')?.t === 'pack', mk = null, on = !G.phoneOpen && !G.uiOpen && !P.ride && (inHand || !!mk); if (!marks) { if (!on) return; marks = Array.from({ length: 7 }, () => { const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: '#ffe14a', depthTest: false, transparent: true, opacity: .9 }); for (const [w, h, x, y] of [[.3, .025, 0, .14], [.3, .025, 0, -.14], [.025, .3, .14, 0], [.025, .3, -.14, 0]]) { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(x, y, 0); o.renderOrder = 18; g.add(o); } scene.add(g); return g; }); }
  markT -= dt; if (on && markT <= 0) { markT = .4; markOn.length = 0; if (mk) markOn.push([mk, 0]); else markOn.push(...STASH.map(s => [s, Math.hypot(s.x - P.pos.x, s.z - P.pos.z)]).filter(s => s[1] < 30).filter(s => placeKind(s[0].x, s[0].z) === 'alley' && !tooClose(s[0].x, s[0].z)).sort((a, b) => a[1] - b[1]).slice(0, 7)); }
  marks.forEach((g, i) => { const q = on && markOn[i]; g.visible = !!q; if (!q) return; const s = q[0], d = Math.hypot(s.x - P.pos.x, s.z - P.pos.z); g.position.set(s.x, s.y + .02, s.z); g.lookAt(head); g.scale.setScalar(clamp(d / 5, .7, 3.4) * (1 + Math.sin(t * 4 + i) * .08)); }); }
const hid = []; G.hideMe = v => { if (v) { hid.length = 0; for (const o of [body?.g, H.L.tool, H.R.tool, laser, laserDot, ...(marks || [])]) if (o?.visible) { hid.push(o); o.visible = false; } } else for (const o of hid) o.visible = true; };
function placePoint(k) { const p = H[k].pos; const gy = groundAt(p.x, p.z, p.y + .1); if (p.y - gy > 1.1) return null; return new THREE.Vector3(p.x, gy, p.z); }

// ---------------- targets ----------------
let target = null;
export function getTarget() { return target; }
export function findTarget() {
  target = null;
  if (G.uiOpen || P.ride) return null;
  if (P.inBed) return target = { label: 'Встать с кровати', act: () => leaveBed() };
  if (P.hideIn) return target = { label: 'Вылезти из бака', act: () => unhide() };
  const R = H.R; if (!R.ray) return null;
  const o = R.ray.getWorldPosition(new THREE.Vector3()); const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(R.ray.getWorldQuaternion(new THREE.Quaternion()));
  let best = null, bs = 1e9; const hp = R.pos;
  const consider = (x, y, z, r, mk) => {
    tmp.set(x, y, z); const near = tmp.distanceTo(hp) < .45; tmp.sub(o); const d = tmp.length(); if (d > r && !near) return;
    const ang = near ? 0 : tmp.normalize().angleTo(dir); const lim = Math.max(.12, Math.atan2(.45, d)); if (!near && ang > lim) return;
    const s = near ? -1 + d : ang * 2 + d * .05; if (s < bs) { bs = s; best = () => { const t = mk(); if (t) { t.at = new THREE.Vector3(x, y, z); t.near = near; } return t; }; } };
  if (!G.phoneOpen) for (const k of ['R', 'L']) if (held(k)?.t === 'pack') { const p = H[k].pos, s = spotAt(p.x, p.y, p.z); if (s || p.y - groundAt(p.x, p.z, p.y + .1) < .4 * (G.eyeH || .92) / .92) { const pk = placeKind(p.x, p.z), tc = tooClose(p.x, p.z); return target = { label: tc ? `${tr('Близко к прошлой. Отойди на')} ${tc} ${tr('м')}` : pk === 'alley' ? 'Тихое место: отпусти, и квадрат спрятан' : pk === 'in' ? 'Не в помещении' : 'На виду! Полиция найдёт', k, use: () => hidePack(k), at: s ? new THREE.Vector3(s.x, s.y, s.z) : p.clone(), near: true }; } }
  { const gh = G.gardenHint?.(); if (gh) return target = gh; }
  homeTargets(consider); talkTargets(consider); for (const a of ATMS) consider(a.x, 1.35, a.z, 2.6, () => ({ label: 'Банкомат', act: () => G.ui.atm() }));
  shopTargets(consider); rideTargets(consider); showroomTargets(consider); G.moreTargets?.(consider); critterTargets(consider); dogTargets(consider); tvTargets(consider); pizzaTargets(consider);
  for (const p of Object.values(PROPS)) if (!G.world.owned[p.id] && p.out) consider(p.doorPos.x, 1.3, p.doorPos.z, 4, () => ({ label: `Купить «${p.name}» за $${p.price.toLocaleString('ru-RU')}`, act: () => G.ui.buyProp(p) }));
  for (const d of DROPS) consider(d.x, 1.15, d.z, 3, () => ({ label: d.name + ' — открыть', act: () => G.ui.drop(d) }));
  for (const h of HIDES) consider(h.x, .9, h.z, 3, () => ({ label: 'Спрятаться в мусорный бак', act: () => hide(h) }));
  for (const b of BEDS) consider(b.x, .7, b.z, 3, () => ({ label: 'Лечь спать', act: () => enterBed(b) }));
  for (const [id, d] of Object.entries(G.world.items)) consider(d.x, d.y + .1, d.z, 3, () => ({ label: 'Подобрать: ' + itemLabel(d.it), act: () => { if (!G.world.items[id]) return; const it = d.it; setObj('items', id, null); addItem(it); } }));
  for (const [id, d] of Object.entries(G.world.lockers)) consider(d.x, d.y + 1, d.z, 3, () => ({ label: 'Открыть шкафчик', act: () => G.ui.locker(id) }));
  for (const [id, d] of Object.entries(G.world.plants)) consider(d.x, d.y + (d.s && d.g > .15 ? .6 : .3), d.z, 3, () => plantTarget(id, d));
  for (const n of NPCS) { if (!n.g.visible || n.kind === 'car') continue; consider(n.x, 1.2, n.z, 3.5, () => npcTarget(n)); }
  target = best ? best() : null; return target;
}
function itemLabel(it) { return ITEMS[it.t].name + (it.s ? ' · ' + STRAINS[it.s].name : '') + (it.n > 1 ? ' ×' + it.n : ''); }
function plantTarget(id, d) {
  const info = { id, d }, k = held('R')?.t === 'fert' ? 'R' : held('L')?.t === 'fert' ? 'L' : null;
  if (!d.soil) return { label: 'Забрать пустой горшок', info, act: () => { setObj('plants', id, null); addItem({ t: 'pot', n: 1 }); } };
  if (d.soil < 1) return { label: 'Досыпь землю', info }; if (!d.s) return { label: 'Горшок с землёй — нужны семена', info };
  if (d.bu < 1) return { label: 'Закопай семечко: поднеси руку и загребай землю', info }; if (d.g >= 1) return { label: 'Готов! Срезай шишки ножницами', info }; if (k) return { label: 'Удобрить', info, k, use: () => applyPlant(id, 'fert', k) };
  return { label: STRAINS[d.s].name + (d.w <= 0 ? ' — сухо, полей' : ` — ${tr('растёт')} ${Math.floor(d.g * 100)}%`), info };
}
const SELL_OK = ['baggie', 'joint', 'jar', 'buds', 'pack'];
function npcTarget(n) {
  if (goreOn() && n.w & W.chest && !(n.w & W.torn)) return { label: 'Сердце — схвати (хват) и рвани на себя' };
  if (goreOn() && n.st === ST.ko && !(n.w & W.head)) return { label: n.lift > 0 ? 'Другой рукой возьми голову и тяни' : 'Возьми за туловище (хват), другой рукой — за голову' };
  if (n.w & W.head) return { label: n.name + ' — без головы' };
  if (n.w & W.torn) return { label: n.name + ' — без сердца' };
  if (n.st === ST.ko) return { label: n.name + ' — в отключке' };
  if (n.kind === 'cop') return { label: n.name };
  if (n.kind === 'sup') return { label: 'Поговорить с Бредом', act: () => { if (!brad()) G.ui.phone('supplier'); } };
  if (n.kind === 'thug') { if (n.st === ST.rob && G.robber?.id === n.id) return { label: `${tr('Отдать')} $${G.robber.sum}`, act: () => { if (!removeN('money', G.robber.sum)) { toast('Нет столько. Беги или бей', 'bad'); return; } G.sound?.('cash'); if (G.isHost) G.gangPaid(n.gang, G.myId); else G.net?.sendAct({ k: 'gangpaid', gid: n.gang }); toast('Заплачено: полдня тебя тут не трогают', 'good'); G.robber = null; } }; return { label: friends(n.gang) ? `${tr(n.name)} — ${tr('свой, не бей')}` : `${tr(n.name)} — ${tr(n.boss ? 'хозяин двора. Побей всю банду, и двор твой' : 'держит двор с хозяином')}` }; }
  const deal = dealFor(n.id);
  if (deal) return { npc: n, k: held('R') ? 'R' : 'L', use: () => G.ui.completeDeal(deal, n), label: `Отдать заказ: ${deal.n}× ${ITEMS[deal.t].name} ${STRAINS[deal.s].name} → $${deal.pay}`, act: () => G.ui.completeDeal(deal, n) };
  if (n.st === ST.fetch) return { label: n.name + ' — пришёл за квадратом' };
  if (n.st === ST.attack || n.st === ST.flee) return { label: n.name };
  const sk = SELL_OK.includes(held('R')?.t) ? 'R' : SELL_OK.includes(held('L')?.t) ? 'L' : null; if (sk) return { label: `${tr('Отдать')} ${itemLabel(held(sk)).replace(/ ×.*/, '')} — ${n.name} · $${Math.round(G.ui.price(held(sk)))}`, npc: n, k: sk, use: () => G.ui.give(n, held(sk), sk), act: () => G.ui.offer(n) };
  return { label: 'Предложить товар — ' + n.name, npc: n, act: () => G.ui.offer(n) };
}
export function interact() { if (target?.act) target.act(); else if (target?.use) target.use(); }

// ---------------- trigger (use) ----------------
function hidePack(k) { const it = held(k), p = H[k].pos, s = spotAt(p.x, p.y, p.z); if (it?.t !== 'pack') return; const m = it.gift ? it.n : 1, id = placePack({ ...it, n: m }, p.x, p.y, p.z); if (id === 'no') return; if (!id) { toast('Поднеси к тайнику или к земле'); return; } void s; it.n -= m; if (it.n <= 0) INV.hand[hi(k)] = null; buzz(k, .5, 40); G.onInv?.(); }
function primary(k) {
  if (G.tabletPress?.(k)) return; if (G.useHook?.(k)) return; const h = held(k); if (ARMS[h?.t]) return; if (h?.t === 'vest') { INV.hand[hi(k)] = null; P.armor = 100; G.sound?.('zip'); buzz(k, .6, 80); G.onInv?.(); toast('Бронежилет надет: держит две трети урона', 'good'); return; } if (h?.t === 'camera') { G.shootCam?.(); return; } if (h && !h.perm && SELL_OK.includes(h.t) && target?.npc) { G.ui.give(target.npc, h, k); return; } if (target?.use && (target.k || 'R') === k && h?.t !== 'scissors') { target.use(); buzz(k, .4, 30); return; } if (G.gardenUse(k)) return; if (h?.t === 'pack' && !target?.use) { hidePack(k); return; }
  if (target?.use && (target.k || 'R') === k) { target.use(); buzz(k, .4, 30); return; }
  if (h && ITEMS[h.t].place) { const p = placePoint(k); if (!p) { toast('Опусти руку ниже к полу'); return; }
    const kind = ITEMS[h.t].place; const id = Math.random().toString(36).slice(2, 10);
    if (kind === 'mixer') G.placeMixer(p, P.yaw); else if (kind === 'pot') setObj('plants', id, { x: p.x, y: p.y, z: p.z, soil: 0, s: null, g: 0, w: 0, q: 1, trim: 0 });
    else setObj('lockers', id, { x: p.x, y: p.y, z: p.z, ry: P.yaw, slots: Array(12).fill(null) });
    removeN(h.t, 1); buzz(k, .5, 40); return; }
  if (isSmoke(h)) { if (!HV[k].lit) lightJoint(k); return; }
  if (h && FOOD[h.t]) { eat(k); return; }
  if (h?.t === 'energy') { removeN('energy', 1); P.st = 100; P.hp = Math.min(100, P.hp + 20); toast('Энергетик: силы восстановлены', 'good'); return; }
  if (h?.t === 'buds') { G.ui.craft(); return; }
}
const FOOD = { slice: [35, 'Пицца: +35 здоровья'], soda: [12, 'Газировка: +12 здоровья'], chips: [15, 'Хрустишь: +15 здоровья'], banana: [20, 'Банан: +20 здоровья'], honey: [25, 'Мёд: +25 здоровья'], choco: [18, 'Шоколад: +18 здоровья'], ice: [10, 'Мятный лёд: свежо!'], chili: [5, 'Перец чили: рот горит!'] };
function eat(k) { const h = held(k), f = FOOD[h?.t]; if (!f) return; h.n--; if (h.n <= 0) INV.hand[hi(k)] = null; P.hp = Math.min(100, P.hp + f[0] * (G.fx.crunch > 0 ? 2 : 1)); P.st = 100; if (h.t === 'chili') G.fx.fire = 7; G.sound?.(h.t === 'soda' ? 'spray' : 'crack'); buzz(k, .4, 60); G.onInv?.(); toast(f[1], 'good'); }
function applyPlant(id, what, k) {
  const d = { ...G.world.plants[id] }; const l = INV.hand, i = hi(k); const h = l[i]; if (!h) return;
  if (what === 'fert') { d.q = Math.min(1.35, (d.q || 1) + .12); wear(l, i); toast('Удобрено: качество ↑'); }
  setObj('plants', id, d);
}
export function dropHeld() { const k = held('R') ? 'R' : 'L', h = held(k); if (!h) return; if (h.perm) { letFall(k); return; } INV.hand[hi(k)] = null; dropItem(h, H[k].pos.clone()); G.onInv?.(); }

// ---------------- punching: swing your fist into an NPC ----------------
const KT = new THREE.Vector3();
function punches(dt) {
  for (const k of ['L', 'R']) { const h = H[k]; h.punchT -= dt; if (!h.mesh || h.punchT > 0 || h.anchored || SELL_OK.includes(held(k)?.t)) continue; // a hand that offers something doesn't hit
    const kn = held(k)?.t === 'knife', sp = h.vel.length(); if (sp < (kn ? 1.5 : 3)) continue; if (kn) { const q = HV[k].mesh?.userData.inner; if (q) { q.updateWorldMatrix(true, false); KT.copy(h.pos); q.localToWorld(h.pos.set(0, 0, -.13)); } }
    const back = () => { if (kn) h.pos.copy(KT); };
    for (const n of NPCS) { if (!n.g.visible || n.kind === 'car') continue; if (n.st === ST.ko && (sp < 5 || h.btn[1] || !zoneAt(n, h.pos))) continue; if (heartOf(n, tmp) && (h.btn[1] || tmp.distanceTo(h.pos) < .5 && sp < 7)) continue; // reaching for the heart is not a punch
      const dx = h.pos.x - n.x, dz = h.pos.z - n.z; if (n.st !== ST.ko && dx * dx + dz * dz > .42 * .42 || h.pos.y < (n.st === ST.ko ? .1 : .2) || h.pos.y > (n.h || 1.8) + .2) continue;
      const zone = goreOn() ? hitZone(n, h.pos, h.vel) : null; h.punchT = .35; buzz(k, 1, 60); G.sound?.('punch');
      const l = Math.hypot(h.vel.x, h.vel.z) || 1; const nx = h.vel.x / l, nz = h.vel.z / l;
      if (kn) { h.punchT = .45; G.sound?.('squelch'); h.bloody = 1; } const g = G.adm?.fist ? { d: 500 } : undefined; if (G.isHost) hitNPC(n.id, nx, nz, G.myId, zone, kn, g); else G.net?.sendAct({ k: 'hit', id: n.id, dx: nx, dz: nz, z: zone, kn, g });
      break; }
    back(); }
}

// ---------------- smoking: light with trigger, bring it to your mouth ----------------
function lightJoint(k) {
  const o = k === 'L' ? 'R' : 'L', l = [...INV.hand, ...INV.pocket, ...INV.bag].find(it => it && it.t === 'lighter'); if (!l) { toast('Нужна зажигалка', 'bad'); return; }
  if (held(o)?.t === 'lighter') flameT = .8; if (!l.perm) { const f = find('lighter'); if (f) wear(f[0], f[1]); } light(k);
}
function light(k) { const V = HV[k]; if (!V.mesh) return; V.lit = true; V.puffs = 0; V.inhale = 0; buzz(k, .3, 40); toast('Подкурил. Поднеси ко рту'); for (let i = 0; i < 5; i++) emitSmoke(V.mesh.localToWorld(tmp.set(0, 0, V.mesh.userData.tip)).clone(), .1, .5, '#ffb030', null, .3); }
function smoking(k, dt) {
  const V = HV[k], h = H[k]; P.lit = !!(HV.L.lit || HV.R.lit); if (!isSmoke(held(k)) || !V.lit) { V.inhale = 0; return; }
  const atMouth = (h.real || h.pos).distanceTo(tmp.copy(head).add(tmp2.set(0, -.08, 0))) < .2; V.inhale ||= 0;
  if (atMouth) { V.inhale = Math.min(1, V.inhale + dt * .5); if (Math.random() < .3) buzz(k, .1, 10); if (V.inhale >= 1) exhale(k); } else if (V.inhale > 0) exhale(k);
}
function exhale(k) {
  const V = HV[k], pow = V.inhale; V.inhale = 0; if (pow < .2) return; const h = held(k);
  for (let i = 0; i < 26 * pow; i++) emitSmoke(head.clone().addScaledVector(fwd, .2).add(tmp2.set(0, -.08, 0)), .4 + pow * .5, 2.2, null, fwd);
  V.puffs = (V.puffs || 0) + 1; const done = () => { V.lit = false; V.puffs = 0; if (!h.perm) { h.n--; if (h.n <= 0) INV.hand[hi(k)] = null; G.onInv?.(); } };
  if (h.t === 'cig' || h.t === 'mycig') { G.fx.chill = Math.max(G.fx.chill || 0, 8); if (V.puffs >= 3) { done(); toast(h.perm ? 'Вечная сигарета снова целая' : 'Сигарета докурена'); } return; }
  const s = STRAINS[h.s]; for (const e of s.fx) G.fx[e] = s.mix ? 24 : 10; startHigh(G, s.fx.includes('slowmo') ? 16 : 10); G.flags.smoked = 1;
  if (V.puffs === 1) toast(s.name + ': ' + s.fx.map(e => tr(FXNAME[e])).join(', '));
  if (V.puffs >= 3) { done(); toast(h.perm ? 'Вечный косяк снова свёрнут — он не кончается' : 'Косяк докурен'); }
}
G.puff = (x, y, z, ry) => { const d = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry)); for (let i = 0; i < 6; i++) emitSmoke(new THREE.Vector3(x, y, z), .15, 1.4, null, d, .6); };
const smoke = [], pool = []; let puffTex = null;
export function emitSmoke(pos, spread, life, col, dir, size = 1) { // soft puffs that grow, twist and fade
  if (!puffTex) { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); for (let i = 0; i < 16; i++) { const a = i * 2.4, r = 6 + (i * 7) % 24, px = 64 + Math.cos(a) * r, py = 64 + Math.sin(a) * r, g = x.createRadialGradient(px, py, 0, px, py, 34); g.addColorStop(0, '#ffffff2e'); g.addColorStop(1, '#ffffff00'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); } puffTex = new THREE.CanvasTexture(c); }
  let m = pool.pop(); if (!m) { if (smoke.length > 90) m = smoke.shift().m; else { m = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false })); scene.add(m); } }
  m.visible = true; m.material.color.set(col || '#e9ecef'); m.material.rotation = Math.random() * 6; m.position.copy(pos); const v = dir ? dir.clone().multiplyScalar(.55 + Math.random() * .6) : new THREE.Vector3(); v.x += (Math.random() - .5) * spread; v.y += .16 + Math.random() * .2; v.z += (Math.random() - .5) * spread; const s0 = .16 * size * (.7 + Math.random() * .6); m.scale.setScalar(s0); smoke.push({ m, v, life, max: life, s0, w: (Math.random() - .5) * 1.4 });
}
function stepSmoke(dt) { for (let i = smoke.length - 1; i >= 0; i--) { const q = smoke[i]; q.life -= dt; if (q.life <= 0) { q.m.visible = false; pool.push(q.m); smoke.splice(i, 1); continue; } const k = 1 - q.life / q.max; q.m.position.addScaledVector(q.v, dt); q.v.multiplyScalar(Math.exp(-1.6 * dt)); q.v.y += .06 * dt; q.m.scale.setScalar(q.s0 * (1 + k * 3.2)); q.m.material.rotation += q.w * dt; q.m.material.opacity = Math.min(1, k * 8) * (1 - k) * .95; } }

// ---------------- bed / hide ----------------
function enterBed(b) {
  const h = hourOf(G.world.clock); if (!(h >= 18 || h < 8 || G.frozen)) { toast('Спать можно после 18:00'); return; }
  P.inBed = b; toast(G.peers.size ? 'Ждём, пока друг тоже ляжет…' : 'Засыпаем…');
}
export function leaveBed() { if (!P.inBed) return; const b = P.inBed; P.inBed = false; const r = propAt(b.x, b.z)?.rect, x = b.x + (r && b.x + 1.9 > r.x1 - .4 ? -1.9 : 1.9), z = r ? clamp(b.z + .5, r.z0 + .5, r.z1 - .5) : b.z + .5; placeRig(x, groundAt(x, z, 1), z); }
function hide(h) { P.hideIn = h; G.hidden = true; P.savedPos = rig.position.clone(); toast('Ты в мусорке. Тут не найдут'); }
function unhide() { const h = P.hideIn; P.hideIn = null; G.hidden = false; placeRig(h.x + 1.6, 0, h.z); }
export function homeSpot() { const p = PROPS.motel; return HOMEKIT[G.homeI || 0]?.spot || [p.x + 1, .12, p.z + 1]; }
export function teleportHome() { G.letGoAll?.(); P.inBed = false; P.hideIn = null; G.hidden = false; placeRig(...homeSpot()); }
export function playerHidden() { if (P.hideIn) return true; const p = propAt(P.pos.x, P.pos.z); return !!(p && G.world.owned[p.id]); }
export function hands() { return H; }
G.launch = (x, y, z) => { vel.x += x; vel.z += z; vel.y = y; P.wasAnch = false; velHist.length = 0; for (const k of ['L', 'R']) H[k].anchored = false; }; G.vy = () => vel.y;
G.hands = hands; G.shove = (dx, dz, v) => { const l = Math.hypot(dx, dz) || 1; vel.x += dx / l * v; vel.z += dz / l * v; vel.y += .9; };

// ---------------- doors: grab the handle (grip) and swing ----------------
let doorSyncT = 0;
const doorOwn = new Map(); // doors this player moved last: he also tells the others about them
function doors(dt) {
  for (const k of ['L', 'R']) { const h = H[k]; if (!h.door) continue; if (!h.btn[1]) { h.door = null; continue; }
    const D = h.door; let a = doorAngleFor(D, h.pos.x, h.pos.z) + h.doorOff; a = Math.atan2(Math.sin(a), Math.cos(a)); if (Math.abs(a - D.a) < 2.2) { const v = clamp(a - D.a, -.32, .32); D.v = v / Math.max(dt, .008); setDoor(D, D.a + v); doorOwn.set(D, 0); } }
  for (const D of DOORS) { const dx = P.pos.x - D.p.doorPos.x, dz = P.pos.z - D.p.doorPos.z, dist = Math.hypot(dx, dz); if (dist > 9 && !D.v && !D.a) continue; if (H.L.door === D || H.R.door === D) continue; let push = 0; const w = D.w || 1.2, lock = D.locked();
    if (dist < 2 && !lock) { const n = dx * D.d90[0] + dz * D.d90[1], al = dx * D.d0[0] + dz * D.d0[1], ca = Math.cos(D.a), sa = Math.sin(D.a), rx = P.pos.x - D.hx, rz = P.pos.z - D.hz, u = rx * D.d0[0] + rz * D.d0[1], v = rx * D.d90[0] + rz * D.d90[1], along = u * ca + v * sa, off = -u * sa + v * ca; // where I am, measured from the leaf itself
      if (Math.abs(D.a) < .4 && Math.abs(al) < w / 2 && Math.abs(n) < .5) push = n > 0 ? -1 : 1; else if (along > -.05 && along < w + .1 && Math.abs(off) < .3) push = off > 0 ? -1 : 1;
      if (!push) for (const k of ['L', 'R']) { const h = H[k]; if (!h.mesh || !h.src) continue; const hx = h.pos.x - D.hx, hz = h.pos.z - D.hz, a = hx * D.d0[0] + hz * D.d0[1], b = hx * D.d90[0] + hz * D.d90[1], l = a * ca + b * sa, o = -a * sa + b * ca, y = h.pos.y - .12; if (l > .15 && l < w && Math.abs(o) < .11 && y > 0 && y < 2.05) { const vn = -(h.vel.x * D.d0[0] + h.vel.z * D.d0[1]) * sa + (h.vel.x * D.d90[0] + h.vel.z * D.d90[1]) * ca; if (vn * o < 0 && Math.abs(vn) > .25) { push = Math.sign(vn) * clamp(Math.abs(vn) * .7, .6, 2); if (!D.touch) { D.touch = 1; buzz(k, .3, 25); } } } } }
    if (push) { if (Math.abs(D.a) < .05 && Math.abs(D.v) < .2) G.sound?.('creak'); D.v += (push * 3.4 - D.v) * Math.min(1, dt * 9); D.idle = 0; doorOwn.set(D, 0); } else { D.touch = 0; D.idle = (D.idle || 0) + dt; }
    if (!push && D.a && D.idle > 5 && dist > 2.6 && doorOwn.has(D) && !NPCS.some(q => q.g.visible && Math.hypot(q.x - D.p.doorPos.x, q.z - D.p.doorPos.z) < 1.4)) { D.v = -Math.sign(D.a) * Math.min(1.5, .35 + Math.abs(D.a)); if (Math.abs(D.a) < Math.abs(D.v) * dt + .02) { D.v = 0; setDoor(D, 0); G.sound?.('tap'); shareDoor(D); doorOwn.delete(D); continue; } } else if (!push) D.v *= Math.exp(-2.6 * dt);
    if (Math.abs(D.v) > .02) { const a = D.a + D.v * dt; if (Math.abs(a) > 1.85) D.v *= -.2; setDoor(D, a); if (!push && Math.abs(D.a) < .06 && D.idle > .4 && D.idle < 5) { setDoor(D, 0); D.v = 0; } } else D.v = 0; }
  doorSyncT -= dt; if (doorSyncT <= 0) { doorSyncT = .15; for (const [D, v] of doorOwn) if (Math.abs(D.a - v) > .01) { doorOwn.set(D, D.a); shareDoor(D); } }
}
const shareDoor = D => { (G.world.doors ||= {})[D.p.id] = +D.a.toFixed(3); G.net?.sendObj('doors', D.p.id, D.a); };
// ---------------- camera mod: a little drone that films you, shown on a screen above your left hand ----------------
