// Saved games: every new game gets its own page in the book and writes itself down as you play.
import { G } from './core.js';
const IDX = 'monkey-saves', KEY = id => 'monkey-save-' + id, OLD = 'banana-district-v8'; let cur = null;
// things that are no longer in the game disappear from old saves
const gone = v => v?.t === 'sponge', clean = o => { if (o && typeof o === 'object') for (const k of Object.keys(o)) { const v = o[k]; if (gone(v)) o[k] = null; else if (v && gone(v.it)) { if (Array.isArray(o)) o[k] = null; else delete o[k]; } else if (k === 'wash') delete o[k]; else clean(v); } return o; };
const rd = k => { try { return clean(JSON.parse(localStorage.getItem(k))); } catch (e) { return null; } }, wr = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }, rm = k => { try { localStorage.removeItem(k); } catch (e) { } };
export const saves = () => (rd(IDX) || []).sort((a, b) => b.t - a.t);
export const current = () => cur;
export function oldSave() { if (rd(IDX)) return; const s = rd(OLD); if (s?.world) { const id = 'a' + Date.now().toString(36); wr(KEY(id), s); wr(IDX, [{ id, t: Date.now(), day: s.world.day || 1, ch: 0, money: s.world.bank?.n || 0 }]); } } // the game you had before
export function newSlot() { cur = 's' + Date.now().toString(36) + Math.floor(Math.random() * 99); return cur; }
export function openSlot(id) { const d = rd(KEY(id)); if (d) cur = id; return d; }
export function dropSlot(id) { rm(KEY(id)); wr(IDX, saves().filter(s => s.id !== id)); if (cur === id) cur = null; }
export function writeSlot(data, meta) { if (!cur) newSlot(); let L = saves().filter(s => s.id !== cur); while (L.length > 7) { const o = L.pop(); rm(KEY(o.id)); } let ok = wr(KEY(cur), data); while (!ok && L.length) { const o = L.pop(); rm(KEY(o.id)); ok = wr(KEY(cur), data); } if (!ok) return false; L.unshift({ id: cur, t: Date.now(), ...meta }); wr(IDX, L); G.savedAt = performance.now(); return true; }
// what you carry in a friend's world is kept apart, so your own game stays as it was
export const pubRead = () => rd('monkey-public'), pubWrite = d => wr('monkey-public', d);
export const guestRead = code => rd('monkey-guest-' + code), guestWrite = (code, d) => wr('monkey-guest-' + code, d);
