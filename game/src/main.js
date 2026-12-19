// Boot and game loop: builds the world, runs the fixed-step simulation, renders the scene, HUD and screens.
import { createRenderer } from './renderer.js';
import { buildTerrain } from './terrain.js';
import { buildAircraft, aircraftMatrix, emitAircraftFx, aircraftLights } from './aircraft.js';
import { buildRingMeshes, ringMatrix, hazardMatrix, ringInZone } from './rings.js';
import { buildRunwayMesh, emitRunwayLights, glideSlopeError } from './runway.js';
import { MISSIONS, RUNWAYS, BPM } from './missions.js';
import { createBeatClock } from './beatClock.js';
import { createAudioSynth } from './audioSynth.js';
import { createChaseCamera, updateChaseCamera, cameraMatrices } from './chaseCamera.js';
import { createHud } from './hud.js';
import { createInput } from './input.js';
import { createDebris } from './crashFx.js';
import { createParticles } from './particles.js';
import { showScreen, buildTitleScreen, showCrash, showResults, hideScreens } from './screens.js';
import { createSession, stepSession, restoreCheckpoint, resultsOf, nextRingOf } from './flightSession.js';
import { headingDeg, pitchDeg, bankDeg, speedOf, KT } from './flightModel.js';
import { pathPoint, PATH_LENGTH } from './canyonPath.js';
import { setupShot } from './shotScenes.js';
import { PALETTE } from './palette.js';
import { makeRng, normalize, transformPoint, mat4Identity, length, sub, mix3 } from './math.js';

const glCanvas = document.getElementById('gl');
const hudCanvas = document.getElementById('hud');
const renderer = createRenderer(glCanvas);
const hud = createHud(hudCanvas);
const input = createInput(glCanvas);
const beat = createBeatClock(BPM);
const audio = createAudioSynth(beat);
const rng = makeRng(20261219);
const params = new URLSearchParams(location.search);
const shotId = Number(params.get('shot') || 0);

const pads = Object.values(RUNWAYS);
const terrain = buildTerrain(renderer, pads);
const aircraftMesh = buildAircraft(renderer);
const ringMeshes = buildRingMeshes(renderer);
const runwayMeshes = pads.map((rw) => ({ rw, ...buildRunwayMesh(renderer, rw) }));
const particles = createParticles();
const debris = createDebris(renderer);
const cam = createChaseCamera();
const SUN_DIR = normalize([0.18, 0.075, -1]);
const IDENTITY = mat4Identity();

const deps = { beat, audio, particles, debris, terrain, rng };
const game = { mode: 'title', run: null, frozen: false, titleT: 0, best: loadBest(), resultsShown: false };

function loadBest() {
  try {
    return JSON.parse(localStorage.getItem('neonGlideBest') || '{}');
  } catch {
    return {};
  }
}
function saveBest(id, r) {
  const order = { S: 4, A: 3, B: 2, C: 1 };
  const b = game.best[id];
  if (!b || order[r.grade] > order[b.grade] || (r.grade === b.grade && r.score > b.score)) {
    game.best[id] = { grade: r.grade, score: r.score };
    try {
      localStorage.setItem('neonGlideBest', JSON.stringify(game.best));
    } catch { /* storage may be unavailable */ }
  }
}

function startMission(i, silent = false) {
  if (!silent) audio.start();
  audio.setMood(MISSIONS[i].mood);
  particles.clear();
  debris.clear();
  game.run = createSession(i, deps);
  game.mode = 'flying';
  game.resultsShown = false;
  renderer.env.storm = MISSIONS[i].storm;
  cam.pos = null;
  updateChaseCamera(cam, game.run.s, terrain.groundAt, 0.016, null, true);
  hideScreens();
}

function toTitle() {
  game.mode = 'title';
  game.run = null;
  renderer.env.storm = 0;
  particles.clear();
  debris.clear();
  buildTitleScreen(MISSIONS, game.best, startMission);
  showScreen('title');
}

function handleMenuKeys() {
  const run = game.run;
  if (game.mode === 'title') {
    for (let i = 0; i < MISSIONS.length; i++) if (input.take(`Digit${i + 1}`)) startMission(i);
    return;
  }
  if (input.take('KeyP') || input.take('Escape')) {
    if (game.mode === 'flying') { game.mode = 'paused'; showScreen('pause'); }
    else if (game.mode === 'paused') { game.mode = 'flying'; hideScreens(); }
  }
  if (input.take('KeyR') && run) {
    if (game.mode === 'results') { startMission(run.missionIndex); return; }
    particles.clear();
    debris.clear();
    restoreCheckpoint(run);
    game.mode = 'flying';
    hideScreens();
    updateChaseCamera(cam, run.s, terrain.groundAt, 0.016, null, true);
  }
  if (input.take('Enter') && game.mode !== 'flying') toTitle();
}

const STEP = 1 / 120;
let acc = 0;
let last = performance.now();

function simulate(dt) {
  const run = game.run;
  if (!run || game.mode === 'paused' || game.frozen) return;
  const controls = input.controls(dt);
  const actions = { boost: game.mode === 'flying' && input.take('Space') };
  acc += dt;
  let first = true;
  while (acc >= STEP) {
    stepSession(run, controls, first ? actions : { boost: false }, deps, STEP);
    first = false;
    acc -= STEP;
  }
  if (!run.crashed) emitAircraftFx(run.s, particles, dt, rng);
  if (renderer.env.storm > 0) stormFx(run, dt);
  particles.update(dt);
  debris.update(dt);
  if (run.crashed && game.mode === 'flying' && run.crashTimer > 1.2) {
    game.mode = 'crashed';
    showCrash(run.crashed);
  }
  if (run.finished && game.mode === 'flying') {
    game.mode = 'results';
    const r = resultsOf(run);
    saveBest(run.m.id, r);
    showResults(r);
  }
  cam.shake = run.shake + (1 - run.s.hull) * 0.25;
  updateChaseCamera(cam, run.s, terrain.groundAt, dt, rng);
  audio.setEngine(run.s.throttle, speedOf(run.s), !run.crashed);
}

// Storm: lightning flashes on bar lines and rain streaks around the camera.
function stormFx(run, dt) {
  run.flash = Math.max(0, run.flash - dt * 3);
  run.nextLightning -= dt;
  if (run.nextLightning <= 0) {
    run.flash = 1;
    run.nextLightning = 3 + rng() * 5;
    audio.thunder();
  }
  renderer.env.flash = run.flash * 0.35;
  for (let i = 0; i < Math.ceil(dt * 260); i++) {
    const p = [cam.pos[0] + (rng() - 0.5) * 120, cam.pos[1] + 20 + rng() * 30, cam.pos[2] + (rng() - 0.5) * 120];
    particles.spawn(p, [0, -70, 0], [0.6, 0.8, 1], 0.35, 1.1, 0.9, 0, 0);
  }
}

function titleCamera(dt) {
  game.titleT += dt;
  const s = (game.titleT * 45) % (PATH_LENGTH - 600) + 300;
  const p = pathPoint(s), q = pathPoint(s + 260);
  cam.pos = [p.x, 95 + 20 * Math.sin(game.titleT * 0.2), p.z];
  cam.look = [q.x, 60, q.z];
  cam.up = [0, 1, 0];
  cam.fov = 64;
}

function drawWorld(viewProj) {
  const pulse = beat.pulse();
  const run = game.run;
  renderer.drawMesh(terrain.mesh, IDENTITY, { edgeGlow: 1.1, edgeFade: 2600 });
  renderer.drawMesh(terrain.waterMesh, IDENTITY, { edgeGlow: 0.7 + pulse * 0.3, edgeFade: 2200 });
  renderer.drawMesh(terrain.towns.mesh, IDENTITY, { glow: 1.3, edgeGlow: 1, edgeFade: 3000 });
  for (const r of runwayMeshes) renderer.drawMesh(r.mesh, IDENTITY, { glow: 1.4, edgeGlow: 0.6, edgeFade: 1500 });
  const aPos = run ? run.s.pos : null;
  for (const r of runwayMeshes) emitRunwayLights(r.rw, particles, beat.now(), r.rw === run?.runway ? aPos : null);
  if (run) {
    const next = nextRingOf(run);
    const zone = ringInZone(run.rings, run.s.pos);
    for (const g of run.rings) {
      if (g.passed || g.missed) continue;
      const isNext = g === next;
      const dist = length(sub(g.pos, run.s.pos));
      if (dist > 7000) continue;
      const mesh = g.kind === 'gate' ? ringMeshes.gate : isNext && g.kind === 'ring' ? ringMeshes.next : ringMeshes[g.kind];
      renderer.drawMesh(mesh, ringMatrix(g, pulse), { glow: (isNext ? 0.95 : 0.7) + pulse * 0.35, edgeGlow: 0.3 + pulse * 0.4, edgeFade: 4000 });
      if (isNext || g === zone) {
        const col = g.kind === 'fuel' ? PALETTE.amber : PALETTE.magenta;
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2 + beat.now() * 0.8;
          const rr = g.radius * (1.15 + 0.1 * pulse);
          const p = [g.pos[0] + g.right[0] * Math.cos(a) * rr, g.pos[1] + Math.sin(a) * rr, g.pos[2] + g.right[2] * Math.cos(a) * rr];
          particles.addStatic(p, col, 0.5 + pulse * 0.5, 3 + pulse * 2);
        }
      }
    }
    for (const h of run.hazards) renderer.drawMesh(ringMeshes.hazard, hazardMatrix(h), { glow: 1.2 + pulse, edgeGlow: 1.2, edgeFade: 3000 });
    if (!run.crashed) {
      renderer.drawMesh(aircraftMesh, aircraftMatrix(run.s), { glow: 1.1 + run.s.boostGlow * 0.5, edgeGlow: 1.0, edgeFade: 400 });
      aircraftLights(run.s, particles, beat.now());
    }
    renderer.drawMesh(debris.mesh, IDENTITY, { glow: 1.3, edgeGlow: 1.3, edgeFade: 600 });
  }
  particles.draw(renderer);
}

function hudData(viewProj, W, H) {
  const run = game.run;
  if (!run || game.mode === 'title' || game.mode === 'results') return null;
  const s = run.s;
  const next = nextRingOf(run);
  let nextRing = null;
  if (next) {
    const c = transformPoint(viewProj, next.pos);
    const onScreen = c[3] > 0 && Math.abs(c[0]) < 0.95 && Math.abs(c[1]) < 0.9;
    let sx = (c[0] * 0.5 + 0.5) * W, sy = (1 - (c[1] * 0.5 + 0.5)) * H;
    if (c[3] < 0) { sx = W - sx; sy = H - sy; }
    nextRing = { sx, sy, onScreen, dist: length(sub(next.pos, s.pos)) };
  }
  // Flight-path marker: where the aircraft is actually going, 400 m down its velocity vector.
  let flightPath = null;
  const sp = speedOf(s);
  if (sp > 5 && !run.crashed && !run.rollout) {
    const ahead = transformPoint(viewProj, [s.pos[0] + (s.vel[0] / sp) * 400, s.pos[1] + (s.vel[1] / sp) * 400, s.pos[2] + (s.vel[2] / sp) * 400]);
    if (ahead[3] > 0) flightPath = { sx: (ahead[0] * 0.5 + 0.5) * W, sy: (1 - (ahead[1] * 0.5 + 0.5)) * H };
  }
  const gs = glideSlopeError(run.runway, s.pos);
  let hdgErr = Math.abs(headingDeg(s) - run.runway.heading);
  if (hdgErr > 180) hdgErr = 360 - hdgErr;
  const showLanding = (!next || run.rollout) && gs.distance > -1300 && gs.distance < 6000 && Math.abs(gs.lateral) < 2500;
  const m = run.m;
  const total = run.rings.length;
  const label = m.id === 'storm' ? 'GATE' : 'RING';
  let objective = next ? `${label} ${run.ringsPassed + 1 > total ? total : run.rings.indexOf(next) + 1} / ${total}` : `LAND: ${run.runway.name}`;
  if (run.rollout) objective = 'ROLL OUT · BRAKING';
  const objective2 = next
    ? m.id === 'courier' ? `CARGO ${Math.round(s.hull * 100)}% · DELIVER TO FAR POINT` : `PASSED ${run.ringsPassed} · PERFECTS ${run.perfects}`
    : `FOLLOW THE GLIDE SLOPE · HDG ${String(Math.round(run.runway.heading)).padStart(3, '0')}`;
  return {
    heading: headingDeg(s), pitch: pitchDeg(s), bank: bankDeg(s),
    speedKt: speedOf(s) * KT, alt: s.pos[1], agl: s.pos[1] - terrain.groundAt(s.pos[0], s.pos[2]), vs: s.vel[1],
    throttle: s.throttle, fuel: s.fuel / s.fuelMax, hull: s.hull, cargo: m.id === 'courier', gLoad: s.gLoad,
    stall: s.stall, stallWarn: s.stallWarn && !run.rollout && !run.crashed,
    missionName: m.name, objective, objective2, score: run.score, combo: run.combo,
    beatIndex: beat.beatIndex(), phase: beat.phase(), pulse: beat.pulse(), inZone: !!ringInZone(run.rings, s.pos),
    time: game.frozen ? 0 : beat.now(), popups: run.popups, nextRing: run.crashed ? null : nextRing,
    landing: showLanding ? gs : null, landingInfo: { name: run.runway.name, vs: s.vel[1], rwyHdg: run.runway.heading },
    flightPath,
    // 0..1: how hard the speed streaks draw. Boost glow, or simply flying fast.
    rush: run.crashed || run.rollout ? 0 : Math.max(s.boostGlow, Math.min(1, Math.max(0, (speedOf(s) * KT - 185) / 90))),
    shock: run.shock,
  };
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const W = window.innerWidth, H = window.innerHeight;
  renderer.resize(Math.round(W * dpr), Math.round(H * dpr));
  hudCanvas.width = Math.round(W * dpr);
  hudCanvas.height = Math.round(H * dpr);
  game.dpr = dpr;
}

function render() {
  const W = window.innerWidth, H = window.innerHeight;
  const m = cameraMatrices(cam, W / H);
  renderer.env.shake = Math.min(1, cam.shake * 0.5);
  renderer.beginFrame(m.viewProj, m.invViewProj, cam.pos, SUN_DIR);
  drawWorld(m.viewProj);
  renderer.endFrame();
  const ctx = hud.ctx;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, hudCanvas.width, hudCanvas.height);
  ctx.setTransform(game.dpr, 0, 0, game.dpr, 0, 0);
  hud.draw(hudData(m.viewProj, W, H), W, H);
}

function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  handleMenuKeys();
  if (game.mode === 'title') {
    titleCamera(dt);
    particles.update(dt);
  } else {
    simulate(dt);
  }
  render();
  requestAnimationFrame(frame);
}

window.addEventListener('resize', resize);
resize();
if (shotId) {
  setupShot(shotId, { game, deps, cam, renderer, startMission, showResults, simulate, beat });
  render();
  window.__shotReady = true;
} else {
  toTitle();
  requestAnimationFrame((t) => { last = t; frame(t); });
}

export { mix3 };
