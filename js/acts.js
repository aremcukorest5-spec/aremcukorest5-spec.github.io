// What the monkeys do with themselves: more than sixty little performances, twelve ways of walking.
// Everything is drawn on each player's own headset, nothing of it needs the network.
import { cbox } from './models.js';
import { G, THREE, mat, fuse, clamp } from './core.js';
const sin = Math.sin, cos = Math.cos, abs = Math.abs, PI = Math.PI, sm = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
// pose: sit 0..1 (how far the body settles on the ground), y = extra height, s = chest [x, y, z], h = head [x, y, z],
// L / R = arm [forward(-), twist, sideways(+ = away from the body), elbow(-), wrist]; missing parts stay as they are
const up = (a = -2.7, o = .3, e = -.2) => [a, 0, o, e, 0], rest = [-.45, 0, .16, -.75, 0], lap = [-.62, 0, .1, -1.15, .3], st = [0, 0, .05, 0, 0];
const beat = (t, f, p = 0) => sin(t * f + p), hit = (t, f, p = 0) => Math.pow(abs(sin(t * f + p)), 3);
export const ACTS = {
  // ---- small everyday things ----
  look: [4, t => ({ h: [.05, sin(t * 1.1) * .9, 0], s: [0, sin(t * 1.1) * .15, 0] })],
  scratchHead: [3, t => ({ R: [-2.35, 0, .28, -1.75 + beat(t, 16) * .14, 0], h: [.1, .1, -.22], s: [0, 0, -.06] })],
  scratchBelly: [2.8, t => ({ R: [-.75, -.3, .05, -1.35 + beat(t, 14) * .16, 0], h: [.35, 0, 0], sit: .25 })],
  scratchBack: [3, t => ({ L: [.95 + beat(t, 12) * .1, 0, .3, -1.5, 0], h: [-.2, .4, 0], s: [.1, .25, .1] })],
  stretch: [4, (t, u) => ({ sit: 1, L: up(-3 * sm(u * 2.5), .25), R: up(-3 * sm(u * 2.5), .25), s: [-.18, sin(t) * .1, sin(t * .8) * .16], h: [-.4, 0, 0] })],
  yawn: [3, (t, u) => ({ R: [-2, 0, .1, -2.0, 0], h: [-.5 * sin(u * PI), 0, .1], s: [-.12 * sin(u * PI), 0, 0], sit: .3 })],
  nod: [2, t => ({ h: [.15 + beat(t, 8) * .22, 0, 0] })],
  no: [2, t => ({ h: [.05, beat(t, 9) * .5, 0], R: [-1.1, 0, .25, -1.2 + beat(t, 9) * .25, 0] })],
  shrug: [2, (t, u) => ({ sit: 1, L: [-.7, 0, .75 * sin(u * PI), -1.5, 0], R: [-.7, 0, .75 * sin(u * PI), -1.5, 0], h: [.05, 0, .28 * sin(u * PI)] })],
  facepalm: [3, t => ({ R: [-2.05, 0, -.08, -1.95, 0], h: [.45, beat(t, 5) * .12, 0], s: [.14, 0, 0] })],
  sneeze: [2.2, (t, u) => { const w = u < .55 ? -sm(u / .55) : 1 - sm((u - .62) / .3); return { sit: .4, h: [w * .55, 0, 0], s: [w * .28, 0, 0], R: [-2.0, 0, .05, -1.9, 0] }; }],
  laugh: [3.5, t => ({ sit: 1, s: [.1 + beat(t, 17) * .07, 0, 0], h: [-.32 + beat(t, 17) * .08, 0, .08], L: lap, R: lap })],
  cry: [4, t => ({ sit: 1, s: [.34 + beat(t, 11) * .03, 0, 0], h: [.4, 0, 0], L: [-1.9, 0, .02, -2.0, 0], R: [-1.9, 0, .02, -2.0, 0] })],
  think: [4, t => ({ sit: 1, R: [-1.55, 0, .02, -2.1, 0], L: [-.7, 0, -.15, -1.3, 0], h: [.12, .2 + sin(t) * .1, .12] })],
  watch: [2.6, () => ({ L: [-1.35, 0, -.1, -1.35, 0], h: [.42, .3, 0] })],
  fan: [3.4, t => ({ sit: .6, R: [-1.6, 0, .15, -1.7 + beat(t, 15) * .3, 0], h: [-.18, 0, beat(t, 2) * .08], L: rest })],
  shiver: [3, t => ({ sit: .8, L: [-.95, 0, -.12, -1.5, 0], R: [-.95, 0, -.12, -1.5, 0], s: [.2, 0, beat(t, 34) * .025], h: [.2, beat(t, 31) * .05, 0] })],
  sleep: [9, t => ({ sit: 1, s: [.24 + sin(t * 1.2) * .04, 0, .06], h: [.5 + sin(t * 1.2) * .05, .1, .14], L: lap, R: lap })],
  kick: [2.6, (t, u) => ({ R: [-.9 * sin(u * PI * 2), 0, .1, -.3, 0], h: [.4, 0, 0] })],
  // ---- with a thing in the hand ----
  call: [7, t => ({ R: [-1.95, 0, .22, -2.25, 0], h: [.02, beat(t, .9) * .25, -.24], s: [0, beat(t, .7) * .15, 0] }), 'phone'],
  text: [6, t => ({ sit: 1, R: [-1.05, 0, -.05, -1.5, 0], L: [-1.0, 0, -.12, -1.45 + hit(t, 11) * .12, 0], h: [.48, 0, 0] }), 'phone'],
  selfie: [4.5, t => ({ R: [-1.95, 0, .45, -.25, 0], h: [-.12, -.3, .2 + beat(t, 3) * .06], s: [-.05, .25, .1] }), 'phone'],
  smoke: [9, t => { const c = (t % 3) / 3, a = c < .5 ? sm(c * 5) : 1 - sm((c - .5) * 5); return { R: [-.7 - 1.25 * a, 0, .08, -1.0 - 1.1 * a, 0], h: [a > .5 ? .1 : -.16, 0, 0], sit: .35 }; }, 'cig'],
  drink: [5, t => { const c = (t % 2.5) / 2.5, a = c < .6 ? sm(c * 4) : 1 - sm((c - .6) * 4); return { R: [-.75 - 1.25 * a, 0, .08, -1.0 - .95 * a, 0], h: [-.42 * a, 0, 0], s: [-.1 * a, 0, 0] }; }, 'can'],
  eat: [6, t => { const a = sm(sin(t * 2.4) * 1.4); return { sit: 1, R: [-.95 - .95 * a, 0, .04, -1.3 - .75 * a, 0], h: [.12 + beat(t, 13) * .05, 0, 0], L: lap }; }, 'banana'],
  count: [4.5, t => ({ sit: 1, L: [-1.1, 0, -.12, -1.5, 0], R: [-1.12, 0, -.08 + hit(t, 9) * .22, -1.5 + hit(t, 9) * .3, 0], h: [.45, 0, 0] }), 'money'],
  read: [8, t => ({ sit: 1, L: [-1.35, 0, .12, -.95, 0], R: [-1.35, 0, .12, -.95, 0], h: [.24, sin(t * .8) * .22, 0] }), 'paper'],
  boombox: [8, t => ({ R: [-2.7, 0, .45, -1.7, 0], s: [.05 + hit(t, 5) * .08, 0, beat(t, 5) * .09], h: [hit(t, 5) * .25, 0, -.12], y: -hit(t, 5) * .04 }), 'box'],
  notes: [5, t => ({ sit: 1, L: [-1.1, 0, -.1, -1.45, 0], R: [-1.15, beat(t, 12) * .06, -.08, -1.5 + beat(t, 15) * .05, 0], h: [.42, sin(t * 1.4) * .2, 0] }), 'pad'],
  radio: [4.5, t => ({ L: [-1.75, 0, .05, -2.05, 0], h: [.06, .22, .18], s: [0, sin(t) * .06, 0] }), 'radio'],
  // ---- showing off ----
  chest: [3, t => ({ sit: 1, L: [-1.0 - hit(t, 11) * .2, 0, .5 * hit(t, 11, 1.57), -2.0 + hit(t, 11, 1.57) * .6, 0], R: [-1.0 - hit(t, 11) * .2, 0, .5 * hit(t, 11), -2.0 + hit(t, 11) * .6, 0], s: [-.2, 0, 0], h: [-.35, 0, 0] })],
  flex: [3.5, (t, u) => ({ sit: 1, L: [-.3, 0, 1.5, -2.0 * sm(u * 3), 0], R: [-.3, 0, 1.5, -2.0 * sm(u * 3), 0], h: [0, sin(t * 2.4) * .6, 0], s: [-.12, 0, 0] })],
  pushups: [6, t => { const b = .75 * (.5 - .5 * cos(t * 4.6)); return { s: [1.05, 0, 0], h: [-.7, 0, 0], L: [-1.05 + b, 0, .12, -2 * b, 0], R: [-1.05 + b, 0, .12, -2 * b, 0], arm: b }; }],
  dips: [5, t => { const b = .85 * (.5 - .5 * cos(t * 4)); return { L: [b, 0, .1, -2 * b, 0], R: [b, 0, .1, -2 * b, 0], arm: b, h: [-.1, 0, 0] }; }],
  handstand: [6, (t, u) => { const k = sm(u * 6) * sm((1 - u) * 6); return { s: [PI * k, 0, sin(t * 3) * .05 * k], L: [-PI * k, 0, .1, 0, 0], R: [-PI * k, 0, .1, 0, 0], h: [-.35 * k, 0, 0], flip: k }; }],
  backflip: [1.5, (t, u) => { const k = sm((u - .25) / .5), a = sin(clamp((u - .25) / .5, 0, 1) * PI), c = u < .25 ? sin(u * 4 * PI / 2) : u > .8 ? (1 - u) * 4 : 0; return { y: a * .42 - c * .14, spin: -2 * PI * k, L: [-1.1 * a - .2, 0, .15, -1.2 * a - c, 0], R: [-1.1 * a - .2, 0, .15, -1.2 * a - c, 0], h: [.2 * a, 0, 0] }; }],
  jacks: [5, t => { const a = .5 - .5 * cos(t * 8); return { y: abs(sin(t * 8)) * .1, L: [-.1, 0, .1 + 2.5 * a, -.1, 0], R: [-.1, 0, .1 + 2.5 * a, -.1, 0], sit: .5 * a }; }],
  hop: [3, t => ({ y: abs(sin(t * 7)) * .2, L: [-.2, 0, .1, -.35 * hit(t, 7, 1.57), 0], R: [-.2, 0, .1, -.35 * hit(t, 7, 1.57), 0], h: [-.1, 0, 0] })],
  box: [5, t => ({ sit: .7, L: [-1.45 + hit(t, 6) * .1, 0, .02, -1.9 + hit(t, 6) * 1.7, 0], R: [-1.45, 0, .02, -1.9 + hit(t, 6, 1.57) * 1.7, 0], s: [.12, beat(t, 6) * .22, beat(t, 3) * .06], h: [.1, 0, 0], y: hit(t, 9) * .03 })],
  roll: [2.4, (t, u) => ({ spin: 2 * PI * sm(u), y: -.12 * sin(u * PI), L: [-1.6, 0, .1, -1.9, 0], R: [-1.6, 0, .1, -1.9, 0], h: [.6, 0, 0], sit: .7 })],
  meditate: [8, t => ({ sit: 1, y: .1 + sin(t * 1.4) * .04, L: [-.5, 0, .45, -1.3, .5], R: [-.5, 0, .45, -1.3, .5], h: [.05, 0, 0] })],
  juggle: [6, t => ({ sit: 1, L: [-1.1 - hit(t, 5) * .25, 0, .08, -1.35, 0], R: [-1.1 - hit(t, 5, 1.57) * .25, 0, .08, -1.35, 0], h: [-.28, beat(t, 5) * .16, 0] }), 'balls'],
  // ---- dances ----
  danceUp: [7, t => ({ sit: .8, L: up(-2.6 + beat(t, 9) * .35, .4), R: up(-2.6 - beat(t, 9) * .35, .4), s: [0, beat(t, 4.5) * .3, beat(t, 4.5) * .15], h: [hit(t, 9) * .2, 0, 0], y: hit(t, 9) * .05 })],
  floss: [6, t => { const q = beat(t, 8); return { sit: .9, L: [.15 * q, 0, .45 + .55 * q, -.15, 0], R: [.15 * q, 0, .45 - .55 * q, -.15, 0], s: [0, 0, -.22 * q], h: [0, 0, .14 * q] }; }],
  hiphop: [7, t => ({ sit: .7, L: [-1.2 + hit(t, 4) * .5, 0, .35, -1.4, 0], R: [-1.2 + hit(t, 4, 1.57) * .5, 0, .35, -1.4, 0], s: [.1 + hit(t, 8) * .14, beat(t, 4) * .25, 0], h: [hit(t, 8) * .28, 0, beat(t, 4) * .12], y: -hit(t, 8) * .05 })],
  disco: [6, t => { const a = beat(t, 6) > 0 ? 1 : 0; return { sit: .7, R: a ? up(-2.7, .75, 0) : [-.7, 0, -.35, -.1, 0], L: [-.4, 0, .5, -1.7, 0], s: [0, a ? -.2 : .25, a ? .12 : -.1], h: [a ? -.25 : .2, a ? -.4 : .3, 0] }; }],
  robot: [7, t => { const q = Math.floor(t * 2.2) % 4; return { sit: .8, L: [-1.55, 0, .05, q % 2 ? -1.57 : 0, 0], R: [-1.55, 0, .05, q > 1 ? 0 : -1.57, 0], s: [0, [-.4, 0, .4, 0][q], 0], h: [0, [.5, 0, -.5, 0][q], 0] }; }],
  spinDance: [5, t => ({ turn: t * 5, L: [0, 0, 1.45, 0, 0], R: [0, 0, 1.45, 0, 0], sit: .85, h: [-.15, 0, 0], y: hit(t, 7) * .04 })],
  windmill: [6, t => ({ sit: .8, L: [-t * 6 % (2 * PI), 0, .22, 0, 0], R: [-(t * 6 + PI) % (2 * PI), 0, .22, 0, 0], s: [0, beat(t, 6) * .2, 0], h: [0, 0, beat(t, 6) * .1] })],
  snake: [6, t => ({ sit: .9, L: [-.2, 0, 1.35 + beat(t, 6) * .3, -.3 + beat(t, 6, 1) * .4, 0], R: [-.2, 0, 1.35 - beat(t, 6) * .3, -.3 - beat(t, 6, 1) * .4, 0], s: [0, 0, beat(t, 6) * .16], h: [0, 0, -beat(t, 6) * .16] })],
  bounce: [6, t => { const b = .4 * hit(t, 5); return { L: [b, 0, .1, -2 * b, 0], R: [b, 0, .1, -2 * b, 0], arm: b, s: [.05, 0, beat(t, 2.5) * .12], h: [hit(t, 5) * .25, 0, 0] }; }],
  guitar: [6, t => ({ sit: .8, L: [-1.15, 0, .5, -.9 + beat(t, 3) * .2, 0], R: [-.75, 0, .1, -1.35 + beat(t, 18) * .22, 0], s: [-.1, .2, .06], h: [hit(t, 6) * .45, 0, 0] })],
  drums: [5, t => ({ sit: 1, L: [-1.1 + hit(t, 9) * .35, 0, .2, -1.1, 0], R: [-1.1 + hit(t, 9, 1.57) * .35, 0, .2, -1.1, 0], h: [hit(t, 9) * .16, beat(t, 4) * .12, 0] })],
  // ---- to other monkeys ----
  wave: [2.6, t => ({ R: [-2.75, 0, .42 + beat(t, 11) * .3, -.35, 0], h: [-.05, 0, .1], s: [0, 0, -.07] })],
  talk1: [4, t => ({ sit: .55, R: [-1.0 + beat(t, 5) * .22, 0, .2, -1.25 + beat(t, 6.3) * .3, 0], L: rest, h: [beat(t, 4) * .08, beat(t, 1.3) * .12, 0] })],
  talk2: [4.4, t => ({ sit: 1, L: [-1.0 + beat(t, 4) * .3, 0, .4, -1.15, 0], R: [-1.0 + beat(t, 4, .6) * .3, 0, .4, -1.15, 0], h: [.02, beat(t, 2) * .16, beat(t, 3) * .06], s: [beat(t, 4) * .05, 0, 0] })],
  talk3: [4, t => ({ L: [-1.35, 0, .1, -.55 + beat(t, 8) * .3, 0], h: [.05, beat(t, 2.2) * .14, 0], s: [.06, .12, 0] })],
  listen: [4, t => ({ h: [.06 + (beat(t, 3) > .6 ? .16 : 0), .05, .14], s: [.04, 0, sin(t * .7) * .04] })],
  point: [2.6, t => ({ R: [-1.6, 0, .12, 0, 0], h: [0, -.12, 0], s: [.05, .12, 0], y: beat(t, 9) * .004 })],
  thumbs: [2.2, t => ({ R: [-1.55, 0, .1, -.55 + beat(t, 8) * .1, 0], h: [.1 + beat(t, 8) * .1, 0, .08] })],
  clap: [2.6, t => { const a = hit(t, 10); return { sit: 1, L: [-1.45, 0, .45 * a - .3, -.85, 0], R: [-1.45, 0, .45 * a - .3, -.85, 0], h: [-.05, 0, beat(t, 5) * .06] }; }],
  happy: [3.2, t => ({ y: abs(sin(t * 8)) * .16, L: up(-2.7 + beat(t, 16) * .2, .4), R: up(-2.7 - beat(t, 16) * .2, .4), h: [-.2, 0, beat(t, 8) * .12], sit: .3 })],
  bow: [2.4, (t, u) => ({ s: [.7 * sin(u * PI), 0, 0], L: [-.7 * sin(u * PI), 0, .05, 0, 0], R: [-.4 - .7 * sin(u * PI), 0, -.25, -1.4 * sin(u * PI), 0], h: [.35 * sin(u * PI), 0, 0] })],
  fistbump: [2, (t, u) => ({ R: [-1.5 * sin(u * PI), 0, 0, -.35, 0], h: [.12, 0, 0] })],
  hug: [3, () => ({ sit: .6, L: [-1.45, 0, .1, -1.0, 0], R: [-1.45, 0, .1, -1.0, 0], h: [.05, .4, .15] })],
  handsup: [4, t => ({ sit: .7, L: up(-2.8, .35, -.1 + beat(t, 26) * .04), R: up(-2.8, .35, -.1 - beat(t, 26) * .04), s: [-.12, 0, 0], h: [-.05, beat(t, 14) * .06, 0] })],
  scared: [3, t => ({ sit: .9, L: [-1.8, 0, .1, -1.9, 0], R: [-1.8, 0, .1, -1.9, 0], s: [-.2, 0, beat(t, 30) * .03], h: [.2, beat(t, 24) * .08, 0] })],
  take: [1.6, (t, u) => ({ R: [-1.45 * sin(u * PI), 0, .05, -.3, 0], h: [.25, 0, 0], s: [.12, 0, 0] })],
  pickup: [2.4, (t, u) => { const a = sin(clamp(u * 1.15, 0, 1) * PI); return { s: [.85 * a, 0, 0], h: [.25 * a, 0, 0], L: [-.85 * a + .45 * a, 0, .05, -.9 * a, 0], R: [-.85 * a - .3 * a, 0, -.05, -.35 * a, 0], arm: .42 * a }; }],
  // ---- police and gangs ----
  salute: [2.2, (t, u) => ({ R: [-2.1, 0, .5, -2.05, 0], h: [-.05, 0, 0], s: [-.06, 0, 0], y: u * 0 })],
  stop: [2.6, () => ({ R: [-1.6, 0, .05, 0, -1.2], h: [-.05, 0, 0] })],
  knuckles: [3, t => ({ sit: 1, L: [-1.25, 0, -.18, -1.25, 0], R: [-1.25, 0, -.18, -1.25 + (beat(t, 5) > .8 ? .14 : 0), 0], h: [.2, 0, beat(t, 2.5) * .3], s: [.05, 0, 0] })],
  spit: [1.8, (t, u) => ({ h: [u < .5 ? -.3 * sm(u * 2) : .3, .5, 0], s: [u < .5 ? -.1 : .14, .1, 0] })],
  dice: [3, (t, u) => ({ sit: 1, R: [u < .6 ? -1.0 : -1.35, 0, .1, u < .6 ? -1.5 + beat(t, 26) * .12 : -.4, 0], h: [.35, 0, 0], L: lap })],
  threat: [3, t => ({ L: [-2.3, 0, .25, -1.5 + beat(t, 8) * .25, 0], s: [.12, .2, 0], h: [.12, -.2, 0] })],
};
export const SETS = {
  civ: 'look look scratchHead scratchBelly scratchBack stretch yawn shrug facepalm sneeze laugh think watch fan sleep kick call call text text selfie smoke smoke drink eat eat count read boombox chest flex pushups dips handstand backflip jacks hop box roll meditate juggle danceUp floss hiphop disco robot spinDance windmill snake bounce guitar drums wave clap bow cry shiver'.split(' '),
  talk: 'talk1 talk2 talk3 talk1 talk2 talk3 listen listen listen nod no laugh shrug point thumbs clap facepalm fistbump hug smoke drink selfie'.split(' '),
  wait: 'look look watch scratchHead smoke text yawn call shrug wave fan bounce kick'.split(' '),
  cop: 'look look radio radio notes notes salute stop watch drink point yawn scratchHead call eat dips'.split(' '),
  thug: 'knuckles knuckles spit smoke smoke dice dice threat count chest flex box drink laugh talk1 talk2 pushups hiphop boombox bounce look'.split(' '),
  sup: 'look smoke count phone text scratchBelly think laugh drink'.split(' ').filter(k => k !== 'phone'),
  doc: 'notes notes think look nod watch scratchHead call'.split(' '),
  walk: 'wave look call scratchHead point thumbs drink smoke'.split(' '),
  none: [], gym: 'pushups dips flex jacks box handstand pushups flex'.split(' '), selfie: 'selfie selfie text wave call danceUp'.split(' '), hippie: 'meditate guitar drums smoke meditate snake bounce danceUp'.split(' '), office: 'call text notes count look think call nod'.split(' '), dance: 'danceUp floss hiphop disco robot spinDance windmill snake bounce clap'.split(' '),
};
const GAITS = ['', '', 'swagger', 'gallop', 'limp', 'proud', 'sneak', 'drunk', 'groove', 'heavy', 'hop', ''];
export const gaitOf = n => n.gait ??= n.kind === 'civ' ? GAITS[(n.id * 7 + 3) % GAITS.length] : n.kind === 'thug' ? ['swagger', 'heavy'][n.id % 2] : n.kind === 'cop' ? ['proud', ''][n.id % 2] : '';

// ---------------- things they hold ----------------
const geo = {}; function prop(kind) { if (!geo[kind]) { const g = new THREE.Group(), B = (w, h, d, c, x, y, z) => { const o = new THREE.Mesh(cbox(w, h, d), mat(c)); o.position.set(x, y, z); g.add(o); return o; }, C = (a, b, h, c, x, y, z, rx = 0, rz = 0) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(a, b, h, 12), mat(c)); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); g.add(o); return o; };
    if (kind === 'phone') { B(.075, .15, .014, '#15181b', 0, 0, .07); B(.066, .134, .002, '#8fd0ff', 0, 0, .062); B(.02, .02, .006, '#3a4046', .02, .055, .08); }
    if (kind === 'cig') { C(.008, .008, .09, '#f6f3ea', 0, -.03, .09, Math.PI / 2 - .3); C(.0085, .0085, .02, '#ff6a2a', 0, -.045, .138, Math.PI / 2 - .3); }
    if (kind === 'can') { C(.035, .035, .12, '#c0271f', 0, -.02, .06); C(.03, .034, .008, '#d9dfe3', 0, .043, .06); }
    if (kind === 'banana') { for (let i = 0; i < 6; i++) { const a = i * .32 - .8; C(.016, .017, .045, '#ffd83a', cos(a) * .09 - .09, sin(a) * .11 + .02, .07, 0, a); } C(.007, .009, .03, '#5a3d1a', -.03, .125, .07, 0, .9); }
    if (kind === 'money') for (let i = 0; i < 4; i++) { const o = B(.14, .003, .065, i % 2 ? '#7fbf78' : '#8fce86', 0, -.03 + i * .006, .08); o.rotation.y = (i - 1.5) * .22; }
    if (kind === 'paper') { for (const q of [-1, 1]) { const o = B(.2, .27, .004, '#ece7d8', q * .098 - .13, .02, .1); o.rotation.y = q * .22; for (let i = 0; i < 6; i++) { const l = B(.16, .008, .005, '#8d8a80', q * .098 - .13, .11 - i * .035, .0985); l.rotation.y = q * .22; } } B(.36, .03, .005, '#2b2f33', -.13, .14, .101); }
    if (kind === 'box') { B(.42, .22, .13, '#2b2f33', .06, .16, 0); for (const q of [-1, 1]) { C(.075, .075, .01, '#8d959d', .06 + q * .12, .15, .068, Math.PI / 2); C(.05, .05, .012, '#15181b', .06 + q * .12, .15, .07, Math.PI / 2); } B(.12, .04, .01, '#3fe08a', .06, .235, .066); B(.3, .015, .03, '#8d959d', .06, .3, 0); }
    if (kind === 'pad') { B(.1, .14, .008, '#f4f1e6', -.13, .02, .09); B(.1, .02, .012, '#2a4080', -.13, .085, .09); C(.005, .005, .1, '#e2b52e', 0, 0, .07, 1, .4); }
    if (kind === 'radio') { B(.055, .12, .03, '#15181b', 0, 0, .06); C(.004, .004, .09, '#15181b', .018, .1, .06); B(.035, .02, .004, '#ff8a2a', 0, .035, .043); }
    if (kind === 'balls') for (let i = 0; i < 3; i++) { const o = new THREE.Mesh(new THREE.SphereGeometry(.035, 10, 8), mat(['#e04a3a', '#3f8fd8', '#ffd35a'][i])); o.userData.keep = 1; g.add(o); }
    if (kind !== 'balls') fuse(g); geo[kind] = g; } const c = geo[kind].clone(true); c.userData.kind = kind; return c; }
const LEFT = { radio: 1 };

// ---------------- mix a performance into the rig after the normal walk ----------------
const mix = (o, k, v, w) => { o[k] += (v - o[k]) * w; };
export function applyAct(r, p, w, armL = 1) { const b = r.bones, H = r.H / r.k, arm = (sh, el, hd, a, s) => { if (!a) return; mix(sh.rotation, 'x', a[0], w); mix(sh.rotation, 'y', a[1] * s, w); mix(sh.rotation, 'z', a[2] * s, w); mix(el.rotation, 'x', a[3], w); mix(hd.rotation, 'x', a[4], w); };
  arm(b.lsh, b.lel, b.lhd, p.L, -1); arm(b.rsh, b.rel, b.rhd, p.R, 1); if (p.s) { mix(b.spine.rotation, 'x', p.s[0], w); mix(b.spine.rotation, 'y', p.s[1], w); mix(b.spine.rotation, 'z', p.s[2], w); } if (p.h) { mix(b.head.rotation, 'x', p.h[0], w); mix(b.head.rotation, 'y', p.h[1], w); mix(b.head.rotation, 'z', p.h[2], w); }
  let y = (p.y || 0) * H; if (p.sit) y -= r.torso / r.k * .94 * sm(p.sit); if (p.arm) y -= (r.l1 + r.l2) * (1 - cos(p.arm)); if (p.s && !p.sit && !p.flip) y += b.lsh.position.y * (1 - cos(p.s[0])); if (p.spin) y += b.lsh.position.y * .85 * (1 - cos(p.spin)); if (p.flip) y += p.flip * 2 * b.lsh.position.y * .98; mix(b.root.position, 'y', y, w);
  b.root.rotation.y = (p.turn || 0) * w; b.root.rotation.x = 0; if (p.spin) { b.spine.rotation.x += p.spin; } void armL; }
export function stopAct(n) { const a = n.act; if (!a) return; a.prop?.parent?.remove(a.prop); n.act = null; if (n.rig) { n.rig.bones.root.rotation.y = 0; } }
export function startAct(n, id) { const A = ACTS[id]; if (!A || !n.rig) return; stopAct(n); n.act = { id, f: A[1], dur: A[0] * (.85 + Math.random() * .4), t: 0, w: 0, prop: null }; if (A[2]) { const p = n.act.prop = prop(A[2]), b = n.rig.bones[LEFT[A[2]] ? 'lhd' : 'rhd'], hb = LEFT[A[2]] ? n.rig.arms.R : n.rig.arms.L; p.scale.setScalar(1.25 / n.rig.k); p.position.copy(hb.fist).multiplyScalar(.9); if (!['balls', 'box', 'paper'].includes(A[2])) p.position.x += (LEFT[A[2]] ? 1 : -1) * .055 / n.rig.k; b.add(p); if (A[2] === 'balls') { n.act.balls = 1; } } }
// one step; moving = metres per second
const FR = new THREE.Vector3();
export function stepAct(n, dt, t, moving, set, busy) {
  const a = n.act; if (busy) { if (a) { a.w -= dt * 5; if (a.w <= 0) stopAct(n); else applyAct(n.rig, a.f(a.t, a.t / a.dur), a.w); } return; }
  if (!a) { n.actT = (n.actT ?? Math.random() * 3) - dt; if (n.actT <= 0 && set && SETS[set].length) { const L = SETS[set]; let id = L[Math.floor(Math.random() * L.length)]; if (id === n.lastAct) id = L[Math.floor(Math.random() * L.length)]; n.lastAct = id; startAct(n, id); n.actT = set === 'talk' ? .2 + Math.random() * .6 : set === 'walk' ? 7 + Math.random() * 14 : .4 + Math.random() * 2.2; } return; }
  a.t += dt; const end = a.t > a.dur || moving > .5 && !a.walk && set !== 'walk'; a.w = clamp(a.w + (end ? -dt * 3.6 : dt * 4), 0, 1); if (end && a.w <= 0) { stopAct(n); return; } const e = a.w * a.w * (3 - 2 * a.w); let p = a.f(a.t, Math.min(1, a.t / a.dur)); if (set === 'walk' && moving > .3) p = { R: p.R, h: p.h }; applyAct(n.rig, p, e);
  if (a.balls) a.prop.children.forEach((o, i) => { const u = ((a.t * 1.1 + i / 3) % 1), x = u < .5 ? u * 2 : 2 - u * 2; o.position.set((x - .5) * .5 - .2, .15 + sin(u * 2 % 1 * PI) * .45, .12); });
  if (a.id === 'smoke' && a.t % 3 > 1.6 && a.t % 3 < 1.6 + dt * 1.5) { n.rig.bones.head.getWorldPosition(FR); FR.y += .05; G.puff?.(FR.x + sin(n.ry) * .25, FR.y, FR.z + cos(n.ry) * .25, n.ry); }
}
export const GAIT = { // small changes on top of the normal knuckle walk: [arm swing left, right], then a finishing touch
  gallop: { arms: (S, c, a) => [-S * a, -S * a * .92], fin: (b, s, H) => { b.root.position.y += H * .05 * Math.max(0, sin(s.ph)); b.spine.rotation.x += sin(s.ph) * .12; b.spine.rotation.y *= .2; } },
  swagger: { fin: (b, s) => { b.spine.rotation.z += sin(s.ph) * .16; b.spine.rotation.y += sin(s.ph) * .2; b.head.rotation.z -= sin(s.ph) * .1; } },
  limp: { arms: (S, c, a) => [-S * a * .45, S * a], fin: (b, s, H) => { b.spine.rotation.z += .1 * Math.max(0, sin(s.ph)); b.root.position.y -= H * .035 * Math.max(0, sin(s.ph)); } },
  proud: { fin: b => { b.spine.rotation.x -= .14; b.head.rotation.x -= .06; } },
  sneak: { fin: (b, s, H) => { b.root.position.y -= H * .06; b.lsh.rotation.x += .32; b.rsh.rotation.x += .32; b.lel.rotation.x -= .62; b.rel.rotation.x -= .62; b.head.rotation.y += sin(s.t * 1.5) * .5; } },
  drunk: { fin: (b, s) => { b.spine.rotation.z += sin(s.t * 1.4) * .2; b.spine.rotation.x += sin(s.t * 1.9) * .1; b.head.rotation.z += sin(s.t * 1.1) * .25; } },
  groove: { fin: (b, s, H) => { b.head.rotation.x += Math.pow(abs(sin(s.t * 4.5)), 3) * .3; b.root.position.y -= H * .02 * abs(sin(s.t * 4.5)); b.spine.rotation.y += sin(s.t * 4.5) * .12; } },
  heavy: { fin: (b, s, H) => { b.root.position.y += H * .03 * (abs(sin(s.ph)) - 1); b.spine.rotation.z += sin(s.ph) * .1; b.head.rotation.x += .08; } },
  hop: { arms: (S, c, a) => [-S * a, -S * a], fin: (b, s, H) => { b.root.position.y += H * .1 * Math.max(0, sin(s.ph * 1)); } },
};
