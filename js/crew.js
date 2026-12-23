// Dealers who sell for you: hire them, hand over the goods, come back for the money.
import { pubId } from './priv.js';
import { G, STRAINS, ITEMS, clamp, toast, tr, money, sellPrice, pick, hourOf } from './core.js';
import { INV, setObj, count, removeN, earn } from './items.js';
import { person, who, tell } from './cast.js';
import { payAny, mail } from './jobs.js';
import { districtAt, DISTRICTS, TURF } from './world.js';
import { rank, rankName, priceUp } from './rank.js';
import { gangOf } from './npc.js';
export const DEALERS = {
  sprat: { name: 'Шкет', m: 'punk', h: 1.46, look: { hat: 'beanie', col: '#c8322a' }, at: [-51, 12.4], ry: 0, d: 'motel', fee: 200, cut: .25, min: 30, cap: 12, r: 0, hello: ['Псс. Работа есть?', 'О, сосед! Как бизнес?'], pitch: 'Я тут каждую дыру знаю. Дашь товар — продам. Себе беру четверть.' },
  rosa: { name: 'Тётя Роза', m: 'lady', h: 1.5, look: { body: 'scarf', col2: '#c0508e' }, at: [-37, -34], ry: 0, d: 'market', fee: 600, cut: .2, min: 24, cap: 18, r: 1, hello: ['Здравствуй, сладкий.', 'Свежие новости, свежий товар!'], pitch: 'У меня пол-рынка в подругах. Двадцать процентов мои, остальное твоё, сладкий.' },
  kaban: { name: 'Кабан', m: 'mandrill', h: 1.72, look: { body: 'chain', col2: '#e2b52e' }, at: [-83, -32], ry: 0, d: 'yards', fee: 1200, cut: .2, min: 21, cap: 24, r: 3, hello: ['Чё надо?', 'Во дворах тихо. Пока.'], pitch: 'Меня тут уважают. Никто не обует, никто не кинет. Пятая часть моя.' },
  hrom: { name: 'Хромой', m: 'baboon', h: 1.52, look: { hat: 'fedora', col: '#2b2f33' }, at: [-79, 104], ry: 0, d: 'slums', fee: 1800, cut: .18, min: 19, cap: 28, r: 3, hello: ['Нога ноет — к дождю.', 'Трущобы всегда голодные.'], pitch: 'Тут берут всё и всегда. Мне восемнадцать процентов и стул.' },
  botsman: { name: 'Боцман', m: 'silver', h: 1.74, look: { hat: 'cap', col: '#264a80' }, at: [91, 25], ry: 0, d: 'docks', fee: 2800, cut: .16, min: 17, cap: 34, r: 4, hello: ['Полный вперёд!', 'Корабли приходят, матросы скучают.'], pitch: 'Каждую ночь новая команда на берегу. Шестнадцать процентов, и якорь поднят.' },
  prince: { name: 'Князь', m: 'suit', h: 1.64, look: { hat: 'fedora', col: '#5a1f3a' }, at: [31, -122], ry: 0, d: 'down', fee: 5500, cut: .15, min: 14, cap: 44, r: 6, hello: ['Добрый вечер.', 'У меня клиенты в пентхаусах.'], pitch: 'Мои клиенты не торгуются. Пятнадцать процентов. Качество прошу королевское.' },
};
const GOODS = ['baggie', 'jar', 'joint', 'pack', 'buds'], LV = [0, 15, 45, 100, 220];
const raw = id => (G.world.crew ||= {})[id] || null; export const st = id => { const s = raw(id); return s && (!G.pub || s.by === pubId()) ? s : null; }, hired = () => Object.keys(DEALERS).filter(id => st(id)?.h), level = s => { let l = 0; LV.forEach((n, i) => { if ((s?.n || 0) >= n) l = i; }); return l; }, stock = s => (s?.st || []).reduce((a, q) => a + q.n, 0);
const put = (id, o) => setObj('crew', id, { ...(raw(id) || { st: [], c: 0, n: 0 }), ...o });
export const demandAt = id => (G.world.demand && G.world.demand.d === id && G.world.demand.until > G.world.clock ? 1.5 : 1) * ((G.world.mood || 0) > G.world.clock ? 1.1 : 1);
G.priceHere = () => { const P = G.player.pos; return demandAt(districtAt(P.x, P.z)?.id) * priceUp(); };
const cap = (D, s) => D.cap + level(s) * 6;
export function hire(id) { const D = DEALERS[id], o = raw(id); if (o?.h && !st(id)) { toast(`${tr(D.name)}: ${tr('я уже работаю на другого')}`, 'bad'); return; } if (rank() < D.r) { toast(`${tr('Нужен ранг')}: ${tr(rankName(D.r))}`, 'bad'); return; } if (!payAny(D.fee, D.name)) return; put(id, { h: 1, st: [], c: 0, n: 0, next: 0, ...(G.pub ? { by: pubId() } : {}) }); toast(`${tr(D.name)} ${tr('теперь работает на тебя. Дай товар: протяни и отпусти, или через разговор')}`, 'good'); G.sound?.('cash'); G.xp?.(25); const c = who(id); if (c) tell(c, 'По рукам! Неси товар.', 3.5, 'fistbump'); }
// ---------------- handing over ----------------
function load(id, it, n) { const D = DEALERS[id], s = st(id), room = cap(D, s) - stock(s), k = Math.min(n, room); if (k <= 0) { toast(`${tr(D.name)}: ${tr('больше не унесу. Подожди, пока продам')}`, 'bad'); return 0; } const L = s.st.map(q => ({ ...q })), q = L.find(o => o.t === it.t && o.s === it.s); if (q) q.n += k; else L.push({ t: it.t, s: it.s, n: k, q: it.q || 1 }); put(id, { st: L, next: Math.max(s.next || 0, G.world.clock + 4) }); G.sound?.('zip'); return k; }
export function giveHeld(id, it, all) { if (!st(id)?.h || !GOODS.includes(it.t) || it.gift || it.perm) return 0; const n = all ? it.n : 1, k = load(id, it, n); if (k) { it.n -= k; toast(`${tr(DEALERS[id].name)} ${tr('взял')}: ${tr(ITEMS[it.t].name)} ${STRAINS[it.s].name} ×${k}`, 'good'); const c = who(id); if (c) tell(c, pick(['Сделаем.', 'Уйдёт за час.', 'Красота. Продам.']), 2.6, 'count'); } return k; }
export function collect(id) { const s = st(id); if (!s?.c) { toast('Пока пусто', 'bad'); return; } earn(s.c); G.sound?.('cash'); toast(`${tr(DEALERS[id].name)}: +${money(s.c)}`, 'good'); put(id, { c: 0 }); G.ev?.('crew'); G.xp?.(6); }
export function talk(c) { const id = c.id, D = DEALERS[id], s = st(id), U = G.ui; if (!s?.h) { U.talk({ name: D.name, text: D.pitch, opts: rank() < D.r ? [[`${tr('Нужен ранг')}: ${tr(rankName(D.r))}`, () => { }], ['Потом', () => { }]] : [[`${tr('Нанять')} · ${money(D.fee)}`, () => hire(id)], ['Потом', () => { }]] }); return; } U.crew(id); }
export function initCrew() { for (const [id, D] of Object.entries(DEALERS)) person({ id, ...D, act: talk, set: 'wait' }); }
// ---------------- they sell while you do something else (the host counts) ----------------
let T = 0; export function tickCrew(dt) { T -= dt; if (T > 0 || G.frozen) return; T = 1; const now = G.world.clock; for (const id in G.world.crew || {}) { const D = DEALERS[id], s = raw(id), own = !G.pub || s?.by === pubId(); if (!D || !s?.h || !stock(s) || now < (s.next || 0)) continue; const L = s.st.map(q => ({ ...q })), q = pick(L.filter(o => o.n > 0)), lv = level(s), night = hourOf(now) >= 20 || hourOf(now) < 4 ? 1.25 : 1, p = Math.round(sellPrice(q) * demandAt(D.d) * priceUp() * (1 + lv * .04) * night); q.n--; const o = { st: L.filter(v => v.n > 0), c: s.c + Math.round(p * (1 - D.cut)), n: s.n + 1, next: now + D.min * (.6 + Math.random() * .8) / (1 + lv * .12) };
    const T2 = TURF.find(t => districtAt(t.x, t.z)?.id === D.d), safe = T2 && gangOf(T2.id).own, heat = G.world.heat?.[D.d] || 0; if (!safe && s.c > 150 && Math.random() < .008 + clamp(heat - 50, 0, 50) / 2500) { const l = Math.round(o.c * .4); o.c -= l; if (own) mail(D.name, `${tr(heat > 60 ? 'Полиция тряхнула. Отобрали' : 'Меня обули местные. Забрали')} ${money(l)}. ${tr('Подчини двор в этом районе, и такого не будет.')}`); }
    put(id, o); if (!own) continue; G.xp?.(2); if (level(o) > lv) mail(D.name, `${tr('Я вырос! Теперь продаю быстрее и беру больше. Уровень')} ${level(o) + 1}.`); if (!stock(o)) mail(D.name, `${tr('Всё ушло. Касса')} ${money(o.c)}. ${tr('Забирай деньги и неси ещё.')}`); } }
export const crewLine = id => { const s = st(id); return s?.h ? `${tr('товар')} ${stock(s)}/${cap(DEALERS[id], s)} · ${tr('касса')} ${money(s.c)}` : ''; };
export const capOf = id => cap(DEALERS[id], st(id)), stockOf = id => st(id)?.st || [];
void INV; void count; void removeN; void DISTRICTS;
