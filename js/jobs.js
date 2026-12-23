// Orders with hidden white squares, the bank account, how hot each district is, messages.
import { G, THREE, STRAINS, uid, clamp, pick, toast, money, sellPrice, tr, los, ceilAt } from './core.js';
import { setObj, cash, pay, earn } from './items.js';
import { STASH, TURF, EDGES, NODES, DISTRICTS, districtAt, roadW } from './world.js';
import { NPCS, gangOf, witnessSale } from './npc.js';

const W = G.world; W.bank ||= { n: 0, log: [] }; W.jobs ||= {}; W.heat ||= {}; W.mail ||= []; W.rep ||= { n: 0, s: 0 }; W.news ||= []; W.done ||= 0; W.gang ||= {};
const sync = () => { G.net?.sendWorld(); G.refreshPhone?.(); };

// ---------------- money on the account ----------------
export function bankAdd(n, why) { n = Math.round(n); const b = G.world.bank; b.n += n; b.log.unshift({ n, w: why, c: G.world.clock }); b.log.length = Math.min(b.log.length, 16); G.sound?.('cash'); toast(`${tr('Банк')}: +${money(n)} · ${tr(why)}`, 'good'); sync(); }
export function bankPay(n, why) { n = Math.round(n); const b = G.world.bank; if (b.n < n) return false; b.n -= n; b.log.unshift({ n: -n, w: why, c: G.world.clock }); b.log.length = Math.min(b.log.length, 16); G.sound?.('cash'); sync(); return true; }
// account first, cash if it isn't enough there
export function payAny(n, why) { if (G.world.bank.n >= n) return bankPay(n, why); if (cash() >= n) { pay(n); G.sound?.('cash'); return true; } if (G.world.bank.n + cash() >= n) { const r = n - G.world.bank.n; if (G.world.bank.n) bankPay(G.world.bank.n, why); pay(r); return true; } toast('Не хватает денег', 'bad'); return false; }
export const wealth = () => G.world.bank.n + cash();

// ---------------- messages and news ----------------
export function mail(from, txt, o = {}) { G.world.mail.unshift({ id: uid(), f: from, t: txt, c: G.world.clock, u: 1, ...o }); G.world.mail.length = Math.min(G.world.mail.length, 40); if (!o.quiet) { toast(`✉ ${tr(from)}: ${txt.length < 90 ? tr(txt) : tr(txt).slice(0, 84) + '…'}`, 'good'); G.sound?.('tap'); } sync(); }
export function news(t) { G.world.news.unshift({ t, c: G.world.clock }); G.world.news.length = Math.min(G.world.news.length, 12); }

// ---------------- where is it hidden and how well ----------------
export function onStreet(x, z) { for (const [a, b] of EDGES) { const [ax, az] = NODES[a], [bx, bz] = NODES[b], X = az === bz, w = roadW(X ? az : ax) / 2 + 4.6; if (X ? x > ax - w && x < bx + w && Math.abs(z - az) < w : z > az - w && z < bz + w && Math.abs(x - ax) < w) return true; } return false; }
// how a place looks to the police: the roadway, the sidewalk, under a roof, or a quiet alley
export function placeKind(x, z) { for (const [a, b] of EDGES) { const [ax, az] = NODES[a], [bx, bz] = NODES[b], X = az === bz, h = roadW(X ? az : ax) / 2, d = X ? Math.abs(z - az) : Math.abs(x - ax), al = X ? x > ax - h && x < bx + h : z > az - h && z < bz + h; if (al && d < h + .15) return 'road'; if (al && d < h + 4.15) return 'walk'; } return ceilAt(x, z, 1.2) < 5 ? 'in' : 'alley'; }
const GAP = 25; // metres between two of your packets
export function tooClose(x, z) { let m = 1e9; for (const [, d] of packs()) if (d.set) m = Math.min(m, Math.hypot(d.x - x, d.z - z)); const l = G.world.lastPack; if (l) m = Math.min(m, Math.hypot(l.x - x, l.z - z)); return m < GAP ? Math.ceil(GAP - m) : 0; }
// may I let go of a packet here? says why not
export function canStash(x, z) { const m = tooClose(x, z); if (m) { toast(`${tr('Слишком близко к прошлой закладке. Отойди ещё на')} ${m} ${tr('м')}`, 'bad'); G.buzz?.('R', .6, 90); return false; } if (placeKind(x, z) === 'in') { toast('Не в помещении. Найди переулок или двор', 'bad'); return false; } return true; }
// a packet came to rest: is it hidden or does everybody see it?
G.packLanded = id => { const d = G.world.items[id]; if (!d || d.set) return; const k = placeKind(d.x, d.z), open = k === 'road' || k === 'walk'; const s = spotAt(d.x, d.y + .3, d.z, .9); setObj('items', id, { ...d, set: 1, spot: s?.id || null, ...(open ? { seen: G.world.clock + 9 + Math.random() * 6 } : {}) }); G.world.lastPack = { x: d.x, z: d.z }; if (open) { toast(k === 'road' ? 'Прямо на дороге! Полиция найдёт и заберёт. Подними, пока не поздно' : 'На виду у всех! Полиция заберёт. Подними и кинь в переулке', 'bad'); G.buzz?.('R', .8, 160); } else toast('Спрятано в тихом месте. Теперь сфоткай: камера в рюкзаке или в телефоне', 'good'); if (G.isHost) witnessSale(d.x, d.z, G.myId, 9); sync(); };
// the police took it
G.seize = id => { const d = G.world.items[id]; if (!d || d.it.t !== 'pack') return; setObj('items', id, null); const D = districtAt(d.x, d.z)?.id; if (D) G.world.heat[D] = clamp((G.world.heat[D] || 0) + 25, 0, 100); const j2 = Object.values(G.world.jobs).find(q => q.item === id && q.st === 'sent' || q.id === d.it.gift && q.st === 'take'); mail('Полиция района', 'На видном месте найден белый квадрат. Изъят. Кто потерял — приходите сами.'); if (j2?.st === 'take') { packLost(j2); } else if (j2) { j2.st = 'bad'; j2.stars = 1; j2.exp = G.world.clock + 240; G.world.rep.n++; G.world.rep.s += 1; mail(j2.who, 'Полиция забрала твой квадрат раньше меня. Прячь в переулках!'); } toast('Полиция нашла закладку и конфисковала', 'bad'); sync(); };
export const jobAt = () => null;
export const spotOf = j => STASH.find(q => q.id === j.spot);
export const markedSpot = p => { const j = jobAt(p); return j ? spotOf(j) : null; };
export const spotAt = (x, y, z, r = 1.15) => { let b = null, d = r; for (const s of STASH) { const q = Math.hypot(s.x - x, (s.y - y) * .7, s.z - z); if (q < d) { d = q; b = s; } } return b; };
export const packs = () => Object.entries(G.world.items).filter(([, d]) => d.it.t === 'pack');
const usedItem = id => Object.values(G.world.jobs).some(j => j.item === id && j.st === 'sent');
export const freePacks = () => packs().filter(([id]) => !usedItem(id));
export function placePack(it, x, y, z) { // lay a white square down; next to a hiding place it slips right in
  if (!canStash(x, z)) return 'no'; const s = spotAt(x, y, z); let q; if (s) q = { x: s.x, y: s.y, z: s.z }; else { const gy = G.groundAt(x, z, y + .1); if (y - gy > .9) return null; q = { x, y: gy + .02, z }; }
  const id = uid(); setObj('items', id, { ...q, still: 1, ry: Math.random() * 6, it }); G.sound?.('tap'); G.packLanded(id); return id; }
const hideScore = d => { const k = placeKind(d.x, d.z); return k === 'alley' ? 1 : k === 'in' ? .6 : .25; };

// ---------------- orders ----------------
const CLIENT = ['Гоша', 'Боря', 'Тоша', 'Шимпа', 'Вася', 'Рыжий', 'Лёха', 'Мартын', 'Коко', 'Бонго', 'Валера', 'Жорик', 'Санёк', 'Толик', 'Дрон', 'Сеня', 'Митя', 'Пушок', 'Абу', 'Чак'];
const ASK = ['Мне один. Спрячь нормально.', 'Как обычно. Жду фото.', 'Срочно. Скинь фото, где лежит.', 'Только не на улице клади.', 'Плачу сразу, как заберу.', 'Возьму и другу расскажу.'];
let jobT = 4, tick = 0, lastDay = 0;
export const priceOf = (j, s = 'og', q = 1) => Math.round(sellPrice({ t: 'pack', s: j.s || s, q }) * j.n * j.m * (G.demandAt?.(j.d) || 1));
function newJob() { const L = G.world.jobs, D = pick(DISTRICTS.filter(d => STASH.some(s => s.d === d.id) && !Object.values(L).some(j => j.d === d.id && j.st === 'new'))); if (!D) return; const un = Object.keys(STRAINS).filter(k => STRAINS[k].unlock <= G.world.spent), known = un.slice(-3);
  const id = uid(), rep = G.world.rep.n; L[id] = { id, who: pick(CLIENT), d: D.id, n: Math.random() < clamp(rep / 14, 0, .65) ? 2 + (Math.random() < .3 ? 1 : 0) : 1, s: Math.random() < (un.length > 1 ? .45 : 0) ? pick(known) : null, m: +(1.15 + Math.random() * .5 + (D.id === 'hill' || D.id === 'down' ? .25 : 0)).toFixed(2), msg: pick(ASK), st: 'new', exp: G.world.clock + 360 }; sync(); }
export const jobs = st => Object.values(G.world.jobs).filter(j => st.includes(j.st));
export function takeJob(j) { if (jobs('take').length >= 4) { toast('Сначала раскидай эти заказы', 'bad'); return; } j.st = 'take'; j.exp = G.world.clock + 900; alleyHint(); toast('Заказ принят. Квадрат в слоте на поясе: кинь его в любом тихом переулке', 'good'); giveT = 0; sync(); }
// changed your mind, or the police have your packet: every order can be given back
const okFor = j => it => it?.t === 'pack' && (it.gift ? it.gift === j.id : (!j.s || it.s === j.s) && it.n >= j.n);
export function cancelJob(j) { if (!G.world.jobs[j.id]) return; const was = j.st; if (was === 'sent' && j.go) { toast('Поздно: клиент уже идёт', 'bad'); return; } for (const [id, d] of packs()) if (d.it.gift === j.id) setObj('items', id, null); delete G.world.jobs[j.id]; if (G.waypoint?.name === 'Тихий переулок') G.waypoint = null; giveT = 0; G.sound?.('zip'); if (was !== 'new') mail(j.who, j.lost ? 'Понял, у тебя проблемы с полицией. Забудь про заказ.' : 'Ладно, передумал так передумал. Напишу в другой раз.', { quiet: 1 }); toast(was === 'new' ? 'Заказ отклонён' : 'Заказ отменён. Рейтинг не пострадал', 'good'); sync(); }
export const newPackPrice = j => 25 * j.n;
export function newPack(j) { if (!j.lost) return; if (!payAny(newPackPrice(j), 'Новый квадрат')) return; j.lost = 0; j.given = 0; giveT = 0; toast('Бред: «Держи новый. И не светись перед копами»', 'good'); sync(); }
function packLost(j) { if (j.lost) return; j.lost = 1; mail('Бред', `${tr('Квадрат пропал. Клиент')}: ${j.who}. ${tr('Открой «Закладки»: возьми новый или отмени заказ.')}`); sync(); }
G.packsTaken = () => { for (const j of jobs('take')) if (j.given && !j.lost && !lists().some(l => l.some(okFor(j))) && !packs().some(([, d]) => okFor(j)(d.it))) packLost(j); }; // the police emptied your pockets
export function cancelDeal(d) { delete G.world.deals[d.id]; if (G.waypoint?.npc === d.npc) G.waypoint = null; toast('Заказ отменён', 'good'); G.sound?.('zip'); sync(); }
export function cancelOrder() { const o = G.world.order; if (!o || o.done || o.paid >= o.cost) { toast('Уже оплачено, курьер в пути', 'bad'); return; } if (o.paid) earn(o.paid); G.world.order = null; if (G.waypoint) G.waypoint = null; toast('Заказ у Бреда отменён. Деньги вернулись', 'good'); G.sound?.('zip'); sync(); }
// the nearest quiet place that is far enough from the last packet
export function alleyHint() { const P = G.player.pos, L = STASH.filter(q => !tooClose(q.x, q.z) && placeKind(q.x, q.z) === 'alley').sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z)); if (L[0]) G.waypoint = { x: L[0].x, z: L[0].z, name: 'Тихий переулок' }; return L[0]; }
export function markSpot(j, s) { j.spot = s.id; G.waypoint = { x: s.x, y: s.y, z: s.z, spot: s.id, name: 'Тайник' }; G.sound?.('tap'); toast('Метка стоит. Иди туда, квадрат сам появится в слоте', 'good'); sync(); }
export const distName = id => DISTRICTS.find(d => d.id === id)?.name || '';
export function sendPhoto(j, item) { // the picture goes to the client
  const d = G.world.items[item]; if (!d) { toast('Квадрат уже кто-то забрал', 'bad'); return false; } const D = districtAt(d.x, d.z)?.id || j.d; if (d.seen) { toast('Клиент: «На видном месте не возьму. Перепрячь в переулок»', 'bad'); return false; } j.d = D;
  if (j.s && d.it.s !== j.s) { toast(`${tr('Клиент просил')} ${STRAINS[j.s].name}`, 'bad'); return false; } if (d.it.n < j.n) { toast(`${tr('Нужно квадратов')}: ${j.n}`, 'bad'); return false; }
  Object.assign(j, { st: 'sent', item, hide: hideScore(d), x: d.x, z: d.z, at: G.world.clock + 6 + Math.random() * 7, pay: Math.round(priceOf({ ...j, s: d.it.s }, d.it.s, d.it.q || 1) * (d.it.gift ? .6 : 1)) }); if (G.waypoint?.name === 'Тихий переулок') G.waypoint = null; G.world.heat[D] = clamp((G.world.heat[D] || 0) + (j.hide === 1 ? 9 : j.hide > .5 ? 14 : 24), 0, 100); G.sound?.('tap'); toast(`${tr('Фото у клиента')}: ${j.who}. ${tr('Скоро заберёт')}`, 'good'); sync(); return true; }
// a picture was taken: if it is clear whose square this is, it goes to him by itself
export function autoSend(item) { const d = G.world.items[item]; if (!d) return null; const L = jobs('take'), fit = L.filter(j => (!j.s || j.s === d.it.s) && d.it.n >= j.n); const j = L.find(q => d.it.gift && q.id === d.it.gift) || fit.sort((a, b) => a.exp - b.exp)[0]; return j && sendPhoto(j, item) ? j : null; }
// ---------------- near the mark a white square slides into your belt ----------------
let giveT = 0; const lists = () => [G.INV.hand, G.INV.pocket, G.INV.bag];
export function tickMarks(dt) { giveT -= dt; if (giveT > 0 || G.player.ride || G.uiOpen) return; giveT = .4; const P = G.player.pos, I = G.INV;
  for (const l of lists()) l.forEach((it, i) => { if (it?.gift && !['take'].includes(G.world.jobs[it.gift]?.st)) { l[i] = null; G.onInv?.(); } });
  for (const j of jobs('take')) { const ok = okFor(j); if (j.given) { if (!j.lost && G.isHost && !lists().some(l => l.some(ok)) && !packs().some(([, d]) => ok(d.it)) && !G.peers.size) { j.miss = (j.miss || 0) + 1; if (j.miss > 4) packLost(j); } else j.miss = 0; continue; } if (I.hand.some(ok) || I.pocket.some(ok)) { j.given = 1; continue; }
    const b = I.bag.findIndex(ok); let it; if (b >= 0) { it = I.bag[b]; I.bag[b] = null; } else it = { t: 'pack', s: j.s || 'og', n: j.n, q: 1, gift: j.id };
    let k = I.pocket.findIndex(x => !x); if (k < 0) { k = I.pocket.findIndex(x => !x.perm); if (k < 0) k = 0; const old = I.pocket[k]; I.pocket[k] = null; G.toBag(old); } I.pocket[k] = it; j.given = 1; G.popBelt?.(); G.sound?.('zip'); G.buzz?.('R', .7, 120); G.onInv?.(); toast(it.gift ? 'Квадрат от Бреда в слоте на поясе. Кинь его в любом переулке, только не на дороге' : 'Твой квадрат в слоте на поясе. Кинь его в любом переулке, только не на дороге', 'good'); return; } }
G.jobGrab = id => { const fj = G.foreignJob?.(id); if (fj != null) return fj; const j = G.world.jobs[id], d = j && G.world.items[j.item]; if (!d || j.st !== 'sent') return false; j.got = 1; if (d.it.n > j.n) setObj('items', j.item, { ...d, it: { ...d.it, n: d.it.n - j.n } }); else setObj('items', j.item, null); return true; };
function finish(j) { const d = !j.got && G.world.items[j.item]; if (d) { if (d.it.n > j.n) setObj('items', j.item, { ...d, it: { ...d.it, n: d.it.n - j.n } }); else setObj('items', j.item, null); } j.st = 'done'; j.exp = G.world.clock + 240; G.world.done++; const st = j.hide === 1 ? 5 : j.hide > .5 ? 4 : 3; j.stars = st; G.world.rep.n++; G.world.rep.s += st; G.xp?.(16 + st); G.ev?.('pack'); G.ev?.('earn', j.pay); bankAdd(j.pay, 'от ' + j.who); mail(j.who, tr(st === 5 ? pick(['Всё отлично, забрал! Скинул тебе на карту.', 'Всё отлично! Нашёл сразу, как на фото. Деньги отправил.', 'Всё отлично, братан. Пять звёзд! Лови деньги.']) : st === 4 ? 'Забрал, всё нормально. Деньги скинул, но прячь лучше.' : 'Забрал, но лежало прямо на виду. Деньги скинул.') + ' +' + money(j.pay)); }
function lose(j, why) { setObj('items', j.item, null); j.st = 'bad'; j.stars = 1; j.exp = G.world.clock + 240; G.world.rep.n++; G.world.rep.s += 1; mail(j.who, why); }
G.jobOk = id => { const j = G.world.jobs[id]; if (j) { j.got = 1; G.jobTaken(id); } };
G.jobTaken = id => { if (G.foreignJob?.(id, 1) != null) return true; const j = G.world.jobs[id]; if (!j || j.st !== 'sent') return false; if (!j.got && !G.world.items[j.item]) { j.st = 'bad'; j.stars = 1; j.exp = G.world.clock + 240; G.world.rep.n++; G.world.rep.s += 1; mail(j.who, 'Я на месте, а тут пусто. Кинул меня?'); return false; } finish(j); return true; };
export function tickJobs(dt) { // the host; on a public server everybody for himself
  tick -= dt; if (tick > 0) return; tick = .5; const now = G.world.clock, L = G.world.jobs; if (!G.frozen) { jobT -= .5; if (jobT <= 0) { const ad = (G.world.ads || 0) > now; jobT = (25 + Math.random() * 35) * (ad ? .5 : 1); if (jobs('new').length < (ad ? 6 : 4)) newJob(); } }
  if (G.isHost) for (const [id, d] of packs()) if (d.seen && d.seen < now) { if (!d.cop) { const n = G.sendCop?.(id, d.x, d.z); setObj('items', id, { ...d, cop: n ? 1 : 2, seen: now + (n ? 25 : 0) }); } else G.seize(id); }
  if (G.isHost) for (const k in G.world.heat) if (!G.frozen) G.world.heat[k] = Math.max(0, G.world.heat[k] - .05);
  if (!lastDay) lastDay = G.world.day; if (G.world.day > lastDay) { lastDay = G.world.day; const own = Object.values(G.world.gang).filter(g => g.own).length; if (own && !G.pub) bankAdd(own * 150, 'Доля с дворов'); }
  for (const j of Object.values(L)) { if (j.st !== 'sent' && j.exp < now) { if (j.st === 'take') mail(j.who, 'Долго. Заказ отменяю.'); delete L[j.id]; sync(); continue; } if (j.st !== 'sent' || now < j.at) continue;
    if (!j.go) { j.go = 1; const T = TURF.find(t => Math.hypot(t.x - j.x, t.z - j.z) < t.r + 6), g = T && gangOf(T.id), foe = T && !g.own && g.until < now, first = G.world.done === 0; const p = first ? 0 : (1 - j.hide) * .45 + (foe ? .4 : 0), h = first ? 0 : Math.max(0, (G.world.heat[j.d] || 0) - 55) / 130, u = Math.random();
      if (!G.world.items[j.item]) { G.jobTaken(j.id); continue; } if (u < p) { lose(j, foe ? 'Пусто! Тут местные крутились, это они забрали.' : 'Пусто! Кто-то нашёл раньше меня.'); continue; } if (u < p + h) { lose(j, 'Там полиция всё обыскала. Квадрат у них.'); G.world.heat[j.d] = 100; continue; }
      const n = G.isHost ? G.sendClient?.(j, j.x, j.z) : (G.net?.sendAct({ k: 'client', j: { id: j.id, who: j.who, item: j.item, n: j.n }, x: j.x, z: j.z }), { id: -1 }); if (n) { j.w = n.id; j.end = now + 60; } else j.end = now + 12; }
    else if (now > j.end) G.jobTaken(j.id); }
}
G.dropCash = (x, z, n) => setObj('items', uid(), { x: x + .3, y: G.groundAt(x, z, 1) + .06, z: z + .2, it: { t: 'money', n } });
export const stars = () => G.world.rep.n ? (G.world.rep.s / G.world.rep.n).toFixed(1) : '—';
