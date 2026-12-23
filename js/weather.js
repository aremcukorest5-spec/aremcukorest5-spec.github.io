// Rain, wet streets and lightning. The drops are one draw call and move in the vertex shader.
import { G, THREE, hourOf } from './core.js';
let rain = null, want = 0, amt = 0, snd = 0, fl = 0, thunderT = -1, wetT = 0, plan = 260, forced = false; const uT = { value: 0 }, uA = { value: 0 }, N = 900;
export const uWet = { value: 0 }; G.uWet = uWet;
export function initWeather(scene) {
  const p = new Float32Array(N * 6), k = new Float32Array(N * 2); for (let i = 0; i < N; i++) { const a = Math.random() * 6.283, r = .8 + Math.sqrt(Math.random()) * 13, x = Math.cos(a) * r, z = Math.sin(a) * r, y = Math.random() * 11; p.set([x, y, z, x, y, z], i * 6); k[i * 2] = 0; k[i * 2 + 1] = 1; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('k', new THREE.BufferAttribute(k, 1));
  rain = new THREE.LineSegments(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT, uA, c: { value: new THREE.Color('#bcd3e6') } }, vertexShader: 'attribute float k; uniform float uT, uA; varying float vA; void main(){ vec3 q = position; q.y = mod(q.y - uT * 13., 11.) - 1.6 + k * .42; q.x += k * .03; vec4 w = modelMatrix * vec4(q, 1.); vA = (1. - k * .8) * uA * smoothstep(-1.6, -.4, q.y); gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: 'uniform vec3 c; varying float vA; void main(){ gl_FragColor = vec4(c, vA * .5); }' })); rain.frustumCulled = false; rain.visible = false; rain.renderOrder = 6; rain.userData.dyn = true; scene.add(rain); }
export function setRain(v) { want = v; forced = v > 0; if (!v) plan = 160 + Math.random() * 240; }
export function flash() { fl = 1; thunderT = .35 + Math.random() * .5; }
G.rainNow = v => { want = v; plan = 9e9; };
export function updateWeather(dt, inside) {
  if (!forced) { plan -= dt; if (plan <= 0) { if (want > 0) { want = 0; plan = 260 + Math.random() * 380; } else { want = Math.random() < .55 ? .5 + Math.random() * .5 : 0; plan = 70 + Math.random() * 90; } } }
  amt += (want - amt) * Math.min(1, dt * .5); if (amt < .004 && !want) amt = 0; wetT += (Math.min(1, amt * 1.4) - wetT) * dt * (amt > wetT ? .25 : .03); uWet.value = wetT; G.rain = amt; uT.value = (uT.value + dt * (G.slow || 1)) % 1100;
  rain.visible = amt > .02 && !(inside && !G.player.ride); uA.value = amt; if (rain.visible) { G.camera.getWorldPosition(rain.position); }
  if (amt > .05) { snd -= dt; if (snd <= 0) { snd = .42; G.sound?.('rain'); } if (!forced && amt > .6 && Math.random() < dt * .02) flash(); }
  if (fl > 0) { fl -= dt * 2.2; } if (thunderT > 0) { thunderT -= dt; if (thunderT <= 0) { G.sound?.('thunder'); G.buzz?.('L', .4, 300); G.buzz?.('R', .4, 300); } } G.bolt = fl > 0 ? (fl > .75 || fl > .35 && fl < .55 ? 1 : .25) : 0; void hourOf; }
