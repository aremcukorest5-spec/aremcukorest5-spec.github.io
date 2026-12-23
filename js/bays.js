// The list of shops and their fixed parts. Kept apart from shops.js so that the city can be built before the crowd exists.
import { G, THREE, addCollider } from './core.js';
import { SHOPS } from './world.js';
export const NAMES = [['Мини-маркет', 'mart'], ['Горшки и земля', 'garden'], ['Кафе «Лиана»', 'cafe'], ['Хозтовары', 'hardware'], ['Табак', 'smoke'], ['Газировка 24', 'mart'], ['Пицца', 'cafe'], ['Садовый уголок', 'garden'], ['Продукты', 'mart'], ['Кофе', 'cafe'], ['Инструменты', 'hardware'], ['Фрукты', 'mart'], ['Кебаб', 'cafe'], ['Всё для дома', 'hardware'], ['Киоск', 'smoke'], ['Цветы', 'garden']];
export const WALLS = { mart: ['#e8efe6', '#3f9a5a'], garden: ['#e4ecd6', '#4f7a3a'], hardware: ['#ece4d4', '#b5722a'], cafe: ['#f2e2cc', '#a3402f'], smoke: ['#dccfc0', '#5a3f7a'], guns: ['#d9d6c6', '#3f4a34'] };
export const wallCol = k => WALLS[k];
export const BAYS = [], VEND = []; G.shopRects = []; // {id,name,kind,x,z,ry,w,D}; vending machines {x,z,ry}
export const W0 = new THREE.Vector3();
export const toWorld = (b, x, y, z, v = new THREE.Vector3()) => { const c = Math.cos(b.ry), s = Math.sin(b.ry); return v.set(b.x + x * c + z * s, y, b.z - x * s + z * c); };
export function boxCol(b, x0, x1, z0, z1, y0, y1, tag) { const p = toWorld(b, x0, 0, z0, W0), ax = p.x, az = p.z; toWorld(b, x1, 0, z1, W0); return addCollider(ax, W0.x, az, W0.z, y0, y1, tag); }

// where things stand in the room: x along the front, z = 0 is the street, minus is inside
export const plan = b => { const L = -b.w / 2 + b.ml + .06, R = b.w / 2 - b.mr - .06, B = -b.D + .1; return { L, R, B, sx: L + 1.75, sw: Math.min(3, b.w - 3.4), cx: R - 1.05, cz: B + 1.45, fz: B + 1.9 }; };
export function addBay(b) { b.id ||= 'b' + BAYS.length; BAYS.push(b); const p = plan(b); // solid furniture
  boxCol(b, p.sx - p.sw / 2, p.sx + p.sw / 2, p.B, p.B + .5, 0, 1.42); boxCol(b, p.cx - .95, p.cx + .95, p.cz - .28, p.cz + .28, 0, .78); boxCol(b, p.L, p.L + .62, p.fz - .62, p.fz + .78, 0, 1.75);
  G.shopRects.push({ x0: Math.min(toWorld(b, -b.w / 2, 0, 0).x, toWorld(b, b.w / 2, 0, -b.D).x), x1: Math.max(toWorld(b, -b.w / 2, 0, 0).x, toWorld(b, b.w / 2, 0, -b.D).x), z0: Math.min(toWorld(b, -b.w / 2, 0, 0).z, toWorld(b, b.w / 2, 0, -b.D).z), z1: Math.max(toWorld(b, -b.w / 2, 0, 0).z, toWorld(b, b.w / 2, 0, -b.D).z) });
  if (b.reg) SHOPS.push({ id: b.id, kind: b.kind, name: b.name, x: toWorld(b, b.dx, 0, 1.1).x, z: toWorld(b, b.dx, 0, 1.1).z }); }

