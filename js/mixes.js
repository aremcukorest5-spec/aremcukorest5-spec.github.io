// Mixes: a strain plus up to three things from the kitchen. The key says it all, "og+bk" is OG Kush with banana and
// chocolate, so every player works out the same name, colour, price and effects from it.
export const ING = { // code: item it is made of, prefix, adjective, colour, how much it adds to the price, what it does
  b: { t: 'banana', p: 'Банано', a: 'банановый', col: '#ffe14a', m: .22, fx: 'bounce' },
  s: { t: 'soda', p: 'Содо', a: 'шипучий', col: '#ff5a4a', m: .16, fx: 'bubbles' },
  e: { t: 'energy', p: 'Турбо', a: 'заряженный', col: '#3dc8ff', m: .28, fx: 'fast' },
  c: { t: 'chips', p: 'Чипсо', a: 'хрустящий', col: '#e0902a', m: .12, fx: 'crunch' },
  h: { t: 'chili', p: 'Огне', a: 'огненный', col: '#ff3a1a', m: .38, fx: 'fire' },
  m: { t: 'honey', p: 'Медо', a: 'медовый', col: '#ffb02e', m: .3, fx: 'slowmo' },
  k: { t: 'choco', p: 'Шоко', a: 'шоколадный', col: '#6b3a1e', m: .26, fx: 'bighead' },
  i: { t: 'ice', p: 'Мято', a: 'ледяной', col: '#8fe8ff', m: .34, fx: 'float' },
  g: { t: 'glit', p: 'Блёсто', a: 'сияющий', col: '#ff8af0', m: .48, fx: 'glow' },
};
export const CODE = Object.fromEntries(Object.entries(ING).map(([k, v]) => [v.t, k]));
export const MIXFX = { bounce: 'прыгучесть', bubbles: 'пузыри', fast: 'ускорение', crunch: 'дикий жор', fire: 'огненное дыхание', slowmo: 'время как мёд', bighead: 'огромные головы', float: 'лёгкость пёрышка', glow: 'сияние' };
// secret recipes: the right three things together are worth much more
export const LEGEND = { bik: ['Банана-Сплит', 1.55, '#fff0b0'], ehm: ['Дракон', 1.7, '#ff6a1a'], gis: ['Северное Сияние', 1.75, '#7affd8'], cks: ['Кино до утра', 1.4, '#c8322a'], beh: ['Бешеная Мартышка', 1.6, '#ffb400'], gkm: ['Золотой Король', 1.9, '#ffd23a'], ghi: ['Лёд и Пламя', 1.8, '#c06bff'], bcs: ['Пикник', 1.35, '#8be05a'], egs: ['Неон', 1.65, '#3dffb0'], bgm: ['Солнце Джунглей', 1.7, '#ffe14a'] };
const SHORT = { og: 'Куш', sour: 'Дизель', purple: 'Пурпур', green: 'Зелёный', gdp: 'Гранд', banana: 'Горилла' };
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), cache = {};
export const splitMix = k => { const i = k.indexOf('+'); return i < 0 ? [k, ''] : [k.slice(0, i), k.slice(i + 1)]; };
export const mixKey = (base, codes) => { const [b, old] = splitMix(base), L = [...new Set([...old, ...codes])].sort(); return L.length ? b + '+' + L.join('') : b; };
export function mixOf(k, BASE) { if (cache[k]) return cache[k]; const [b, cs] = splitMix(k), B = BASE[b], L = [...cs].map(c => ING[c]).filter(Boolean); if (!B || !L.length) return B; const lg = LEGEND[cs], c0 = hex(B.color), c = c0.map((v, i) => Math.round((v * 1.2 + L.reduce((a, q) => a + hex(q.col)[i], 0)) / (1.2 + L.length)));
  const nm = lg ? lg[0] : (L.length > 1 ? L.slice(0, -1).map(q => q.p).join('-') + '-' : '') + L.at(-1).a, name = lg ? `${nm} (${SHORT[b]})` : nm[0].toUpperCase() + nm.slice(1) + ' ' + SHORT[b];
  return cache[k] = { ...B, name, color: lg ? lg[2] : '#' + c.map(v => v.toString(16).padStart(2, '0')).join(''), price: Math.round(B.price * (1 + L.reduce((a, q) => a + q.m, 0)) * (lg ? lg[1] : 1)), fx: [...new Set([...L.map(q => q.fx), ...B.fx])], mix: 1, base: b, codes: cs, legend: lg ? 1 : 0, unlock: 1e12 }; }
