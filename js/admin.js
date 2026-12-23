// The admin menu. Only the owner of this page has it: the platform itself says who is looking (user.isOwner), not a name
// or a password in the game. Orders to friends go over the room topic 'adm', which nobody but the owner may send on.
import { G, THREE, ITEMS, STRAINS, toast, tr, money, clamp, $, groundAt } from './core.js';
import { INV, addItem, earn, cash, setObj, dropItem } from './items.js';
import { NPCS, ST, gangOf, gunPanic, reviveAll } from './npc.js';
import { open, refresh, closePanel } from './ui.js';
import { hands, placeRig } from './player.js';
import { trace } from './guns.js';
import { ARMS } from './arms.js';
import { bankAdd } from './jobs.js';
import { setRain } from './weather.js';
import { gain, owned, callHere } from './ride.js';
import { SPEC } from './vehicles.js';
import { RANKS, rank, xp } from './rank.js';
import { LEGEND } from './mixes.js';
import { DEALERS, st as dealer } from './crew.js';
import { BIZ } from './biz.js';
import { dropBag, setDemand } from './folk.js';
import { fireworks, cloud } from './more.js';
import { placeNear } from './cast.js';
import { PLACES } from './panels.js';
import { PROPS, TURF, TALK, DISTRICTS, refreshOwned } from './world.js';
import { S, step, CHAPTER } from './story.js';
import { pubId } from './priv.js';
import { onSite, unlock, remembered } from './boss.js';

const V = new THREE.Vector3(), D = new THREE.Vector3(), H = new THREE.Vector3(); let tab = 'pow', strain = 'og', page = 0, pal = null, sure = 0, rain = 0, ring = null;
G.keyHint = s => { const t = tr(s); return G.adm ? t.replace(/^Y/, 'X') : t; };
export async function initAdmin() { if (onSite()) { const box = $('bossBox'); if (await remembered()) crown(); else if (box) { box.hidden = false; $('bossGo').onclick = async () => { const b = $('bossGo'), s = $('bossSay'); b.disabled = true; s.textContent = tr('Проверяю…'); const ok = await G.bossCode($('bossCode').value); b.disabled = false; s.textContent = ok ? '' : tr('Код не подошёл'); }; } return; }
  let mine = false; try { const u = await window.claude?.use?.('user'); mine = (await u?.isOwner?.()) === true; } catch (e) { } if (mine) crown(); }
// on a site of his own the creator proves himself with his code (boss.js)
G.bossCode = async c => { if (!onSite() || !await unlock(c)) return false; if (!G.adm) crown(); return true; };
function crown() { const box = $('bossBox'); if (box) box.hidden = true;
  G.adm = { fly: 0, clip: 0, god: 0, cop: 0, inf: 0, aim: 0, fist: 0, low: 0, spd: 1 }; G.ui.admin = () => { if (G.uiOpen) { const was = shown; closePanel(); if (was) return; } shown = 1; open(menu, () => { shown = 0; sure = 0; }); };
  const hurt = G.onHurt, jail = G.onArrest; G.onHurt = (...a) => { if (!G.adm.god) hurt(...a); }; G.onArrest = () => { if (!G.adm.god && !G.adm.cop) jail(); };
  const h = $('bossTxt'); if (h) { h.textContent = tr('Ты создатель игры. В игре: Y — админ-меню, X — телефон. Друзья этого меню не видят.'); h.hidden = false; } if (G.started) G.adminHint(); }
let shown = 0; G.adminHint = () => { if (G.adm && !G.adm.told && !G.intro) { G.adm.told = 1; toast('Ты создатель: Y — админ-меню, X — телефон', 'good'); } };

// ---------------- what it can do ----------------
const sync = () => { G.net?.sendWorld(); G.refreshPhone?.(); }, say = (t, c = 'good') => { toast(t, c); refresh(); };
const line = () => G.wire?.line?.adm, tell = d => { if (G.peers.size) line()?.send(d); };
// things only the one who runs the world can change
const world = c => { if (G.isHost) run(c); else tell({ k: 'world', c }); };
function run(c) { const w = G.world;
  if (c.k === 'time') { w.clock = Math.floor(w.clock / 1440) * 1440 + clamp(+c.h || 0, 0, 23.9) * 60; sync(); }
  else if (c.k === 'ice') G.iceTime = c.v ? 1 : 0;
  else if (c.k === 'calm') { w.heat = {}; for (const n of NPCS) if (n.st === ST.chase && n.tgt === c.id) G.loseCops(c.id, n.x, n.z); sync(); }
  else if (c.k === 'alive') reviveAll();
  else if (c.k === 'panic') gunPanic(c.x, c.z, c.id); }
function go(x, z, y = 1, name) { if (G.player.ride) { toast('Сначала слезь', 'bad'); return; } closePanel(); placeRig(x, Math.max(0, groundAt(x, z, y)) + .02, z); if (name) toast(`${tr('Ты здесь')}: ${tr(name)}`, 'good'); G.sound?.('whoosh'); }
const near = (q, name) => { const [x, z] = placeNear(q.x, q.z, .4); go(x, z, 1, name); };
const give = (it, all) => { const m = ITEMS[it.t].max, few = { papers: 10, bags: 10, cig: 5, ammo: 60, shells: 12, buds: 10 }[it.t] || 1; addItem({ ...it, n: all ? m : Math.min(m, few) }); G.sound?.('zip'); G.beltDirty = 1; toast(`${tr('Держи')}: ${tr(ITEMS[it.t].name)}`, 'good'); };
const grow = () => { let k = 0; for (const [id, p] of Object.entries(G.world.plants)) if (p.s) { setObj('plants', id, { ...p, g: 1, w: 100, bu: 1 }); k++; } say(k ? `${tr('Кусты выросли')}: ${k}` : 'Кустов нет', k ? 'good' : 'bad'); };
const morning = () => { if (G.pub) { world({ k: 'time', h: 8 }); say('Утро'); return; } const c = G.world.clock, w = (Math.floor(c / 1440) + (c % 1440 >= 480 ? 1 : 0)) * 1440 + 480, d = Math.floor(w / 1440) + 1; closePanel(); G.net?.sendSleep(w, d); G.onSleep(w, d); };
const ranks = n => { const r = Math.min(RANKS.length - 1, n); if (r <= rank()) { toast('Выше ранга нет', 'bad'); return; } G.xp(RANKS[r][1] - xp()); refresh(); };
const crew = () => { for (const id in DEALERS) if (!dealer(id)?.h) setObj('crew', id, { h: 1, st: [], c: 0, n: 0, next: 0, ...(G.pub ? { by: pubId() } : {}) }); sync(); say('Все барыги работают на тебя'); };
const shops = () => { for (const id in BIZ) (G.world.biz ||= {})[id] ||= { t: G.world.clock }; sync(); say('Все магазины твои'); };
const houses = () => { for (const p of Object.values(PROPS)) if (!p.open) setObj('owned', p.id, 1); refreshOwned(); sync(); say('Вся недвижимость твоя'); };
const yards = () => { for (const t of TURF) gangOf(t.id).own = 1; sync(); say('Все дворы твои'); };
const recipes = () => { for (const k in LEGEND) (G.world.recipes ||= {})[k] = 1; sync(); say('Все рецепты в телефоне'); };
const skip = () => { const s = S(), q = step(); if (q.id === 'free') { toast('Сюжет уже пройден', 'bad'); return; } s.i++; s.on = 0; sync(); say(`${tr('Дальше по сюжету')}: ${tr(CHAPTER[step().ch])}`); };
const car = k => { if (!owned().includes(k)) gain(k); sync(); closePanel(); if (callHere(k)) toast(`${tr(SPEC[k].name)} ${tr('подъехал к тебе')}`, 'good'); else toast('Тут мало места, выйди на улицу', 'bad'); };
const moneyRain = () => { const P = G.player.pos; for (let i = 0; i < 14; i++) setTimeout(() => { const a = Math.random() * 6.283, r = .8 + Math.random() * 2.4; dropItem({ t: 'money', n: 100 }, V.set(P.x + Math.cos(a) * r, P.y + 3.4, P.z + Math.sin(a) * r), { x: 0, y: 0, z: 0 }); }, i * 160); G.sound?.('cash'); };
const dance = () => { const P = G.player.pos; let k = 0; for (const n of NPCS) if (n.g.visible && !n.dead && n.kind !== 'car' && n.kind !== 'sup' && (n.st === ST.walk || n.st === ST.wait || n.st === ST.hang) && Math.hypot(n.x - P.x, n.z - P.z) < 40) { G.npcAct?.(n.id, ['danceUp', 'floss'][k++ % 2], 1); } say(k ? `${tr('Танцуют')}: ${k}` : 'Рядом никого', k ? 'good' : 'bad'); };

// ---------------- the window ----------------
const RW = .663, keys = (cells, title, n = 3) => ({ title, keys: 1, cols: n, cw: (RW - .012) / n - .012, ch: .046, lip: .001, fs: .0195, cells }), b = (text, onClick, cls) => ({ text, onClick, cls });
const tog = (text, k, f) => b(text, () => { G.adm[k] = G.adm[k] ? 0 : 1; f?.(G.adm[k]); refresh(); }, G.adm[k] ? 'good' : '');
const goods = L => ({ cols: 5, cw: (RW - .012) / 5 - .012, ch: .072, lip: .022, cells: L.map(t => { const it = { t, n: 1 }; if (ITEMS[t].strain) Object.assign(it, { s: strain, q: 1 }); if (t === 'soda') it.m = 'cola'; if (t === 'can') it.w = 100; if (ARMS[t]) it.a = ARMS[t].mag; return { it, label: ITEMS[t].name, onClick: alt => give(it, alt) }; }) });
const THINGS = ['seed', 'buds', 'baggie', 'jar', 'joint', 'pack', 'pot', 'soil', 'can', 'fert', 'spray', 'scissors', 'bags', 'jarE', 'papers', 'hammer', 'locker', 'mixer', 'chili', 'honey', 'choco', 'ice', 'glit', 'soda', 'chips', 'banana', 'energy', 'cig', 'heart', 'salute'], GUNS = ['gpistol', 'grevolver', 'gsmg', 'gshotgun', 'grifle', 'ammo', 'shells', 'vest', 'knife', 'smokeb'];
const TABS = [['pow', 'Силы'], ['cash', 'Деньги'], ['things', 'Вещи'], ['guns', 'Оружие'], ['world', 'Мир'], ['tp', 'Телепорт'], ['prog', 'Открыть всё'], ['fun', 'Веселье'], ['pals', 'Друзья']];
const NOTE = { pow: 'Полёт: левый стик вперёд — летишь, куда смотришь', cash: () => `${tr('Наличные')}: ${money(cash())} · ${tr('карта')}: ${money(G.world.bank.n)}`, things: 'Курок — одну штуку, A — целую пачку', guns: 'Курок — одну штуку, A — целую пачку', world: 'Время меняется для всех, кто в игре', tp: 'Нажми место — и ты уже там', prog: 'Открытое сохраняется вместе с игрой', fun: 'Друзья тоже это видят', pals: 'Команды друзьям можешь слать только ты' };
const BODY = {
  pow: () => { const A = G.adm; return [keys([tog('Летать', 'fly'), tog('Сквозь стены', 'clip', v => { if (v) A.fly = 1; }), tog('Бессмертие', 'god'), tog('Копы не видят', 'cop', v => { if (v) world({ k: 'calm', id: G.myId }); }), tog('Аимбот', 'aim'), tog('Патроны без конца', 'inf'), tog('Супер-удар', 'fist'), tog('Лунный прыжок', 'low'), b(`${tr('Скорость')} ×${A.spd}`, () => { A.spd = A.spd % 3 + 1; refresh(); }, A.spd > 1 ? 'good' : '')], 'Включить и выключить'),
    keys([b('Вылечить меня', () => { G.player.hp = G.player.st = 100; say('Ты здоров'); }), b('Броня', () => { G.player.armor = 100; say('Броня полная'); }), b('Снять розыск', () => { world({ k: 'calm', id: G.myId }); say('Копы про тебя забыли'); }), b('Выключить всё', () => { Object.assign(A, { fly: 0, clip: 0, god: 0, cop: 0, inf: 0, aim: 0, fist: 0, low: 0, spd: 1 }); refresh(); }, 'bad')], 'Сразу')]; },
  cash: () => [keys([100, 1000, 10000].map(n => b('+' + money(n), () => { earn(n); G.sound?.('cash'); refresh(); }, 'good')), 'Наличными'), keys([1000, 10000, 100000, 1000000].map(n => b('+' + money(n), () => { bankAdd(n, 'Админ'); refresh(); }, 'good')), 'На карту', 2)],
  things: () => { const n = Math.ceil(THINGS.length / 15); return [{ title: 'Сорт для семян и товара', cols: 6, cw: (RW - .012) / 6 - .012, ch: .05, lip: .02, cells: ['og', 'sour', 'purple', 'green', 'gdp', 'banana'].map(s => ({ it: { t: 'buds', s, n: 1 }, label: STRAINS[s].name, sel: s === strain, onClick: () => { strain = s; refresh(); } })) }, goods(THINGS.slice(page * 15, page * 15 + 15)), keys([b('←', () => { page = (page + n - 1) % n; refresh(); }), b(`${page + 1} / ${n}`, () => { }), b('→', () => { page = (page + 1) % n; refresh(); })])]; },
  guns: () => [goods(GUNS), keys([b('Дать всё сразу', () => { for (const t of GUNS) addItem({ t, n: { ammo: 240, shells: 60, smokeb: 5 }[t] || 1, ...(ARMS[t] ? { a: ARMS[t].mag } : {}) }); G.beltDirty = 1; G.sound?.('zip'); say('Весь арсенал у тебя'); }, 'good'), tog('Аимбот', 'aim'), tog('Патроны без конца', 'inf')])],
  world: () => [keys([['Утро', 8], ['День', 13], ['Вечер', 19.5], ['Ночь', 23]].map(([t, h]) => b(t, () => { world({ k: 'time', h }); say(`${tr('Время')}: ${tr(t)}`); })), 'Время', 4), keys([b(G.iceTime ? 'Пустить время' : 'Остановить время', () => { G.iceTime = G.iceTime ? 0 : 1; world({ k: 'ice', v: G.iceTime }); refresh(); }, G.iceTime ? 'good' : ''), b('Следующий день', morning), b('Дождь', () => { rain = rain ? 0 : 1; setRain(rain); tell({ k: 'rain', v: rain }); refresh(); }, rain ? 'good' : '')]),
    keys([b('Вырастить кусты', grow), b('Оживить всех', () => { world({ k: 'alive' }); say('Все снова на ногах'); }), b('Снять розыск', () => { world({ k: 'calm', id: G.myId }); say('Копы про тебя забыли'); })], 'Город')],
  tp: () => { const mum = TALK.find(t => t.id === 'mum'), L = PLACES().map(([n, q]) => b(n, () => near(q, n))); if (mum) L.push(b('К маме в палату', () => go(mum.x + 1.2, mum.z + 1.2, 4, 'Палата 1'))); if (G.supplierSpot) L.push(b('К Бреду', () => near(G.supplierSpot, 'Бред'))); if (G.waypoint) L.push(b('К моей метке', () => near(G.waypoint, G.waypoint.name || 'Метка'), 'good')); return [keys(L, 'Куда?')]; },
  prog: () => [keys(['moto', 'quad', 'cabrio'].map(k => b(SPEC[k].name, () => car(k))), 'Транспорт: дать и позвать'), keys([b('+1 ранг', () => ranks(rank() + 1)), b('Высший ранг', () => ranks(99)), b('Все рецепты', recipes), b('Все барыги', crew), b('Все магазины', shops), b('Все дома', houses), b('Все дворы', yards), b('Шаг сюжета', skip)], 'Прогресс')],
  fun: () => [keys([b('Салют', () => { const P = G.player.pos; fireworks(P.x, P.z, P.y); G.net?.sendFx({ k: 'salute', x: +P.x.toFixed(1), z: +P.z.toFixed(1), y: +P.y.toFixed(1) }); }), b('Денежный дождь', moneyRain), b('Мешок с деньгами', () => { if (G.world.event) { toast('Мешок уже лежит, смотри метку', 'bad'); return; } dropBag(); sync(); }), b('Все танцуют', dance), b('Паника', () => { const P = G.player.pos; world({ k: 'panic', x: P.x, z: P.z, id: 'adm' }); }), b('Дым', () => { const P = G.player.pos; cloud(P.x, P.y + .3, P.z); G.net?.sendFx({ k: 'cloud', x: +P.x.toFixed(1), y: +(P.y + .3).toFixed(1), z: +P.z.toFixed(1) }); }), b('Большой спрос', () => { const d = setDemand(); sync(); say(`${tr('Большой спрос')}: ${tr(DISTRICTS.find(q => q.id === d)?.name || d)}`); })])],
  pals: () => { const L = [...G.peers].filter(([, p]) => p.pos); if (!L.length) return [keys([b('Друзей в игре нет', () => { })], null, 1)]; if (!L.some(([id]) => id === pal)) pal = L[0][0]; const p = G.peers.get(pal), P = G.player.pos, here = () => ({ x: +P.x.toFixed(2), y: +P.y.toFixed(2), z: +P.z.toFixed(2) }), to = (k, o, t) => { tell({ k, to: pal, ...o }); say(t); };
    return [keys(L.map(([id, q]) => b(q.name || 'Друг', () => { pal = id; sure = 0; refresh(); }, id === pal ? 'good' : '')), 'Кому?'), keys([b('Я к нему', () => go(p.pos[0] + .8, p.pos[2] + .8, p.pos[1] + .5)), b('Его ко мне', () => to('tp', here(), 'Друг летит к тебе')), b('Заморозить', () => to('ice', { v: 1 }, 'Друг застыл на минуту')), b('Разморозить', () => to('ice', { v: 0 }, 'Друг снова ходит')), b('Вылечить', () => to('heal', {}, 'Друг здоров')), b('Дать $1 000', () => to('cash', { n: 1000 }, 'Друг получил $1 000')), b(sure ? 'Точно выгнать?' : 'Выгнать', () => { if (!sure) { sure = 1; refresh(); return; } sure = 0; to('kick', {}, 'Друг вышел из игры'); }, 'bad')], p.name || 'Друг'), keys([b('Всех ко мне', () => { tell({ k: 'tp', ...here() }); say('Все летят к тебе'); })], null, 1)]; },
};
const menu = () => ({ key: 'admin', look: 'pad', title: 'Админ-меню', sub: 'Его видишь только ты', cols: [[{ keys: 1, cols: 1, cw: .175, ch: .044, lip: .001, fs: .02, cells: [...TABS.map(([k, t]) => b(t, () => { tab = k; sure = 0; refresh(); }, tab === k ? 'good' : '')), b('Телефон', () => { closePanel(); G.ui.phone(); }), b('Закрыть', closePanel, 'bad')] }], BODY[tab]()], notes: [typeof NOTE[tab] === 'function' ? NOTE[tab]() : NOTE[tab]] });

// ---------------- orders from the creator, on a friend's side ----------------
G.onAdm = d => { if (d.to && d.to !== G.myId) return; const P = G.player, num = v => Number.isFinite(v);
  if (d.k === 'world') { if (G.isHost && d.c) run(d.c); } else if (d.k === 'rain') setRain(d.v ? 1 : 0);
  else if (!G.started) return;
  else if (d.k === 'tp' && num(d.x) && num(d.y) && num(d.z)) { if (G.uiOpen) closePanel(); if (P.inBed || P.hideIn) return; placeRig(d.x + .8, d.y + .05, d.z + .8); toast('Создатель перенёс тебя к себе', 'good'); }
  else if (d.k === 'ice') { G.iced = d.v ? performance.now() + 60000 : 0; toast(d.v ? 'Создатель заморозил тебя на минуту' : 'Ты снова можешь ходить', d.v ? 'bad' : 'good'); }
  else if (d.k === 'heal') { P.hp = P.st = 100; toast('Создатель тебя вылечил', 'good'); }
  else if (d.k === 'cash') { earn(clamp(+d.n || 0, 0, 100000)); toast(`${tr('Подарок от создателя')}: ${money(+d.n || 0)}`, 'good'); }
  else if (d.k === 'kick') { toast('Создатель закрыл для тебя эту комнату', 'bad'); G.saveNow?.(); if (G.app) { setTimeout(() => G.toMenu(), 1800); return; } setTimeout(async () => { try { await G.renderer.xr.getSession()?.end(); } catch (e) { } location.reload(); }, 1800); } };

// ---------------- aimbot: the gun turns to the nearest head by itself ----------------
const LK = { L: { n: null, t: 0 }, R: { n: null, t: 0 } }, HOT = [ST.chase, ST.attack, ST.rob, ST.seize], head = (n, o) => o.set(n.g.position.x, n.h * .85, n.g.position.z), ok = n => n.g.visible && !n.dead && n.st !== ST.ko && n.st !== ST.home && n.kind !== 'car' && n.kind !== 'sup' && !(n.gang && gangOf(n.gang).own);
G.aimAt = (k, obj, A) => { const s = LK[k], now = performance.now(), max = A.pel ? 30 : 70; if (now > s.t) { s.t = now + 90; obj.getWorldPosition(V); D.set(0, 0, -1).applyQuaternion(obj.getWorldQuaternion(Q)); const L = []; for (const n of NPCS) { if (!ok(n)) continue; head(n, H).sub(V); const d = H.length(); if (d > max || d < .3) continue; const c = H.dot(D) / d; if (c < .8) continue; L.push([Math.acos(clamp(c, -1, 1)) + d * .002 - (HOT.includes(n.st) ? .4 : 0) - (n === s.n ? .08 : 0), n, d]); }
    L.sort((a, q) => a[0] - q[0]); s.n = null; for (const [, n, d] of L.slice(0, 4)) { head(n, H).sub(V).divideScalar(d); if (trace(V, H, d, 0).t > d - .3) { s.n = n; break; } } }
  return s.n && ok(s.n) ? head(s.n, s.p ||= new THREE.Vector3()) : null; };
const Q = new THREE.Quaternion();
let tagT = 0, tagN = 0; export function updateAdmin(dt) { const A = G.adm; if (!A) return; tagT -= dt; if (G.peers.size && (tagT <= 0 || G.peers.size !== tagN)) { tagT = 5; line()?.send({ k: 'tag' }); } tagN = G.peers.size; const P = G.player; if (A.god) { P.hp = Math.max(P.hp, 100); P.st = 100; } if (A.cop && G.chasedBy && G.isHost) { A.ct = (A.ct || 0) - dt; if (A.ct <= 0) { A.ct = 1; run({ k: 'calm', id: G.myId }); } }
  const t = A.aim && ['R', 'L'].map(k => ARMS[INV.hand[k === 'L' ? 0 : 1]?.t] && hands()[k].mesh && !G.uiOpen && LK[k].n && ok(LK[k].n) ? LK[k].n : null).find(Boolean); if (t && !ring) { const m = new THREE.MeshBasicMaterial({ color: '#ff2a2a', transparent: true, opacity: .9, depthTest: false, depthWrite: false, fog: false, side: THREE.DoubleSide }); ring = new THREE.Group(); ring.add(new THREE.Mesh(new THREE.RingGeometry(.86, 1, 28), m)); for (let i = 0; i < 4; i++) { const q = new THREE.Mesh(new THREE.PlaneGeometry(.1, .42), m), a = i * Math.PI / 2; q.position.set(Math.cos(a) * .93, Math.sin(a) * .93, 0); q.rotation.z = a + Math.PI / 2; ring.add(q); } ring.traverse(o => { o.renderOrder = 990; o.userData.dyn = true; }); G.scene.add(ring); }
  if (ring) { ring.visible = !!t; if (t) { head(t, ring.position); G.camera.getWorldPosition(V); ring.scale.setScalar(Math.max(t.h * .17, V.distanceTo(ring.position) * .022)); ring.lookAt(V); } } }
