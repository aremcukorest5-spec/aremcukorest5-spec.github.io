// Ten seconds of a very good joint: the world slows down and turns into a rainbow.
// Every built-in material reads one shared vector, so the whole city changes colour at once for free.
import * as THREE from 'three';
const HI = new Float32Array(3); // strength, time, 0
for (const k of ['lambert', 'basic', 'phong', 'standard', 'physical', 'toon', 'points', 'sprite']) if (THREE.ShaderLib[k]) THREE.ShaderLib[k].uniforms.uHigh = { value: HI };
const C = THREE.ShaderChunk, RAIN = `vec3 hiRain(vec3 c, float d) { float l = dot(c, vec3(.3, .59, .11)); vec3 r = .5 + .5 * cos(6.2832 * (uHigh.y * .42 + l * 1.15 - d * .055 + vec3(0., .33, .67))); return mix(c, r * (.28 + 1.15 * l) + c * .22, .9 * uHigh.x); }\n`;
C.fog_pars_fragment += '\nuniform vec3 uHigh;\n' + RAIN; C.fog_fragment += '\nif (uHigh.x > .001) gl_FragColor.rgb = hiRain(gl_FragColor.rgb, 1. / gl_FragCoord.w);';
export const skyHigh = { value: HI }, SKY_PARS = 'uniform vec3 uHigh;' + RAIN;
let left = 0, amt = 0, T = 0, beat = 0;
export function startHigh(G, s = 10) { const on = left > 0; left = s; if (!on) { G.sound?.('whoa'); beat = .4; } }
export function updateHigh(G, dt) { left = Math.max(0, left - dt); T += dt; const want = left > 1.4 ? 1 : left / 1.4; amt += (want - amt) * Math.min(1, dt * 2.6); if (left <= 0 && amt < .01) amt = 0; HI[0] = amt; HI[1] = T; G.highAmt = amt; if (amt > .3) { beat -= dt; if (beat <= 0) { beat = 1.15; G.sound?.('beat'); G.buzz?.('L', .25, 60); G.buzz?.('R', .25, 60); } } G.slow = 1 - .68 * amt; return G.slow; }
export const highLeft = () => left;
