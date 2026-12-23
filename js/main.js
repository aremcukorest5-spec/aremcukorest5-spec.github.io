// Boot, game loop, time, host world simulation, input, save
import { G, THREE, $, removeCollider, ceilAt, loadModels, toast, groundAt, hourOf, clamp, money, STRAINS, tr, setLang } from './core.js';
import { buildWorld, updateSky, DROPS, PROPS, refreshOwned, repaintSigns } from './world.js';
import { INV, initItems, syncAll, animateWorld, stepFalling, addItem, setObj, count, removeN, cash, pay, ensureMyJoint } from './items.js';
import { initNPCs, simNPCs, updateNPCVisuals, drawOverlays, initBlood, stepBlood, onFx, showSay, isCurfew, NPCS } from './npc.js';
import { initPlayer, updatePlayer, findTarget, teleportHome, playerHidden, leaveBed, placeRig, recalibrate } from './player.js';
import { initVRUI, updateVRUI } from './vrui.js';
import { updateGore } from './gore.js';
import { batchStatic, cullDetails } from './batch.js';
import { tickJobs } from './jobs.js';
import { initGarden, updateGarden } from './garden.js';
import { initTables, updateTables } from './table.js';
import { initHome, updateHome } from './home.js';
import { updateShops } from './shops.js';
import { initRide, updateRide, rideStep } from './ride.js';
import { updateShowroom } from './dealer.js';
import { updateWork } from './work.js';
import { updateGuns } from './guns.js';
import { initMore, updateMore, moreTargets } from './more.js';
import { initStreet, updateStreet } from './street.js';
import { autoSolid } from './fit.js';
import { BAYS, toWorld } from './bays.js';
import { STEPS } from './doorsteps.js';
import { initDog, updateDog } from './dog.js';
import { saves, current, oldSave, newSlot, openSlot, dropSlot, writeSlot, guestRead, guestWrite } from './saves.js';
import { initTV, updateTV } from './tv.js';
import { updateTablet, initMedia } from './tablet.js';
import { updatePizza, initPizza } from './pizza.js';
import { updateScenes, play, stopScene } from './scenes.js';
import { initTraffic, updateTraffic } from './traffic.js';
import { supportAt } from './player.js';
import { updateHigh } from './high.js';
import { initStory, tickStory, updateStory, on, S, step, CHAPTER, idx } from './story.js';
import { ROLLS } from './world.js';
import { startIntro, updateIntro } from './intro.js';
import { initWeather, updateWeather } from './weather.js';
import { buildGroundMap, initGfx, drawShadows } from './gfx.js';
import { lamps, propAt } from './world.js';
import { closePanel } from './ui.js';
import { connect, disconnect, netTick, newCode, MAX } from './net.js';
import { findPublic, crowd } from './wire.js';
import { pubSave, pubLoad, rebase } from './priv.js';
import { updateHomes, resetHome } from './homes.js';
import { mouth } from './face.js';
import { openMenu, leaveMenu, initMenu, waitingRoom } from './vrmenu.js';
import { initAdmin, updateAdmin } from './admin.js';
import { canTalk, startMic, micOn, myLevel } from './voice.js';

G.groundAt = groundAt; G.stats = { sold: 0 };
const renderer = G.renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75)); renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = false; // too heavy for a Quest headset rendering two eyes
renderer.xr.enabled = true; renderer.xr.setFramebufferScaleFactor(.95); renderer.xr.setReferenceSpaceType('local-floor'); renderer.xr.setFoveation?.(1);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
// the controllers may wake up before the city is built (the app starts in VR at once): remember who is who
G.pads = [0, 1].map(i => { const q = { data: null }, g = renderer.xr.getControllerGrip(i); renderer.xr.getController(i); g.addEventListener('connected', e => { q.data = e.data; }); g.addEventListener('disconnected', () => { q.data = null; }); return q; });
const scene = G.scene = new THREE.Scene();
const camera = G.camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, .03, 340);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

// ---------------- sound (tiny synth) ----------------
G.itemFloor = (x, z, y) => supportAt(x, z, y); // things come to rest on whatever is below them: floor, table, shelf, car
G.note = (f, v = .02, l = .2) => { try { actx ||= new AudioContext(); const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime; o.type = 'triangle'; o.frequency.value = f; o.connect(g); g.connect(OUT()); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0005, t + l); o.start(t); o.stop(t + l + .02); } catch (e) { } };
const NOISE = { wings: [.7, 'bandpass', 700, 1500, .3, 1.2], fount: [.42, 'bandpass', 1300, 1000, .035, .5], spray: [.12, 'highpass', 4200, 2600, .22, .7], tick: [.03, 'bandpass', 2600, 1800, .3, 3], creak: [.5, 'bandpass', 420, 760, .14, 9], whoosh: [.9, 'bandpass', 900, 220, .4, .8], rain: [.6, 'lowpass', 1500, 1300, .05, .3], thunder: [2.6, 'lowpass', 320, 50, .9, .5], dirt: [.14, 'bandpass', 700, 380, .22, .8], water: [.2, 'bandpass', 1500, 900, .1, 1.4], snip: [.07, 'highpass', 3200, 5200, .3, 1], zip: [.16, 'bandpass', 1200, 3600, .22, 2.5], road: [1.2, 'lowpass', 190, 170, .16, .4] };
let actx, outG = null; const OUT = () => { if (!outG) { outG = actx.createGain(); outG.connect(actx.destination); } return outG; }; G.audioCtx = () => { try { return actx ||= new AudioContext(); } catch (e) { return null; } }; G.audioOut = () => OUT(); G.audioTap = () => { try { actx ||= new AudioContext(); const d = actx.createMediaStreamDestination(); OUT().connect(d); return { stream: d.stream, stop: () => { try { outG.disconnect(d); } catch (e) { } } }; } catch (e) { return null; } };
G.sound = k => { try { actx ||= new AudioContext(); const o = actx.createOscillator(), g = actx.createGain(); o.connect(g); g.connect(OUT()); const t = actx.currentTime;
  if (k === 'horn') { const o2 = actx.createOscillator(); o2.connect(g); o.type = o2.type = 'sawtooth'; o.frequency.value = 349; o2.frequency.value = 440; g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.12, t + .03); g.gain.setValueAtTime(.12, t + .32); g.gain.exponentialRampToValueAtTime(.001, t + .42); o.start(t); o2.start(t); o.stop(t + .44); o2.stop(t + .44); return; }
  if (k === 'shutter') { o.type = 'square'; o.frequency.setValueAtTime(1900, t); o.frequency.setValueAtTime(900, t + .05); g.gain.setValueAtTime(.05, t); g.gain.exponentialRampToValueAtTime(.001, t + .12); o.start(t); o.stop(t + .13); return; }
  if (k === 'crack') { const n = Math.floor(actx.sampleRate * .05), bf = actx.createBuffer(1, n, actx.sampleRate), a = bf.getChannelData(0); for (let i = 0; i < n; i++) a[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 5); const s = actx.createBufferSource(), f = actx.createBiquadFilter(); s.buffer = bf; f.type = 'bandpass'; f.Q.value = 2.2; f.frequency.value = 1300 + Math.random() * 900; s.connect(f); f.connect(g); g.gain.setValueAtTime(1, t); s.start(t); }
  else if (k === 'squelch' || k === 'rip') { const L = k === 'rip' ? .5 : .28, n = Math.floor(actx.sampleRate * L), bf = actx.createBuffer(1, n, actx.sampleRate), a = bf.getChannelData(0); for (let i = 0; i < n; i++) { const u = i / n; a[i] = (Math.random() * 2 - 1) * Math.pow(1 - u, 1.6) * (.45 + .55 * Math.abs(Math.sin(u * (k === 'rip' ? 46 : 21)))); } const s = actx.createBufferSource(), f = actx.createBiquadFilter(); s.buffer = bf; f.type = 'bandpass'; f.Q.value = 1.1; f.frequency.setValueAtTime(k === 'rip' ? 1500 : 900, t); f.frequency.exponentialRampToValueAtTime(220, t + L); s.connect(f); f.connect(g); g.gain.setValueAtTime(.7, t); s.start(t); }
  else if (NOISE[k]) { const [L, type, f0, f1, gain, q] = NOISE[k], n = Math.floor(actx.sampleRate * L), bf = actx.createBuffer(1, n, actx.sampleRate), a = bf.getChannelData(0); for (let i = 0; i < n; i++) a[i] = (Math.random() * 2 - 1) * Math.sin(Math.min(1, i / n * 6) * Math.PI / 2) * (1 - i / n); const s = actx.createBufferSource(), f = actx.createBiquadFilter(); s.buffer = bf; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + L); s.connect(f); f.connect(g); g.gain.setValueAtTime(gain, t); s.start(t); }
  else if (k === 'buzz') { o.type = 'sawtooth'; o.frequency.value = 92; g.gain.setValueAtTime(.0001, t); for (let i = 0; i < 2; i++) { g.gain.exponentialRampToValueAtTime(.11, t + i * .42 + .03); g.gain.setValueAtTime(.11, t + i * .42 + .3); g.gain.exponentialRampToValueAtTime(.0001, t + i * .42 + .36); } o.start(t); o.stop(t + .85); }
  else if (k === 'whoa') { o.type = 'sawtooth'; o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(48, t + 1.5); const f = actx.createBiquadFilter(); o.disconnect(); o.connect(f); f.connect(g); f.type = 'lowpass'; f.frequency.setValueAtTime(2400, t); f.frequency.exponentialRampToValueAtTime(120, t + 1.5); g.gain.setValueAtTime(.16, t); g.gain.exponentialRampToValueAtTime(.001, t + 1.7); o.start(t); o.stop(t + 1.75); }
  else if (k === 'mum' || k === 'me') { const b = k === 'mum' ? 330 : 128; o.type = 'triangle'; o.frequency.setValueAtTime(b * (.85 + Math.random() * .45), t); o.frequency.linearRampToValueAtTime(b * (.85 + Math.random() * .45), t + .07); g.gain.setValueAtTime(.09, t); g.gain.exponentialRampToValueAtTime(.001, t + .09); o.start(t); o.stop(t + .1); }
  else if (k === 'ding') { const o2 = actx.createOscillator(); o2.connect(g); o.type = o2.type = 'sine'; o.frequency.setValueAtTime(1318, t); o.frequency.setValueAtTime(1046, t + .16); o2.frequency.value = 2637; g.gain.setValueAtTime(.05, t); g.gain.exponentialRampToValueAtTime(.02, t + .15); g.gain.setValueAtTime(.05, t + .16); g.gain.exponentialRampToValueAtTime(.001, t + .7); o.start(t); o2.start(t); o.stop(t + .72); o2.stop(t + .14); }
  else if (k === 'boom') { const n = Math.floor(actx.sampleRate * 1.1), bf = actx.createBuffer(1, n, actx.sampleRate), a = bf.getChannelData(0); for (let i = 0; i < n; i++) a[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 4); const s = actx.createBufferSource(), f = actx.createBiquadFilter(); s.buffer = bf; f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(90, t + 1); s.connect(f); f.connect(g); g.gain.setValueAtTime(.3, t); s.start(t); }
  else if (k === 'meow') { o.type = 'sawtooth'; const f = actx.createBiquadFilter(); o.disconnect(); o.connect(f); f.connect(g); f.type = 'bandpass'; f.Q.value = 3; f.frequency.setValueAtTime(900, t); f.frequency.linearRampToValueAtTime(1700, t + .16); f.frequency.linearRampToValueAtTime(700, t + .5); o.frequency.setValueAtTime(420, t); o.frequency.linearRampToValueAtTime(640, t + .15); o.frequency.linearRampToValueAtTime(380, t + .5); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.16, t + .08); g.gain.exponentialRampToValueAtTime(.001, t + .52); o.start(t); o.stop(t + .55); return; }
  else if (k === 'quack') { o.type = 'sawtooth'; const f = actx.createBiquadFilter(); o.disconnect(); o.connect(f); f.connect(g); f.type = 'bandpass'; f.Q.value = 2.5; f.frequency.value = 1150; g.gain.setValueAtTime(.0001, t); for (const q of [0, .2]) { o.frequency.setValueAtTime(290, t + q); o.frequency.exponentialRampToValueAtTime(190, t + q + .14); g.gain.linearRampToValueAtTime(.11, t + q + .02); g.gain.exponentialRampToValueAtTime(.001, t + q + .15); } o.start(t); o.stop(t + .4); return; }
  else if (k === 'bark') { const f = actx.createBiquadFilter(), b = 1 + Math.random() * .12; o.disconnect(); o.connect(f); f.connect(g); f.type = 'bandpass'; f.Q.value = 1.4; f.frequency.setValueAtTime(1100, t); f.frequency.exponentialRampToValueAtTime(520, t + .13); o.type = 'sawtooth'; o.frequency.setValueAtTime(330 * b, t); o.frequency.linearRampToValueAtTime(560 * b, t + .03); o.frequency.exponentialRampToValueAtTime(210 * b, t + .15); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.34, t + .015); g.gain.exponentialRampToValueAtTime(.001, t + .17); o.start(t); o.stop(t + .18); }
  else if (k === 'clap') { const n = Math.floor(actx.sampleRate * .09), bf = actx.createBuffer(1, n, actx.sampleRate), a = bf.getChannelData(0); for (let i = 0; i < n; i++) a[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 6); const s = actx.createBufferSource(), f = actx.createBiquadFilter(); s.buffer = bf; f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = .8; s.connect(f); f.connect(g); g.gain.value = .8; s.start(t); }
  else if (k === 'beep') { o.type = 'sine'; o.frequency.value = 940; g.gain.setValueAtTime(.045, t); g.gain.setValueAtTime(.045, t + .07); g.gain.exponentialRampToValueAtTime(.001, t + .1); o.start(t); o.stop(t + .11); }
  else if (k === 'beat') { o.type = 'sine'; o.frequency.setValueAtTime(74, t); o.frequency.exponentialRampToValueAtTime(38, t + .13); g.gain.setValueAtTime(.4, t); g.gain.exponentialRampToValueAtTime(.001, t + .16); o.start(t); o.stop(t + .17); }
  else if (k === 'punch') { o.type = 'square'; o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(40, t + .12); g.gain.setValueAtTime(.25, t); g.gain.exponentialRampToValueAtTime(.001, t + .15); o.start(t); o.stop(t + .16); }
  else if (k === 'cash') { o.type = 'triangle'; o.frequency.setValueAtTime(880, t); o.frequency.setValueAtTime(1320, t + .07); g.gain.setValueAtTime(.15, t); g.gain.exponentialRampToValueAtTime(.001, t + .25); o.start(t); o.stop(t + .26); }
  else { o.type = 'sine'; o.frequency.value = 520; g.gain.setValueAtTime(.12, t); g.gain.exponentialRampToValueAtTime(.001, t + .1); o.start(t); o.stop(t + .11); } } catch (e) { } };

// ---------------- save / load (this browser only) ----------------
const SAVE = 'banana-district'; let W0 = '{}';
function save() { if (!G.started || G.inMenu) return; if (G.pub) { pubSave(); return; } const d = { inv: { pocket: INV.pocket, bag: INV.bag, hand: INV.hand }, pos: G.player.pos.toArray(), name: G.name, armor: G.player.armor || 0 }; if (G.guestOf) { guestWrite(G.guestOf, { ...d, hm: G.homeI }); G.savedAt = performance.now(); return; } writeSlot({ ...d, world: G.world }, { day: G.world.day, ch: step().ch, name: CHAPTER[step().ch], money: Math.round((G.world.bank?.n || 0) + cash()) }); }
G.saveNow = save; addEventListener('pagehide', save); document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
function takeInv(v) { INV.pocket.splice(0, 5, ...v.pocket); INV.bag.splice(0, 15, ...v.bag); INV.hand.splice(0, 2, ...(v.hand || [null, null])); }
// put a saved game (or a brand new one) into the city
function applyGame(d) { G.endIntro?.(); stopScene(); G.leaveMoped?.(); G.ui.closePanelX?.(); for (const k of Object.keys(G.world)) delete G.world[k]; Object.assign(G.world, JSON.parse(W0)); INV.bag.fill(null); INV.pocket.fill(null); INV.hand.fill(null); G.guestOf = null;
  if (d) { takeInv(d.inv); if (d.world) Object.assign(G.world, d.world); const q = G.world.story; if (q && q.v !== 2) { if (q.i >= 6) q.i++; q.v = 2; } } else starterKit(); ensureMyJoint(); syncAll(); refreshOwned(); const m = PROPS.motel, P = d?.pos || [m.x + 1, .12, m.z + 1]; G.player.hp = 100; G.player.armor = d?.armor || 0; G.player.inBed = false; G.waypoint = null; placeRig(...P); G.beltDirty = 1; G.welcomed = !!d; G.onInv?.(); }
// you start with nothing but your smokes: infinite lighter, infinite cigarette, infinite joint and 3 cigarettes.
// a little starter stash waits in the locker of your motel room.
function starterKit() {
  INV.pocket.splice(0, 5, null, { t: 'cig', n: 3 }, null, null, null); INV.bag.splice(0, 15, ...Array(15).fill(null)); INV.hand.splice(0, 2, null, null);
  G.world.lockers.start = { x: -37.4, y: .12, z: 21.45, ry: Math.PI, slots: [{ t: 'pot', n: 1 }, { t: 'seed', s: 'og', n: 3 }, { t: 'money', n: 300 }, { t: 'jarE', n: 2 }, { t: 'energy', n: 1 }, { t: 'papers', n: 5 }, null, null, null, null, null, null] };
  const X = -36.56, Z = 17.9, Y = .631, put = (id, x, z, ry, it) => { G.world.items[id] = { x: X + x, y: Y, z: Z + z, ry, still: 1, it: { n: 1, ...it } }; }; // the work table
  put('tSoil', .16, -.62, -1.2, { t: 'soil' }); put('tSoil2', .2, -.34, -1.7, { t: 'soil' }); put('tCan', .1, .06, 2.6, { t: 'can', w: 0 }); put('tSnips', -.2, -.1, 1.2, { t: 'scissors' }); put('tKnife', -.24, .2, 1.45, { t: 'knife' }); put('tBags', -.2, .46, .3, { t: 'bags', n: 10 }); put('tSpray', .22, .42, -2, { t: 'spray' }); put('tFert', .2, .68, -1.5, { t: 'fert' });
  for (const [id, z, g, w] of [['home1', 16.74, .74, 16], ['home2', 19.06, .5, 9]]) G.world.plants[id] = { x: -36.5, y: .12, z, soil: 1, s: 'og', g, w, q: 1, trim: 0, cut: 0, y: 0, pre: 1 }; // two bushes that already grow here
  { const r = ROLLS.find(q => Math.hypot(q.x - X, q.z - Z) < 8); if (r) G.world.items.tableHammer = { x: r.x - .52, y: r.y + .02, z: r.z + .06, ry: .5, still: 1, it: { t: 'hammer', n: 1 } }; }
}
G.settings = (() => { try { return JSON.parse(localStorage.getItem('banana-settings')) || {}; } catch (e) { return {}; } })(); delete G.settings.size; delete G.settings.arm;
G.saveSettings = () => { try { localStorage.setItem('banana-settings', JSON.stringify(G.settings)); } catch (e) { } };

// ---------------- menu language ----------------
const menuTxt = []; { const w = document.createTreeWalker($('menu'), NodeFilter.SHOW_TEXT); while (w.nextNode()) if (/[а-яё]/i.test(w.currentNode.data)) menuTxt.push([w.currentNode, w.currentNode.data]); }
function menuLang() { for (const [n, s] of menuTxt) if (n.isConnected) n.data = s.replace(/\S[\s\S]*\S|\S/, q => tr(q)); document.documentElement.lang = G.lang; $('bLang').textContent = G.lang === 'en' ? 'Русский' : 'English'; }
$('bLang').onclick = () => setLang(G.lang === 'en' ? 'ru' : 'en'); { const f = G.onLang; G.onLang = () => { f?.(); menuLang(); if (G.floors.length) repaintSigns(); }; } menuLang();

// ---------------- boot ----------------
// the app from the store: there is no page in front of you, so the headset is on from the first second
const APP = typeof window.getDigitalGoodsService !== 'undefined' && !window.claude || /[?&]app=1/.test(location.search); let hall = null;
if (APP) (async () => { if (await enterVR()) { G.app = 1; if (!built) hall = waitingRoom(renderer, camera); else toVR(); } else $('vrMsg').textContent = ''; })(); let built = false;
function toVR() { G.name = ($('nick').value || 'Горилла').slice(0, 16); G.started = true; $('menu').hidden = true; G.welcomed ??= false; openMenu(); }
$('loadTxt').textContent = tr('Загружаю модели…');
loadModels(p => { $('loadBar').style.width = (p * 100).toFixed(0) + '%'; $('loadTxt').textContent = tr(`Загружаю модели… ${(p * 100).toFixed(0)}%`); hall?.(p * .8, $('loadTxt').textContent); }).then(() => {
  $('loadTxt').textContent = tr('Строю город…'); hall?.(.9, tr('Строю город…'));
  setTimeout(() => {
    buildWorld(scene); { const t0 = performance.now(), n = autoSolid(scene, [...Object.values(PROPS).filter(q => q.out).map(q => [q.out.x, q.out.z, .75]), ...DROPS.map(d => [d.x, d.z, .6]), ...BAYS.flatMap(b => [1.6, .9, .2, -.5, -1.2, -1.9].map(z => { const q = toWorld(b, b.dx, 0, z, new THREE.Vector3()); return [q.x, q.z, .4]; })), ...STEPS.map(q => [q.x, q.z, .55])]); console.log('batched solid', n, Math.round(performance.now() - t0) + 'ms'); } buildGroundMap(G.colliders, [...Object.values(PROPS), ...G.shopRects.map(rect => ({ rect }))], lamps); initGfx(scene, lamps); initWeather(scene); try { const r = batchStatic(scene); console.log('batched', r); } catch (e) { console.warn('batch failed', e); } initItems(scene); initBlood(); initNPCs(scene); initTraffic(scene); initTV(); initPizza(G.pizzaKit); initRide(scene); initDog(scene); initStreet(scene); initStory(scene); initGarden(scene); initTables(scene); initHome(scene); initPlayer(camera, scene, renderer); initVRUI(scene, camera); initMore(); G.moreTargets = moreTargets;
    W0 = JSON.stringify(G.world); oldSave(); { const L = saves(); applyGame(L.length ? openSlot(L[0].id) : null); } menuGames(); initMedia();
    $('loadBox').hidden = true; $('startBox').hidden = false;
    try { const n = localStorage.getItem(SAVE + '-name'); if (n) $('nick').value = n; } catch (e) { }
    renderer.compile(scene, camera); built = true; renderer.setAnimationLoop(loop); if (G.app && G.inVR) toVR();
  }, APP ? 160 : 30);
}).catch(e => { $('loadTxt').textContent = tr('Не загрузилось: ' + e.message); console.error(e); });

// ---------------- entering VR ----------------
// three ways to open VR, from the richest to the plainest; a half-opened session is always closed, or the next press fails too
async function openVR() {
  let err = null; if (renderer.getContext().isContextLost?.()) { location.reload(); throw new Error('context lost'); }
  for (const o of [{ optionalFeatures: ['local-floor', 'bounded-floor'] }, { optionalFeatures: ['local-floor'] }, { requiredFeatures: ['local-floor'] }, null]) { let s = null; try {
    s = await (o ? navigator.xr.requestSession('immersive-vr', o) : navigator.xr.requestSession('immersive-vr')); let floor = true; try { await s.requestReferenceSpace('local-floor'); } catch (e) { floor = false; }
    renderer.xr.setReferenceSpaceType(floor ? 'local-floor' : 'local'); await renderer.xr.setSession(s); if (!floor) renderer.xr.setReferenceSpace(renderer.xr.getReferenceSpace().getOffsetReferenceSpace(new XRRigidTransform({ x: 0, y: -1.5, z: 0 }))); return s;
  } catch (e) { err = e; console.warn('vr', e.name, e.message); if (s) try { await s.end(); } catch (x) { } if (/SecurityError|NotAllowedError/.test(e.name)) break; } }
  throw err; }
const vrHelp = e => tr(e.name === 'NotAllowedError' ? 'Браузер запретил VR. Нажми значок слева от адреса сайта, разреши там VR и обнови страницу.' : e.name === 'InvalidStateError' ? 'VR занят другой вкладкой. Закрой остальные вкладки и нажми ещё раз. Не помогло — перезагрузи шлем.' : 'Нажми ещё раз. Не помогло — закрой браузер полностью или перезагрузи шлем.');
async function enterVR() {
  if (renderer.xr.isPresenting) return true;
  if (!navigator.xr) { $('vrMsg').textContent = tr('Тут нет WebXR. Открой эту страницу в браузере Meta Quest.'); return false; }
  let ok = false; try { ok = await navigator.xr.isSessionSupported('immersive-vr'); } catch (e) { } G.vrOk = ok;
  if (!ok) { $('vrMsg').textContent = tr('VR недоступен в этом окне. Открой игру прямо в браузере Meta Quest (не внутри другой страницы).'); return false; }
  try {
    const session = await openVR(); G.vrErr = null;
    session.addEventListener('end', () => { $('menu').hidden = false; $('vrMsg').textContent = tr('Ты вышел из VR. Нажми кнопку, чтобы вернуться.'); G.inVR = false; save(); menuGames(); G.mediaMenu?.(); });
    renderer.xr.setFoveation(1); try { if (session.supportedFrameRates?.length) session.updateTargetFrameRate([...session.supportedFrameRates].filter(f => f <= 90).pop() || 72)?.catch?.(() => { }); } catch (e) { }
    renderer.xr.getReferenceSpace()?.addEventListener?.('reset', recalibrate); recalibrate(); G.inVR = true; return true;
  } catch (e) { G.vrBad = null; if (e.name === 'SecurityError' && G.net) { $('vrMsg').textContent = tr('Комната готова. Нажми «Войти в VR»'); return false; } G.vrErr = `${e.name}: ${e.message}`; G.vrBad = vrHelp(e); $('vrMsg').textContent = `${G.vrBad} (${G.vrErr})`; return false; }
}
// the browser wants a fresh press after the search: one button over the whole page, so nobody misses it
function askVR() { const no = (G.roomCode || '').replace('PUB', ''); $('goE').textContent = G.vrBad ? G.vrErr : ''; $('goT').textContent = G.vrBad ? tr('VR не включился') : !G.net ? tr('Публичные сервера') : G.pub ? `${tr('Сервер')} ${no} ${tr('найден!')}` : tr('Комната готова!'); $('goS').textContent = G.vrBad || tr(G.vrOk ? 'Нажми сюда, чтобы войти в VR' : 'Тут нет VR. Открой игру в браузере Meta Quest.'); $('goVR').classList.toggle('no', !G.vrOk); $('goX').textContent = tr('В меню'); $('goBox').hidden = false; }
let retry = null; $('goVR').onclick = () => (retry || start)(); $('goX').onclick = () => { $('goBox').hidden = true; };
async function start() {
  G.name = ($('nick').value || 'Горилла').slice(0, 16); try { localStorage.setItem(SAVE + '-name', G.name); } catch (e) { }
  if (!(await enterVR())) { if (G.net || G.vrBad) askVR(); return; } $('goBox').hidden = true;
  if (G.inMenu) leaveMenu(); begin();
}
function begin() {
  $('menu').hidden = true; G.started = true; setTimeout(() => G.adminHint?.(), 22000); G.beltDirty = 1;
  if (on('call') && !S().f.intro) { G.welcomed = true; startIntro(scene, camera); return; }
  if (!G.welcomed) { G.welcomed = true; setTimeout(() => toast('Ты у мотеля. Хлопай ладонями по земле и отталкивайся — так ходит горилла', 'good'), 1500); setTimeout(() => toast('Дверь: схвати ручку (хват) и потяни. В шкафчике в номере — стартовая заначка'), 6500); setTimeout(() => toast(G.keyHint('Y — телефон: «Сюжет» показывает цель, жёлтый луч в городе ведёт к ней')), 12000); }
}
// ---------------- the menu: go on, start anew, pick a saved game ----------------
const when = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? tr('только что') : m < 60 ? m + ' ' + tr('мин назад') : m < 1440 ? Math.round(m / 60) + ' ' + tr('ч назад') : Math.round(m / 1440) + ' ' + tr('дн назад'); };
const about = s => `${tr('День')} ${s.day}${s.name ? ' · ' + tr(s.name) : ''} · $${Number(s.money || 0).toLocaleString('ru-RU')}`;
function menuGames() { for (const k of ['bNew', 'bLoad', 'bCoop', 'saveList']) $(k).classList.toggle('pubOff', !!G.pub); $('bPub').textContent = tr(G.pub ? 'Выйти с сервера' : 'Публичные сервера'); if (G.pub) { $('bSolo').textContent = tr('Войти в VR'); $('contTxt').textContent = `${tr('Публичный сервер')} ${(G.roomCode || '').replace('PUB', '')} · ${G.peers.size + 1} ${tr('из')} ${MAX}`; return; } const L = saves(), c = L.find(s => s.id === current()) || L[0]; $('bSolo').textContent = tr(c ? 'Продолжить' : 'Новая игра'); $('contTxt').textContent = c ? about(c) + ' · ' + when(c.t) : ''; $('bNew').hidden = !c; $('bLoad').hidden = L.length < 1; const box = $('saveList'); box.textContent = ''; for (const s of L) { const r = document.createElement('div'), b = document.createElement('button'), x = document.createElement('button'), t = document.createElement('small'); r.className = 'saveRow'; b.className = 'saveOne'; b.textContent = about(s); t.textContent = when(s.t); b.append(t); b.onclick = () => { save(); const d = openSlot(s.id); if (d) { applyGame(d); start(); } }; x.className = 'saveDel'; x.textContent = '✕'; x.title = tr('Удалить'); x.onclick = () => { if (x.dataset.sure) { dropSlot(s.id); if (!current()) { const n = saves()[0]; applyGame(n ? openSlot(n.id) : null); G.started = false; } menuGames(); $('saveList').hidden = !saves().length; } else { x.dataset.sure = 1; x.textContent = tr('Удалить?'); setTimeout(() => { x.dataset.sure = ''; x.textContent = '✕'; }, 2500); } }; r.append(b, x); box.append(r); } }
G.menuGames = menuGames; $('bSolo').onclick = start; $('bNew').onclick = () => { save(); newSlot(); applyGame(null); start(); }; $('bLoad').onclick = () => { $('saveList').hidden = !$('saveList').hidden; };
(async () => { let ok = false; try { ok = !!navigator.xr && await navigator.xr.isSessionSupported('immersive-vr'); } catch (e) { } if (!ok) $('vrMsg').textContent = tr('Игра только для VR. Открой эту страницу в браузере Meta Quest.'); })();
$('bCoop').onclick = () => { $('coopBox').hidden = false; $('bCoop').hidden = true; }; $('bMic').hidden = !canTalk(); $('bMic').onclick = async () => { const b = $('bMic'), r = await startMic(); b.textContent = tr(r === 'ok' ? 'Голос включён' : r === 'none' ? 'Микрофон не найден' : r === 'denied' ? 'Нет доступа к микрофону' : 'Голос здесь не работает'); b.disabled = r === 'ok'; };
const joinRoom = async code => { if (!G.net) { const ok = await connect(code, scene, s => $('netStat').textContent = tr(s)); if (!ok) return; try { localStorage.setItem('monkey-room', code); } catch (e) { } $('coopBox').hidden = true; $('bCoop').hidden = false; $('bCoop').textContent = `${tr('Комната')} ${code}`; $('vrMsg').textContent = tr('Друг подключится сам. Нажми «Войти в VR»'); } start(); };
// ---------------- public servers: a random one, up to five people, your things there are kept apart ----------------
G.myLevel = myLevel; let pubBusy = false; const DONE = { intro: 1, brad: 1, key: 1, letter: 1, bribe: 1, dadstory: 1, doc2: 1, mum2: 1, dad: 1 };
function pubGame() { const d = pubLoad(); G.pub = 1; applyGame(null); resetHome(); if (d?.inv) { takeInv(d.inv); for (const k in d.per || {}) G.world[k] = d.per[k]; G.player.armor = d.armor || 0; } G.world.story = { i: idx('free'), on: 1, f: { ...DONE }, v: 2 }; G.world.ordersOn ??= true; G.waypoint = null; for (const it of d?.late || []) addItem(it); ensureMyJoint(); refreshOwned(); G.onInv?.(); G.beltDirty = 1; G.welcomed = true; }
G.goPublic = async (say = () => { }) => { if (pubBusy || G.net) return false; pubBusy = true; const back = current(); if (G.started) save(); try { if (canTalk() && !micOn() && (!G.inVR || G.app || !(await micAsk()))) { say(tr('Разреши микрофон, чтобы тебя было слышно')); await startMic(); }
    const tried = []; let mute = 0; for (let i = 0; i < 14; i++) { say(tr('Ищу сервер…')); const code = await findPublic(tried); if (!code) break; tried.push(code); pubGame(); if (await connect(code, scene, t => say(tr(t)))) { say(''); menuGames(); pubAt = performance.now(); clearTimeout(hereT); hereT = setTimeout(whoIsHere, 5000); return true; } if (!connect.full && !(connect.mute && ++mute < 3)) break; }
    G.pub = 0; resetHome(); const d = back && openSlot(back); applyGame(d || null); say(tr(window.claude?.use ? 'Claude не пустил в общую комнату. Откройте оба сайт aremcukorest5-spec.github.io, там аккаунт не нужен.' : 'Не получилось найти сервер. Проверь интернет и попробуй ещё раз.')); return false; } finally { pubBusy = false; } };
// who is here, and where: the mark on the map walks with the nearest of them
let pubAt = 0, hereT = 0; const toPeer = id => { const p = G.peers.get(id); if (!p?.pos) return false; G.waypoint = { x: p.pos[0], z: p.pos[2], name: G.nick(p.name, p.boss), peer: id }; return true; }; G.toPeer = toPeer;
const nearPeer = () => [...G.peers].filter(([, p]) => p.pos).sort((a, b) => Math.hypot(a[1].pos[0] - G.player.pos.x, a[1].pos[2] - G.player.pos.z) - Math.hypot(b[1].pos[0] - G.player.pos.x, b[1].pos[2] - G.player.pos.z))[0]?.[0];
function whoIsHere() { if (!G.pub || !G.net) return; const no = (G.roomCode || '').replace('PUB', ''), L = [...G.peers.values()].map(p => G.nick(p.name, p.boss)); toast(`${tr('Сервер')} ${no}: ${L.length + 1} ${tr('из')} ${MAX}. ${L.length ? tr('Тут') + ' ' + L.join(', ') : tr('Пока ты один, остальные придут сюда')}`, 'good'); const id = nearPeer(); if (id && !G.waypoint && toPeer(id)) toast('Метка на карте идёт за ближайшим игроком'); }
setInterval(() => { const w = G.waypoint; if (!w?.peer) return; const p = G.peers.get(w.peer); if (!p) { G.waypoint = null; return; } if (p.pos) { w.x = p.pos[0]; w.z = p.pos[2]; } }, 400);
// nobody should sit alone while the others are together on another server
setInterval(async () => { const alone = () => G.pub && G.net && !G.peers.size && !pubBusy && performance.now() - pubAt < 150000; if (!alone() || performance.now() - pubAt < 9000) return; const c = await crowd(G.roomCode); if (!c || !alone()) return; toast(`${tr('На сервере')} ${c.replace('PUB', '')} ${tr('есть люди, перехожу туда')}`, 'good'); save(); disconnect(); resetHome(); G.goPublic(t => { $('pubStat').textContent = t; if (t && G.inVR) toast(t); }); }, 14000);
// somebody was a blink faster and took the last place
G.onRoomFull = async () => { if (!G.net) return; if (G.pub) save(); disconnect(); if (G.pub) { resetHome(); toast('Сервер заполнен, ищу другой', 'bad'); G.goPublic(t => { $('pubStat').textContent = t; if (t && G.inVR) toast(t); }); } else { toast('Комната полная: в ней уже 5 человек', 'bad'); $('netStat').textContent = tr('Комната полная: в ней уже 5 человек'); if (G.guestOf) { if (G.app) { G.toMenu(); return; } save(); setTimeout(() => location.reload(), 2500); } } };
// back to the menu in the headset; whatever you did is written down first
G.toMenu = () => { save(); if (G.net) disconnect(); G.pub = 0; resetHome(); const c = current(), d = c && openSlot(c); applyGame(d || null); openMenu(); };
initMenu({ saves, about, name: () => G.name || 'Горилла', setName: n => { G.name = n.slice(0, 16); $('nick').value = G.name; try { localStorage.setItem(SAVE + '-name', G.name); } catch (e) { } }, code: c => G.bossCode(c), play: id => { const d = openSlot(id); if (d) applyGame(d); leaveMenu(); begin(); }, fresh: () => { newSlot(); applyGame(null); leaveMenu(); begin(); }, pub: async say => { const ok = await G.goPublic(say); if (ok) { leaveMenu(); begin(); } return ok; } });
G.leaveServer = async () => { if (G.app) { G.toMenu(); return; } save(); try { await renderer.xr.getSession()?.end(); } catch (e) { } location.reload(); };
// VR opens first, while the press is still fresh, and the server is looked for inside. Only the very first question about the microphone needs the page.
const micAsk = async () => { if (!canTalk() || micOn()) return false; try { return (await navigator.permissions.query({ name: 'microphone' })).state === 'prompt'; } catch (e) { return true; } };
$('bPub').onclick = async () => { const b = $('bPub'), say = t => { $('pubStat').textContent = t; if (t && G.inVR) toast(t); }; if (G.pub) { if (b.dataset.sure) { G.leaveServer(); return; } b.dataset.sure = 1; b.textContent = tr('Точно выйти с сервера?'); setTimeout(() => { b.dataset.sure = ''; menuGames(); }, 3000); return; }
  b.disabled = true; try { G.name = ($('nick').value || 'Горилла').slice(0, 16); const ask = await micAsk(); let vr = false; if (!ask) { vr = await enterVR(); if (!vr) { retry = () => { $('goBox').hidden = true; $('bPub').onclick(); }; askVR(); return; } $('goBox').hidden = true; $('menu').hidden = true; G.fadeTo = 1; }
    const ok = await G.goPublic(say); retry = start; if (vr) { G.fadeTo = 0; setTimeout(() => { G.fadeTo = null; }, 900); begin(); if (!ok) toast('Не получилось найти сервер. Проверь интернет и попробуй ещё раз.', 'bad'); return; }
    if (ok) { $('pubStat').textContent = tr('Сервер найден. Нажми «Войти в VR»'); start(); } } finally { b.disabled = false; } };
$('bJoin').onclick = () => { const c = $('roomCode').value.trim().toUpperCase(); if (!c) { $('netStat').textContent = tr('Впиши код друга'); return; } joinRoom(c); };
$('bHost').onclick = () => joinRoom(newCode()); try { $('roomCode').value = localStorage.getItem('monkey-room') || ''; } catch (e) { }
G.onPeerJoin = n => { toast((n || tr('Друг')) + ' ' + tr('зашёл в игру'), 'good'); if (G.pub && !G.waypoint) setTimeout(() => { const id = nearPeer(); if (id && !G.waypoint) toPeer(id); }, 1500); };
G.onPeerLeave = n => toast((n || tr('Друг')) + ' ' + tr('вышел из игры'));
G.onHostChange = h => { if (G.pub) { if (h) G.takeNPCs?.(); return; } if (h && G.peers.size === 0 && !G.guestOf) return; if (h) { G.takeNPCs?.(); toast('Друг вышел, мир теперь держится на тебе'); } };
// you walked into a friend's world: your own game is written down first, your things here are kept apart
G.onGuest = code => { if (G.guestOf || G.pub) return; save(); G.guestOf = code; const g = guestRead(code); G.homeWas = g?.hm ?? null; if (g?.inv) { takeInv(g.inv); ensureMyJoint(); G.onInv?.(); G.beltDirty = 1; } S().on = 1; toast(`${tr('Ты в мире друга. Комната')} ${code}`, 'good'); };
G.onFriendWorld = () => { if (G.pub) { rebase(); return; } if (G.guestOf && !G.guestIn) { G.guestIn = 1; toast('Мир друга загружен', 'good'); } };
G.netSay = (n, txt) => { showSay(n.id, txt); G.net?.sendFx({ k: 'say', id: n.id, txt }); };

// ---------------- hurt / arrest / sleep ----------------
G.onHurt = (dmg, x, z) => { const P = G.player; if (P.armor > 0) { const a = Math.min(P.armor, dmg * .65); P.armor -= a; dmg -= a; if (P.armor <= 0) { P.armor = 0; toast('Бронежилет пробит', 'bad'); } } P.hp -= dmg; G.hurtT = .3; G.sound('punch'); G.shove?.(P.pos.x - x, P.pos.z - z, Math.min(3.4, 1 + dmg * .11));
  if (P.hp <= 0) blackout('Тебя вырубили. Очнулся дома, карманы полегче.', .15, false); };
G.onRob = n => { const c = cash(); G.robber = { id: n.id, sum: Math.max(40, Math.min(1200, Math.round(c * .22 / 10) * 10)) }; toast(`${tr('Банда требует')} $${G.robber.sum}. ${tr('Наведи луч и нажми A — отдать. Или беги, или бей')}`, 'bad'); G.buzz?.('R', .8, 120); };
G.onArrest = () => blackout('Тебя повязали. Товар и оружие изъяли, часть денег — «штраф».', .25, true);
function blackout(msg, cashLoss, drugs) {
  G.fadeTo = 1; G.chasedBy = 0;
  setTimeout(() => {
    if (drugs) for (const l of [INV.hand, INV.pocket, INV.bag]) l.forEach((it, i) => { if (it && !it.perm && ['buds', 'baggie', 'jar', 'joint', 'pack', 'gpistol', 'grevolver', 'gsmg', 'gshotgun', 'grifle', 'ammo', 'shells'].includes(it.t)) l[i] = null; }); if (drugs) G.packsTaken?.();
    const lose = Math.floor(cash() * cashLoss); if (lose) pay(lose);
    teleportHome(); G.player.hp = 70; G.world.clock += 120; G.beltDirty = 1; toast(msg, 'bad'); G.fadeTo = 0; setTimeout(() => G.fadeTo = null, 900);
  }, 1300);
}
G.onSleep = (clock, day) => { G.fadeTo = 1; setTimeout(() => { const dt = clock - G.world.clock; G.world.clock = clock; G.world.day = day; G.frozen = false; growPlants(dt); leaveBed(); G.player.hp = 100; G.player.st = 100; const wake = () => { G.fadeTo = 0; setTimeout(() => G.fadeTo = null, 900); toast(`Доброе утро! День ${day}`, 'good'); save(); }; if (G.dreamDue?.()) { G.afterDream = () => { teleportHome(); G.afterDream = null; wake(); }; play('dream'); return; } wake(); }, 1300); };
G.placeRig = placeRig; void stopScene; G.dropCol = removeCollider;
function trySleep() {
  if (!G.player.inBed || G.pub) return; for (const [, p] of G.peers) if (!p.bed) return;
  const wake = (Math.floor(G.world.clock / 1440) + (hourOf(G.world.clock) >= 8 ? 1 : 0)) * 1440 + 480; const d = Math.floor(wake / 1440) + 1;
  G.net?.sendSleep(wake, d); G.onSleep(wake, d);
}

// ---------------- world sim (host / solo) ----------------
function growPlants(minutes) { if (on('grow')) minutes *= 4.5; // the very first plant is a quick one

  for (const [id, p] of Object.entries(G.world.plants)) { if (!p.s || p.g >= 1 || p.bu < 1) continue; let m = minutes; const d = { ...p };
    const st = STRAINS[d.s]; const wet = Math.min(m, d.w / (100 / 200)); d.g = Math.min(1, d.g + wet / st.grow); d.w = Math.max(on('grow') ? 25 : 0, d.w - m * (100 / 200)); G.world.plants[id] = d; }
  syncAll();
}
let simAcc = 0, lastHour = -1;
function hostWorld(dt) {
  // clock: 1 real second = 1 game minute; after 04:00 time stops until everyone sleeps
  const h = hourOf(G.world.clock);
  G.frozen = !G.pub && h >= 4 && h < 8; // strangers don't wait for each other to go to bed
  if (!G.frozen && !G.iceTime) G.world.clock += dt; G.world.day = Math.floor(G.world.clock / 1440) + 1;
  simAcc += dt; if (simAcc >= 1) { const m = simAcc; simAcc = 0; if (!G.frozen) growPlants(m); ownWorld(); }
  simNPCs(dt); tickJobs(dt); if (!G.pub) tickStory(dt);
}
// what was ordered arrives: on a public server everybody looks after his own orders
function ownWorld() {
    // supplier order ready → seeds into the dead drop
    const o = G.world.order; if (o && o.ready && !o.done && G.world.clock >= o.ready) { const d = G.world.drops[o.drop]; for (const it of o.items) { const k = d.slots.findIndex(s => !s); if (k >= 0) d.slots[k] = it; } o.done = true; G.world.order = null; toast('Бред: «Товар в ящике. Забирай.»', 'good'); G.net?.sendWorld(); }
    // phone deliveries
    if (G.world.pending?.length) { const due = G.world.pending.filter(p => p.at <= G.world.clock); if (due.length) { G.world.pending = G.world.pending.filter(p => p.at > G.world.clock); let box = 0; for (const p of due) { const id = 'h' + p.h, L = p.h && G.world.lockers[id], j = L ? L.slots.findIndex(s => !s) : -1; if (j >= 0) { setObj('lockers', id, { ...L, slots: L.slots.map((s, i) => i === j ? p.it : s) }); if (p.h === G.homeI) toast('Доставка в шкафчике у тебя дома', 'good'); continue; } const d = G.world.drops.deliv, k = d.slots.findIndex(s => !s); if (k >= 0) d.slots[k] = p.it; box = 1; } if (box) toast('Доставка в ящике у мотеля', 'good'); G.net?.sendWorld(); } }
}
let ownT = 0;
G.onDeal = d => { toast(`Новое сообщение: ${d.name} хочет ${d.n}× ${STRAINS[d.s].name}`, 'good'); G.sound('cash'); };

// ---------------- loop ----------------
let last = performance.now(), saveT = 12, sleepT = 0, frame = 0;
function loop() {
  const now = performance.now(); let dt = Math.min(.05, (now - last) / 1000); last = now; const t = now / 1000; frame++;
  if (!G.started || !G.inVR) { // menu fly-over before you put the headset on
    const a = t * .05; camera.position.set(Math.cos(a) * 70, 38, Math.sin(a) * 70); camera.lookAt(0, 4, 0); updateSky(14 * 60 + Math.sin(t * .05) * 300, 0, 0);
    if (frame % 2 === 0) { simNPCs(dt * 2); updateNPCVisuals(dt * 2, t); } updateTraffic(dt, t); renderer.render(scene, camera); return;
  }
  // every step is guarded: one bug must never leave the headset black
  const step = (name, f) => { try { f(); } catch (e) { const k = name + ':' + e.message; if (!errSeen.has(k)) { errSeen.add(k); console.error(name, e); toast('Ошибка (' + name + '): ' + e.message, 'bad'); } } };
  if (G.inMenu) { step('player', () => updatePlayer(dt, t)); step('npc', () => updateNPCVisuals(dt, t)); step('street', () => { updateStreet(dt, t); updateTraffic(dt, t); }); step('sky', () => updateSky(G.world.clock, G.player.pos.x, G.player.pos.z)); step('ui', () => updateVRUI(dt, t)); try { renderer.render(scene, camera); } catch (e) { console.error(e); } return; }
  const sl = G.started ? updateHigh(G, dt) : 1, wd = G.peers.size ? dt : dt * sl; // slow motion only when nobody else shares the world
  if (G.isHost) step('world', () => hostWorld(wd)); else if (G.pub) step('own', () => { tickJobs(dt); ownT += dt; if (ownT > 1) { ownT = 0; ownWorld(); } });
  step('intro', () => updateIntro(dt)); step('player', () => { G.hidden = playerHidden(); rideStep(dt); updatePlayer(dt, t); findTarget(); }); step('guns', () => { updateGuns(dt); updateAdmin(dt); }); step('ride', () => { updateRide(dt); updateShowroom(dt); updateWork(dt, t); }); step('dog', () => updateDog(dt, t)); step('street', () => updateStreet(dt, t));
  step('npc', () => updateNPCVisuals(wd, t)); step('more', () => updateMore(dt, t)); step('gore', () => updateGore(wd, t)); step('story', () => updateStory(dt, t)); step('garden', () => { updateGarden(dt); updateTables(dt); }); step('home', () => updateHome(dt)); step('shops', () => { updateShops(dt, t); updateTraffic(dt, t); updateTV(dt); }); step('scenes', () => { updatePizza(dt, t); updateScenes(dt, t); }); step('fx', () => { stepBlood(wd); stepFalling(wd, G.itemFloor); animateWorld(t); cullDetails(G.player.pos.x, G.player.pos.z); });
  step('net', () => { netTick(dt, t); updateHomes(dt); const b = G.myBody?.(); if (b && micOn()) mouth(b, myLevel(), dt); }); step('tablet', () => updateTablet(dt, t));
  step('weather', () => { const P = G.player.pos; updateWeather(dt, ceilAt(P.x, P.z, P.y + 1) < 40); drawShadows(dt); });
  step('sky', () => { const c = G.started ? G.player.pos : camera.position; updateSky(G.skyClock ?? G.world.clock, c.x, c.z); });
  step('ui', () => { updateVRUI(dt, t); drawOverlays(); });
  sleepT -= dt; if (sleepT <= 0) { sleepT = .5; if (G.isHost) step('sleep', trySleep); }
  saveT -= dt; if (saveT <= 0) { saveT = 12; save(); }
  try { renderer.render(G.cine?.sc || scene, camera); } catch (e) { if (!errSeen.has('render')) { errSeen.add('render'); console.error(e); } }
}
const errSeen = new Set(); initAdmin();
addEventListener('beforeunload', save);
