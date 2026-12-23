// Auto-rig for the legless Gorilla-Tag style characters: finds the arms in the mesh and skins them
// to shoulder + elbow bones, so NPCs knuckle-walk on their arms, punch, flail and fall.
import { G, THREE, clamp, lerp } from './core.js';
import { makeHand } from './hand.js';
import { GAIT } from './acts.js';
import { rim } from './gfx.js';

const cache = {};
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// which vertices belong to the arms: walk over the mesh from the fists upwards until the walk would spill into the chest
function armParts(geo, H, tb, xt, shY) {
  const p = geo.attributes.position, n = p.count, id = new Int32Array(n), map = new Map(); let m = 0; for (let i = 0; i < n; i++) { const k = Math.round(p.getX(i) / H * 4e4) + ',' + Math.round(p.getY(i) / H * 4e4) + ',' + Math.round(p.getZ(i) / H * 4e4); let v = map.get(k); if (v === undefined) map.set(k, v = m++); id[i] = v; }
  const X = new Float32Array(m), Y = new Float32Array(m), nb = Array.from({ length: m }, () => []); for (let i = 0; i < n; i++) { X[id[i]] = p.getX(i); Y[id[i]] = p.getY(i); } const ix = geo.index.array; for (let i = 0; i < ix.length; i += 3) for (let k = 0; k < 3; k++) { const a = id[ix[i + k]], b = id[ix[i + (k + 1) % 3]]; if (a !== b) { nb[a].push(b); nb[b].push(a); } }
  const w = new Float32Array(m), fixed = new Uint8Array(m); const flood = (s, top) => { const seen = new Uint8Array(m), st = []; for (let v = 0; v < m; v++) if (Y[v] < .12 * H && X[v] * s > .3 * xt) { seen[v] = 1; st.push(v); } while (st.length) { const v = st.pop(); if (Y[v] > tb && Math.abs(X[v]) < .32 * xt || X[v] * s < 0) return null; for (const u of nb[v]) if (!seen[u] && Y[u] < top) { seen[u] = 1; st.push(u); } } return seen; };
  let low = 1e9; for (const s of [-1, 1]) { let top = .3 * H, best = flood(s, top); for (let y = .32 * H; y < shY + .04 * H; y += .01 * H) { const f = flood(s, y); if (!f) break; best = f; top = y; } low = Math.min(low, top);
    for (let v = 0; v < m; v++) if (X[v] * s > 0) { if (best?.[v] && Y[v] < top - .015 * H) { w[v] = 1; fixed[v] = 1; } else if (Y[v] < top - .015 * H) fixed[v] = 1; else w[v] = ss(xt * .86, xt * 1.1, Math.abs(X[v])) * ss(shY + .1 * H, shY - .02 * H, Y[v]); } }
  // spread the shoulder softly over the mesh, so that nothing tears when the arm swings
  for (let it = 0; it < 14; it++) { const q = w.slice(); for (let v = 0; v < m; v++) { if (!nb[v].length || fixed[v] && Y[v] < low - .07 * H) continue; let a = 0; for (const u of nb[v]) a += w[u]; a /= nb[v].length; q[v] = w[v] * .45 + a * .55; } w.set(q); }
  { // where two pieces of the skin overlap they must move together
    const S = .02 * H, B = new Map(), Z = new Float32Array(m); for (let i = 0; i < n; i++) Z[id[i]] = p.getZ(i); const key = v => Math.floor(X[v] / S) + ',' + Math.floor(Z[v] / S), L = []; for (let v = 0; v < m; v++) if (Y[v] > .725 && Y[v] < .765 && H > 1 && H < 1.6) { L.push(v); const k = key(v); (B.get(k) || B.set(k, []).get(k)).push(v); } const q = w.slice(); for (const v of L) { let a = 0, c = 0; const i = Math.floor(X[v] / S), j = Math.floor(Z[v] / S); for (let x = -1; x < 2; x++) for (let z = -1; z < 2; z++) for (const u of B.get((i + x) + ',' + (j + z)) || []) if (Math.abs(Y[u] - Y[v]) < .02) { a += w[u]; c++; } q[v] = a / c; } w.set(q); }
  const out = new Float32Array(n); for (let i = 0; i < n; i++) out[i] = w[id[i]]; return out;
}

// name 'gorilla', hands = true: slimmer wrists and no fists, the real hands go there
function analyse(name, hands) {
  const key = name + (hands ? '+' : ''); if (cache[key]) return cache[key];
  let src = null; G.models[name].scene.traverse(o => { if (o.isMesh && !src) src = o; });
  const geo = src.geometry.clone(); src.updateMatrixWorld(true); geo.applyMatrix4(src.matrixWorld);
  const p = geo.attributes.position, n = p.count;
  let H = 0, X = 0; for (let i = 0; i < n; i++) { H = Math.max(H, p.getY(i)); X = Math.max(X, Math.abs(p.getX(i))); }
  // torso / arm split: largest gap in |x| in the mid band where arms hang free of the body
  const band = []; for (let i = 0; i < n; i++) { const y = p.getY(i); if (y > .42 * H && y < .62 * H) band.push(Math.abs(p.getX(i))); }
  band.sort((a, b) => a - b); let gap = 0, xt = .6 * X;
  for (let i = 1; i < band.length; i++) { const a = band[i - 1], b = band[i]; if (a < .2 * X || b > .9 * X) continue; if (b - a > gap) { gap = b - a; xt = (a + b) / 2; } }
  if (gap < .025 * X) xt = .6 * X;
  // lowest point of the torso (centre), top of the arms
  let torsoBottom = H, armTop = 0, ez = 0, en = 0, sz = 0, sn = 0, exL = 0, exn = 0;
  for (let i = 0; i < n; i++) { const x = Math.abs(p.getX(i)), y = p.getY(i); if (x < xt * .5 && y < torsoBottom && y > .15 * H) torsoBottom = y; if (x > xt + .05 * X && y > armTop && y < .95 * H) armTop = y; }
  const shY = Math.min(armTop - .05 * H, .82 * H), elY = shY * .5;
  for (let i = 0; i < n; i++) { const x = Math.abs(p.getX(i)), y = p.getY(i); if (x <= xt) continue;
    if (Math.abs(y - elY) < .04 * H) { ez += p.getZ(i); exL += x; en++; } if (Math.abs(y - shY) < .05 * H) { sz += p.getZ(i); sn++; } }
  const elZ = en ? ez / en : 0, elX = en ? exL / en : xt * 1.2, shZ = sn ? sz / sn : 0;
  let hx = 0, hz = 0, hn = 0; for (let i = 0; i < n; i++) { const x = Math.abs(p.getX(i)), y = p.getY(i); if (x > xt && y < .08 * H) { hx += x; hz += p.getZ(i); hn++; } }
  const hand = [hn ? hx / hn : elX, .07 * H, hn ? hz / hn : elZ]; // middle of the fist
  const wrY = .17 * H; let wx = 0, wz = 0, wn = 0; for (let i = 0; i < n; i++) { const x = Math.abs(p.getX(i)), y = p.getY(i); if (x > xt && Math.abs(y - wrY) < .02 * H) { wx += x; wz += p.getZ(i); wn++; } }
  const wrist = [wn ? wx / wn : hand[0], wrY, wn ? wz / wn : hand[2]];
  const armW = armParts(geo, H, torsoBottom, xt, shY);
  if (hands) { // slim the forearm down to the wrist, both sides alike
    const B = 32, lo = .08 * H, hi = .58 * H, mm = Array.from({ length: B }, () => [9e9, -9e9, 9e9, -9e9]); for (let i = 0; i < n; i++) { if (armW[i] < .6) continue; const b = Math.floor((p.getY(i) - lo) / (hi - lo) * B); if (b < 0 || b >= B) continue; const x = Math.abs(p.getX(i)), z = p.getZ(i), q = mm[b]; q[0] = Math.min(q[0], x); q[1] = Math.max(q[1], x); q[2] = Math.min(q[2], z); q[3] = Math.max(q[3], z); }
    const c = mm.map(q => q[1] < q[0] ? null : [(q[0] + q[1]) / 2, (q[2] + q[3]) / 2]); const at = (y, k) => { const f = clamp((y - lo) / (hi - lo) * B - .5, 0, B - 1), a = Math.floor(f), A = c[a] || c[a + 1] || wrist.filter((_, i) => i !== 1), C = c[Math.min(B - 1, a + 1)] || A; return lerp(A[k], C[k], f - a); };
    for (let i = 0; i < n; i++) { const y = p.getY(i); if (armW[i] < .6 || y > .58 * H) continue; const k = lerp(1, lerp(.76, .5, ss(.38 * H, .19 * H, y)), ss(.58 * H, .4 * H, y) * ss(.6, .95, armW[i])), sx = Math.sign(p.getX(i)), cx = at(y, 0), cz = at(y, 1); p.setX(i, sx * (cx + (Math.abs(p.getX(i)) - cx) * k)); p.setZ(i, cz + (p.getZ(i) - cz) * k); } wrist[0] = at(wrY, 0); wrist[2] = at(wrY, 1); geo.computeVertexNormals(); }
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4); const headVert = new Uint8Array(n), aHead = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), y = p.getY(i), ax = Math.abs(x); const L = x < 0;
    const arm = armW[i];
    const up = ss(elY - .07 * H, elY + .07 * H, y);
    const lo = arm * (1 - up), hnd = lo * ss(wrY + .035 * H, wrY - .035 * H, y);
    const hd = (1 - arm) * ss(shY + .02 * H, shY + .1 * H, y) * (ax < xt ? 1 : 0); // head & hair
    aHead[i] = ss(shY + .02 * H, shY + .1 * H, y) * (1 - ss(xt * .42, xt * .66, ax) * ss(shY + .18 * H, shY + .14 * H, y)); if (aHead[i] > .3) headVert[i] = 1; // above the collar, without the shoulders
    // four strongest of: spine, upper arm, forearm, fist, head
    const w = [[1, 1 - arm - hd], [L ? 2 : 4, arm * up], [L ? 3 : 5, lo - hnd], [L ? 7 : 8, hnd], [6, hd]].sort((a2, b2) => b2[1] - a2[1]).slice(0, 4); const sum = w.reduce((q, e) => q + e[1], 0) || 1;
    for (let j = 0; j < 4; j++) { si[i * 4 + j] = w[j][0]; sw[i * 4 + j] = Math.max(0, w[j][1]) / sum; }
  }
  let eyeZ = 0; for (let i = 0; i < n; i++) if (Math.abs(p.getY(i) - .86 * H) < .02 * H && Math.abs(p.getX(i)) < .08 * H) eyeZ = Math.max(eyeZ, p.getZ(i));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  geo.setAttribute('aHead', new THREE.Float32BufferAttribute(aHead, 1)); if (hands) { const ix = geo.index.array, keep = []; for (let i = 0; i < ix.length; i += 3) if (![0, 1, 2].every(k => armW[ix[i + k]] > .6 && p.getY(ix[i + k]) < wrY - .004 * H)) keep.push(ix[i], ix[i + 1], ix[i + 2]); geo.setIndex(keep); }
  // a copy without the head, for looking out of your own eyes
  const bare = geo.clone(); const ix = geo.index.array, keep = []; for (let i = 0; i < ix.length; i += 3) if (!(headVert[ix[i]] && headVert[ix[i + 1]] && headVert[ix[i + 2]])) keep.push(ix[i], ix[i + 1], ix[i + 2]); bare.setIndex(keep);
  let lo = null; if (G.models[name].lo && !hands) { lo = G.models[name].lo.clone(); const q = lo.attributes.position, S = .05, B = new Map(), k3 = (x, y, z) => Math.floor(x / S) * 73856093 ^ Math.floor(y / S) * 19349663 ^ Math.floor(z / S) * 83492791; for (let i = 0; i < n; i++) { const k = k3(p.getX(i), p.getY(i), p.getZ(i)); (B.get(k) || B.set(k, []).get(k)).push(i); } const N = q.count, a = new Uint16Array(N * 4), b = new Float32Array(N * 4), c = new Float32Array(N); for (let i = 0; i < N; i++) { const x = q.getX(i), y = q.getY(i), z = q.getZ(i); let bd = 9, bi = 0; for (let r = 0; r < 2 && bd === 9; r++) for (let u = -1 - r; u < 2 + r; u++) for (let v = -1 - r; v < 2 + r; v++) for (let w = -1 - r; w < 2 + r; w++) for (const j of B.get(k3(x + u * S, y + v * S, z + w * S)) || []) { const d = (p.getX(j) - x) ** 2 + (p.getY(j) - y) ** 2 + (p.getZ(j) - z) ** 2; if (d < bd) { bd = d; bi = j; } } for (let j = 0; j < 4; j++) { a[i * 4 + j] = si[bi * 4 + j]; b[i * 4 + j] = sw[bi * 4 + j]; } c[i] = aHead[bi]; } lo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(a, 4)); lo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(b, 4)); lo.setAttribute('aHead', new THREE.Float32BufferAttribute(c, 1)); }
  return cache[key] = { geo, lo, bare, wrist, eyeZ, torsoY: torsoBottom, mat: src.material, H, spineY: torsoBottom * .9, sh: [xt * 1.02, shY, shZ], el: [elX, elY, elZ], hand, headY: shY + .06 * H };
}

// returns {root (Object3D at feet), bones, mats, H}
// the mouth of a player opens: below the lips the head turns down around the ears. Shares of the height of the model
export const LIP = .768; const CHIN = .715;
function jaw(geo, H) { if (geo.morphAttributes.position) return; const p = geo.attributes.position, n = p.count, d = new Float32Array(n * 3), hy = .83 * H, hz = -.02 * H, a = .34, ca = Math.cos(a), sa = Math.sin(a); for (let i = 0; i < n; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), w = ss(LIP * H + .006 * H, LIP * H - .008 * H, y) * ss((CHIN - .055) * H, CHIN * H, y) * ss(.02 * H, .075 * H, z) * (1 - ss(.075 * H, .115 * H, Math.abs(x))); if (w <= 0) continue; const dy = y - hy, dz = z - hz; d[i * 3 + 1] = (dy * ca - dz * sa - dy) * w; d[i * 3 + 2] = (dy * sa + dz * ca - dz) * w; }
  geo.morphAttributes.position = [new THREE.Float32BufferAttribute(d, 3)]; geo.morphTargetsRelative = true; }
export function rigged(name, height, handSize) { // handSize: put real hands with fingers on the wrists
  const a = analyse(name, !!handSize); const k = height / a.H; if (handSize && name === 'gorilla') { jaw(a.geo, a.H); jaw(a.bare, a.H); }
  const root = new THREE.Bone(), spine = new THREE.Bone(); root.add(spine); spine.position.y = a.spineY;
  const mk = (s) => { const sh = new THREE.Bone(), el = new THREE.Bone(); spine.add(sh); sh.add(el);
    sh.position.set(s * a.sh[0], a.sh[1] - a.spineY, a.sh[2]); el.position.set(s * a.el[0] - s * a.sh[0], a.el[1] - a.sh[1], a.el[2] - a.sh[2]); return [sh, el]; };
  const [lsh, lel] = mk(-1), [rsh, rel] = mk(1);
  const head = new THREE.Bone(); spine.add(head); head.position.set(0, a.headY - a.spineY, 0);
  const lhd = new THREE.Bone(), rhd = new THREE.Bone(); lel.add(lhd); rel.add(rhd);
  lhd.position.set(-a.wrist[0] + a.el[0], a.wrist[1] - a.el[1], a.wrist[2] - a.el[2]); rhd.position.set(a.wrist[0] - a.el[0], a.wrist[1] - a.el[1], a.wrist[2] - a.el[2]);
  const bones = [root, spine, lsh, lel, rsh, rel, head, lhd, rhd];
  const arm = s => { const sh = new THREE.Vector3(s * a.sh[0], a.sh[1], a.sh[2]), el = new THREE.Vector3(s * a.el[0], a.el[1], a.el[2]), wr = new THREE.Vector3(s * a.wrist[0], a.wrist[1], a.wrist[2]), hd = new THREE.Vector3(s * a.hand[0], a.hand[1], a.hand[2]);
    return { l1: el.distanceTo(sh), l2: wr.distanceTo(el), d1: el.clone().sub(sh).normalize(), d2: wr.clone().sub(el).normalize(), fist: hd.clone().sub(wr) }; };
  const m = rim(a.mat.clone()); const mesh = new THREE.SkinnedMesh(a.geo, m); mesh.add(root); mesh.bind(new THREE.Skeleton(bones));
  mesh.castShadow = true; mesh.frustumCulled = false;
  const g = new THREE.Group(); g.add(mesh); g.scale.setScalar(k);
  let hands = null; if (handSize) { const R = makeHand('R', handSize / k), Lh = makeHand('L', handSize / k); lhd.add(R.g); rhd.add(Lh.g); hands = { L: Lh, R }; } // the model faces +z: your right arm is at x < 0
  const A = { L: arm(1), R: arm(-1) }; if (hands) for (const [q, H] of [[A.L, hands.L], [A.R, hands.R]]) { q.fist.set(0, -.062 * handSize / k, 0); H.along = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.d2.clone().negate()); }
  return { hands, name, g, mesh, bones: { root, spine, lsh, lel, rsh, rel, head, lhd, rhd }, mats: [m], H: height, k, eye: .86 * height, eyeZ: a.eyeZ * k, torso: a.torsoY * k, full: a.geo, bare: a.bare, lo: a.lo, arms: A, l1: A.L.l1, l2: A.L.l2 + A.L.fist.length(), rest: [a.hand[0] * k, a.hand[1] * k, a.hand[2] * k], headY: a.headY, neckY: a.sh[1] + .06 * a.H };
}

// procedural animation; s: {ph, speed(m/s), punch 0..1, punchSide, mode:'walk'|'idle'|'ko'|'crazy'|'flee'|'attack', t}
export function animate(r, s) {
  const b = r.bones, sp = clamp(s.speed / 1.4, 0, 2.4), run = ss(1.8, 4.2, s.speed), go = Math.min(1, sp * 1.5), c = Math.cos(s.ph), S = Math.sin(s.ph);
  const amp = lerp(.25 + .25 * Math.min(sp, 2), .92, run), sw = S * amp * go, pitch = lerp(.12 * Math.min(sp, 1.5), .34, run);
  // knuckle walk and run: the arms swing opposite each other, the elbow folds while the fist travels forward
  const el = lerp(.45, 1.25, run) * Math.min(1, sp), fl = Math.pow(Math.max(0, c), lerp(1, .7, run)) * el, fr = Math.pow(Math.max(0, -c), lerp(1, .7, run)) * el, bk = run * .12; const gt = s.gait && run < .5 && sp > .1 ? GAIT[s.gait] : null, sa = gt?.arms ? gt.arms(S, c, amp * go) : [-sw, sw]; const la = sa[0] + bk - pitch, ra = sa[1] + bk - pitch;
  b.lsh.rotation.set(la, 0, -.05 - run * .07); b.rsh.rotation.set(ra, 0, .05 + run * .07); b.lel.rotation.set(-fl, 0, 0); b.rel.rotation.set(-fr, 0, 0); b.lhd.rotation.set(fl * .35 + run * .1, 0, 0); b.rhd.rotation.set(fr * .35 + run * .1, 0, 0);
  b.spine.rotation.set(pitch + Math.sin(s.t * 1.7) * .02 + run * Math.cos(s.ph * 2) * .045, S * run * .16, S * .05 * Math.min(sp, 1) * (1 - run * .3)); b.head.rotation.set(-pitch * .75, -S * run * .12, 0);
  // the body sinks so far that the lower fist always stays on the ground
  const down = (a, e) => r.l1 * Math.cos(a + pitch) + r.l2 * Math.cos(a + pitch + e); b.root.position.y = Math.max(Math.max(down(la, -fl), down(ra, -fr)) - (r.l1 + r.l2), -.1 * r.H / r.k) + r.H / r.k * (.028 * Math.abs(S) * Math.min(sp, 1) + run * .03 * Math.max(0, Math.sin(s.ph * 2)));
  if (sp < .1) { const br = Math.sin(s.t * 1.6) * .04; b.lsh.rotation.x = br; b.rsh.rotation.x = -br; }
  if (gt) gt.fin(b, s, r.H / r.k);
  if (s.mode === 'flee') { b.head.rotation.y += Math.sin(s.t * 2.1) * .3; b.head.rotation.z = Math.sin(s.t * 7) * .05; b.lsh.rotation.z -= .06; b.rsh.rotation.z += .06; } else b.head.rotation.z = 0;
  if (s.mode === 'crazy') { b.lsh.rotation.set(-2.6 + Math.sin(s.t * 8) * .5, 0, -.4); b.rsh.rotation.set(-2.6 + Math.cos(s.t * 8) * .5, 0, .4); }
  if (s.mode === 'sleepy') { b.spine.rotation.x = .35; b.lsh.rotation.x = .1; b.rsh.rotation.x = .1; }
  if (s.punch > 0) { const k = Math.sin(clamp(s.punch, 0, 1) * Math.PI); const [sh, el] = s.punchSide ? [b.lsh, b.lel] : [b.rsh, b.rel];
    sh.rotation.x = -1.5 * k; sh.rotation.z = (s.punchSide ? .25 : -.25) * k; el.rotation.x = -.9 * (1 - k); b.spine.rotation.y = (s.punchSide ? -.3 : .3) * k; }
  if (s.mode === 'ko') { b.lsh.rotation.set(-.3, 0, -1.2); b.rsh.rotation.set(-.3, 0, 1.2); b.lel.rotation.x = 0; b.rel.rotation.x = 0; b.spine.rotation.set(0, 0, 0); b.head.rotation.set(0, 0, 0); b.root.position.y = 0; }
}

// two-bone IK. The model faces +z, so the player's left arm is the one at x > 0.
// T = where the fist must be (world), rot = world rotation of the fist (rest pose = knuckles down), pole = where the elbow points
const _S = new THREE.Vector3(), _E = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _T = new THREE.Vector3(), _g = new THREE.Quaternion(), _w = new THREE.Vector3();
export function ik(r, side, T, pole, rot) {
  const b = r.bones, left = side === 'L'; const sh = left ? b.rsh : b.lsh, el = left ? b.rel : b.lel, hd = left ? b.rhd : b.lhd; const A = r.arms[side];
  sh.quaternion.identity(); el.quaternion.identity(); hd.quaternion.identity(); sh.scale.setScalar(1); r.g.updateMatrixWorld(true);
  sh.getWorldPosition(_S); const ws = r.g.scale.x; let L1 = A.l1 * ws, L2 = A.l2 * ws;
  _w.copy(T); if (rot) _w.sub(_v.copy(A.fist).multiplyScalar(ws).applyQuaternion(rot)); // wrist goes here so that the fist lands on T
  _d.copy(_w).sub(_S); let d = _d.length(); if (d < 1e-4) return; _d.normalize();
  const st = clamp(d / ((L1 + L2) * .985), 1, 1.45); if (st > 1) { sh.scale.setScalar(st); L1 *= st; L2 *= st; } // long arms stretch instead of falling short
  d = Math.min(d, (L1 + L2) * .999); _T.copy(_S).addScaledVector(_d, d);
  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  _p.copy(pole).sub(_S); _p.addScaledVector(_d, -_p.dot(_d)); if (_p.lengthSq() < 1e-6) _p.set(0, -1, 0); _p.normalize();
  _E.copy(_S).addScaledVector(_d, a).addScaledVector(_p, h);
  sh.parent.getWorldQuaternion(_q).invert(); _v.copy(_E).sub(_S).normalize().applyQuaternion(_q); sh.quaternion.setFromUnitVectors(A.d1, _v);
  sh.updateMatrixWorld(true); sh.getWorldQuaternion(_q).invert(); _v.copy(_T).sub(_E).normalize().applyQuaternion(_q); el.quaternion.setFromUnitVectors(A.d2, _v);
  if (rot) { el.updateMatrixWorld(true); el.getWorldQuaternion(_g).invert(); hd.quaternion.copy(_g).multiply(rot); hd.scale.setScalar(1 / st); } const hn = r.hands?.[side]; if (hn) hn.cuff.quaternion.copy(hd.quaternion).invert().multiply(hn.along);
}
// controller pointing direction -> fist rotation: fingers point where the ray points, thumb side up, palms face each other
const _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
export function fistRotation(side, rayQuat, out) {
  _y.set(0, 0, 1).applyQuaternion(rayQuat); // model +y (wrist -> elbow) = backwards along the ray
  _x.set(0, side === 'L' ? -1 : 1, 0).applyQuaternion(rayQuat); // thumbs point to the middle of the body in the rest pose
  _z.crossVectors(_x, _y); return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

// ---------------- a real walk: a fist that is on the ground stays where it is, the other one reaches for the next place ----------------
const _qf = new THREE.Quaternion(), _qe = new THREE.Quaternion(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _TT = new THREE.Vector3(), _PP = new THREE.Vector3(), _E3 = new THREE.Euler(0, 0, 0, 'YXZ'), TAU = Math.PI * 2, fr = x => x - Math.floor(x);
const cyc = (H, sp) => { const run = ss(1.8, 4.2, sp); return [H * lerp(.74, 1.55, run) * lerp(.8, 1, clamp(sp / 1.1, 0, 1)), lerp(.6, .44, run), run]; };
export function stride(r, sp, dt) { const W = r.wk ||= { ph: Math.random(), go: 0, L: { y: 0 }, R: { y: 0 } }; const [C] = cyc(r.H, sp); if (sp > .12) W.ph = fr(W.ph + Math.min(sp, 9) * dt / C); W.go += ((sp > .12 ? 1 : 0) - W.go) * Math.min(1, dt * 7); return W.ph * TAU + 4.712; }
// weight goes from fist to fist, the shoulders turn with the arms, the head stays calm
export function walkBody(r, sp, turn) { const W = r.wk, b = r.bones, U = r.H / r.k, [, duty, run] = cyc(r.H, sp), g = W.go, a = W.ph * TAU, reach = Math.cos((W.ph - duty / 2) * TAU); b.root.position.x = g * reach * .024 * U; b.root.position.y = -U * lerp(.012, lerp(.034, .06, run), g) + g * U * lerp(.013, .04, run) * Math.cos(2 * a - duty * TAU); const ty = -Math.cos(a) * lerp(.17, .24, run) * g, tz = Math.cos((W.ph - (1 + duty) / 2) * TAU) * .07 * g; b.spine.rotation.y += ty; b.spine.rotation.z += tz - clamp(turn, -3, 3) * .05 * g; b.head.rotation.y -= ty * .85; b.head.rotation.z -= tz * .8; b.head.rotation.x -= .03 * g * Math.cos(2 * a - duty * TAU); }
export function walkArms(r, G3, yaw, vx, vz, sp, dt, wl, wr) { const W = r.wk, H = r.H, [C, duty, run] = cyc(H, sp), sn = Math.sin(yaw), cs = Math.cos(yaw), go = sp > .12, px = G3.x, pz = G3.z; let dx = sn, dz = cs; if (sp > .3) { const l = Math.hypot(vx, vz) || 1; dx = vx / l; dz = vz / l; }
  for (const [k, q, off, w, O] of [['L', 1, 0, wl, W.R], ['R', -1, .5, wr, W.L]]) { const F = W[k], R = r.rest, rx = q * R[0] * (1 + .12 * (1 - run)), rz = R[2] + (go ? .02 * H : 0), ox = px + cs * rx + sn * rz, oz = pz - sn * rx + cs * rz; if (F.x === undefined || Math.hypot(F.x - ox, F.z - oz) > H * 1.25) { F.x = F.ax = ox; F.z = F.az = oz; F.y = 0; F.sw = F.st = 0; }
    let curl = 0; if (go) { F.st = 0; const u = fr(W.ph + off); if (u < duty) { if (F.sw) { F.sw = 0; F.ax = F.x; F.az = F.z; } let ex = F.ax - ox, ez = F.az - oz, l = Math.hypot(ex, ez), m = C * duty * .5 + .1 * H; if (l > m) { F.ax = ox + ex / l * m; F.az = oz + ez / l * m; } F.x = F.ax; F.z = F.az; F.y *= Math.exp(-dt * 26); }
      else { const t = (u - duty) / (1 - duty); if (!F.sw) { F.sw = 1; F.sx = F.x; F.sz = F.z; } const a = (1 - u) * C + duty * C * .47, lx = ox + dx * a, lz = oz + dz * a, e = t * t * (3 - 2 * t); F.x = lerp(F.sx, lx, e); F.z = lerp(F.sz, lz, e); F.y = Math.sin(Math.PI * Math.pow(t, .8)) * H * lerp(.075, .17, run); curl = Math.sin(Math.PI * t); } }
    else { const l = Math.hypot(F.x - ox, F.z - oz); if (!F.st && (F.sw || l > .09 * H) && !(O.st > 0 && O.st < 1)) { F.st = .001; F.sx = F.x; F.sz = F.z; F.sy = F.y; F.sw = 0; } if (F.st > 0) { F.st += dt / .3; const t = Math.min(1, F.st), e = t * t * (3 - 2 * t); F.x = lerp(F.sx, ox, e); F.z = lerp(F.sz, oz, e); F.y = lerp(F.sy || 0, 0, e) + Math.sin(Math.PI * t) * H * .05; curl = Math.sin(Math.PI * t) * .6; if (t >= 1) { F.st = 0; F.ax = F.x; F.az = F.z; F.y = 0; } } else { F.ax = F.x; F.az = F.z; F.y *= Math.exp(-dt * 12); } }
    if (w < .02) continue; const b = r.bones, sh = q > 0 ? b.rsh : b.lsh, el = q > 0 ? b.rel : b.lel, hd = q > 0 ? b.rhd : b.lhd; _qf.copy(sh.quaternion); _qe.copy(el.quaternion); _q1.copy(hd.quaternion); _TT.set(F.x, R[1] + F.y, F.z); _PP.set(px + cs * rx * 2.1 - dx * .8 * H, H * .52, pz - sn * rx * 2.1 - dz * .8 * H); _q2.setFromEuler(_E3.set(curl * .75, yaw, q * -.06)); ik(r, k, _TT, _PP, _q2); if (w < .98) { sh.quaternion.copy(_qf.slerp(sh.quaternion, w)); el.quaternion.copy(_qe.slerp(el.quaternion, w)); hd.quaternion.copy(_q1.slerp(hd.quaternion, w)); sh.scale.lerpVectors(ONE, sh.scale, w); } } }
const ONE = new THREE.Vector3(1, 1, 1); export function restArms(r) { const b = r.bones; b.lsh.scale.set(1, 1, 1); b.rsh.scale.set(1, 1, 1); b.lhd.scale.set(1, 1, 1); b.rhd.scale.set(1, 1, 1); b.root.position.x = 0; if (r.wk) r.wk.L.x = r.wk.R.x = undefined; }

// whole body from a head and two hands (your own and your friend's gorilla use the same code)
const _eu = new THREE.Euler(), _r = new THREE.Vector3(), _b = new THREE.Vector3(), _pl = new THREE.Vector3(), _h = new THREE.Vector3();
export function poseBody(r, head, feet, yaw, hL, hR, dt) {
  const torso = r.eye - r.torso, room = head.y - feet - .12; const want = room < torso ? Math.acos(clamp(room / torso, .15, 1)) : 0; r.lean = (r.lean || 0) + (want - (r.lean || 0)) * Math.min(1, dt * 12); // crouching: lean over the knuckles, never sink into the ground
  r.g.quaternion.setFromEuler(_eu.set(r.lean, yaw + Math.PI, 0, 'YXZ')); r.g.position.copy(head).sub(_h.set(0, r.eye, r.eyeZ).applyQuaternion(r.g.quaternion)); r.g.updateMatrixWorld(true);
  _r.set(Math.cos(yaw), 0, -Math.sin(yaw)); _b.set(Math.sin(yaw), 0, Math.cos(yaw));
  for (const [k, h, s] of [['L', hL, -1], ['R', hR, 1]]) { _pl.copy(head).addScaledVector(_r, s * 1.1).addScaledVector(_b, .45); _pl.y -= .8; if (h) ik(r, k, h.pos, _pl, h.rot); else { _h.copy(head).addScaledVector(_r, s * .42).addScaledVector(_b, -.1); _h.y = feet + .12; ik(r, k, _h, _pl, null); } }
}
