// Everybody has a house of his own: which one is free, waking up in it, the locker with the first things, a plate with your name.
import { G, THREE, tr, toast } from './core.js';
import { PROPS, MYHOMES, HOMEKIT } from './world.js';
import { setObj } from './items.js';
import { teleportHome } from './player.js';
import { cbox } from './models.js';
import { pubLoad, rebase } from './priv.js';
let got = false, at = 0, T = 0, plates = null;
const FACE = { N: [0, -1, Math.PI], S: [0, 1, 0], E: [1, 0, Math.PI / 2], W: [-1, 0, -Math.PI / 2] };
G.homeProp = () => PROPS[MYHOMES[G.homeI || 0]];
const owners = () => { const o = {}; for (const [id, p] of G.peers) if (p.hm >= 0 && p.hm < 5 && (!o[p.hm] || p.jt < o[p.hm].jt)) o[p.hm] = { id, name: p.name, jt: p.jt }; return o; };
G.homeOwner = pid => { const i = MYHOMES.indexOf(pid); return i < 0 || !G.net ? null : i === G.homeI ? { me: 1, name: G.name } : owners()[i] || null; };
// on a public server the door of somebody else's house opens only from inside or by its owner
G.homeLock = pid => { if (!G.pub || !G.net) return false; const o = G.homeOwner(pid); if (!o || o.me) return false; const r = PROPS[pid].rect, P = G.player.pos; return !(P.x > r.x0 && P.x < r.x1 && P.z > r.z0 && P.z < r.z1); };
const KIT = () => [{ t: 'pot', n: 2 }, { t: 'soil', n: 1 }, { t: 'seed', s: 'og', n: 3 }, { t: 'can', n: 1, w: 100 }, { t: 'scissors', n: 1 }, { t: 'hammer', n: 1 }, { t: 'papers', n: 5 }, { t: 'bags', n: 10 }, { t: 'jarE', n: 2 }, { t: 'knife', n: 1 }, { t: 'money', n: 300 }, null];
function stock(i) { const id = i ? 'h' + i : 'start', old = G.world.lockers[id], keep = G.pub ? pubLoad()?.lock : null; if (!i && !G.pub) return; if (old && !G.pub) return; if (!i && !keep) return; const k = HOMEKIT[i], base = i ? k.locker : old || { x: -37.4, y: .12, z: 21.45, ry: Math.PI };
  setObj('lockers', id, { x: base.x, y: base.y, z: base.z, ry: base.ry, slots: keep || KIT() }); if (i && !G.world.plants['hp' + i]) setObj('plants', 'hp' + i, { x: k.plant[0], y: .12, z: k.plant[1], soil: 1, s: 'og', g: .74, w: 40, q: 1, trim: 0, cut: 0, y: 0, pre: 1 }); }
export function resetHome() { got = false; G.homeI = undefined; G.pubIn = 0; G.homeWas = null; }
function take(i, move) { G.homeI = i; got = true; at = performance.now(); if (G.pub && !G.pubIn) rebase(); stock(i); G.pubIn = 1; if (move) { teleportHome(); if (G.pub || i) toast(`${tr('Твой дом')}: ${tr(PLACE[i])}. ${tr('Там кровать, шкафчик, кран и стол')}`, 'good'); } G.refreshPhone?.(); }
const PLACE = ['комната в мотеле', 'дом 1 в пригороде', 'дом 2 в пригороде', 'дом 3 в пригороде', 'дом 4 в пригороде'];
function pick() { const own = owners(), free = [0, 1, 2, 3, 4].filter(i => !own[i]); if (G.isHost && !G.pub && !G.guestOf) return 0; const L = G.pub ? free : [...free.filter(i => i), ...free.filter(i => !i)]; return L.includes(G.homeWas) ? G.homeWas : L[0] ?? 4; }
export function updateHomes(dt) { if (G.pub && G.player.inBed) G.player.hp = Math.min(100, G.player.hp + dt * 9); T -= dt; if (T > 0) return; T = .5; if (!G.net) { if (plates) for (const p of plates) p.g.visible = false; return; }
  if (!got) { if (G.worldReady?.()) take(pick(), !!(G.guestOf || G.pub)); } else { const o = owners()[G.homeI], mine = !G.homeI && !G.pub && !G.guestOf; if (o && !mine && (o.jt < G.joinT || o.jt === G.joinT && o.id < G.myId) && performance.now() - at < 20000) take(pick(), true); }
  sign(); }
// ---------------- the plate beside the door ----------------
function sign() { if (!plates) plates = MYHOMES.map(id => { const p = PROPS[id], [fx, fz, ry] = FACE[p.door], g = new THREE.Group(), c = document.createElement('canvas'); c.width = 512; c.height = 128; const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; const w = new THREE.Mesh(cbox(.94, .26, .045), kitWood()); g.add(w); const f = new THREE.Mesh(new THREE.PlaneGeometry(.9, .225), new THREE.MeshBasicMaterial({ map: tx, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 })); f.position.z = .028; g.add(f); g.position.set(p.doorPos.x + fx * .17 + fz * 1.12, 2.02, p.doorPos.z + fz * .17 - fx * 1.12); g.rotation.y = ry; g.traverse(o => { o.userData.dyn = true; }); G.scene.add(g); return { id, g, c, tx, key: '' }; });
  for (const p of plates) { const o = G.homeOwner(p.id); p.g.visible = !!o; if (!o) continue; const key = (o.me ? '*' : '') + o.name + G.lang; if (key === p.key) continue; p.key = key; const x = p.c.getContext('2d'); x.clearRect(0, 0, 512, 128); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = o.me ? '#ffe08a' : '#fff4dc'; x.font = '900 58px Rubik, sans-serif'; x.fillText(`${tr('Дом')}: ${G.nick(o.name)}`.slice(0, 24), 256, 66, 490); p.tx.needsUpdate = true; } }
let wm = null; const kitWood = () => wm ||= new THREE.MeshLambertMaterial({ color: '#5a3a22' });
