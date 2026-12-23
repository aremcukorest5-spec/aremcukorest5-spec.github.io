// Co-op: who is here, what they do, and one world for everybody.
// Whoever opened the room runs time, people, police, plants and deals; if he leaves, the next one takes over.
import { mopedState, passengerOf } from './ride.js';
import { G, THREE, model, lerp, uid, $, toast, tr } from './core.js';
import { itemMesh, syncAll, setObj } from './items.js';
import { hands } from './player.js';
import { rigged, poseBody, fistRotation } from './rig.js';
import { holding } from './gore.js';
import { pose, FINGERS } from './hand.js';
import { refreshOwned, DOORS, setDoor } from './world.js';
import { PRIV } from './priv.js';
import { signedLine } from './boss.js';
import { Wire, roomLine, peerLine, b64, unb64 } from './wire.js';
import { voiceField, hearVoice } from './voice.js';
import { mouth, overHead, dropHead } from './face.js';
import { snapshot, applySnapshot, onFx, hitNPC, gunPanic, applyHigh, witnessSale, NPCS } from './npc.js';

let jt = 0, wire = null, scene, sendT = 0, claim = false, since = 0, joined = 0, gotWorld = 0, hiT = 0, known = new Map(), diffT = 0, wantDiff = 0, slowT = 0, lastTick = 0, bad = 0;
export const newCode = () => String(1000 + Math.floor(Math.random() * 9000));
const avatars = new Map(); const UNROT = ['L', 'R'].map(s => fistRotation(s, new THREE.Quaternion(), new THREE.Quaternion()).invert()); // fist rotation -> pointing direction
function wipe(a) { a.props?.forEach(q => { q.mesh?.userData.dispose?.(); scene.remove(q.g); }); dropHead(a); scene.remove(a.g); }
export const MAX = 5; const live = k => !(G.pub && PRIV.has(k)); // on a public server everybody has money, rank and orders of his own
const KINDS = ['plants', 'items', 'lockers', 'drops', 'owned', 'deals', 'contacts', 'doors', 'rolls', 'taps', 'mopeds', 'mixers', 'crew'], ONES = ['order', 'spent', 'pending', 'ordersOn', 'listed', 'bank', 'jobs', 'heat', 'mail', 'rep', 'news', 'done', 'gang', 'story', 'bribe', 'pizza', 'lastPack', 'garage', 'work', 'xp', 'daily', 'favor', 'guests', 'event', 'demand', 'recipes', 'mixes', 'biz', 'gard', 'mood', 'ads', 'str', 'luna', 'best', 'funday'];

const tv = new THREE.Vector3(), tq = new THREE.Quaternion(), tq3 = new THREE.Quaternion();
const FULL = 'Комната полная: в ней уже 5 человек';
export async function connect(code, sc, status) {
  scene = sc; status('Подключаюсь…'); code = (code || 'BANAN').toUpperCase(); G.myId = uid() + uid(); G.isHost = true; claim = false; gotWorld = 0; since = Date.now(); G.guestIn = 0; known = new Map(); wire?.close();
  let line = null; G.joinT = jt = Date.now(); connect.full = connect.mute = false; try { line = await roomLine(code) || await peerLine(code, status, !!G.pub); } catch (e) { connect.full = e.message === 'full'; connect.mute = /не отвечает/.test(e.message || ''); status(connect.full ? FULL : 'Не удалось подключиться: ' + (e.message || e)); return false; }
  if (line.room) { const t0 = performance.now(); while (!line.up() && !line.why() && performance.now() - t0 < 9000) await new Promise(r => setTimeout(r, 120)); if (!line.up()) { line.close(); status('Нет связи с комнатой. Зайди в Claude под своим аккаунтом. Другу нужен свой аккаунт и личное приглашение от тебя: «Поделиться» → его почта.'); return false; } }
  if (line.room) { await new Promise(r => setTimeout(r, 1300)); if (line.cards().filter(c => c.v === 3).length >= MAX) { line.close(); connect.full = true; status(FULL); return false; } }
  line.onfull = () => { connect.full = true; G.onRoomFull?.(); }; wire = new Wire(line, G.myId); if (!line.adm) { const q = signedLine(wire, code, () => [...G.peers.keys()]); line.adm = q; line.boss = q.boss; } G.wire = wire;
  wire.hear('s', w => { if (G.isHost) return; const n = G.homeI, mine = n > 0 && (gotWorld || G.pub) ? [G.world.lockers['h' + n], G.world.plants['hp' + n]] : []; applyWorld(w); known = flat(); gotWorld = 1; if (mine[0] && !G.world.lockers['h' + n]) setObj('lockers', 'h' + n, mine[0]); if (mine[1] && !G.world.plants['hp' + n]) setObj('plants', 'hp' + n, mine[1]); G.onFriendWorld?.(); });
  wire.hear('d', (d, from) => { if (!G.isHost && !gotWorld) return; applyDiff(d); void from; });
  wire.hear('o', d => { if (!G.isHost && !gotWorld) return; applyObj(...d); });
  wire.hear('a', (d, from) => { if (G.isHost) hostAction({ ...d, from }); });
  wire.hear('fx', d => onFx(d));
  wire.hear('sl', d => { if (!G.pub) G.onSleep?.(d.clock, d.day); });
  wire.hear('hi', (d, from) => { if (G.isHost && claim) wire.send('s', worldPayload(), from, 's' + from); });
  line.adm?.hear(d => G.onAdm?.(d));
  wire.hear('_left', (d, id) => gone(id));
  G.net = api; G.roomCode = code; joined = performance.now(); status(G.pub ? 'Сервер найден' : 'В комнате. Ждём друга — он заходит по этой же ссылке и коду ' + code + '.');
  clearInterval(connect.iv); connect.iv = setInterval(() => { if (performance.now() - lastTick > 120) netTick(0, performance.now() / 1000); }, 50); // the line stays alive in the menu as well
  return true;
}
// somebody else's client whom our city sends to the packet (public servers): he takes it and the seller hears about it
const FJ = new Map(); export const foreignJob = (id, end) => { const j = FJ.get(id); if (!j) return null; if (end) { FJ.delete(id); api.sendFx({ k: 'jobok', to: j.from, id }); } else { const d = G.world.items[j.item]; if (!d) return false; if (d.it.n > j.n) setObj('items', j.item, { ...d, it: { ...d.it, n: d.it.n - j.n } }); else setObj('items', j.item, null); } return true; }; G.foreignJob = foreignJob;
export function disconnect() { clearInterval(connect.iv); try { wire?.close(); } catch (e) { } for (const id of [...G.peers.keys()]) { G.peers.delete(id); const a = avatars.get(id); if (a) { wipe(a); avatars.delete(id); } hearVoice(id, null, 1); } wire = null; G.wire = null; G.net = null; G.roomCode = null; G.isHost = true; claim = false; FJ.clear(); }
function gone(id) { const e = G.peers.get(id); if (!e) return; G.peers.delete(id); const a = avatars.get(id); if (a) { wipe(a); avatars.delete(id); } hearVoice(id, null, 1); G.onPeerLeave?.(e.name); judge(); }
// whose world is it: whoever has been running it the longest. A newcomer first looks around for a few seconds and never takes over.
function judge() { const ids = [G.myId, ...G.peers.keys()], H = [...G.peers.entries()].filter(([, e]) => e.ho); let host = G.isHost; if (H.length) { const older = H.some(([id, e]) => e.t0 < since || e.t0 === since && id < G.myId); if (!claim || older) { host = false; claim = false; } else host = true; } else if (!claim && performance.now() - joined > 3500 && [...ids].sort()[0] === G.myId) { claim = true; host = true; since = Date.now(); known = flat(); } else if (!claim && G.guestOf) host = false;
  if (performance.now() - joined < 9000 && wire && [...wire.peers.values()].filter(p => p.card?.h && (p.card.h[2] ?? 9e15) < jt).length >= MAX) { connect.full = true; setTimeout(() => G.onRoomFull?.()); }
  const was = G.isHost; G.isHost = host; if (was && !host) { G.onGuest?.(G.roomCode); hiT = 0; } else if (!was && host) { gotWorld = 1; G.onHostChange?.(true); } }

// ---------------- the world: only what changed goes on the line ----------------
const flat = () => { const w = G.world, o = new Map(); for (const k of KINDS) if (live(k)) for (const id in w[k] || {}) o.set(k + '|' + id, JSON.stringify(w[k][id])); for (const k of ONES) if (live(k)) o.set(k, JSON.stringify(k === 'mail' ? (w.mail || []).slice(0, 40) : w[k] ?? null)); return o; };
function diff() { const now = flat(), d = []; for (const [k, v] of now) if (known.get(k) !== v) d.push([k, JSON.parse(v)]); for (const k of known.keys()) if (!now.has(k)) d.push([k]); known = now; return d; }
function pushDiff() { const d = diff(); if (!d.length) return; let L = [], n = 0; for (const q of d) { const s = JSON.stringify(q).length; if (s > 900) { wire.send('d', [q], null, 'd' + q[0]); continue; } if (n + s > 900) { wire.tell('d', L); L = []; n = 0; } L.push(q); n += s; } if (L.length) wire.tell('d', L); }
function applyDiff(d) { const b0 = G.world.bank?.n ?? 0, m0 = G.world.mail?.[0]?.id; let vis = 0, own = 0; for (const [key, v] of d) { const i = key.indexOf('|'), k = i < 0 ? key : key.slice(0, i), id = i < 0 ? null : key.slice(i + 1); if (i < 0) { if (!ONES.includes(k) || !live(k)) continue; G.world[k] = v; known.set(key, JSON.stringify(v)); continue; } if (!KINDS.includes(k) || !live(k)) continue; const M = G.world[k] ||= {}; if (v == null) { delete M[id]; known.delete(key); } else { M[id] = v; known.set(key, JSON.stringify(v)); } if (k === 'plants' || k === 'items' || k === 'lockers') vis = 1; if (k === 'owned') own = 1; if (k === 'doors') door(id, v); } if (vis) syncAll(); if (own) refreshOwned(); news(b0, m0); }
const door = (id, v) => { const D = DOORS.find(q => q.p.id === id); if (D && !D.shut()) setDoor(D, v || 0); };
function news(b0, m0) { const w = G.world; if (w.bank && w.bank.n > b0) { G.sound?.('cash'); toast(`${tr('Банк')}: +$${w.bank.n - b0}`, 'good'); } if (w.mail?.[0] && w.mail[0].id !== m0 && m0 !== undefined) toast(`${tr('Сообщение')}: ${tr(w.mail[0].f)}`, 'good'); G.refreshPhone?.(); }
function worldPayload() { const w = G.world, o = {}; for (const k of KINDS) if (live(k)) o[k] = w[k] || {}; for (const k of ONES) if (live(k)) o[k] = k === 'mail' ? (w.mail || []).slice(0, 40) : w[k] ?? null; return o; }
function applyWorld(w) { for (const k of KINDS) if (live(k)) G.world[k] = w[k] || {}; for (const k of ONES) if (live(k) && w[k] !== undefined && w[k] !== null) G.world[k] = w[k]; for (const id in w.doors || {}) door(id, w.doors[id]); G.refreshPhone?.(); syncAll(); refreshOwned(); }
function applyObj(kind, id, data) { if (!KINDS.includes(kind) || !live(kind)) return; const M = G.world[kind] ||= {}; if (data == null) { delete M[id]; known.delete(kind + '|' + id); } else { M[id] = data; known.set(kind + '|' + id, JSON.stringify(data)); } if (kind === 'owned') refreshOwned(); if (kind === 'doors') door(id, data); else syncAll(); }
function hostAction(d) {
  if (d.k === 'gangpaid') G.gangPaid(d.gid, d.from); if (d.k === 'seen') witnessSale(d.x, d.z, d.from, 15);
  if (d.k === 'hit') hitNPC(d.id, d.dx, d.dz, d.from, d.z, d.kn, d.g); if (d.k === 'shot') gunPanic(d.x, d.z, d.from); if (d.k === 'smoke') G.loseCops?.(d.from, d.x, d.z);
  if (d.k === 'client') { const n = G.sendClient?.(d.j, d.x, d.z); if (n) FJ.set(d.j.id, { ...d.j, from: d.from }); }
  if (d.k === 'heart') G.tornHeart(d.id, d.from); if (d.k === 'hold') G.holdHeart(d.id); if (d.k === 'head') G.tornHead(d.id, d.from); if (d.k === 'drag') G.dragBody(d);
  if (d.k === 'sold') { applyHigh(d.id, d.s); if (d.deal) delete G.world.deals[d.deal]; if (d.contact) G.world.contacts[d.id] = 1; witnessSale(d.x, d.z, d.from); wantDiff = 1; }
}

const api = {
  sendObj(kind, id, data) { if (!G.isHost && !gotWorld || !live(kind)) return; if (data == null) known.delete(kind + '|' + id); else known.set(kind + '|' + id, JSON.stringify(data)); wire.tell('o', [kind, id, data ?? null]); },
  sendWorld() { wantDiff = 1; }, sendAct(a) { wire.tell('a', a); }, sendFx(f) { if (G.peers.size) wire.tell('fx', f); }, sendSleep(clock, day) { wire.tell('sl', { clock, day }); },
};
// ---------------- my card: body, head, hands and fingers in 58 bytes ----------------
const A = new Int16Array(29), cm = v => Math.max(-32767, Math.min(32767, Math.round(v * 100))), qi = v => Math.round(v * 32000); const putQ = (i, q) => { A[i] = qi(q.x); A[i + 1] = qi(q.y); A[i + 2] = qi(q.z); A[i + 3] = qi(q.w); }, putV = (i, v) => { A[i] = cm(v.x); A[i + 1] = cm(v.y); A[i + 2] = cm(v.z); };
function me() { const P = G.player, H = hands(), fg = k => { const c = G.myHands?.[k].cur; return c ? ['t', 'i', 'm'].reduce((a, f) => a * 10 + Math.round(Math.min(1, Math.max(0, c[f])) * 9), 0) : 0; }; putV(0, P.pos); A[3] = Math.round(P.yaw * 1000) % 32000; G.camera.getWorldPosition(tv); putV(4, tv); putQ(7, G.camera.getWorldQuaternion(tq)); let fl = (P.inBed ? 1 : 0) | (G.hidden ? 2 : 0) | (P.moving ? 4 : 0) | (P.lit ? 8 : 0) | (G.adm?.cop ? 64 : 0); for (const [k, i, b] of [['L', 11, 16], ['R', 18, 32]]) { const h = H[k]; if (h.mesh && h.rot) { fl |= b; putV(i, h.mesh.position); putQ(i + 3, h.rot); } } A[25] = fl; A[26] = cm(G.eyeH || .92); A[27] = fg('L'); A[28] = fg('R'); return b64(new Uint8Array(A.buffer)); }
const F = new Float32Array(29); function unpack(s) { const u = unb64(s), a = new Int16Array(u.buffer, 0, 29), f = new Float32Array(29); for (let i = 0; i < 29; i++) f[i] = a[i]; for (const i of [0, 1, 2, 4, 5, 6, 11, 12, 13, 18, 19, 20, 26]) f[i] /= 100; f[3] /= 1000; for (const i of [7, 14, 21]) for (let k = 0; k < 4; k++) f[i + k] /= 32000; return f; }
const card = () => { const P = G.player, h = G.INV.hand[1], l = G.INV.hand[0], x = { n: G.name }; if (G.vrErr && !G.inVR) x.er = G.vrErr.slice(0, 120); if (h) { x.h = h.t; if (h.s) x.s = h.s; if (h.m) x.m = h.m; } if (l) { x.l = l.t; if (l.s) x.ls = l.s; if (l.m && !x.m) x.m = l.m; } const wk = ['hat', 'body', 'fur'].map(q => G.settings.look?.[q] || '').join('|'); if (wk !== '||') x.wk = wk; const gl = holding('L'), gr = holding('R'); if (gl) x.gl = gl; if (gr) x.gr = gr; void P; const o = { a: me(), x, h: [claim ? 1 : 0, since, jt, G.homeI ?? -1] }, mo = mopedState(), tb = G.tabletAt?.(); if (mo) o.mo = mo; if (tb) o.tb = tb; const ps = passengerOf(); if (ps) o.ps = ps; const v = voiceField(); if (v) o.o = v; if (G.isHost && claim && G.peers.size) { o.ck = [+G.world.clock.toFixed(2), G.world.day, G.frozen ? 1 : 0]; o.w = b64(snapshot()); const y = G.trafficOut?.(); if (y) o.y = b64(y); o.b = G.dogAt?.(); } return o; };

// ---------------- the others: shown a blink late, but perfectly smooth ----------------
const mixA = (f, g, u, o) => { for (const i of [0, 1, 2, 4, 5, 6, 11, 12, 13, 18, 19, 20]) o[i] = f[i] + (g[i] - f[i]) * u; o[3] = f[3] + Math.atan2(Math.sin(g[3] - f[3]), Math.cos(g[3] - f[3])) * u; for (const i of [7, 14, 21]) { let d = 0; for (let k = 0; k < 4; k++) d += f[i + k] * g[i + k]; const s = d < 0 ? -1 : 1; let l = 0; for (let k = 0; k < 4; k++) { o[i + k] = f[i + k] * (1 - u) + g[i + k] * u * s; l += o[i + k] ** 2; } l = Math.sqrt(l) || 1; for (let k = 0; k < 4; k++) o[i + k] /= l; } for (const i of [25, 26, 27, 28]) o[i] = g[i]; return o; };
function hearCards() { wire.read(); for (const [id, p] of wire.peers) { const c = p.card; if (!c) continue; let e = G.peers.get(id); if (!e) { if (G.peers.size >= MAX - 1) continue; e = { buf: [] }; G.peers.set(id, e); e.name = c.x?.n; if (!claim) hiT = 0; setTimeout(() => G.peers.has(id) && G.onPeerJoin?.(e.name), 300); } if (p.fresh) { p.fresh = false; const x = c.x || {}; e.name = x.n; e.held = x.h || null; e.hs = x.s || null; e.heldL = x.l || null; e.hsL = x.ls || null; e.m = x.m || null; e.wk = x.wk || '||'; e.gp = [x.gl || 0, x.gr || 0]; e.ho = c.h?.[0] || 0; e.t0 = c.h?.[1] ?? 9e15; e.jt = c.h?.[2] ?? 9e15; e.hm = c.h?.[3] ?? -1; e.boss = !!wire.line.boss?.(id); e.tb = c.tb || null; try { const s = { T: c.T, f: unpack(c.a), mo: c.mo || null }; e.buf.push(s); if (e.buf.length > 30) e.buf.shift(); } catch (err) { } if (c.ck && e.ho && !G.isHost) { const late = Math.min(400, performance.now() - p.T - p.off) / 1000; G.world.clock = c.ck[0] + (c.ck[2] ? 0 : late); G.world.day = c.ck[1]; G.frozen = !!c.ck[2]; if (c.w) applySnapshot(unb64(c.w), c.T, p); if (c.y) G.trafficIn?.(unb64(c.y)); G.dogNet = c.b || null; } }
    e.rtt = p.rtt; e.quiet = performance.now() - p.got; // where they are right now: a little behind the newest card
    const at = performance.now() - p.off - Math.min(280, 70 + p.jit * 2.2), B = e.buf; if (!B.length) continue; while (B.length > 2 && B[1].T <= at) B.shift(); let f = B[0], g = B[1] || f, u = g === f ? 0 : (at - f.T) / Math.max(1, g.T - f.T); u = Math.max(0, Math.min(g === B.at(-1) ? 1 + Math.min(1, 90 / Math.max(20, g.T - f.T)) : 1, u)); if (Math.hypot(g.f[0] - f.f[0], g.f[2] - f.f[2]) > 5) u = 1; const o = mixA(f.f, g.f, u, e.f ||= new Float32Array(29)), fl = o[25];
    e.pos = [o[0], o[1], o[2]]; e.ry = o[3]; e.head = [o[4], o[5], o[6]]; e.hq = [o[7], o[8], o[9], o[10]]; e.bed = fl & 1; e.hid = !!(fl & 2); e.nc = !!(fl & 64); e.mv = fl & 4; e.lit = fl & 8; e.lh = fl & 16 ? [o[11], o[12], o[13]] : null; e.lq = fl & 16 ? [o[14], o[15], o[16], o[17]] : null; e.rh = fl & 32 ? [o[18], o[19], o[20]] : null; e.rq = fl & 32 ? [o[21], o[22], o[23], o[24]] : null; e.sz = o[26] || .92; e.fg = String(o[27]).padStart(3, '0') + String(o[28]).padStart(3, '0');
    if (g.mo && f.mo && f.mo[0] === g.mo[0]) { const m = [...g.mo]; for (let i = 1; i < m.length; i++) m[i] = i === 4 ? f.mo[4] + Math.atan2(Math.sin(g.mo[4] - f.mo[4]), Math.cos(g.mo[4] - f.mo[4])) * u : typeof m[i] === 'number' ? f.mo[i] + (g.mo[i] - f.mo[i]) * u : m[i]; e.mo = m; } else e.mo = g.mo; e.ps = p.card.ps || null; if (e.ps && G.seat2) { const q = G.seat2(e.ps, tv); if (q) { const dx = q.x - e.head[0], dy = q.y - e.head[1], dz = q.z - e.head[2]; for (const k of ['pos', 'head', 'lh', 'rh']) if (e[k]) { e[k][0] += dx; e[k][1] += dy; e[k][2] += dz; } } } } }

// ---------------- per-frame ----------------
export function netTick(dt, t) {
  if (!wire) return; { const w = performance.now(); dt = Math.min(.3, (w - lastTick) / 1000); lastTick = w; } hearCards();
  sendT -= dt; if (sendT <= 0) { sendT = Math.max(-.02, sendT + (G.peers.size > 2 ? .064 : G.peers.size ? .05 : .25)); try { wire.post(card()); } catch (e) { if (!bad++) console.warn('card', e); } }
  hiT -= dt; if (hiT <= 0) { hiT = 1.6; judge(); if (!G.isHost && !gotWorld) { const h = [...G.peers].find(([, e]) => e.ho); if (h) wire.tell('hi', { n: G.name }, h[0]); } }
  diffT -= dt; if (diffT <= 0 || wantDiff && diffT < .3) { diffT = .5; if (G.isHost ? claim && G.peers.size : wantDiff && gotWorld) pushDiff(); wantDiff = 0; }
  G.netOk = wire.line.alive();
  // avatars
  for (const [id, p] of G.peers) {
    if (!p.pos) continue; let a = avatars.get(id); p.talk = hearVoice(id, wire.peers.get(id)?.card?.o, dt) || 0;
    if (a && Math.abs(a.sz - p.sz) > .02) { wipe(a); a = null; }
    if (!a) { const r = rigged('gorilla', p.sz / .86, 1.25 * p.sz / .92); scene.add(r.g); a = { r, g: r.g, sz: p.sz, head: new THREE.Vector3(...p.head), feet: p.pos[1], yaw: p.ry, L: null, R: null, props: [{ g: new THREE.Group() }, { g: new THREE.Group() }] }; a.props.forEach(q => scene.add(q.g)); avatars.set(id, a); }
    if (a.wk !== p.wk) { a.wk = p.wk; const [hat, body, fur] = (p.wk || '||').split('|'); G.wear(a.r, { hat, body, fur }); }
    a.head.set(...p.head); a.feet = p.pos[1]; { const d = Math.atan2(Math.sin(p.ry - a.yaw), Math.cos(p.ry - a.yaw)); a.yaw += d * Math.min(1, dt * (Math.abs(d) > .5 ? 9 : 4)); } a.g.visible = !p.hid && p.quiet < 9000;
    for (const [s, v, q] of [['L', p.lh, p.lq], ['R', p.rh, p.rq]]) { if (!v || !q) { a[s] = null; continue; } a[s] ||= { pos: new THREE.Vector3(), rot: new THREE.Quaternion() }; a[s].pos.set(...v); a[s].rot.set(...q); }
    poseBody(a.r, a.head, a.feet, a.yaw, a.L, a.R, dt); lookWith(a.r, tq.set(...p.hq)); mouth(a.r, p.talk, dt);
    if (p.fg) ['L', 'R'].forEach((q, i) => { const h = a.r.hands[q], f = p.fg.slice(i * 3, i * 3 + 3), k = Math.min(1, dt * 16); ['t', 'i', 'm'].forEach((n, j) => { h.cur[n] += (+f[j] / 9 - h.cur[n]) * k; }); h.cur.r = h.cur.p = h.cur.m; pose(h, h.cur); });
    overHead(a, { name: p.name, boss: p.boss, talk: p.talk, quiet: p.quiet, bed: p.bed, show: a.g.visible }, a.head, dt); five(id, p, t);
    a.props.forEach((q, i) => { const H = i ? a.R : a.L, gore = p.gp?.[i], t = i ? p.held : p.heldL, key = gore || (t || '') + ((i ? p.hs : p.hsL) || '') + (t === 'head' ? p.m : ''); if (key !== q.key) { q.mesh?.userData.dispose?.(); q.g.clear(); q.mesh = null; q.key = key; if (gore) q.mesh = G.friendProp(gore); else if (t) { q.mesh = t === 'head' ? G.headInHand({ m: p.m || 'ape' }) : itemMesh({ t, s: i ? p.hs : p.hsL, n: 1 }); if (t !== 'head') q.mesh.scale.setScalar(1.3); } if (q.mesh) q.g.add(q.mesh); }
      q.g.visible = !!H && a.g.visible && !!q.mesh; if (!q.g.visible) return; q.g.quaternion.copy(H.rot).multiply(UNROT[i]); q.g.position.copy(H.pos).add(tv.set((i ? -1 : 1) * .07, 0, -.05).applyQuaternion(q.g.quaternion)); q.g.updateMatrixWorld(true); q.mesh.userData.update?.(dt); });
  }
}
// the head turns the way the eyes look
const HALF = new THREE.Quaternion(0, 1, 0, 0); export function lookWith(r, q) { const h = r.bones.head; h.parent.updateWorldMatrix(true, false); h.parent.getWorldQuaternion(tq3).invert(); tq3.multiply(q).multiply(HALF); h.quaternion.slerpQuaternions(ID, tq3, .88); h.updateMatrixWorld(true); } const ID = new THREE.Quaternion(); G.lookWith = lookWith;
// a name over your friend's head, and a high five when your palms meet
let fiveT = 0; function five(id, p, t) { if (t < fiveT) return; for (const k of ['L', 'R']) { const h = hands()[k]; if (!h.mesh || G.INV.hand[k === 'L' ? 0 : 1] || h.vel.length() < .5) continue; for (const q of [p.lh, p.rh]) if (q && tv.set(...q).distanceTo(h.pos) < .19) { fiveT = t + 1.2; G.sound?.('clap'); G.buzz?.(k, .9, 90); toast(`${tr('Дай пять')}, ${p.name}!`, 'good'); api.sendFx({ k: 'five', to: id, n: G.name }); for (let i = 0; i < 14; i++) G.emit?.('water', h.pos, tq2.set((Math.random() - .5) * 2.4, Math.random() * 2, (Math.random() - .5) * 2.4), .5, .8); return; } } }
const tq2 = new THREE.Vector3(); G.fiveFx = f => { if (f.to !== G.myId) return; G.sound?.('clap'); for (const k of ['L', 'R']) G.buzz?.(k, .7, 80); toast(`${f.n}: ${tr('дай пять')}!`, 'good'); };
// step out right next to a friend
G.toFriend = id => { const p = G.peers.get(id); if (!p?.pos) return; if (G.chasedBy) { toast('За тобой погоня: не сейчас', 'bad'); return; } G.fadeTo = 1; setTimeout(() => { let b = null; for (let i = 0; i < 16 && !b; i++) { const a = i * 2.4, q = { x: p.pos[0] + Math.cos(a) * (.9 + i * .06), y: p.pos[1], z: p.pos[2] + Math.sin(a) * (.9 + i * .06) }, x = q.x, z = q.z; G.resolve(q, .25, 1); if (Math.hypot(q.x - x, q.z - z) < .05) b = q; } b ||= { x: p.pos[0], z: p.pos[2] }; G.placeRig(b.x, p.pos[1] + .05, b.z, Math.atan2(b.x - p.pos[0], b.z - p.pos[2])); G.fadeTo = 0; setTimeout(() => G.fadeTo = null, 900); }, 700); };
export const isOnline = () => !!wire, avatarOf = id => avatars.get(id); G.worldReady = () => !!wire && (G.isHost ? claim : !!gotWorld);
