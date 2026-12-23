// People with a place of their own: they appear when you come close, turn to you, greet you and can be talked to.
import { G, THREE, resolve, ceilAt, groundAt } from './core.js';
import { actor, dismiss, say, act } from './scenes.js';
import { placeKind } from './jobs.js';
export const CAST = [];
const clear = (x, z, r = .55) => { for (const y of [.12, .9]) { const q = { x, y, z }; resolve(q, r, 1.6); if (Math.hypot(q.x - x, q.z - z) > .01) return false; } return ceilAt(x, z, 1) > 6 && Math.abs(groundAt(x, z, 1)) < .3; };
// the nearest free place, never on the roadway and never where another one stands
export function placeNear(x, z, r = .55) { for (let d = 0; d < 26; d += .7) for (let i = 0, n = Math.max(1, Math.round(d * 5)); i < n; i++) { const a = i / n * 6.283 + d, X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d; if (placeKind(X, Z) === 'road' || CAST.some(c => c.x != null && Math.hypot(c.x - X, c.z - Z) < 2) || !clear(X, Z, r)) continue; return [X, Z]; } return [x, z]; }
export const free = clear;
export function person(o) { const [x, z] = o.fix ? o.at : placeNear(...o.at); const c = { h: 1.55, set: 'wait', ry: 0, ...o, x, z, a: null, hi: 0 }; CAST.push(c); return c; }
export const who = id => CAST.find(c => c.id === id);
export const tell = (c, txt, s = 3.6, id = 'talk1') => { if (!c.a) return; say(c.a, txt, s); if (id) act(c.a, id); };
let T = 0; const Q = new THREE.Vector3();
export function updateCast(dt) { const P = G.player.pos; T -= dt; const chk = T <= 0; if (chk) T = .3; for (const c of CAST) { const d = Math.hypot(P.x - c.x, P.z - c.z); if (chk) { const want = d < (c.a ? 48 : 40) && (!c.when || c.when()) && !G.intro; if (want && !c.a) { if (G.castBusy) continue; G.castBusy = 1; c.a = actor(c.m, c.h, c.x, c.z, c.ry, { set: c.set, keep: 1, look: c.look }); c.a.y = groundAt(c.x, c.z, 1) > -.2 ? Math.max(0, groundAt(c.x, c.z, 1)) : 0; c.a.g.visible = true; } else if (!want && c.a) { dismiss(c.a); c.a = null; } }
    const a = c.a; if (!a) continue; const near = d < 5.5, w = near ? Math.atan2(P.x - c.x, P.z - c.z) : c.ry; a.ry += Math.atan2(Math.sin(w - a.ry), Math.cos(w - a.ry)) * Math.min(1, dt * 4); a.set = near ? 'talk' : c.set; if (d < 4.2 && !c.hi && c.hello) { c.hi = 1; const L = c.hello; say(a, typeof L === 'function' ? L() : L[Math.floor(Math.random() * L.length)], 3.4); act(a, 'wave'); } else if (d > 14) c.hi = 0; c.step?.(a, dt, d); }
  G.castBusy = 0; void Q; }
export function castTargets(consider) { for (const c of CAST) if (c.a && c.act) consider(c.x, c.a.y + 1.15, c.z, 3.4, () => ({ label: `${tr2('Поговорить')} — ${tr2(c.name)}`, act: () => c.act(c) })); }
import { tr as tr2 } from './core.js';
