// What every 3D window contains and does. The geometry lives in board.js, the handset in phone.js.
import { ARMS } from './arms.js';
import { cbox } from './models.js';
import { G, THREE, ITEMS, STRAINS, toast, money, hhmm, sameStack, sellPrice, mat, clamp, tr } from './core.js';
import { INV, held, addItem, count, removeN, pay, earn, cash, cloneIt, setObj, setLockerOpen, lockerContents, dropItem, usesLeft, find, itemIcon, itemMesh } from './items.js';
import { PROPS, refreshOwned } from './world.js';
import { applyHigh, witnessSale, isCurfew, dealFor } from './npc.js';
import * as Board from './board.js';
import { bankAdd, bankPay, payAny, stars } from './jobs.js';
import { CATALOG, SELLABLE, openPhone, closePhone, refreshPhone } from './phone.js';

const UI = G.ui = {};
let carry = null, page = null, onClose = null, onChange = null, other = null;
export const carried = () => carry;

// ---------------- open / close ----------------
function open(make, close, change) { page = make; onClose = close || null; onChange = change || null; G.uiOpen = true; Board.show(make()); }
function refresh() { if (page) Board.show(page()); }
export function closePanel() { if (!G.uiOpen) return; if (carry) { addItem(carry); carry = null; } G.uiOpen = false; page = null; other = null; Board.close(); const f = onClose; onClose = onChange = null; f?.(); G.onInv?.(); }
UI.closePanelX = closePanel;
UI.dropCarry = pos => { if (!carry) return false; if (carry.perm) { addItem(carry); carry = null; refresh(); return true; } dropItem(carry, pos); carry = null; toast('Выброшено'); refresh(); return true; };
const close = { label: 'Закрыть', cls: 'bad', onClick: closePanel }; export { open, refresh, close as closeBtn };

// ---------------- slots ----------------
const amount = it => ARMS[it.t] ? (it.a ?? ARMS[it.t].mag) + '/' + ARMS[it.t].mag : it.t === 'money' ? money(it.n) : it.perm ? '∞' : it.n > 1 ? '×' + it.n : usesLeft(it) != null ? usesLeft(it) + ' ' + tr('р') : (it.s ? STRAINS[it.s].name : '');
function cells(list, kind) { return list.map((it, i) => ({ it, label: it ? amount(it) : kind === 'pocket' ? String(i + 1) : kind === 'hand' ? tr(i ? 'правая' : 'левая') : '', onClick: alt => slotClick(list, i, alt) })); }
function slotClick(l, i, alt) { // trigger = whole stack, A = half / one
  const it = l[i]; if (!carry && !it) return; const mine = l === INV.pocket || l === INV.bag || l === INV.hand; if (carry?.perm && !mine) { toast('Это всегда с тобой'); return; }
  if (!carry) { if (alt && it.n > 1) { const h = Math.ceil(it.n / 2); carry = { ...cloneIt(it), n: h }; it.n -= h; } else { carry = it; l[i] = null; } }
  else if (!it) { if (alt && carry.n > 1) { l[i] = { ...cloneIt(carry), n: 1 }; carry.n--; } else { l[i] = carry; carry = null; } }
  else if (sameStack(it, carry)) { const add = Math.min(ITEMS[it.t].max - it.n, alt ? 1 : carry.n); it.n += add; carry.n -= add; if (carry.n <= 0) carry = null; }
  else { l[i] = carry; carry = it; }
  G.onInv?.(); onChange?.(); refresh();
}
const inv = () => [{ title: 'В руках', cols: 2, cells: cells(INV.hand, 'hand'), look: 'bag' }, { title: 'Слоты на поясе', cols: 5, cells: cells(INV.pocket, 'pocket'), look: 'bag' }, { title: 'Рюкзак · 15 ячеек', cols: 5, cells: cells(INV.bag, 'bag'), look: 'bag' }];
const HELP = 'Курок — взять и положить · A — половину · мимо окна — выбросить';

UI.backpack = () => open(() => ({ key: 'bag', look: 'bag', title: 'Рюкзак', sub: tr('Всего денег') + ': ' + money(cash()), cols: [inv()], notes: [HELP], buttons: [{ label: 'Скрутить косяк', onClick: () => UI.craft() }, close] }));
UI.locker = id => { const d = G.world.lockers[id]; if (!d) return; setLockerOpen(id, true); const save = () => { setObj('lockers', id, d); lockerContents(id); };
  open(() => ({ key: 'locker' + id, look: 'locker', title: 'Шкафчик', sub: HELP, cols: [[{ title: 'Полки', cols: 4, cells: cells(d.slots) }], inv()], buttons: [...(d.slots.every(s => !s) ? [{ label: 'Забрать шкафчик', onClick: () => { closePanel(); setObj('lockers', id, null); addItem({ t: 'locker', n: 1 }); } }] : []), close] }), () => { setLockerOpen(id, false); if (G.world.lockers[id]) save(); }, save); };
UI.drop = dd => { const d = G.world.drops[dd.id]; dd.lid.rotation.x = -1.6; const save = () => setObj('drops', dd.id, d);
  open(() => { const o = G.world.order, here = o && o.drop === dd.id, due = here && o.paid < o.cost; const L = [{ title: 'Ящик', cols: 3, cells: cells(d.slots) }];
    if (due) L.push({ title: 'Щель для денег', cols: 1, cw: .34, ch: .06, lip: .04, cells: [{ label: tr('Положи') + ' ' + money(o.cost - o.paid), sel: true, mesh: () => { const s = new THREE.Mesh(cbox(.26, .016, .03), mat('#07090b')); return s; }, onClick: () => { if (carry?.t !== 'money') { toast('Возьми пачку денег из рюкзака'); return; } const k = Math.min(o.cost - o.paid, carry.n); carry.n -= k; o.paid += k; if (carry.n <= 0) carry = null; G.sound?.('cash'); if (o.paid >= o.cost) { o.ready = G.world.clock + 10; G.world.spent += o.cost; toast('Оплачено. Товар будет в ящике через 10 минут', 'good'); } G.net?.sendWorld(); G.onInv?.(); refresh(); } }] });
    return { key: 'drop' + dd.id, look: 'box', title: dd.name, sub: here && !due && !o.done ? tr('Деньги внутри. Товар к') + ' ' + hhmm(o.ready) : HELP, cols: [L, inv()], buttons: [close] }; }, () => { dd.lid.rotation.x = 0; save(); }, save); };

// ---------------- card or cash ----------------
// asks how you want to pay; whoever chose "always so" in the window or in the phone is not asked again
export const PAYBY = ['ask', 'card', 'cash'], payName = { ask: 'Спрашивать', card: 'Всегда картой', cash: 'Всегда наличными' };
UI.payWith = (price, what, done, back) => { price = Math.round(price); const can = { card: () => G.world.bank.n >= price, cash: () => cash() >= price, both: () => G.world.bank.n + cash() >= price }, by = G.settings.payBy;
  const go = m => { if (!can[m]()) { toast(tr(m === 'card' ? 'На карте не хватает' : 'Наличных не хватает') + ': ' + money(price - (m === 'card' ? G.world.bank.n : cash())), 'bad'); G.buzz?.('R', .7, 90); return false; } if (m === 'both') payAny(price, what); else if (m === 'card') { bankPay(price, what); G.sound?.('beep'); } else { pay(price); G.sound?.('cash'); } if (page?.pay) closePanel(); done(m); return true; };
  if (!can.both()) { toast(`${tr('Не хватает денег')}: ${money(price)}`, 'bad'); G.buzz?.('R', .7, 90); return false; }
  if (by && by !== 'ask' && can[by]()) return go(by);
  const mk = () => ({ key: 'pay' + price + what, look: 'pad', title: 'Как платишь?', sub: tr(what), big: money(price), cols: [], stack: 1, buttons: [{ label: `${tr('Картой')} · ${tr('на счету')} ${money(G.world.bank.n)}`, cls: can.card() ? 'good' : '', onClick: () => go('card') }, { label: `${tr('Наличными')} · ${tr('с собой')} ${money(cash())}`, cls: can.cash() ? 'good' : '', onClick: () => go('cash') }, ...(can.card() || can.cash() ? [] : [{ label: 'Карта и наличные вместе', cls: 'good', onClick: () => go('both') }]), { label: G.settings.payBy && G.settings.payBy !== 'ask' ? payName[G.settings.payBy] : 'Каждый раз спрашивать', onClick: () => { const i = PAYBY.indexOf(G.settings.payBy || 'ask'); G.settings.payBy = PAYBY[(i + 1) % 3]; G.saveSettings?.(); refresh(); } }, { label: 'Не надо', cls: 'bad', onClick: () => { closePanel(); back?.(); } }] }); mk.pay = 1; open(mk); return null; };

// ---------------- shops ----------------
UI.shop = s => { const list = CATALOG[s.kind], cut = p => Math.max(1, Math.round(p * (G.shopCut?.(s.id) || 1))); open(() => ({ key: 'shop' + s.id, look: 'shop', title: s.name, sub: `${tr('наличные')} ${money(cash())} · ${tr('карта')} ${money(G.world.bank.n)}`, cols: [[{ cols: Math.min(4, list.length), cw: .15, ch: .13, lip: .05, cells: list.map(([t, p, n = 1, m]) => [t, p, n, m ? { [t === 'seed' ? 's' : 'm']: m } : {}]).map(([t, p, n, x]) => ({ it: { t, n, ...x }, label: (x.s ? STRAINS[x.s].name : tr(ITEMS[t].name)) + (n > 1 ? ' ×' + n : ''), price: money(cut(p)), onClick: () => UI.payWith(cut(p), ITEMS[t].name, () => { addItem({ t, n, ...x }); toast('Куплено: ' + ITEMS[t].name, 'good'); if (G.uiOpen) refresh(); else UI.shop(s); }, () => UI.shop(s)) })) }]], notes: ['Наведи луч на товар и нажми курок'], buttons: [...(G.bizButtons?.(s.id, refresh) || []), close] })); };
function houseIcon() { const g = new THREE.Group(); const b = (w, h, d, c, x, y, z) => { const m = new THREE.Mesh(cbox(w, h, d), mat(c)); m.position.set(x, y, z); g.add(m); }; b(.15, .08, .1, '#e8dcc2', 0, -.02, 0); const r = new THREE.Mesh(new THREE.ConeGeometry(.12, .07, 4), mat('#7a3b2e')); r.rotation.y = Math.PI / 4; r.scale.z = .8; r.position.y = .055; g.add(r); b(.03, .05, .01, '#7a4a2a', 0, -.035, .052); b(.03, .03, .01, '#9fc8e8', -.045, -.015, .052); b(.03, .03, .01, '#9fc8e8', .045, -.015, .052); b(.02, .05, .02, '#a24f38', .04, .07, -.01); const w = new THREE.Group(); w.add(g); return w; }
UI.buyProp = p => open(() => ({ key: 'prop' + p.id, look: 'wood', title: p.name, sub: `${tr('наличные')} ${money(cash())} · ${tr('карта')} ${money(G.world.bank.n)}`, cols: [[{ cols: 1, cw: .3, ch: .2, lip: .05, cells: [{ mesh: houseIcon, label: tr('Цена'), price: money(p.price) }] }]], notes: ['Дверь откроется для тебя и друга,', 'полиция внутри тебя не видит'], buttons: [{ label: 'Купить', cls: 'good', onClick: () => UI.payWith(p.price, p.name, () => { G.world.owned[p.id] = 1; G.net?.sendObj('owned', p.id, 1); refreshOwned(); if (G.uiOpen) closePanel(); toast('Теперь это твоё: ' + p.name, 'good'); }) }, close] }));

// ---------------- selling ----------------
const priceNow = it => Math.round(sellPrice(it) * (isCurfew() ? 1.5 : 1) * (G.priceHere?.() || 1)); const pick = a => a[Math.floor(Math.random() * a.length)];
UI.offer = n => { const o = []; for (const l of [INV.hand, INV.pocket, INV.bag]) for (const it of l) if (it && !it.perm && SELLABLE.includes(it.t) && !o.some(q => q.t === it.t && q.s === it.s)) o.push({ t: it.t, s: it.s, q: it.q || 1 }); const known = !!G.world.contacts[n.id];
  if (!o.length) { G.netSay(n, pick(['И что ты продаёшь? Воздух?', 'Приходи, когда будет товар.'])); toast('Продать нечего. Вырасти куст, срежь шишки и упакуй', 'bad'); return; }
  open(() => ({ key: 'offer' + n.id, look: 'wood', title: n.name, sub: tr(known ? 'Твой клиент — возьмёт точно' : 'Незнакомец — почти всегда берёт') + (isCurfew() ? ' · ×1.5' : ''), cols: [[{ title: 'Что дать?', cols: Math.min(4, o.length), cw: .15, ch: .13, lip: .05, cells: o.map(q => ({ it: { ...q, n: 1 }, label: STRAINS[q.s].name + ' ×' + count(q.t, q.s), price: money(priceNow(q)), onClick: () => askQty(n, q) })) }]], buttons: [close] })); };
function askQty(n, o) { let v = ''; const have = count(o.t, o.s);
  open(() => ({ key: 'qty', look: 'pad', title: 'Сколько дать?', sub: `${tr(ITEMS[o.t].name)} · ${STRAINS[o.s].name} · ${tr('есть')} ${have}`, big: (v || '0') + ' = ' + money(priceNow(o) * (+v || 0)), cols: [[{ keys: true, cols: 3, cw: .125, ch: .075, lip: 0, cells: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', 'MAX'].map(k => ({ text: k, cls: k === 'MAX' ? 'good' : k === '⌫' ? 'bad' : '', onClick: () => { v = k === '⌫' ? v.slice(0, -1) : k === 'MAX' ? String(have) : v.length < 6 ? (v + k).replace(/^0+/, '') : v; refresh(); } })) }]],
    buttons: [{ label: 'Дать', cls: 'good', onClick: () => { const q = +v || 0; if (q < 1) { toast('Набери количество'); return; } if (q > have) { toast(tr('У тебя только') + ' ' + have, 'bad'); return; } const known = !!G.world.contacts[n.id];
      const cap = known ? 8 : 4; if (q > cap) { v = String(cap); G.netSay(n, `${tr('Столько не унесу. Возьму')} ${cap}`); toast(`${n.name} ${tr('возьмёт не больше')} ${cap}`); refresh(); return; }
      if (!known && !n.met && Math.random() < .12) { n.met = 1; closePanel(); G.npcAct?.(n.id, 'no'); G.netSay(n, pick(['Не, я пас', 'Отвали, я не такой', 'Не сегодня, братан'])); toast('Отказался. Попробуй ещё раз или найди другого'); return; }
      const price = priceNow(o) * q; removeN(o.t, q, o.s); earn(price); G.sound?.('cash'); G.world.contacts[n.id] = 1; closePanel(); afterSale(n, o.s, undefined, q, price); toast(`${tr('Продано')} ${n.name}: ${q} · +${money(price)}`, 'good'); } }, { label: 'Отмена', cls: 'bad', onClick: closePanel }] })); }
// straight from hand to hand: one piece of what you hold
UI.price = it => priceNow({ t: it.t, s: it.s, q: it.q || 1 });
UI.give = (n, it, k) => { if (!SELLABLE.includes(it.t) || it.gift) return false; const d = dealFor(n.id); if (d && d.t === it.t && count(d.t, d.s) >= d.n) { UI.completeDeal(d, n); return true; } if ((n.busyT || 0) > performance.now()) { G.netSay(n, pick(['Погоди, дай покурить.', 'Мне пока хватит.'])); return false; }
  if (!G.world.contacts[n.id] && !n.met && Math.random() < .12) { n.met = 1; G.npcAct?.(n.id, 'no', 1); G.netSay(n, pick(['Не, я пас', 'Не сегодня, братан'])); toast('Отказался. Попробуй ещё раз или найди другого'); return false; }
  const p = UI.price(it), l = INV.hand, i = k === 'L' ? 0 : 1; it.n--; if (it.n <= 0) l[i] = null; earn(p); G.sound?.('cash'); G.world.contacts[n.id] = 1; n.busyT = performance.now() + 1200; G.onInv?.(); G.buzz?.(k, .5, 50); afterSale(n, it.s, undefined, 1, p); toast(`${tr('Продано')}: ${n.name} · +${money(p)}`, 'good'); return true; };
UI.completeDeal = (deal, n) => { if (count(deal.t, deal.s) < deal.n) { const alt = Object.keys(STRAINS).find(q => count(deal.t, q) >= deal.n); if (alt) { G.netSay(n, 'Просил другой сорт... ладно, давай этот. Но дешевле.'); deal.s = alt; deal.pay = Math.round(deal.pay * .8); } }
  if (count(deal.t, deal.s) < deal.n) { toast(`${tr('Нужно')} ${deal.n}× ${tr(ITEMS[deal.t].name)} ${STRAINS[deal.s].name}`, 'bad'); return; }
  removeN(deal.t, deal.n, deal.s); const p = Math.round(deal.pay * (isCurfew() ? 1.5 : 1)); earn(p); G.sound?.('cash'); delete G.world.deals[deal.id]; toast(`${tr('Заказ закрыт')}: +${money(p)}`, 'good'); afterSale(n, deal.s, deal.id, deal.n, p); };
function afterSale(n, s, dealId, k = 1, sum = 0) { G.stats.sold++; G.xp?.(4 * k); G.ev?.('sell', k); if (sum) G.ev?.('earn', sum); G.partyFx?.(n, s, 1); if (G.world.story) { G.world.story.f.sold = 1; G.net?.sendWorld(); } G.npcAct?.(n.id, pick(['happy', 'thumbs', 'count', 'fistbump']), 1); if (G.isHost) { applyHigh(n.id, s); witnessSale(n.x, n.z, G.myId); G.net?.sendWorld(); } else G.net?.sendAct({ k: 'sold', id: n.id, s, deal: dealId, contact: 1, x: n.x, z: n.z }); }

// ---------------- rolling and packing on a real tray ----------------
const STEPS = ['Положи шишку на поднос', 'Разбей молотком: 5 ударов', 'Положи бумажку и насыпь', 'Держи курок — закручивай'];
UI.craft = () => { const f = held()?.t === 'buds' ? held() : held('L')?.t === 'buds' ? held('L') : find('buds') ? find('buds')[0][find('buds')[1]] : null; if (!f) { toast('Нужны шишки — собери урожай', 'bad'); return; }
  const S = f.s, Q = f.q || 1; let step = 0, hits = 0, prog = 0, ham = null, hamT = 0, paper = null, crumbs = null, made = 0, hitCd = 0; const seed = i => { const v = Math.sin(i * 127.1) * 43758.5; return v - Math.floor(v); };
  const act = () => { if (step === 0) { if (!removeN('buds', 1, S)) { toast('Шишки закончились', 'bad'); return; } step = 1; hits = 0; } else if (step === 1) strike(); else if (step === 2) { if (!removeN('papers', 1)) { toast('Нужны бумажки (мини-маркет, АЗС)', 'bad'); return; } step = 3; prog = 0; } else return; refresh(); };
  const strike = () => { if (hitCd > 0) return; if (!count('hammer')) { toast('Нужен молоток (хозмаг)', 'bad'); return; } hitCd = .22; hits++; hamT = .2; G.sound?.('punch'); G.buzz?.('R', .8, 50); if (hits >= 5) step = 2; refresh(); };
  const stage = g => { const tray = new THREE.Mesh(cbox(.36, .24, .014), mat('#5a3a22')); g.add(tray); for (const [w, h, x, y] of [[.37, .014, 0, .118], [.37, .014, 0, -.118], [.014, .24, .18, 0], [-.014, .24, -.18, 0]]) { const e = new THREE.Mesh(cbox(Math.abs(w), h, .035), mat('#7d5432')); e.position.set(x, y, .012); g.add(e); }
    crumbs = new THREE.Group(); g.add(crumbs); const m = mat(STRAINS[S].color, { flatShading: true }), m2 = mat('#' + new THREE.Color(STRAINS[S].color).multiplyScalar(.65).getHexString(), { flatShading: true }); const px = step === 3 ? .02 : -.06;
    if (step === 0) { const o = itemIcon({ t: 'buds', s: S, n: 1 }, .09); o.position.set(-.06, 0, .05); g.add(o); }
    if (step === 1) { const n = 1 + hits * 9; if (hits < 3) { const o = itemIcon({ t: 'buds', s: S, n: 1 }, .09 - hits * .022); o.position.set(-.06, 0, .045); crumbs.add(o); } for (let i = 0; i < n - 1; i++) { const r = .02 + hits * .008, a = seed(i) * 6.28, d = Math.sqrt(seed(i + 50)) * r; const c = new THREE.Mesh(new THREE.IcosahedronGeometry(.0065 - hits * .0006, 0), i % 2 ? m : m2); c.position.set(-.06 + Math.cos(a) * d, Math.sin(a) * d, .012 + seed(i + 9) * .008); crumbs.add(c); } }
    if (step >= 2) for (let i = 0; i < 60; i++) { const c = new THREE.Mesh(new THREE.IcosahedronGeometry(.0034, 0), i % 2 ? m : m2); if (step === 3) c.position.set(px + (seed(i) - .5) * .11, (seed(i + 40) - .5) * .014, .022 + seed(i + 80) * .006); else c.position.set(px + (seed(i) - .5) * .09, (seed(i + 40) - .5) * .07, .011); crumbs.add(c); }
    paper = null; if (step === 3) { paper = new THREE.Mesh(cbox(.14, .06, .0015), mat('#c9a878')); paper.position.set(px, 0, .015); g.add(paper); }
    ham = null; if (step === 1 && count('hammer')) { ham = itemMesh({ t: 'hammer' }); ham.rotation.set(-1.2, 0, 0); ham.position.set(-.06, .06, .16); g.add(ham); } };
  const pack = (t, g, need, all) => { let k = 0; do { if (count('buds', S) < g) { if (!k) toast('Мало шишек', 'bad'); break; } if (!count(need)) { if (!k) toast(need === 'bags' ? 'Нужны пустые пакетики' : 'Нужны пустые банки', 'bad'); break; } removeN('buds', g, S); removeN(need, 1); addItem({ t, s: S, n: 1, q: Q }); k++; } while (all); if (k) toast(tr('Расфасовано') + ': ' + k, 'good'); refresh(); };
  open(() => ({ key: 'craft', look: 'wood', title: 'Поднос · ' + STRAINS[S].name, sub: `${tr('шишки')} ${count('buds', S)} · ${tr('бумажки')} ${count('papers')} · ${tr('пакетики')} ${count('bags')} · ${tr('банки')} ${count('jarE')}`,
    cols: [[{ title: STEPS[step], w: .38, h: .26, stage, onClick: step < 3 ? act : null, onHold: step === 3 ? (dt, on) => { prog = on ? prog + dt / 1.3 : 0; if (prog >= 1) { prog = 0; step = 0; made++; addItem({ t: 'joint', s: S, n: 1, q: Q }); toast('Косяк готов', 'good'); refresh(); } } : null }],
      [{ title: 'Фасовка', cols: 2, cw: .12, ch: .09, lip: .044, cells: [['pack', 3, 'bags', false, 'Квадрат'], ['pack', 3, 'bags', true, 'Все'], ['baggie', 2, 'bags', false, 'Пакетик'], ['baggie', 2, 'bags', true, 'Все'], ['jar', 5, 'jarE', false, 'Банка'], ['jar', 5, 'jarE', true, 'Все']].map(([t, g, need, all, n]) => ({ it: { t, s: S, n: 1 }, label: n, price: g + ' ' + tr('г'), onClick: () => pack(t, g, need, all) })) }]],
    buttons: [{ ...close, label: made ? tr('Готово') + ' (' + made + ')' : 'Закрыть' }], strike: () => { if (step === 1) strike(); },
    tick: dt => { hitCd -= dt; if (ham) { hamT = Math.max(0, hamT - dt); const k = hamT > 0 ? Math.sin(hamT / .2 * Math.PI) : 0; ham.rotation.x = -1.2 + k * 1.1; ham.position.z = .16 - k * .07; } if (paper) { paper.scale.y = 1 - prog * .82; paper.scale.z = 1 + prog * 9; crumbs.scale.setScalar(1 - prog * .5); crumbs.position.x = .02 * prog * .5; } } })); };
UI.strike = () => { page && page().strike?.(); };

// ---------------- talking, subway, cash machine ----------------
UI.talk = d => { G.ui.closePhone(); open(() => ({ key: 'talk' + d.text.slice(0, 40), look: 'pad', title: d.name, cols: [], say: d.text, stack: 1, buttons: d.opts.map(([label, act], i) => ({ label, cls: i ? '' : 'good', onClick: () => { closePanel(); act?.(); } })) })); };
UI.atm = () => { const go = n => () => { const b = G.world.bank; if (n === 'in') { const c = cash(); if (!c) { toast('Наличных нет'); return; } pay(c); bankAdd(c, 'Банкомат'); } else { const k = n === 'all' ? Math.min(b.n, 20000) : n; if (k < 1 || !bankPay(k, 'Банкомат')) { toast('На счету не хватает', 'bad'); return; } earn(k); } refresh(); };
  open(() => ({ key: 'atm', look: 'pad', title: 'Банкомат', sub: `${tr('наличные')} ${money(cash())}`, big: money(G.world.bank.n), cols: [], stack: 1, buttons: [{ label: 'Положить всё', cls: 'good', onClick: go('in') }, { label: tr('Снять') + ' $200', onClick: go(200) }, { label: tr('Снять') + ' $1 000', onClick: go(1000) }, { label: 'Снять всё', onClick: go('all') }, close] })); };
UI.finale = () => { const w = G.world; UI.talk({ name: 'Мама жива', text: `${tr('Ты сделал это за')} ${w.day} ${tr('дн.')} ${tr('Закладок')}: ${w.done}. ${tr('Рейтинг')}: ${stars()}. ${tr('Дальше город твой: подчини дворы, купи большой дом, позови друга.')}`, opts: [['Играть дальше', () => { G.sound?.('cash'); }]] }); };

// ---------------- phone ----------------
UI.phone = openPhone; UI.closePhone = closePhone;
G.onInv = () => { G.beltDirty = 1; refreshPhone(); }; G.onLang = () => { refresh(); G.beltDirty = 1; };
