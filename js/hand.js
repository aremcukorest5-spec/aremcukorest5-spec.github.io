// Your hands: real fingers. Grip bends the middle, ring and little finger, the trigger bends the index finger, the face buttons bend the thumb.
import { THREE, clamp } from './core.js';
import { HAND } from './handdata.js';

let geoR = null, geoL = null;
function decode() {
  const s = atob(HAND.data), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); const n = HAND.n, d = new DataView(u.buffer); let o = 0;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), J = new Uint16Array(n * 4), W = new Float32Array(n * 4), T = new Uint16Array(HAND.t * 3);
  for (let i = 0; i < n * 3; i++, o += 2) P[i] = d.getInt16(o, true) / 32767 * HAND.s; for (let i = 0; i < n * 3; i++, o++) N[i] = d.getInt8(o) / 127; for (let i = 0; i < n * 3; i++, o++) C[i] = (u[o] / 255) ** 2; for (let i = 0; i < n * 4; i++, o++) J[i] = u[o]; for (let i = 0; i < n * 4; i++, o++) W[i] = u[o] / 255; for (let i = 0; i < T.length; i++, o += 2) T[i] = d.getUint16(o, true);
  for (let i = 0; i < n; i++) { const q = W[i * 4] + W[i * 4 + 1] + W[i * 4 + 2] + W[i * 4 + 3] || 1; for (let k = 0; k < 4; k++) W[i * 4 + k] /= q; }
  const mk = (m) => { const g = new THREE.BufferGeometry(), p = P.slice(), nn = N.slice(), t = T.slice(); if (m < 0) { for (let i = 0; i < n; i++) { p[i * 3] *= -1; nn[i * 3] *= -1; } for (let i = 0; i < t.length; i += 3) { const a = t[i]; t[i] = t[i + 1]; t[i + 1] = a; } }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('skinIndex', new THREE.BufferAttribute(J, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4)); g.setIndex(new THREE.BufferAttribute(t, 1)); return g; };
  geoR = mk(1); geoL = mk(-1);
}
// bend of the three joints when a finger is fully closed; the thumb folds across the palm
const CURL = { t: [.42, .78, 1.0], i: [1.25, 1.65, .95], m: [1.35, 1.72, 1.0], r: [1.38, 1.72, 1.0], p: [1.4, 1.68, .95] }, REST = { t: .12, i: .17, m: .24, r: .28, p: .3 };
export const FINGERS = ['t', 'i', 'm', 'r', 'p'];
// side 'L' | 'R'; size = scale of the human-sized hand
export function makeHand(side, size) {
  if (!geoR) decode(); const m = side === 'L' ? -1 : 1, g = new THREE.Group(); g.scale.setScalar(size); const B = HAND.bones, bones = Array.from({ length: B.length + 1 }, () => new THREE.Bone()); const at = i => new THREE.Vector3(B[i][0] * m, B[i][1], B[i][2]);
  FINGERS.forEach((f, k) => { for (let j = 0; j < 3; j++) { const i = 1 + k * 3 + j, par = j ? i - 1 : 0; bones[i].position.copy(at(i)).sub(at(par)); bones[par].add(bones[i]); } });
  const cuff = bones[B.length]; bones[0].add(cuff); // the stump: turned back so that it stays inside the forearm
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#ffffff', emissiveIntensity: 0 }); mat.emissive.set('#1a1818'); mat.emissiveIntensity = 1; const mesh = new THREE.SkinnedMesh(side === 'L' ? geoL : geoR, mat); mesh.add(bones[0]); mesh.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(bones)); mesh.frustumCulled = false; g.add(mesh);
  const tips = HAND.tips.map((t, k) => { const o = new THREE.Object3D(); o.position.set(t[0] * m, t[1], t[2]).sub(at(3 + k * 3)); bones[3 + k * 3].add(o); return o; });
  // axis that folds the thumb over the palm
  const d = at(2).sub(at(1)).normalize(), ax = new THREE.Vector3().crossVectors(d, new THREE.Vector3(-.55 * m, -.2, -.8)).normalize();
  const H = { g, cuff, mesh, mat, bones, tips, side, cur: { ...REST }, ax, m }; pose(H, H.cur); return H;
}
export function pose(H, c) { const m = H.m; FINGERS.forEach((f, k) => { const v = c[f], a = CURL[f]; for (let j = 0; j < 3; j++) { const b = H.bones[1 + k * 3 + j]; if (f === 't') b.quaternion.setFromAxisAngle(H.ax, a[j] * v); else b.rotation.set(a[j] * (j ? v : v * (.55 + .45 * v)), 0, j ? 0 : m * (1 - v) * { i: .05, m: 0, r: -.03, p: -.07 }[f] - m * v * { i: .1, m: .015, r: -.07, p: -.17 }[f]); } }); }
// smooth towards the wanted bend; `want` has any of t,i,m,r,p in 0..1
export function moveFingers(H, want, dt) { const k = 1 - Math.exp(-22 * dt); for (const f of FINGERS) H.cur[f] += ((want[f] ?? 0) * (1 - REST[f]) + REST[f] * (want.flat ? 1 - want.flat : 1) - H.cur[f]) * k; pose(H, H.cur); }
export function bloodyHand(H, v) { v = clamp(v, 0, 1); v *= .9; const f = H.fur; H.mat.color.setRGB((1 + .55 * v) * (f ? f.r : 1), (1 - .9 * v) * (f ? f.g : 1), (1 - .88 * v) * (f ? f.b : 1)); H.mat.emissive.setRGB(.012 + .008 * v, .011 * (1 - v), .011 * (1 - v)); }
