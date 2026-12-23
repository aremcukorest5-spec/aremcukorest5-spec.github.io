// What belongs to you alone on a public server. It is never sent to the others, and it waits for you till the next visit.
import { G } from './core.js';
import { INV } from './items.js';
import { pubRead, pubWrite } from './saves.js';
export const PRIV = new Set(['order', 'spent', 'pending', 'ordersOn', 'listed', 'bank', 'jobs', 'mail', 'rep', 'news', 'done', 'story', 'bribe', 'pizza', 'lastPack', 'garage', 'work', 'xp', 'daily', 'favor', 'recipes', 'mixes', 'biz', 'gard', 'ads', 'str', 'luna', 'best', 'funday', 'owned']);
const KEEP = ['spent', 'ordersOn', 'listed', 'bank', 'rep', 'done', 'garage', 'xp', 'recipes', 'mixes', 'biz', 'gard', 'str', 'best', 'owned', 'work'];
export const myLocker = () => G.world.lockers[G.homeI > 0 ? 'h' + G.homeI : 'start'];
// a name for your things that stays the same from visit to visit
export const pubId = () => { try { let i = localStorage.getItem('monkey-pubid'); if (!i) localStorage.setItem('monkey-pubid', i = Math.random().toString(36).slice(2, 10)); return i; } catch (e) { return G.myId; } };
export function pubSave() { const w = G.world, per = {}; for (const k of KEEP) if (w[k] !== undefined) per[k] = w[k]; const o = w.order, late = (w.pending || []).map(p => p.it); if (o?.paid && !o.done) per.bank = { ...per.bank, n: per.bank.n + o.paid }; const old = pubRead(), L = G.homeI != null && G.pubIn ? myLocker()?.slots : old?.lock;
  pubWrite({ inv: { pocket: INV.pocket, bag: INV.bag, hand: INV.hand }, armor: G.player.armor || 0, per, late, lock: L || null }); G.savedAt = performance.now(); }
export const pubLoad = () => pubRead();
// the clock of another server is another clock
export function rebase() { const w = G.world; for (const k in w.biz || {}) w.biz[k].t = w.clock; if (w.gard) w.gard.d = w.day; w.daily = null; w.jobs = {}; w.order = null; w.pending = []; w.ads = 0; w.favor = null; w.lastPack = null; }
