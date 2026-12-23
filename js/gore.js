// Wounds: a punch in the belly spills the guts, a punch in the chest opens a bleeding hole with a beating heart that can be torn out.
// A body can be lifted by the torso; the other hand pulls the head off together with the spine.
// The holes are real: the body shader cuts them out of the skin and a flesh bowl sits behind. Phone > settings switches all of this off.
import { G, THREE, mat, lam, canvasTex, noise, clamp, lerp } from './core.js';
import { rigged } from './rig.js';
import { NPCS, ST, bloodDecal, bloodDrop, bloodBurst } from './npc.js';
import { itemMesh, dropItem } from './items.js';

export const W = { guts: 1, chest: 2, torn: 4, stun: 8, head: 16 }; // bits of n.w
export const goreOn = () => G.settings?.gore !== false;
const V = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3(), Q = new THREE.Quaternion(), M4 = new THREE.Matrix4();

// ---------------- skin that can be torn open ----------------
export function woundable(m) {
  const u = m.userData.wound = { uW: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uWz: { value: new THREE.Vector2() }, uRun: { value: new THREE.Vector2() }, uPart: { value: 0 }, uNk: { value: new THREE.Vector2(0, 1) } }; // uPart: 0 everything, 1 only the head, -1 without the head
  m.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = 'varying vec3 vBind; varying float vHead; attribute float aHead;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = position; vHead = aHead;');
    s.fragmentShader = 'varying vec3 vBind; varying float vHead; uniform vec4 uW[2]; uniform vec2 uWz, uRun; uniform float uPart; uniform vec2 uNk; float fl(float a, float b, float x) { return 1. - smoothstep(b, a, x); }\n' + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
    { vec3 bl = vec3(.085, .0015, .002); float hq = vHead + .035 * sin(vBind.x * 71.) + .03 * sin(vBind.z * 83.); if (uPart > .5 && hq < .5 || uPart < -.5 && hq > .5) discard; if (uPart != 0.) { float dn = max(0., (vBind.y - uNk.x) / uNk.y * uPart), n = .5 + .5 * sin(vBind.x * 39. + vBind.z * 23. + sin(vBind.y * 11.)); diffuseColor.rgb = mix(diffuseColor.rgb, bl, .94 * fl(.035 + .1 * n, .01 + .05 * n, dn) * fl(.19, .1, abs(vBind.x) / uNk.y)); }
      for (int i = 0; i < 2; i++) { vec4 w = uW[i]; if (w.z <= 0. || vBind.z < (i == 0 ? uWz.x : uWz.y)) continue; vec2 d = (vBind.xy - w.xy) / w.zw; float a = atan(d.y, d.x), r = length(d) * (1. + .07 * sin(a * 5. + float(i)) + .05 * sin(a * 11. + 2.));
        if (r < 1.) discard; float run = i == 0 ? uRun.x : uRun.y, n = .5 + .5 * sin(vBind.x * 41. + sin(vBind.y * 9.)), len = max(.01, (1.5 + 4.5 * n) * run);
        float e = fl(1.6, 1.02, r) * .95, st = d.y < 0. ? fl(1.05, .7, abs(d.x)) * fl(len, len * .6, -d.y) * smoothstep(.2, .45, n) : 0.; diffuseColor.rgb = mix(diffuseColor.rgb, bl, max(e, st * .92) * min(1., run * 6.)); } }`); };
  m.customProgramCacheKey = () => 'wound'; return u;
}

// where chest and belly are on every body, measured on the mesh itself
const info = {};
function zones(r, name) {
  if (info[name]) return info[name]; const H = r.H / r.k, tb = r.torso / r.k, sy = r.bones.spine.position.y, sh = sy + r.bones.lsh.position.y;
  const body = new THREE.Mesh(r.full, new THREE.MeshBasicMaterial()), rc = new THREE.Raycaster(), D = new THREE.Vector3(0, 0, -1);
  const mk = (i, y, rx, ry) => { const N = 30, rim = []; for (let k = 0; k < N; k++) { const a = k / N * Math.PI * 2, q = 1 / (1 + .07 * Math.sin(a * 5 + i) + .05 * Math.sin(a * 11 + 2)); rim.push(new THREE.Vector3(Math.cos(a) * rx * H * q, y + Math.sin(a) * ry * H * q, NaN)); rc.set(V.set(rim[k].x, rim[k].y, 9 * H), D); const h = rc.intersectObject(body)[0]; if (h) rim[k].z = h.point.z; }
    const zs = rim.map(p => p.z).filter(z => z === z).sort((a, b) => a - b), md = zs[zs.length >> 1] ?? 0; const z = rim.map((p, k) => { const w = [-2, -1, 0, 1, 2].map(o => rim[(k + o + N) % N].z).filter(q => q === q).sort((a, b) => a - b); return w.length ? clamp(w[w.length >> 1], md - .05 * H, md + .05 * H) : md; }); rim.forEach((p, k) => p.z = z[k]);
    return { y, rx: rx * H, ry: ry * H, rim, z: md, zmin: Math.min(...z) - .045 * H }; };
  // the neck: where the cut goes, how wide it is there
  const ny = r.neckY, P = r.full.attributes.position, HD = r.full.attributes.aHead, ix = r.full.index.array, cut = []; for (let i = 0; i < ix.length; i += 3) for (let k = 0; k < 3; k++) { const a = ix[i + k], b = ix[i + (k + 1) % 3], ha = HD.getX(a) - .5, hb = HD.getX(b) - .5; if (ha * hb < 0) { const t = ha / (ha - hb); cut.push([lerp(P.getX(a), P.getX(b), t), lerp(P.getY(a), P.getY(b), t), lerp(P.getZ(a), P.getZ(b), t)]); } }
  const near = cut.filter(q => Math.abs(q[0]) < .15 * H), mid = f => { const v = near.map(f).sort((a, b) => a - b); return q => v.length ? v[Math.min(v.length - 1, Math.floor(q * v.length))] : 0; }; const qx = mid(q => Math.abs(q[0])), qz = mid(q => q[2]), qy = mid(q => q[1]);
  const neck = { y: near.length ? qy(.5) : ny, z: (qz(.06) + qz(.94)) / 2, rx: Math.max(.06 * H, qx(.86)), rz: Math.max(.05 * H, (qz(.94) - qz(.06)) / 2) };
  return info[name] = { neck, H, tb, sh, sy, mid: lerp(tb, sh, .53), chest: mk(0, lerp(tb, sh, .76), .07, .077), belly: mk(1, lerp(tb, sh, .3), .07, .046) };
}
// which part of the torso is at this world point: 'c' chest, 'b' belly, null = somewhere else (head, back, too far)
export function zoneAt(n, p, far = .34) { if (!n.rig || !n.zi) return null; const I = n.zi; V.copy(p); n.rig.bones.spine.worldToLocal(V); const x = V.x / I.H, y = V.y + I.sy, z = V.z / I.H; if (z < -.03 || z > far || Math.abs(x) > .27 || y < I.tb - .07 * I.H || y > I.sh + .05 * I.H) return null; return y > I.mid ? 'c' : 'b'; }
// a fist flies on to the skin: the part it is heading for counts, not the height where it came into reach
const PT = new THREE.Vector3(), DR = new THREE.Vector3();
export function hitZone(n, p, v) { if (!n.rig || !n.zi) return null; DR.copy(v).normalize(); for (let k = 0; k < .5; k += .03) { const z = zoneAt(n, PT.copy(p).addScaledVector(DR, k), .08); if (z) return z; } return zoneAt(n, p); }
export function prepare(n) { if (!n.rig) return; n.rig.headRest = n.rig.bones.head.position.clone(); n.zi = zones(n.rig, n.m); n.wu = n.mats.map(woundable); }

// ---------------- hole: flesh bowl, torn lip, broken ribs ----------------
const flesh = () => lam({ vertexColors: true, side: THREE.DoubleSide, emissive: '#3a0404', emissiveIntensity: .35 });
function hole(Z, H, ribs) {
  const g = new THREE.Group(), N = Z.rim.length, R = 7, pos = [], col = [], ix = [], deep = Math.min(...Z.rim.map(p => p.z)) - .085 * H; const c1 = new THREE.Color('#160203'), c2 = new THREE.Color('#6a100c'), c = new THREE.Color();
  for (let j = 0; j <= R; j++) for (let k = 0; k < N; k++) { const f = j / R, p = Z.rim[k], w = 1.05; pos.push(p.x * f * w, Z.y + (p.y - Z.y) * f * w, lerp(deep, p.z - .004 * H, Math.pow(f, 3.2)) + Math.sin(k * 2.1 + j * 1.7) * .004 * H * (1 - f)); c.copy(c1).lerp(c2, Math.pow(f, 1.6) * (.75 + .25 * Math.sin(k * 3.3 + j))); col.push(c.r, c.g, c.b); if (j < R) { const a = j * N + k, b = j * N + (k + 1) % N; ix.push(a, a + N, b, b, a + N, b + N); } }
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); bg.setIndex(ix); bg.computeVertexNormals(); g.add(new THREE.Mesh(bg, flesh()));
  const lip = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Z.rim.map(p => p.clone().setZ(p.z + .001 * H)), true), 72, .0085 * H, 6, true); { const a = lip.attributes.position, nn = lip.attributes.normal; for (let i = 0; i < a.count; i++) { const s = (Math.sin(a.getX(i) * 90 / H + a.getY(i) * 61 / H) + Math.sin(i * .9)) * .0032 * H; a.setXYZ(i, a.getX(i) + nn.getX(i) * s, a.getY(i) + nn.getY(i) * s, a.getZ(i) + nn.getZ(i) * s); } lip.computeVertexNormals(); } g.add(new THREE.Mesh(lip, mat('#7d1310', { emissive: '#3a0404', emissiveIntensity: .4 })));
  if (ribs) for (const [a, l] of [[.32, .5], [-.22, .62], [Math.PI - .3, .55], [Math.PI + .25, .45]]) { const p = Z.rim[Math.round(((a + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI) * N) % N]; const s = new THREE.Vector3(p.x * 1.1, p.y, p.z - .026 * H), e = new THREE.Vector3(p.x * (1 - l), Z.y + (p.y - Z.y) * .8, p.z - .05 * H); const t = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([s, s.clone().lerp(e, .5).setZ(p.z - .028 * H), e]), 8, .0085 * H, 6), mat('#d8c39b')); g.add(t); const tip = new THREE.Mesh(new THREE.ConeGeometry(.0085 * H, .02 * H, 5), mat('#a8452f')); tip.position.copy(e); tip.rotation.z = p.x > 0 ? Math.PI / 2 : -Math.PI / 2; g.add(tip); }
  return g;
}
function heartMesh(h) { const s = G.models.heart, k = h / s.size.y, o = s.scene.clone(true), g = new THREE.Group(), c = s.box.getCenter(new THREE.Vector3()); o.position.copy(c).multiplyScalar(-k); o.scale.setScalar(k); g.add(o); o.traverse(q => { if (q.isMesh) q.material = organ(q.material); }); const w = new THREE.Group(); w.add(g); return w; }
const organC = new Map(); function organ(m) { let q = organC.get(m); if (!q) { q = m.clone(); q.emissive = new THREE.Color('#ffffff'); q.emissiveMap = m.map; q.emissiveIntensity = m.map ? .22 : .03; organC.set(m, q); } return q; }
const pulse = (t, rate) => { const p = (t * rate) % 1, a = p / .07, b = (p - .24) / .08; return Math.exp(-a * a) + Math.exp(-(((p - 1) / .07) ** 2)) + .55 * Math.exp(-b * b); }; // lub-dub

// ---------------- guts: your model bends along a chain, a loose loop hangs next to it ----------------
const SEG = 5, ROPE = 13; let gutGeo = null, gutMat = null, ropeMat = null;
function gutGeometry() {
  if (gutGeo) return gutGeo; let src = null; const M = G.models.guts; M.scene.updateMatrixWorld(true); M.scene.traverse(o => { if (o.isMesh && !src) src = o; }); const g = src.geometry.clone(); g.applyMatrix4(src.matrixWorld); const b = M.box, k = 1 / M.size.y, cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2, p = g.attributes.position, n = p.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { const y = (p.getY(i) - b.max.y) * k, f = -y, t = clamp(f / .3, 0, 1), tp = .42 + .58 * t * t * (3 - 2 * t); p.setXYZ(i, (p.getX(i) - cx) * k * .8 * tp, y, (p.getZ(i) - cz) * k * (.6 + .4 * tp)); const q = clamp(f * SEG, 0, SEG - .001), a = Math.floor(q), r = q - a, s = r * r * (3 - 2 * r); si[i * 4] = a; si[i * 4 + 1] = a + 1; sw[i * 4] = 1 - s; sw[i * 4 + 1] = s; }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); gutMat = src.material.clone(); gutMat.emissive = new THREE.Color('#ffffff'); gutMat.emissiveMap = gutMat.map; gutMat.emissiveIntensity = gutMat.map ? .18 : .03; return gutGeo = g;
}
function chain(n, len) { return { p: Array.from({ length: n }, () => new THREE.Vector3()), o: Array.from({ length: n }, () => new THREE.Vector3()), len, fresh: true }; }
// F = frame of the wound: at (world point), f = out of the body, u = up along the body, s = sideways
function stepChain(c, F, seg, dt, lying, rad, spread) {
  const N = c.p.length; if (c.fresh || c.p[0].distanceTo(F.at) > 2.5) { c.fresh = false; c.p.forEach((p, i) => { p.copy(F.at).addScaledVector(F.f, .03 + i * .012).addScaledVector(F.u, -i * .01); c.o[i].copy(p).addScaledVector(F.f, -.045 * Math.random() - .015).addScaledVector(F.s, spread * .012 * (Math.random() - .3)); }); }
  const gy = G.groundAt(F.at.x, F.at.z, F.at.y + .2), h = 1 / 90, steps = Math.min(5, Math.max(1, Math.round(dt / h)));
  for (let s = 0; s < steps; s++) {
    for (let i = 1; i < N; i++) { const p = c.p[i], o = c.o[i]; V.copy(p).sub(o).multiplyScalar(p.y < gy + rad + .004 ? .8 : .982); o.copy(p); if (V.length() > .12) V.setLength(.12); p.add(V); p.y -= 9.8 * h * h; if (lying) p.addScaledVector(F.s, spread * 3.2 * h * h).addScaledVector(F.u, -2.5 * h * h); }
    for (let it = 0; it < 7; it++) {
      c.p[0].copy(F.at); c.p[1].copy(F.at).addScaledVector(F.f, seg * .72).addScaledVector(F.u, lying ? 0 : -seg * .55);
      for (let i = 1; i < N; i++) { const a = c.p[i - 1], b = c.p[i]; V.copy(b).sub(a); const d = V.length() || 1e-4, k = (d - seg) / d * (i <= 2 ? 1 : .5); if (i > 2) a.addScaledVector(V, k); b.addScaledVector(V, -k); }
      for (let i = 2; i < N; i++) { const a = c.p[i - 2], b = c.p[i]; V.copy(b).sub(a); const d = V.length() || 1e-4; if (d < seg * 1.6) { if (d < .004) V.set(Math.sin(i * 9.1), .2, Math.cos(i * 9.1)); const k = (seg * 1.6 - d) * .5 / (V.length() || 1); if (i > 2) a.addScaledVector(V, -k); b.addScaledVector(V, k); } } // a gut bends, it doesn't fold flat
      for (let i = 2; i < N; i++) { const p = c.p[i]; V.copy(p).sub(F.at); const out = V.dot(F.f), up = V.dot(F.u), sd = Math.abs(V.dot(F.s)); if (up > -F.low && up < F.high && sd < F.wide && out < rad * .8 && out > -.5) p.addScaledVector(F.f, (rad * .8 - out) * .6); if (p.y < gy + rad) p.y = gy + rad; } } }
}
function makeGuts(n) {
  const geo = gutGeometry(), bones = [], inv = []; for (let i = 0; i <= SEG; i++) { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; bones.push(b); inv.push(new THREE.Matrix4().makeTranslation(0, i / SEG, 0)); }
  const mesh = new THREE.SkinnedMesh(geo, gutMat); mesh.bind(new THREE.Skeleton(bones, inv), new THREE.Matrix4()); mesh.frustumCulled = false; G.scene.add(mesh);
  ropeMat ||= lam({ map: canvasTex(64, 256, (x, w, h) => { x.fillStyle = '#d98682'; x.fillRect(0, 0, w, h); noise(x, w, h, ['#e9a6a0', '#b9514d', '#c96a64'], 900, 4); for (let i = 0; i < 16; i++) { x.fillStyle = '#8f2c2b55'; x.fillRect(0, i * 16 + Math.sin(i * 7) * 3, w, 4); x.fillStyle = '#ffd9d055'; x.fillRect(0, i * 16 + 8, w, 2); } }, [1, 5]), emissive: '#5a1210', emissiveIntensity: .35 });
  const K = 8, g = new THREE.BufferGeometry(), N = ROPE; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * (K + 1) * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N * (K + 1) * 3), 3)); const uv = new Float32Array(N * (K + 1) * 2), ix = []; for (let i = 0; i < N; i++) for (let k = 0; k <= K; k++) { const a = i * (K + 1) + k; uv[a * 2] = k / K; uv[a * 2 + 1] = i / (N - 1); if (i < N - 1 && k < K) ix.push(a, a + 1, a + K + 1, a + 1, a + K + 2, a + K + 1); } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(ix);
  const rope = new THREE.Mesh(g, ropeMat); rope.frustumCulled = false; G.scene.add(rope); return { mesh, bones, rope, K, a: chain(SEG + 1), b: chain(ROPE), grow: 0 };
}
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), SC = new THREE.Vector3();
function updateGuts(n, S, dt) {
  const I = n.zi, r = n.rig, k = r.k, B = I.belly, u = S.guts; u.grow = Math.min(1, u.grow + dt * 2.6); const e = 1 - Math.pow(1 - u.grow, 3), L = .37 * r.H * (.3 + .7 * e), lying = n.st === ST.ko, sp = r.bones.spine; sp.getWorldQuaternion(Q);
  const F = S.F ||= { at: new THREE.Vector3(), f: new THREE.Vector3(), u: new THREE.Vector3(), s: new THREE.Vector3() }; F.f.set(0, 0, 1).applyQuaternion(Q); F.u.set(0, 1, 0).applyQuaternion(Q); F.s.set(1, 0, 0).applyQuaternion(Q); F.low = (B.y - I.tb) * k + .03; F.high = .5 * r.H; F.wide = .17 * r.H;
  sp.localToWorld(F.at.set(0, B.y - I.sy, B.z - .02 * I.H)); stepChain(u.a, F, L / SEG, dt, lying, .062 * r.H / 1.7, 1);
  const p = u.a.p; for (let i = 0; i <= SEG; i++) { Y.copy(p[Math.max(0, i - 1)]).sub(p[Math.min(SEG, i + 1)]).normalize(); const al = Math.abs(F.f.dot(Y)); Z.copy(F.f).multiplyScalar(1 - al).addScaledVector(UP, al * (F.f.y > .5 ? .2 : 1)); X.crossVectors(Y, Z); if (X.lengthSq() < 1e-5) X.copy(F.s); X.normalize(); Z.crossVectors(X, Y); u.bones[i].matrixWorld.makeBasis(X, Y, Z).scale(SC.setScalar(L)).setPosition(p[i]); }
  sp.localToWorld(F.at.set(.022 * I.H, B.y - I.sy - .01 * I.H, B.z - .015 * I.H)); const rl = .62 * r.H * (.15 + .85 * e), rr = .0175 * r.H; stepChain(u.b, F, rl / (ROPE - 1), dt, lying, rr * 1.4, -1);
  const q = u.b.p, P = u.rope.geometry.attributes.position, NN = u.rope.geometry.attributes.normal, K = u.K; X.copy(F.s); for (let i = 0; i < ROPE; i++) { Y.copy(q[Math.min(ROPE - 1, i + 1)]).sub(q[Math.max(0, i - 1)]).normalize(); X.addScaledVector(Y, -X.dot(Y)); if (X.lengthSq() < 1e-5) X.set(Y.y, -Y.x, .01); X.normalize(); Z.crossVectors(X, Y); const rad = rr * (1 + .16 * Math.sin(i * 2.4)) * (i === ROPE - 1 ? .35 : 1); for (let j = 0; j <= K; j++) { const a = j / K * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), d = i * (K + 1) + j; V.copy(X).multiplyScalar(c).addScaledVector(Z, s); NN.setXYZ(d, V.x, V.y, V.z); P.setXYZ(d, q[i].x + V.x * rad, q[i].y + V.y * rad, q[i].z + V.z * rad); } } P.needsUpdate = NN.needsUpdate = true;
}

// ---------------- the head with the spine ----------------
const heads = {}, SP = 9, SPL = .8; let spGeo = null, spMat = null; // SPL: length of the spine in body heights x .55
function headGeo(name) { // only the head, origin in the neck
  if (heads[name]) return heads[name]; const r0 = rigged(name, 1), Z = zones(r0, name), src = r0.full, g = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv', 'aHead', 'color']) if (src.attributes[k]) g.setAttribute(k, src.attributes[k]); const h = src.attributes.aHead, ix = src.index.array, keep = []; for (let i = 0; i < ix.length; i += 3) if (h.getX(ix[i]) > .4 || h.getX(ix[i + 1]) > .4 || h.getX(ix[i + 2]) > .4) keep.push(ix[i], ix[i + 1], ix[i + 2]); g.setIndex(keep); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, Z.neck.y + .15 * Z.H, 0), .4 * Z.H);
  return heads[name] = { g, Z, mat: r0.mats[0] };
}
function stump(Z, up) { // raw flesh with a bit of bone in the middle
  const N = 26, R = 6, H = Z.H, k = Z.neck, pos = [], col = [], ix = [], c = new THREE.Color(), c1 = new THREE.Color('#2a0404'), c2 = new THREE.Color('#7d1512'); for (let j = 0; j <= R; j++) for (let i = 0; i < N; i++) { const a = i / N * 6.2832, f = j / R, w = 1 + .06 * Math.sin(a * 5) + .04 * Math.sin(a * 9 + 1); pos.push(Math.cos(a) * k.rx * f * w, up * ((1 - f * f) * .02 + .006 * Math.sin(i * 2.7 + j * 2.1) * (1 - f) - .012 * f) * H, k.z + Math.sin(a) * k.rz * f * w); c.copy(c1).lerp(c2, .35 + .65 * Math.abs(Math.sin(i * 1.9 + j * 2.6))); col.push(c.r, c.g, c.b); if (j < R) { const q = j * N + i, u = j * N + (i + 1) % N; ix.push(q, u, q + N, u, u + N, q + N); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(ix); g.computeVertexNormals(); const o = new THREE.Group(); o.add(new THREE.Mesh(g, flesh())); const hole = new THREE.Mesh(new THREE.TorusGeometry(.021 * H, .009 * H, 7, 14), mat('#d6bf98')); hole.rotation.x = Math.PI / 2; hole.position.set(0, up * .022 * H, k.z - k.rz * .25); o.add(hole); const dark = new THREE.Mesh(new THREE.CylinderGeometry(.018 * H, .018 * H, .02 * H, 12), mat('#1a0303')); dark.position.copy(hole.position); dark.position.y -= up * .006 * H; o.add(dark); return o;
}
function headMesh(name, h, tint, cap) { // h: height of the body it came from
  const q = headGeo(name), k = h / q.Z.H, m = q.mat.clone(); m.side = THREE.DoubleSide; if (tint) m.color.copy(tint); m.emissive = new THREE.Color('#ffffff'); m.emissiveMap = m.map; m.emissiveIntensity = m.map ? .12 : 0; const u = woundable(m); u.uPart.value = 1; u.uNk.value.set(q.Z.neck.y, q.Z.H); const o = new THREE.Group(), i = new THREE.Group(); o.add(i); i.scale.setScalar(k); i.position.set(0, -q.Z.neck.y * k, 0); i.add(new THREE.Mesh(q.g, m)); const s = stump(q.Z, -1); s.position.y = q.Z.neck.y; i.add(s); if (cap) { const c = G.copCap(q.Z.H * k); c.scale.setScalar(1 / k); c.position.set(0, (h - .1) / k, .015 / k); i.add(c); } o.userData.k = k; o.userData.Z = q.Z; return o;
}
function spineGeometry() {
  if (spGeo) return spGeo; let src = null; const M = G.models.spine; M.scene.updateMatrixWorld(true); M.scene.traverse(o => { if (o.isMesh && !src) src = o; }); const q = src.geometry.clone(); q.applyMatrix4(src.matrixWorld); const b = M.box, k = 1 / M.size.y, cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2, p = q.attributes.position, n = p.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { const y = (p.getY(i) - b.max.y) * k; p.setXYZ(i, (p.getX(i) - cx) * k, y, (p.getZ(i) - cz) * k); const f = clamp(-y * SP, 0, SP - .001), a = Math.floor(f), e = f - a, s = e * e * (3 - 2 * e); si[i * 4] = a; si[i * 4 + 1] = a + 1; sw[i * 4] = 1 - s; sw[i * 4 + 1] = s; }
  q.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); q.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); spMat = src.material.clone(); spMat.emissive = new THREE.Color('#ffffff'); spMat.emissiveMap = spMat.map; spMat.emissiveIntensity = spMat.map ? .2 : .03; return spGeo = q;
}
// a spine that hangs from a head. at(): matrix of the head; out: how far it has left the body (null = free)
function makeSpine(L) {
  const geo = spineGeometry(), bones = [], inv = []; for (let i = 0; i <= SP; i++) { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; bones.push(b); inv.push(new THREE.Matrix4().makeTranslation(0, i / SP, 0)); } const mesh = new THREE.SkinnedMesh(geo, spMat); mesh.bind(new THREE.Skeleton(bones, inv), new THREE.Matrix4()); mesh.frustumCulled = false; G.scene.add(mesh);
  const p = bones.map(() => new THREE.Vector3()), o = bones.map(() => new THREE.Vector3()), seg = L / SP, base = new THREE.Vector3(), dn = new THREE.Vector3(), f = new THREE.Vector3(), hq = new THREE.Quaternion(); let fresh = true;
  const skin = () => { for (let i = 0; i <= SP; i++) { Y.copy(p[Math.max(0, i - 1)]).sub(p[Math.min(SP, i + 1)]).normalize(); X.crossVectors(Y, f); if (X.lengthSq() < 1e-4) X.set(1, 0, 0).applyQuaternion(hq); X.normalize(); Z.crossVectors(X, Y); bones[i].matrixWorld.makeBasis(X, Y, Z).scale(SC.setScalar(L)).setPosition(p[i]); } };
  const start = hd => { hd.updateWorldMatrix(true, false); hd.getWorldQuaternion(hq); hd.localToWorld(base.set(0, .015, (hd.userData.Z.neck.z - hd.userData.Z.neck.rz * .25) * hd.userData.k)); dn.set(0, -1, 0).applyQuaternion(hq); f.set(0, 0, 1).applyQuaternion(hq); };
  return { mesh, p, L, dispose() { G.scene.remove(mesh); mesh.skeleton.dispose(); },
    slide(hd, neck, axis, d) { start(hd); for (let i = 0; i <= SP; i++) { const s = i * seg; if (s < d) p[i].copy(base).lerp(neck, s / d); else p[i].copy(neck).addScaledVector(axis, -(s - d)); o[i].copy(p[i]); } fresh = false; skin(); },
    free(hd, dt) { start(hd); if (fresh || p[0].distanceTo(base) > 1.5) { fresh = false; p.forEach((q, i) => { q.copy(base).addScaledVector(dn, i * seg); o[i].copy(q); }); } const gy = G.groundAt(base.x, base.z, base.y) + .03, h = 1 / 90, n = clamp(Math.round(dt / h), 1, 5);
      for (let s = 0; s < n; s++) { for (let i = 2; i <= SP; i++) { V.copy(p[i]).sub(o[i]).multiplyScalar(p[i].y < gy + .01 ? .7 : .985); if (V.length() > .1) V.setLength(.1); o[i].copy(p[i]); p[i].add(V); p[i].y -= 9.8 * h * h; }
        for (let it = 0; it < 9; it++) { p[0].copy(base); p[1].copy(base).addScaledVector(dn, seg); for (let i = 2; i <= SP; i++) { V.copy(p[i]).sub(p[i - 1]); let d = V.length() || 1e-4, k = (d - seg) / d; if (i > 2) p[i - 1].addScaledVector(V, k * .5); p[i].addScaledVector(V, -k * (i > 2 ? .5 : 1)); V.copy(p[i]).sub(p[i - 2]); d = V.length() || 1e-4; const m = seg * 1.9; if (d < m) { k = (m - d) * .5 / d; if (i > 3) p[i - 2].addScaledVector(V, -k); p[i].addScaledVector(V, i > 3 ? k : k * 2); } if (p[i].y < gy) p[i].y = gy; } } } skin(); } };
}
const spineLen = h => SPL * .55 * h;
// trophies as things: in the hand, on the ground, in a pouch
const dress = it => { const c = it.cop ? new THREE.Color('#8fa6ff') : null; return headMesh(it.m || 'ape', 1.6, c, it.cop); };
function staticSpine(L) { const M = G.models.spine, k = L / M.size.y, o = M.scene.clone(true), g = new THREE.Group(), c = M.box.getCenter(new THREE.Vector3()); o.scale.setScalar(k); o.position.set(-c.x * k, -M.box.max.y * k, -c.z * k); g.add(o); return g; }
G.headLying = it => { const w = new THREE.Group(), h = dress(it), s = staticSpine(spineLen(1.6)); s.position.set(0, .015, (h.userData.Z.neck.z - h.userData.Z.neck.rz * .25) * h.userData.k); h.add(s); h.rotation.set(0, .5, Math.PI / 2, 'ZYX'); h.position.y = .1; w.add(h); w.scale.setScalar(1 / 1.6); return w; }; // things on the ground are drawn 1.6 times bigger
G.headInHand = it => { const w = new THREE.Group(), h = dress(it), s = makeSpine(spineLen(1.6)); h.position.set(0, -.36, 0); h.rotation.y = Math.PI; w.add(h); w.userData.update = dt => s.free(h, dt); w.userData.dispose = () => s.dispose(); return w; };
const icons = {}; G.headIcon = (it, size) => { const k = it.m + (it.cop || ''); if (!icons[k]) { const w = new THREE.Group(), h = dress(it), s = staticSpine(.52); s.position.y = .015; h.add(s); h.position.y = -.2; w.add(h); icons[k] = w; } const o = new THREE.Group(), c = icons[k].clone(true); c.scale.setScalar(size / .46); o.add(c); return o; };

// ---------------- every frame ----------------
const live = new Map(); // npc -> meshes
function strip(n) { const S = live.get(n); if (!S) return; for (const o of [S.chest, S.belly, S.neck]) o?.parent?.remove(o); if (S.neck) partOf(n, 0); if (S.guts) { G.scene.remove(S.guts.mesh); G.scene.remove(S.guts.rope); S.guts.rope.geometry.dispose(); S.guts.mesh.skeleton.dispose(); } n.wu?.forEach(u => { u.uW.value.forEach(v => v.set(0, 0, 0, 0)); u.uRun.value.set(0, 0); }); live.delete(n); }
export const heartOf = (n, out) => { const S = live.get(n); if (!S?.heart || (n.w & W.torn) || n.tornT > 0) return null; return S.slot.getWorldPosition(out); };
const partOf = (n, v) => { for (let i = 0; i < n.wu.length; i++) { n.wu[i].uNk.value.set(n.zi.neck.y, n.zi.H); n.wu[i].uPart.value = v; const s = v ? THREE.DoubleSide : THREE.FrontSide; if (n.mats[i].side !== s) { n.mats[i].side = s; n.mats[i].needsUpdate = true; } } if (n.cap) n.cap.visible = !v; };
const setHole = (n, i, Z, o) => { for (const u of n.wu) { u.uW.value[i].set(0, Z.y, Z.rx * o, Z.ry * o); u.uWz.value.setComponent(i, Z.zmin); } };
export function updateGore(dt, t) {
  for (const n of NPCS) {
    if (n.tornT > 0) n.tornT -= dt; if (n.headT > 0) n.headT -= dt; const w = goreOn() ? ((n.w || 0) | (n.headT > 0 ? W.head : 0)) & 23 : 0; if (!w || !n.g.visible || !n.zi) { if (live.has(n)) strip(n); continue; }
    if (Math.hypot(n.x - G.player.pos.x, n.z - G.player.pos.z) > 60) continue; let S = live.get(n); if (!S) live.set(n, S = { t: 0 }); const I = n.zi, r = n.rig, sp = r.bones.spine, dead = n.st === ST.ko; n.g.updateMatrixWorld(true);
    if (w & W.chest && !S.chest) { S.chest = hole(I.chest, I.H, true); S.chest.position.y = -I.sy; sp.add(S.chest); S.slot = new THREE.Object3D(); S.slot.position.set(0, I.chest.y - .002 * I.H, I.chest.z - .018 * I.H); S.chest.add(S.slot); S.heart = heartMesh(.118 * I.H); S.slot.add(S.heart); setHole(n, 0, I.chest, 1); S.beat = 0; }
    if (w & W.head && !S.neck) { S.neck = stump(I, 1); S.neck.position.y = I.neck.y - I.sy; sp.add(S.neck); partOf(n, -1); S.neckT = 0; }
    if (S.neck) { S.neckT += dt; S.nb = (S.nb || 0) - dt; const fl = Math.max(0, 1 - S.neckT / 6); if (fl > 0 && S.nb <= 0) { S.nb = .09; S.neck.getWorldPosition(V2); sp.getWorldQuaternion(Q); V3.set(0, 1, 0).applyQuaternion(Q); for (let i = 0; i < 5 * fl + 1; i++) bloodDrop(V2.x + (Math.random() - .5) * .12, V2.y + .02, V2.z + (Math.random() - .5) * .12, V3.x * (1 + Math.random() * 2) * fl + (Math.random() - .5) * .7, V3.y * (1 + Math.random() * 2) * fl + Math.random() * .8, V3.z * (1 + Math.random() * 2) * fl + (Math.random() - .5) * .7, .6 + Math.random() * .8); } }
    if (w & W.guts && !S.belly) { S.belly = hole(I.belly, I.H, false); S.belly.position.y = -I.sy; sp.add(S.belly); setHole(n, 1, I.belly, 1); S.guts = makeGuts(n); }
    S.t += dt; for (const u of n.wu) { if (S.chest) u.uRun.value.x = Math.min(1, u.uRun.value.x + dt * .22 + .002); if (S.belly) u.uRun.value.y = Math.min(1, u.uRun.value.y + dt * .3 + .002); }
    if (S.chest) { const gone = !!(w & W.torn) || n.tornT > 0, held = ['L', 'R'].some(k => hold[k]?.type === 'heart' && hold[k].n === n && !hold[k].torn); S.heart.visible = !gone && !held; const rate = dead ? .75 : 1.75, k = pulse(t + n.id, rate); S.heart.scale.set(1 + k * .09, 1 - k * .05, 1 + k * .12);
      S.goneT = gone ? (S.goneT || 0) + dt : 0; const flow = gone ? Math.max(0, 1 - S.goneT / 4) * 1.6 : dead ? .45 : 1; // blood comes in beats, a torn vessel sprays
      const ph = Math.floor((t + n.id) * rate); if (ph !== S.beat && flow > .05) { S.beat = ph; S.slot.getWorldPosition(V2); sp.getWorldQuaternion(Q); V3.set(0, 0, 1).applyQuaternion(Q); if (!gone && V2.distanceTo(G.camera.getWorldPosition(V)) < 1.6) G.sound?.('beat'); for (let i = 0; i < Math.round(12 * flow); i++) bloodDrop(V2.x + (Math.random() - .5) * .1, V2.y - .03, V2.z + (Math.random() - .5) * .1, V3.x * (.5 + Math.random() * 1.5) * flow + (Math.random() - .5) * .5, V3.y * 1.4 + Math.random() * 1.3 * flow, V3.z * (.5 + Math.random() * 1.5) * flow + (Math.random() - .5) * .5, .5 + Math.random() * .7); } }
    if (S.guts) { updateGuts(n, S, dt); S.dr = (S.dr || 0) - dt; if (S.dr <= 0) { S.dr = dead ? .9 : .22; const q = S.guts.b.p[3 + Math.floor(Math.random() * 6)]; bloodDrop(q.x, q.y, q.z, 0, 0, 0, .5 + Math.random() * .5); } }
  }
  hands(dt, t);
}

// ---------------- grabbing: hearts, bodies, heads ----------------
const hold = { L: null, R: null }; let H = null; const TEAR = .3, RIP = .1; const other = k => k === 'L' ? 'R' : 'L';
const palm = (h, out) => { h.ray.getWorldQuaternion(Q); const m = h.side === 'L' ? 1 : -1; return out.copy(h.mesh.position).add(V.set(m * .085, .01, -.075).applyQuaternion(Q)); };
export const holding = k => { const q = hold[k]; return !q ? 0 : q.type === 'heart' && q.torn ? 'heart' : q.type === 'head' && q.trophy ? 'head:' + q.n.m + (q.n.kind === 'cop' ? ':1' : '') : 0; };
export const holdPose = k => { const q = hold[k]; return !q ? null : q.type === 'heart' ? { t: .28, i: .36, m: .38, r: .4, p: .42 } : q.type === 'head' ? { t: .5, i: .6, m: .66, r: .7, p: .72 } : { t: .5, i: .62, m: .68, r: .7, p: .72 }; };
const neckAt = (n, out) => { const I = n.zi; return n.rig.bones.spine.localToWorld(out.set(0, I.neck.y - I.sy, I.neck.z)); };
const headless = n => n.w & W.head || n.headT > 0;
export function grabGore(k, h, hs, far = .34) {
  H = hs; if (!goreOn() || hold[k]) return !!hold[k]; palm(h, V3); const P1 = h.pos, P2 = V3.clone(); let best = null, bs = 1; const near = p => Math.min(p.distanceTo(P1), p.distanceTo(P2));
  for (const n of live.keys()) if (heartOf(n, V2) && !(hold[other(k)]?.type === 'heart' && hold[other(k)].n === n)) { const d = near(V2) / far; if (d < bs) { bs = d; best = ['heart', n]; } }
  for (const n of NPCS) { if (n.st !== ST.ko || !n.g.visible || !n.zi || Math.hypot(n.x - P1.x, n.z - P1.z) > 2.6) continue; const I = n.zi, sp = n.rig.bones.spine; n.g.updateMatrixWorld(true);
    if (!headless(n) && hold[other(k)]?.n !== n | hold[other(k)]?.type === 'body') { sp.localToWorld(V2.set(0, I.neck.y - I.sy + .13 * I.H, .02 * I.H)); const d = near(V2) / (far * .95); if (d < bs) { bs = d; best = ['head', n]; } }
    if (hold[other(k)]?.type !== 'body' || hold[other(k)].n !== n) { V2.copy(P1); sp.worldToLocal(V2); const y = clamp(V2.y + I.sy, I.tb + .04 * I.H, I.sh); sp.localToWorld(V2.set(0, y - I.sy, .03 * I.H)); const d = near(V2) / (far * 1.05) + .12; if (d < bs) { bs = d; best = ['body', n, y]; } } }
  if (!best) return false; const n = best[1]; G.buzz?.(k, .7, 60);
  if (best[0] === 'heart') { const m = heartMesh(.118 * n.rig.H), ves = [['#a81614', -.03, .03], ['#27407f', .03, .02], ['#8d1110', 0, -.02], ['#27407f', -.01, .045]].map(([c, x, y]) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 7), mat(c, { emissive: c, emissiveIntensity: .2 })); o.userData.o = [x, y]; G.scene.add(o); return o; }); G.scene.add(m); hold[k] = { type: 'heart', n, m, ves, torn: false, t: 0 }; if (G.isHost) n.stun = Math.max(n.stun || 0, 3); else G.net?.sendAct({ k: 'hold', id: n.id }); G.sound?.('squelch'); return true; }
  const I = n.zi, r = n.rig; if (best[0] === 'body') hold[k] = { type: 'body', n, y: best[2] * r.k, z: .03 * I.H * r.k, ry: n.ry, py: G.player.yaw, t: 0 };
  else { const q = hold[k] = { type: 'head', n, y: (I.neck.y + .13 * I.H) * r.k, z: .02 * I.H * r.k, ry: n.ry, py: G.player.yaw, t: 0 }; h.ray.getWorldQuaternion(Q).invert(); q.rp = neckAt(n, new THREE.Vector3()).sub(h.mesh.position).applyQuaternion(Q); q.rq = Q.clone().multiply(r.bones.spine.getWorldQuaternion(new THREE.Quaternion())); }
  G.sound?.('tap'); return true;
}
G.letGoAll = () => { for (const k of ['L', 'R']) letGo(k); };
function letGo(k) { const q = hold[k]; if (!q) return; hold[k] = null; for (const v of q.ves || []) G.scene.remove(v); if (q.m) G.scene.remove(q.m); if (q.trophy) { G.scene.remove(q.trophy); q.spine.dispose(); } if (q.type !== 'heart') { q.n.lift = 0; q.n.carry = 0; if (q.type === 'head') q.n.rig.bones.head.position.copy(q.n.rig.headRest); } }
// lifting: the body hangs from the point you hold; the higher the hand, the more upright it gets
function carry(q, h, dt) {
  const n = q.n; n.carry = 1; n.ay = q.y; n.az = q.z; n.lift = Math.max(.12, h.mesh.position.y); n.ry = q.ry + (G.player.yaw - q.py); const a = n.pose?.a ?? -Math.PI / 2, d = q.y * Math.sin(a) + q.z * Math.cos(a); n.x = n.tx = h.mesh.position.x - Math.sin(n.ry) * d; n.z = n.tz = h.mesh.position.z - Math.cos(n.ry) * d; n.try = n.ry;
  if (!G.isHost) { q.st = (q.st || 0) - dt; if (q.st <= 0) { q.st = .1; G.net?.sendAct({ k: 'drag', id: n.id, x: +n.x.toFixed(2), z: +n.z.toFixed(2), r: +n.ry.toFixed(2), y: +n.lift.toFixed(2), a: +q.y.toFixed(2) }); } }
}
const HM = new THREE.Vector3(), HQ = new THREE.Quaternion(), NK = new THREE.Vector3(), AX = new THREE.Vector3();
function pullHead(k, q, h, dt) {
  const n = q.n, r = n.rig, I = n.zi, body = hold[other(k)]?.type === 'body' && hold[other(k)].n === n || n.lift > 0 && !n.carry; n.g.updateMatrixWorld(true); neckAt(n, NK); h.ray.getWorldQuaternion(HQ); HM.copy(q.rp).applyQuaternion(HQ).add(h.mesh.position); HQ.multiply(q.rq); const d = HM.distanceTo(NK);
  if (!q.trophy) { // still on the neck
    if (headless(n)) { letGo(k); return; } if (!body) { carry(q, h, dt); r.bones.head.position.copy(r.headRest); return; }
    const b = r.bones.head, s = Math.min(d, RIP + .02); r.bones.spine.getWorldQuaternion(Q).invert(); V.copy(HM).sub(NK).setLength(s).applyQuaternion(Q).divideScalar(r.k); b.position.copy(r.headRest).add(V); if (d > .02) G.buzz?.(k, clamp(d / RIP, .1, 1), 25); if (Math.floor(d / .03) !== q.tk) { q.tk = Math.floor(d / .03); if (q.tk > 0) G.sound?.('crack'); }
    if (d > RIP) { b.position.copy(r.headRest); q.trophy = headMesh(n.m, r.H, n.kind === 'cop' ? n.mats[0].color : null, n.kind === 'cop'); q.spine = makeSpine(spineLen(r.H)); G.scene.add(q.trophy); n.headT = 2; const fx = { k: 'blood', x: NK.x, y: NK.y, z: NK.z, dx: (HM.x - NK.x) / d, dz: (HM.z - NK.z) / d, amt: 40 }; bloodBurst(fx); G.net?.sendFx(fx); G.sound?.('rip'); G.buzz?.(k, 1, 180); h.bloody = 1; if (G.isHost) G.tornHead?.(n.id, G.myId); else G.net?.sendAct({ k: 'head', id: n.id }); } else return; }
  const T = q.trophy; T.position.copy(HM); T.quaternion.copy(HQ); T.updateMatrixWorld(true); q.t += dt; h.bloody = Math.min(1, (h.bloody || 0) + dt);
  if (!q.out) { AX.set(0, 1, 0).applyQuaternion(r.bones.spine.getWorldQuaternion(Q)); const L = q.spine.L; q.spine.slide(T, NK, AX, Math.max(d, .01)); const v = Math.floor(d / L * 17); if (v !== q.vt) { q.vt = v; G.sound?.('crack'); G.buzz?.(k, .55, 25); for (let i = 0; i < 4; i++) bloodDrop(NK.x + (Math.random() - .5) * .08, NK.y, NK.z + (Math.random() - .5) * .08, (Math.random() - .5) * 1.4, 1 + Math.random(), (Math.random() - .5) * 1.4, .6 + Math.random() * .7); }
    if (d > L * .93) { q.out = 1; G.sound?.('rip'); G.buzz?.(k, 1, 160); const fx = { k: 'blood', x: NK.x, y: NK.y, z: NK.z, dx: (HM.x - NK.x) / d, dz: (HM.z - NK.z) / d, amt: 30 }; bloodBurst(fx); G.net?.sendFx(fx); } }
  else q.spine.free(T, dt);
  q.dr = (q.dr || 0) - dt; if (q.out && q.dr <= 0 && q.t < 16) { q.dr = .08 + q.t * .03; const c = q.spine.p[Math.floor(Math.random() * (SP + 1))]; bloodDrop(c.x, c.y - .02, c.z, 0, 0, 0, .4 + Math.random() * .7); }
  if (!h.btn[1]) { const it = { t: 'head', n: 1, m: n.m, ...(n.kind === 'cop' ? { cop: 1 } : {}) }; if (!G.beltPut?.(it, h.pos, h.tip)) { V3.copy(h.vel); if (V3.length() > 7) V3.setLength(7); dropItem(it, HM.clone(), V3); } letGo(k); }
}
function hands(dt, t) {
  if (!H) return; for (const k of ['L', 'R']) { const h = H[k], q = hold[k]; if (!q) { if (h.bloody > 0) h.bloody -= dt * .012; continue; }
    if (q.type === 'body') { const n = q.n; if (!h.btn[1] || !n.g.visible || n.st !== ST.ko) { letGo(k); continue; } carry(q, h, dt); continue; }
    if (q.type === 'head') { if (!q.trophy && (!h.btn[1] || q.n.st !== ST.ko)) { letGo(k); continue; } continue; } // pulled after the bodies are in place, see below
    q.t += dt; palm(h, q.m.position); h.ray.getWorldQuaternion(q.m.quaternion); const rate = q.torn ? Math.max(.25, 1.7 - q.t * .11) : 1.9, b = pulse(t, rate) * (q.torn ? clamp(1.25 - q.t / 16, 0, 1) : 1); q.m.scale.set(1 + b * .1, 1 - b * .06, 1 + b * .13); h.bloody = Math.min(1, (h.bloody || 0) + dt * 3); const bt = Math.floor(t * rate); if (bt !== q.bt) { q.bt = bt; if (b > .1 || !q.torn) { G.buzz?.(k, .35 * (q.torn ? clamp(1.2 - q.t / 16, 0, 1) : 1), 35); if (q.t < 12) G.sound?.('beat'); } }
    if (!q.torn) { const S = live.get(q.n); if (!S?.slot || (q.n.w & W.torn)) { letGo(k); continue; } S.slot.getWorldPosition(V2); const d = V2.distanceTo(q.m.position);
      for (const v of q.ves) { const [x, y] = v.userData.o; V3.set(x, y, 0).applyQuaternion(q.m.quaternion).add(q.m.position); X.set(x, y, 0).applyQuaternion(S.slot.getWorldQuaternion(Q)).add(V2); Y.copy(V3).sub(X); const l = Y.length() || 1e-3; v.position.copy(X).addScaledVector(Y, .5); v.quaternion.setFromUnitVectors(UP, Y.divideScalar(l)); const w = .011 * clamp(1.15 - l / TEAR * .75, .3, 1.15); v.scale.set(w, l, w); }
      if (d > .08) G.buzz?.(k, clamp(d / TEAR, .1, 1), 20); if (d > TEAR) { tear(k, q); continue; } if (!h.btn[1]) letGo(k); continue; }
    q.dr = (q.dr || 0) - dt; if (q.dr <= 0 && q.t < 14) { q.dr = .1 + q.t * .05; bloodDrop(q.m.position.x + (Math.random() - .5) * .06, q.m.position.y - .07, q.m.position.z + (Math.random() - .5) * .06, 0, 0, 0, .4 + Math.random() * .6); }
    if (!h.btn[1]) { const it = { t: 'heart', n: 1 }; if (!G.beltPut?.(it, h.pos, h.tip)) { const v = V3.copy(h.vel); if (v.length() > 8) v.setLength(8); dropItem(it, q.m.position.clone(), v); } letGo(k); }
  }
  for (const k of ['L', 'R']) if (hold[k]?.type === 'head') pullHead(k, hold[k], H[k], dt);
}
function tear(k, q) {
  const n = q.n, S = live.get(n); S.slot.getWorldPosition(V2); for (const v of q.ves) G.scene.remove(v); q.ves = []; q.torn = true; q.t = 0; n.tornT = 1.5; S.goneT = 0; V3.copy(q.m.position).sub(V2).normalize(); const fx = { k: 'blood', x: V2.x, y: V2.y, z: V2.z, dx: V3.x, dz: V3.z, amt: 34 }; bloodBurst(fx); G.net?.sendFx(fx); G.sound?.('rip'); G.buzz?.(k, 1, 160);
  if (G.isHost) G.tornHeart?.(n.id, G.myId); else G.net?.sendAct({ k: 'heart', id: n.id });
}
// what a friend carries: 'heart' or 'head:model[:1]'
G.friendProp = s => { if (s === 'heart') return heartMesh(.2); const [, m, cop] = s.split(':'), w = G.headInHand({ m, cop: cop ? 1 : 0 }); return w; };
