// Static batching: the town is built from thousands of small meshes. They are merged into chunks:
// everything plain-coloured shares one vertex-colour material, textured things share one material per texture.
import { G, THREE } from './core.js';
import { groundUniforms, VERT, FRAG, SHADE, GLOW, SHEEN, ENV } from './gfx.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const CHUNK = 96, SMALL = 32, FAR = 85, FINE = 12; // big shapes are seen from everywhere, small details only from nearby
// All drawn textures live in one texture array and every surface of the city shares one material, so a whole block is a single draw call.
// aT = layer, mode, steady glow, night glow; aE = glow colour. Mode 1: the alpha of the texture marks lit windows, mode 2: the picture itself glows.
const LW = 1024, LH = 512, layers = [], layerOf = new Map(), uNight = { value: 0 }, uArr = { value: null }; G.cityNight = uNight;
function layer(m) { const k = m.map.source.uuid; if (layerOf.has(k)) return layerOf.get(k); const i = layers.length; layers.push([m.map.image, m.userData.mask || null]); layerOf.set(k, i); return i; }
layers.push([null, null]);
// windows are drawn flat, but the shader sinks them into the wall: the glass moves behind its frame when you walk by
const WINDOWS = `cV = normalize(vWp - cameraPosition); vec3 cN = normalize(vWn); cNV = max(.1, -dot(cV, cN)); vec2 cU = vU; float cLay = floor(vT.x + .5);
if (vT.y > .5 && vT.y < 1.5) { vec2 cDx = dFdx(vU), cDy = dFdy(vU); vec2 cs = vec2(vU.x * 4., vU.y * 2.), f = fract(cs), lo = vec2(.289, .219), hi = vec2(.711, .773), q = step(lo, f) * step(f, hi);
 if (q.x * q.y > .5) { vec2 g = f + vec2(dot(cV, vec3(cN.z, 0., -cN.x)) / 3., cV.y / 3.2) * (.2 / cNV), g2 = clamp(g, lo, hi); vec2 dd = abs(g - g2); if (max(dd.x, dd.y) > .0004) { cSh = g.y > hi.y ? .42 : dd.x > dd.y ? .62 : .95; } else { cGl = 1.; vec2 e = min(g2 - lo, hi - g2); cSh = mix(.6, 1., smoothstep(0., .07, min(e.x, hi.y - g2.y))); } cU = (floor(cs) + g2) / vec2(4., 2.); }
 cityT = textureGrad(uArr, vec3(cU, cLay), cDx, cDy); cGl *= 1. - smoothstep(.16, .4, dot(cityT.rgb, vec3(.33))); }
else cityT = texture(uArr, vec3(vU, cLay));
diffuseColor.rgb *= cityT.rgb * cSh;`;
// bricks and boards catch the light on their edges when you are near
const RELIEF = `#include <normal_fragment_maps>
{ float cd = length(vViewPosition); if (vT.x > .5 && cd < 20. && cGl < .5) { float hL = dot(cityT.rgb, vec3(.3, .59, .11)); vec2 dh = vec2(dFdx(hL), dFdy(hL)) * 1.9 * (1. - smoothstep(4., 20., cd)); vec3 sp = -vViewPosition, sx = normalize(dFdx(sp)), sy = normalize(dFdy(sp)), r1 = cross(sy, normal), r2 = cross(normal, sx); float dt = dot(sx, r1); normal = normalize(abs(dt) * normal - sign(dt) * (dh.x * r1 + dh.y * r2)); } }`;
const MIRROR = `if (cGl > .01 || vT.y > 2.5) { vec3 mN = normalize(vWn), rr = reflect(cV, mN); float fr = pow(1. - cNV, 3.); float lum = dot(diffuseColor.rgb, vec3(.33)); float kk = vT.y > 2.5 ? .09 + .16 * (1. - smoothstep(.02, .12, lum)) + .6 * fr : cGl * (.2 + .65 * fr); outgoingLight = mix(outgoingLight, envC(rr) * (1. - .75 * uSun.w), clamp(kk * (1. - .7 * uSun.w * cGl), 0., .85)); }\n`;
let city = null;
function cityMat() {
  if (city) return city; city = new THREE.MeshLambertMaterial({ vertexColors: true });
  city.onBeforeCompile = sh => { sh.uniforms.uNight = uNight; sh.uniforms.uArr = uArr; Object.assign(sh.uniforms, groundUniforms);
    sh.vertexShader = VERT + 'attribute vec4 aT; attribute vec3 aE; varying vec2 vU; flat varying vec4 vT; flat varying vec3 vE;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vU = uv; vT = aT; vE = aE; vWp = position; vWn = normal;');
    sh.fragmentShader = FRAG + ENV + 'uniform highp sampler2DArray uArr; uniform float uNight; varying vec2 vU; flat varying vec4 vT; flat varying vec3 vE; vec4 cityT; float cGl = 0., cSh = 1.; vec3 cV; float cNV;\n' + sh.fragmentShader.replace('#include <map_fragment>', WINDOWS).replace('#include <color_fragment>', '#include <color_fragment>\n' + SHADE).replace('#include <normal_fragment_maps>', RELIEF).replace('#include <opaque_fragment>', SHEEN + MIRROR + '#include <opaque_fragment>')
      .replace('#include <emissivemap_fragment>', 'float cityG = (vT.z + vT.w * uNight) / 60.; if (vT.y > 2.5) totalEmissiveRadiance = vE * cityG; else if (vT.y > 1.5) totalEmissiveRadiance = cityT.rgb * cityG; else if (vT.y > .5) totalEmissiveRadiance = vec3(1., .74, .42) * (1. - cityT.a) * cityG; else totalEmissiveRadiance = vE * cityG;\n' + GLOW); };
  return city;
}
function buildArray() {
  const n = layers.length, data = new Uint8Array(LW * LH * 4 * n); const c = document.createElement('canvas'); c.width = LW; c.height = LH; const x = c.getContext('2d', { willReadFrequently: true });
  layers.forEach(([img, mask], i) => { x.fillStyle = '#fff'; x.fillRect(0, 0, LW, LH); if (img) x.drawImage(img, 0, 0, LW, LH); const d = x.getImageData(0, 0, LW, LH).data; let lit = null; if (mask) { x.drawImage(mask, 0, 0, LW, LH); lit = x.getImageData(0, 0, LW, LH).data; }
    const o = i * LW * LH * 4; for (let y = 0; y < LH; y++) { const sy = (LH - 1 - y) * LW * 4, dy = o + y * LW * 4; data.set(d.subarray(sy, sy + LW * 4), dy); for (let q = 3; q < LW * 4; q += 4) data[dy + q] = lit ? 255 - Math.max(lit[sy + q - 3], lit[sy + q - 2]) : 255; } });
  const t = new THREE.DataArrayTexture(data, LW, LH, n); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 6; t.needsUpdate = true; uArr.value = t; t.onUpdate = () => { t.image.data = null; t.onUpdate = null; }; return n;
}
const WHITE = new THREE.Color(1, 1, 1), BLACK = new THREE.Color(0, 0, 0);
// what a surface needs from the shared material, or null when it must keep its own one
function cityInfo(m) {
  if (!m.isMeshLambertMaterial || m.userData.live || m.alphaTest || m.side !== THREE.FrontSide || m.vertexColors && m.map) return null; if (m.map && !(m.map.image instanceof HTMLCanvasElement)) return null; if (m.emissiveMap && m.emissiveMap !== m.map && !m.userData.mask) return null;
  const night = (G.nightMats || []).includes(m) ? 1 : [...(G.winMats || [])].includes(m) ? .6 : m === G.M?.lampOn ? 1.57 : 0, em = m.emissive && m.emissive.r + m.emissive.g + m.emissive.b > 0;
  return { vc: m.vertexColors, col: m.color, L: m.map ? layer(m) : 0, mode: m.userData.gloss ? 3 : m.userData.mask ? 1 : m.emissiveMap ? 2 : 0, day: em && !night ? m.emissiveIntensity : 0, night, em: em ? m.emissive : BLACK };
}
const b8 = v => Math.max(0, Math.min(255, Math.round(v)));
function prep(geo, matrix, m, info, start = 0, count = Infinity) { // points that triangles share stay shared
  const flat = m.flatShading, ix = geo.index && !flat ? geo.index : null, g0 = geo.index && flat ? geo.toNonIndexed() : geo, src = g0.attributes, total = ix ? ix.count : src.position.count; count = Math.min(count, total - start); const g = new THREE.BufferGeometry(), from = [], idx = new Uint32Array(count), seen = new Map();
  if (ix && !start && count === total) { const A = ix.array; for (let i = 0; i < count; i++) idx[i] = A[i]; for (let i = 0; i < src.position.count; i++) from.push(i); } else for (let i = 0; i < count; i++) { const v = ix ? ix.getX(start + i) : start + i; let k = ix ? seen.get(v) : undefined; if (k === undefined) { k = from.length; from.push(v); if (ix) seen.set(v, k); } idx[i] = k; } count = from.length; start = 0; g.setIndex(new THREE.BufferAttribute(idx, 1));
  for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2]]) { const a = src[k], out = new Float32Array(count * n); if (a) for (let i = 0; i < count; i++) for (let q = 0; q < n; q++) out[i * n + q] = a.array[from[i] * a.itemSize + q]; g.setAttribute(k, new THREE.BufferAttribute(out, n)); }
  const vc0 = info?.vc && src.color ? src.color : null, vc = vc0 && { getX: i => vc0.getX(from[i]), getY: i => vc0.getY(from[i]), getZ: i => vc0.getZ(from[i]) }; if (!g0.attributes.normal || m.flatShading) g.computeVertexNormals();
  if (m.map && (m.map.repeat.x !== 1 || m.map.repeat.y !== 1)) { const u = g.attributes.uv; for (let i = 0; i < count; i++) u.setXY(i, u.getX(i) * m.map.repeat.x, u.getY(i) * m.map.repeat.y); }
  g.applyMatrix4(matrix); if (!info) return g;
  const n8 = new Int8Array(count * 4), nn = g.attributes.normal; for (let i = 0; i < count; i++) { n8[i * 4] = Math.round(nn.getX(i) * 127); n8[i * 4 + 1] = Math.round(nn.getY(i) * 127); n8[i * 4 + 2] = Math.round(nn.getZ(i) * 127); } g.setAttribute('normal', new THREE.BufferAttribute(n8, 4, true)); // packed: a quarter of the memory
  const c = new Uint8Array(count * 4), t = new Uint8Array(count * 4), e = new Uint8Array(count * 4), C = info.col, E = info.em; for (let i = 0; i < count; i++) { c[i * 4] = b8(C.r * 255 * (vc ? vc.getX(start + i) : 1)); c[i * 4 + 1] = b8(C.g * 255 * (vc ? vc.getY(start + i) : 1)); c[i * 4 + 2] = b8(C.b * 255 * (vc ? vc.getZ(start + i) : 1)); c[i * 4 + 3] = 255; t[i * 4] = info.L; t[i * 4 + 1] = info.mode; t[i * 4 + 2] = b8(info.day * 60); t[i * 4 + 3] = b8(info.night * 60); e[i * 4] = b8(E.r * 255); e[i * 4 + 1] = b8(E.g * 255); e[i * 4 + 2] = b8(E.b * 255); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 4, true)); g.setAttribute('aT', new THREE.BufferAttribute(t, 4)); g.setAttribute('aE', new THREE.BufferAttribute(e, 4, true)); return g;
}
// The same shape with rounded edges and fine curves folded away. It stands in for the full one from a distance.
const LODS = new WeakMap();
export const simplify = g => far(g);
function far(geo) {
  let q = LODS.get(geo) || geo.userData?.lod; if (q) return q; const P = geo.attributes.position, n = P.count, T = (geo.index ? geo.index.count : n) / 3; if (T <= 14 || geo.groups.length > 1) { LODS.set(geo, geo); return geo; }
  const ix = geo.index, at = i => ix ? ix.getX(i) : i, up = new Int32Array(n); for (let i = 0; i < n; i++) up[i] = i; const find = i => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  if (!ix) { const M = new Map(); for (let i = 0; i < n; i++) { const k = Math.round(P.getX(i) * 2000) + ',' + Math.round(P.getY(i) * 2000) + ',' + Math.round(P.getZ(i) * 2000), o = M.get(k); if (o === undefined) M.set(k, i); else up[find(i)] = find(o); } }
  for (let t = 0; t < T; t++) { const a = find(at(t * 3)), b = find(at(t * 3 + 1)), c = find(at(t * 3 + 2)); up[b] = a; up[find(c)] = find(a); }
  const parts = new Map(); for (let i = 0; i < n; i++) { const k = find(i); let b = parts.get(k); if (!b) parts.set(k, b = { lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], n: 0, cells: new Map(), id: parts.size }); b.n++; for (let a = 0; a < 3; a++) { const v = P.array[i * P.itemSize + a]; if (v < b.lo[a]) b.lo[a] = v; if (v > b.hi[a]) b.hi[a] = v; } }
  for (const b of parts.values()) { const d = [0, 1, 2].map(a => b.hi[a] - b.lo[a]).sort((x, y) => x - y); b.c = Math.max(.006, Math.min(.1, d[1] * .52)); b.mid = [0, 1, 2].map(a => (b.lo[a] + b.hi[a]) / 2); b.sharp = b.n <= 24; }
  const N = geo.attributes.normal, U = geo.attributes.uv, C = geo.attributes.color, pos = [], nor = [], uv = [], colr = [], cellOf = new Int32Array(n), id = new Int32Array(n), cells = [];
  for (let i = 0; i < n; i++) { const b = parts.get(find(i)), x = P.getX(i), y = P.getY(i), z = P.getZ(i), k = (Math.round((x - b.lo[0]) / b.c) * 2048 + Math.round((y - b.lo[1]) / b.c)) * 2048 + Math.round((z - b.lo[2]) / b.c); let c = b.cells.get(k); if (!c) { b.cells.set(k, c = { p: [0, 0, 0], n: 0, v: new Map(), id: cells.length, b }); cells.push(c); }
    const v = [x, y, z]; if (b.sharp) { for (let a = 0; a < 3; a++) if (!c.n || Math.abs(v[a] - b.mid[a]) > Math.abs(c.p[a] - b.mid[a])) c.p[a] = v[a]; c.n = 1; } else { for (let a = 0; a < 3; a++) c.p[a] += v[a]; c.n++; }
    cellOf[i] = c.id; const nx = N ? N.getX(i) : 0, ny = N ? N.getY(i) : 1, nz = N ? N.getZ(i) : 0, ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz), nd = ax >= ay && ax >= az ? (nx > 0 ? 0 : 1) : ay >= az ? (ny > 0 ? 2 : 3) : nz > 0 ? 4 : 5, ck = C ? (Math.round(C.getX(i) * 9) * 12 + Math.round(C.getY(i) * 9)) * 12 + Math.round(C.getZ(i) * 9) : 0, vk = ck * 6 + nd; let o = c.v.get(vk);
    if (o === undefined) { o = pos.length / 3; c.v.set(vk, o); pos.push(c.id, 0, 0); nor.push(nx, ny, nz); uv.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0); if (C) colr.push(C.getX(i), C.getY(i), C.getZ(i)); } else { nor[o * 3] += nx; nor[o * 3 + 1] += ny; nor[o * 3 + 2] += nz; } id[i] = o; }
  for (let o = 0; o < pos.length; o += 3) { const c = cells[pos[o]], k = c.b.sharp ? 1 : c.n; pos[o] = c.p[0] / k; pos[o + 1] = c.p[1] / k; pos[o + 2] = c.p[2] / k; const l = Math.hypot(nor[o], nor[o + 1], nor[o + 2]) || 1; nor[o] /= l; nor[o + 1] /= l; nor[o + 2] /= l; }
  const I = [], done = new Set(); for (let t = 0; t < T; t++) { const a = at(t * 3), b = at(t * 3 + 1), c = at(t * 3 + 2), A = cellOf[a], B = cellOf[b], D = cellOf[c]; if (A === B || B === D || A === D) continue; const s = Math.min(A, B, D), k = A === s ? A + ',' + B + ',' + D : B === s ? B + ',' + D + ',' + A : D + ',' + A + ',' + B; if (done.has(k)) continue; done.add(k); I.push(id[a], id[b], id[c]); }
  if (I.length / 3 > T * .82) { LODS.set(geo, geo); return geo; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); if (C) g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3)); g.setIndex(I); LODS.set(geo, g); return g;
}
export function batchStatic(scene) {
  scene.updateMatrixWorld(true); const buckets = new Map(), list = []; const c = new THREE.Vector3();
  scene.traverse(o => { if (!o.isMesh || o.isSkinnedMesh) return; for (let p = o; p; p = p.parent) if (p.userData.dyn) return; if ([].concat(o.material).some(m => m.transparent || m.isShaderMaterial)) return; list.push(o); });
  for (const o of list) {
    o.geometry.computeBoundingSphere(); c.copy(o.geometry.boundingSphere.center).applyMatrix4(o.matrixWorld); const e = o.matrixWorld.elements, rad = o.geometry.boundingSphere.radius * Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[8], e[9], e[10])), sm2 = (rad < 2.7 || o.userData.tiny || o.geometry.userData?.car) && !o.userData.big, tn = sm2 && o.userData.tiny, CK = sm2 ? SMALL : CHUNK, ck = (tn ? 't' : sm2 ? 's' : '') + Math.floor(c.x / CK) + ',' + Math.floor(c.z / CK);
    const add = (m, st, n) => { const inf = cityInfo(m), k = inf ? 'city' : m.uuid, key = k + '|' + ck; let b = buckets.get(key); if (!b) buckets.set(key, b = { m: inf ? cityMat() : m, geos: [], lod: [], save: 0, small: sm2, tiny: tn, x0: Math.floor(c.x / CK) * CK, z0: Math.floor(c.z / CK) * CK, w: CK }); const q = prep(o.geometry, o.matrixWorld, m, inf, st, n); b.geos.push(q); if (sm2 && st === undefined) { const f = far(o.geometry); if (f !== o.geometry) { const w = prep(f, o.matrixWorld, m, inf); b.save += (q.index.count - w.index.count) / 3; b.lod.push(w); return; } } b.lod.push(q); };
    if (Array.isArray(o.material)) for (const gr of o.geometry.groups) add(o.material[gr.materialIndex], gr.start, gr.count); else add(o.material);
  }
  let tris = 0; const made = [];
  for (const b of buckets.values()) { const g = mergeGeometries(b.geos, false); g.computeBoundingSphere(); const m = new THREE.Mesh(g, b.m); m.matrixAutoUpdate = false; m.userData.chunk = 1; if (b.small) { const q = g.boundingSphere; const e = [m, q.center.x, q.center.z, (b.tiny ? 48 : FAR) + Math.min(q.radius, 30) * .6]; near.push(e); if (b.save > 400) { const f = mergeGeometries(b.lod, false); f.computeBoundingSphere(); const w = new THREE.Mesh(f, b.m); w.matrixAutoUpdate = false; w.userData.chunk = 1; w.visible = false; scene.add(w); e[4] = w; e[5] = b; } b.lod = null; } else if (b.m.map && !(b.m.map.image instanceof HTMLCanvasElement)) { const q = g.boundingSphere; near.push([m, q.center.x, q.center.z, 150]); } made.push(m); tris += g.index.count / 3; }
  { const M4 = new Map(); scene.updateMatrixWorld(true); const gl = []; scene.traverse(o => { if (o.userData.glass) gl.push(o); }); for (const o of gl) { const e = o.matrixWorld.elements, k = o.material.uuid + '|' + Math.floor(e[12] / 56) + ',' + Math.floor(e[14] / 56); let b = M4.get(k); if (!b) M4.set(k, b = []); const g = o.geometry.clone(); for (const k in g.attributes) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); g.applyMatrix4(o.matrixWorld); b.push({ g, m: o.material }); o.parent.remove(o); } for (const L of M4.values()) { const g = mergeGeometries(L.map(q => q.g), false); g.computeBoundingSphere(); const m = new THREE.Mesh(g, L[0].m), q = g.boundingSphere; m.matrixAutoUpdate = false; m.renderOrder = 2; near.push([m, q.center.x, q.center.z, 95]); made.push(m); } }
  for (const o of list) if (o.children.length) { o.geometry = EMPTY; } else o.parent?.remove(o);
  made.forEach(m => scene.add(m)); prune(scene);
  const lay = buildArray(); near.sort(() => 0); return { small: near.length, layers: lay, merged: list.length, chunks: made.length, tris: Math.round(tris) };
}
const near = []; let nI = 0;
function see(n, x, z, k) { const d = Math.hypot(n[1] - x, n[2] - z), on = d < n[3] + (n[0].visible || n[4]?.visible ? k : 0), b = n[5]; if (!b) { n[0].visible = on; return; }
  const f = Math.hypot(Math.max(b.x0 - x, 0, x - b.x0 - b.w), Math.max(b.z0 - z, 0, z - b.z0 - b.w)) < FINE + (n[0].visible ? k / 2 : 0); n[0].visible = on && f; n[4].visible = on && !f; }
export function cullDetails(x, z) { for (let i = 0; i < near.length; i += 4) { const n = near[(i + nI) % near.length]; if (n) see(n, x, z, 6); } nI = (nI + 1) % 4; }
export function cullAll(x, z) { for (const n of near) see(n, x, z, 0); }
const EMPTY = new THREE.BufferGeometry();
function prune(o) { for (const k of [...o.children]) { prune(k); if (!k.children.length && !k.userData.dyn && (k.type === 'Group' || (k.isMesh && k.geometry === EMPTY))) o.remove(k); } }
