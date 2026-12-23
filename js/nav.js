// Where feet can go. The town is laid out on a fine grid that fills itself in as people need it;
// whoever cannot walk straight to a place gets a way around the houses instead of a wall in the face.
import { G, nearColliders, away } from './core.js';
import { NODES, EDGES, ADJ, roadW } from './world.js';

const S = .6, X0 = -252, Z0 = -228, W = 860, H = 780, R = .4; const cells = new Uint8Array(W * H); // 0 not looked at yet, 1 free, 2 taken
const ci = x => Math.floor((x - X0) / S), cj = z => Math.floor((z - Z0) / S), px = i => X0 + (i + .5) * S, pz = j => Z0 + (j + .5) * S;
function look(i, j) { const x = px(i), z = pz(j); let hit = 0; nearColliders(x - R, x + R, z - R, z + R, c => { if (c.tag === 'car' || c.y0 > 1.55 || c.y1 < .4) return; if (away(c, x, z)[0] < R) { hit = 1; return false; } }); return cells[j * W + i] = hit ? 2 : 1; }
// the carriageway: 1 = cars only, 2 = a zebra crossing. Nobody in his right mind walks on 1
const RD = new Uint8Array(W * H), paint = (x0, x1, z0, z1, v) => { for (let j = Math.max(0, Math.ceil((z0 - Z0) / S - .5)); j < H && pz(j) <= z1; j++) for (let i = Math.max(0, Math.ceil((x0 - X0) / S - .5)); i < W && px(i) <= x1; i++) if (v === 1 || RD[j * W + i] === 1) RD[j * W + i] = v; };
for (const [a, b] of EDGES) { const [ax, az] = NODES[a], [bx, bz] = NODES[b], X = az === bz, w = roadW(X ? az : ax) / 2 - .12; if (X) paint(ax, bx, az - w, az + w, 1); else paint(ax - w, ax + w, az, bz, 1); }
for (const k in NODES) { const [x, z] = NODES[k]; paint(x - roadW(x) / 2 + .12, x + roadW(x) / 2 - .12, z - roadW(z) / 2 + .12, z + roadW(z) / 2 - .12, 1); }
export const ZEBRA = []; for (const k in NODES) if (ADJ[k].length > 2) for (const nb of ADJ[k]) { const [x, z] = NODES[k], dx = Math.sign(NODES[nb][0] - x), dz = Math.sign(NODES[nb][1] - z), o = roadW(dx ? x : z) / 2 + 2, h = roadW(dx ? z : x) / 2, q = dx ? { x0: x + dx * o - 1.75, x1: x + dx * o + 1.75, z0: z - h, z1: z + h, along: 'z' } : { x0: x - h, x1: x + h, z0: z + dz * o - 1.75, z1: z + dz * o + 1.75, along: 'x' }; ZEBRA.push(q); paint(q.x0, q.x1, q.z0, q.z1, 2); }
export const roadKind = (x, z) => { const i = ci(x), j = cj(z); return i < 0 || j < 0 || i >= W || j >= H ? 0 : RD[j * W + i]; }; G.roadKind = roadKind;
const open = (i, j) => i >= 0 && j >= 0 && i < W && j < H && (cells[j * W + i] || look(i, j)) === 1;
export const free = (x, z) => open(ci(x), cj(z));
G.navDirty = c => { if (c.tag === 'car') return; const i0 = Math.max(0, ci(c.x0 - R)), i1 = Math.min(W - 1, ci(c.x1 + R)), j0 = Math.max(0, cj(c.z0 - R)), j1 = Math.min(H - 1, cj(c.z1 + R)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) cells[j * W + i] = 0; }; // a door opened, a pot was put down
export function clear(ax, az, bx, bz, rush = 1) { const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / .28); for (let k = 0; k <= n; k++) { const u = k / (n || 1); if (u * d < .5) continue; if (!rush && roadKind(ax + (bx - ax) * u, az + (bz - az) * u) === 1) return false; if (!free(ax + (bx - ax) * u, az + (bz - az) * u)) return false; } return true; }
// the free spot closest to a point
export function snap(x, z, m = 6) { const i = ci(x), j = cj(z); if (open(i, j)) return { x, z }; let b = null, bd = 1e9; for (let r = 1; r <= m && !b; r++) for (let a = -r; a <= r; a++) for (let c = -r; c <= r; c++) { if (Math.max(Math.abs(a), Math.abs(c)) !== r || !open(i + a, j + c)) continue; const d = Math.hypot(px(i + a) - x, pz(j + c) - z) + (RD[(j + c) * W + i + a] === 1 ? 2.5 : 0); if (d < bd) { bd = d; b = { x: px(i + a), z: pz(j + c) }; } } return b; }

// ---------------- the search runs a little every frame, one person at a time ----------------
const g = new Float32Array(W * H), from = new Int32Array(W * H), mark = new Uint32Array(W * H), done = new Uint32Array(W * H); let stamp = 0; const hf = [], hk = [];
function push(f, k) { let i = hf.length; hf.push(f); hk.push(k); while (i) { const p = (i - 1) >> 1; if (hf[p] <= f) break; hf[i] = hf[p]; hk[i] = hk[p]; i = p; } hf[i] = f; hk[i] = k; }
function pop() { const k = hk[0], f = hf.pop(), q = hk.pop(), n = hf.length; if (n) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && hf[c + 1] < hf[c]) c++; if (hf[c] >= f) break; hf[i] = hf[c]; hk[i] = hk[c]; i = c; } hf[i] = f; hk[i] = q; } return k; }
const line = []; let cur = null; const DI = [1, -1, 0, 0, 1, 1, -1, -1], DJ = [0, 0, 1, -1, 1, -1, 1, -1], MAX = 16000;
const far = (i, j, c) => { const a = Math.abs(i - c.i), b = Math.abs(j - c.j); return Math.max(a, b) + .414 * Math.min(a, b); };
function ask(n, x, z) { if (n.navQ) { n.navQ.x = x; n.navQ.z = z; return; } line.push(n.navQ = { n, x, z }); }
function begin(q) { const a = snap(q.n.x, q.n.z, 5), b = snap(q.x, q.z, 4) || { x: q.x, z: q.z }; hf.length = hk.length = 0; stamp++; q.i = ci(b.x); q.j = cj(b.z); q.e = 0; if (!a) return q.fail = 1, q; const k = cj(a.z) * W + ci(a.x); g[k] = 0; from[k] = -1; mark[k] = stamp; q.best = k; q.bh = far(ci(a.x), cj(a.z), q); push(q.bh, k); return q; }
function run(q, N) { let n = 0; if (q.fail) { end(q, false); return 1; } while (n < N) { if (!hf.length || q.e > MAX) { end(q, false); return n + 1; } const k = pop(); if (done[k] === stamp) continue; done[k] = stamp; n++; q.e++; const i = k % W, j = (k - i) / W, h = far(i, j, q); if (h < q.bh) { q.bh = h; q.best = k; } if (i === q.i && j === q.j) { q.best = k; end(q, true); return n; }
    for (let d = 0; d < 8; d++) { const a = i + DI[d], b = j + DJ[d]; if (!open(a, b) || d > 3 && (!open(a, j) || !open(i, b))) continue; const m = b * W + a, c = g[k] + (d > 3 ? 1.414 : 1) * (q.n.rush ? 1 : RD[m] === 1 ? 16 : RD[m] ? 1.4 : 1); if (mark[m] === stamp && g[m] <= c) continue; mark[m] = stamp; g[m] = c; from[m] = k; push(c + far(a, b, q) * 1.25, m); } } return n; }
function end(q, ok) { cur = null; const n = q.n; n.navQ = null; const L = []; if (q.best != null) for (let k = q.best; k >= 0; k = from[k]) L.push(k); L.reverse(); const P = L.map(k => ({ x: px(k % W), z: pz(Math.floor(k / W)) })), out = []; let a = { x: n.x, z: n.z }, i = 0; while (i < P.length) { let j = i; for (let t = Math.min(P.length - 1, i + 45); t > i; t -= t - i > 12 ? 4 : 1) if (clear(a.x, a.z, P[t].x, P[t].z, n.rush)) { j = t; break; } out.push(P[j]); a = P[j]; i = j + 1; } n.way = { gx: q.x, gz: q.z, p: out, i: 0, ok, t: 4 }; }
export function stepNav(N = 1400) { while (N > 0) { if (!cur) { const q = line.shift(); if (!q) return; if (q.n.dead || q.n.st === undefined) { q.n.navQ = null; continue; } cur = begin(q); } N -= run(cur, N); } }

// where to put the next step on the way to x,z. null: stand still for now
export function steer(n, x, z, dt) {
  const D = Math.hypot(x - n.x, z - n.z); let w = n.way; n.arr = 0; if (n.side) { n.side.t -= dt; if (n.side.t > 0 && Math.hypot(n.side.x - n.x, n.side.z - n.z) > .15) return n.side; n.side = null; }
  if (w) w.t -= dt; const moved = !w || Math.hypot(w.gx - x, w.gz - z) > Math.max(.5, D * .14);
  if (moved || w.t <= 0) { if (D < .7 || clear(n.x, n.z, x, z, n.rush)) w = n.way = { gx: x, gz: z, p: null, t: .6 + Math.random() * .3 }; else if (moved || w.stop || !w.p) { ask(n, x, z); if (w) w.t = 1.2; if (!w || !w.p) return null; } else w.t = 1.5; }
  if (!w.p) return { x, z }; while (w.i < w.p.length && Math.hypot(w.p[w.i].x - n.x, w.p[w.i].z - n.z) < .28) w.i++;
  if (w.i < w.p.length) return w.p[w.i]; if (w.ok && D < 1.6) return { x, z }; if (!w.stop) { w.stop = 1; w.t = 3; } n.arr = 1; return null; }
// feet that go nowhere: something that moves is in the way, or the way is old
export function jammed(n, x, z) { const dx = x - n.x, dz = z - n.z, d = Math.hypot(dx, dz) || 1, s = Math.random() < .5 ? 1 : -1; n.way = null; n.jams = (n.jams || 0) + 1; for (const q of [s, -s]) { const a = n.x - dz / d * 1.3 * q - dx / d * .3, b = n.z + dx / d * 1.3 * q - dz / d * .3; if (free(a, b) && (n.rush || roadKind(a, b) !== 1) && clear(n.x, n.z, a, b)) { n.side = { x: a, z: b, t: 1.1 }; return; } } const p = snap(n.x, n.z, 8); if (p) n.side = { x: p.x, z: p.z, t: 1 }; }
// running away: the longest free way that leads away from somebody
export function escape(n, fx, fz) { const a0 = Math.atan2(n.x - fx, n.z - fz); let b = null, bs = -1e9; for (const o of [0, .45, -.45, .9, -.9, 1.35, -1.35, 1.9, -1.9, 2.5, -2.5]) { const a = a0 + o, sx = Math.sin(a), cz = Math.cos(a); let l = .6; while (l < 11 && free(n.x + sx * l, n.z + cz * l)) l += .5; l -= .5; const s = l * (.55 + Math.cos(o)) + (n.runA != null && Math.cos(a - n.runA) > .8 ? 2 : 0); if (l > .8 && s > bs) { bs = s; b = { x: n.x + sx * l, z: n.z + cz * l, a }; } } if (b) n.runA = b.a; return b; }
