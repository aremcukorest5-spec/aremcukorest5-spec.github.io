// Ties the new things together: hands, triggers, targets, funny effects, fireworks, smoke.
import { G, THREE, STRAINS, ITEMS, clamp, toast, tr, ceilAt, pick } from './core.js';
import { INV, held, hi, addItem } from './items.js';
import { NPCS, ST } from './npc.js';
import { hands, emitSmoke } from './player.js';
import { updateCast, castTargets, CAST, who, tell } from './cast.js';
import { initCrew, tickCrew, giveHeld, DEALERS, st, hired, stock, demandAt } from './crew.js';
import { initFolk, tickFolk, updateFolk, guests, sellGuests, GROUPS, fence } from './folk.js';
import { rankName, rankPart, daily, xp } from './rank.js';
import { updateMixers, mixerTargets, putIn, useAt, grabAt, place } from './mixer.js';
import { initFun, updateFun, ballGrab } from './fun.js';
import { updateGardener } from './biz.js';
import { pages } from './panels.js';
import { addPages } from './phone.js';
import { burst } from './scenes.js';
import { startAct } from './acts.js';
import { MIXFX } from './mixes.js';
const V = new THREE.Vector3(), V2 = new THREE.Vector3(), SELL = ['baggie', 'jar', 'joint', 'pack', 'buds'];
G.rankName = () => rankName(); G.rankPart = rankPart; G.demandAt = demandAt; G.placeMixer = place;
G.crewBadge = () => hired().filter(id => st(id).c > 60 || !stock(st(id))).length + (guests() ? 1 : 0); G.dayBadge = () => (daily()?.L || []).filter(q => q.h < q.n).length;
export function initMore() { const go = (n, f) => { try { f(); } catch (e) { console.error('more ' + n, e); } }; go('crew', initCrew); go('folk', initFolk); go('fun', initFun); addPages(pages); }

// ---------------- hands ----------------
const by = (p, r = .95) => CAST.find(c => c.a && Math.hypot(c.x - p.x, c.z - p.z) < r && p.y < c.h + .5);
// let go of a thing next to somebody, or over the mixer
G.putHook = (k, it, h) => { if (it.perm) return false; if (h.vel.length() < 5) { const c = by(h.pos); if (c && !it.gift) { if (DEALERS[c.id] && st(c.id)?.h && SELL.includes(it.t)) return !!giveHeld(c.id, it, 1) && done(k, it); const g = guests(); if (g && c.id[0] === 'g' && CAST.indexOf(c) > 0 && GROUPS[g.g].want === it.t && /^g\d/.test(c.id)) { sellGuests(it.n); return done(k, it); } if (c.id === 'hamster' && !['camera', 'money'].includes(it.t)) { const l = INV.hand, i = hi(k); fence.sell({ l, i, it }); tell(c, pick(['Беру!', 'Сойдёт.', 'Хорошая вещь.']), 2.2, 'count'); return true; } } } return putIn(k, it, h) && done(k, it); };
const done = (k, it) => { const i = hi(k); if (INV.hand[i] && INV.hand[i].n <= 0) INV.hand[i] = null; void it; G.onInv?.(); return true; };
G.grabHook = (k, h) => ballGrab(k, h) || !held(k) && grabAt(k, h);
G.useHook = k => { const it = held(k), h = hands()[k]; if (useAt(k)) return true; if (!it || !h.mesh) return false; if (it.t === 'salute') return salute(k, it); if (it.t === 'smokeb') return smokeBomb(k, it); if (SELL.includes(it.t) && !it.gift && !it.perm) { const c = by(h.pos, 1.1); if (c && DEALERS[c.id] && st(c.id)?.h) { giveHeld(c.id, it, 0); return done(k, it); } } return false; };
export function moreTargets(consider) { castTargets(consider); mixerTargets(consider); }

// ---------------- fireworks and smoke ----------------
const use = (k, it) => { it.n--; if (it.n <= 0) INV.hand[hi(k)] = null; G.onInv?.(); };
export function fireworks(x, z, y = 0) { for (let i = 0; i < 9; i++) setTimeout(() => { const X = x + (Math.random() - .5) * 7, Z = z + (Math.random() - .5) * 7, H = 11 + Math.random() * 7; for (let j = 0; j < 7; j++) setTimeout(() => emitSmoke(V.set(x + (X - x) * j / 7, y + H * j / 7, z + (Z - z) * j / 7), .12, .5, '#ffd9a0', null, .5), j * 55); G.sound?.('whoosh'); setTimeout(() => burst(X, y + H, Z), 430); }, i * 520); }
function salute(k, it) { const p = hands()[k].pos; if (ceilAt(p.x, p.z, p.y + .5) < 12) { toast('Только на улице!', 'bad'); return true; } use(k, it); fireworks(p.x, p.z, p.y); G.net?.sendFx({ k: 'salute', x: +p.x.toFixed(1), z: +p.z.toFixed(1), y: +p.y.toFixed(1) }); toast('Поехали! Смотри вверх', 'good'); G.xp?.(2); setTimeout(() => { for (const n of NPCS) if (n.g.visible && n.kind === 'civ' && Math.hypot(n.x - p.x, n.z - p.z) < 26 && n.st !== ST.flee && !n.dead) G.npcAct?.(n.id, pick(['clap', 'happy', 'danceUp', 'selfie']), 1); }, 900); return true; }
export function cloud(x, y, z) { for (let i = 0; i < 26; i++) setTimeout(() => { for (let j = 0; j < 3; j++) emitSmoke(V.set(x + (Math.random() - .5) * 2.4, y + .2 + Math.random() * 1.2, z + (Math.random() - .5) * 2.4), 1.1, 2.6, j ? '#c9ced2' : '#aeb5ba', null, 2.6); }, i * 130); G.sound?.('spray'); }
function smokeBomb(k, it) { const p = hands()[k].pos.clone(); use(k, it); cloud(p.x, p.y - .3, p.z); G.net?.sendFx({ k: 'cloud', x: +p.x.toFixed(1), y: +p.y.toFixed(1), z: +p.z.toFixed(1) }); if (G.isHost) G.loseCops?.(G.myId, p.x, p.z); else G.net?.sendAct({ k: 'smoke', x: p.x, z: p.z }); toast('Дым! Уходи, пока не рассеялось', 'good'); return true; }

// ---------------- what a mix does to people ----------------
const FUN = Object.keys(MIXFX);
G.partyFx = (n, s, send) => { const L = STRAINS[s]?.fx.filter(e => FUN.includes(e)); if (!L?.length || !n) return; n.mfx = { L, t: 50 }; if (send) G.net?.sendFx({ k: 'mfx', id: n.id, L }); };
const flame = (x, y, z, ry, s = 1) => { for (let i = 0; i < 3; i++) emitSmoke(V.set(x, y, z), .14, .45, ['#ffd24a', '#ff8a2a', '#ff4a1a'][i], V2.set(Math.sin(ry) * 3.4 * s, .1, Math.cos(ry) * 3.4 * s), .5); };
function npcParty(dt, t) { const all = (G.fx.bighead || 0) > 0, shine = (G.fx.glow || 0) > 0; for (const n of NPCS) { const m = n.mfx; if (m) { m.t -= dt; if (m.t <= 0 || n.dead) { n.mfx = null; } } const L = n.mfx?.L || [], hd = n.rig?.bones.head; if (!hd) continue; const big = L.includes('bighead') || all ? 2 : 1; if (n.hdS !== big || big !== 1) { n.hdS = big; hd.scale.setScalar(big === 1 ? 1 : big + Math.sin(t * 3 + n.id) * .08); } if (!n.g.visible || !L.length && !shine) continue; const d = Math.hypot(n.x - G.player.pos.x, n.z - G.player.pos.z); if (d > 40) continue;
    if (L.includes('bounce')) n.g.position.y += Math.abs(Math.sin(t * 5 + n.id)) * .75; if (L.includes('float')) { n.g.position.y += .55 + Math.sin(t * 1.4 + n.id) * .2; n.g.rotation.z = Math.sin(t * 1.1 + n.id) * .16; n.mz = 1; } else if (n.mz) { n.g.rotation.z = 0; n.mz = 0; } if ((L.includes('glow') || shine && d < 18) && n.mats) for (const q of n.mats) { q.emissive?.setHSL((t * .25 + n.id * .13) % 1, 1, .5); q.emissiveIntensity = .55; }
    if (L.includes('fire') && Math.random() < dt * 5 && d < 22) flame(n.x + Math.sin(n.vy || 0) * .3, n.h * .84, n.z + Math.cos(n.vy || 0) * .3, n.vy || 0); if (L.includes('bubbles') && Math.random() < dt * 6 && d < 22) emitSmoke(V.set(n.x, n.h * .9, n.z), .5, 1.6, pick(['#8fe0ff', '#ffc0ea', '#c8ffb0']), null, .22); if (L.includes('fast') && G.isHost && n.st === ST.walk) { n.spd0 ??= n.spd; n.spd = 3.4; } else if (n.spd0 != null) { n.spd = n.spd0; n.spd0 = null; } if (L.includes('crunch') && !n.act && Math.random() < dt && n.rig) startAct(n, 'eat'); }
  for (const n of NPCS) if (!n.mfx && n.spd0 != null) { n.spd = n.spd0; n.spd0 = null; } }
let glows = null, eatT = 0; const F = new THREE.Vector3();
function meParty(dt, t) { const f = G.fx; G.grav = f.float > 0 ? .28 : f.bounce > 0 ? .55 : 1; G.boost = (f.fast > 0 ? 1.45 : 1) * (f.bounce > 0 ? 1.3 : 1); const C = G.camera; if (f.fire > 0 && Math.random() < dt * 14) { C.getWorldPosition(F); C.getWorldDirection(V2); const ry = Math.atan2(V2.x, V2.z); flame(F.x + V2.x * .3, F.y - .1, F.z + V2.z * .3, ry, 1.2); if (Math.random() < .25) G.sound?.('spray'); for (const n of NPCS) if (n.kind === 'civ' && n.st === ST.walk && !n.dead && G.isHost) { const dx = n.x - F.x, dz = n.z - F.z, d = Math.hypot(dx, dz); if (d < 3 && (dx * V2.x + dz * V2.z) / d > .8) { n.st = ST.flee; n.tgt = G.myId; n.fleeT = 4; } } }
  if (f.bubbles > 0 && Math.random() < dt * 9) { C.getWorldPosition(F); C.getWorldDirection(V2); emitSmoke(F.addScaledVector(V2, .5).add(V.set(0, -.15, 0)), .6, 1.8, pick(['#8fe0ff', '#ffc0ea', '#c8ffb0', '#ffe9a0']), null, .2); } if (f.crunch > 0) { eatT -= dt; if (eatT <= 0) { eatT = 1; G.player.hp = Math.min(100, G.player.hp + 2); } }
  if (f.glow > 0) { if (!glows) glows = ['L', 'R'].map(() => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: G.glowTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); s.userData.dyn = true; G.scene.add(s); return s; }); ['L', 'R'].forEach((k, i) => { const h = hands()[k], s = glows[i]; s.visible = !!h.mesh; if (h.mesh) { s.position.copy(h.mesh.position); s.scale.setScalar(.7 + Math.sin(t * 5 + i) * .12); s.material.color.setHSL((t * .3 + i * .5) % 1, 1, .6); } }); } else if (glows) for (const s of glows) s.visible = false; }

// ---------------- every frame ----------------
G.onMoreFx = f => { if (f.k === 'jobok') { if (f.to === G.myId) G.jobOk?.(f.id); } else if (f.k === 'mfx') { const n = NPCS[f.id]; if (n) n.mfx = { L: f.L, t: 50 }; } else if (f.k === 'rank') G.onRankFx?.(f); else if (f.k === 'salute') fireworks(f.x, f.z, f.y); else if (f.k === 'cloud') cloud(f.x, f.y - .3, f.z); };
const seen = new Set(), safe = (n, f) => { try { f(); } catch (e) { const k = n + e.message; if (!seen.has(k)) { seen.add(k); console.error('more ' + n, e); toast('Ошибка (' + n + '): ' + e.message, 'bad'); } } };
export function updateMore(dt, t) { if (G.intro) return; safe('cast', () => updateCast(dt)); safe('folk', () => { updateFolk(dt, t); if (G.isHost) { tickFolk(dt); tickCrew(dt); } }); safe('mixer', () => updateMixers(dt, t)); safe('fun', () => updateFun(dt, t)); safe('gardener', () => updateGardener(dt)); safe('party', () => { npcParty(dt, t); meParty(dt, t); }); }
void ITEMS; void clamp; void addItem; void who; void xp; void tr;
