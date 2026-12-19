// One sortie: mission rules, ring/gate events, beat boosts, collisions, damage, checkpoints, landing and results.
import { MISSIONS, RUNWAYS, gradeRun } from './missions.js';
import { pathPoint } from './canyonPath.js';
import { createAircraftState, stepFlight, stepGroundRoll, applyBoost, speedOf } from './flightModel.js';
import { checkRingCrossings, ringInZone, updateHazards } from './rings.js';
import { isOnRunway, scoreTouchdown } from './runway.js';
import { localToWorld, WINGTIPS } from './aircraft.js';
import { crashMessage } from './crashFx.js';
import { PALETTE, CSS } from './palette.js';
import { sub, length, normalize, addScaled, scale, add, dot } from './math.js';

const GEAR = 0.9; // metres from the aircraft origin to the wheels

function cloneState(s) {
  return { ...s, pos: [...s.pos], vel: [...s.vel], f: [...s.f], u: [...s.u], r: [...s.r] };
}

export function createSession(missionIndex, deps) {
  const m = MISSIONS[missionIndex];
  const course = m.build();
  const p = pathPoint(m.startS);
  const s = createAircraftState([p.x, m.startY, p.z], [p.dx, 0, p.dz], m.startSpeed);
  s.fuel = m.fuel;
  s.burnScale = m.burnScale;
  s.throttle = 0.62;
  const run = {
    m, missionIndex, s,
    rings: course.rings, hazards: course.hazards,
    runway: RUNWAYS[m.runway],
    time: 0, score: 0, combo: 0, maxCombo: 0, perfects: 0, ringsPassed: 0,
    popups: [], checkpoint: null, rollout: false, touchdown: null, finished: false,
    crashed: null, crashTimer: 0, boostCd: 0, scrapeCd: 0, stallCd: 0, shake: 0,
    flash: 0, nextLightning: 3,
  };
  saveCheckpoint(run);
  return run;
}

export function popup(run, text, color, size = 30, life = 1.3) {
  const row = run.popups.length ? Math.max(...run.popups.map((p) => p.row)) + 1 : 0;
  run.popups.push({ text, color, size, life, max: life, row: Math.min(row, 2) });
}

function saveCheckpoint(run) {
  run.checkpoint = {
    s: cloneState(run.s),
    flags: run.rings.map((g) => [g.passed, g.missed, g.perfect]),
    score: run.score, combo: run.combo, perfects: run.perfects, ringsPassed: run.ringsPassed, time: run.time, maxCombo: run.maxCombo,
  };
}

export function restoreCheckpoint(run) {
  const c = run.checkpoint;
  run.s = cloneState(c.s);
  run.rings.forEach((g, i) => ([g.passed, g.missed, g.perfect] = c.flags[i]));
  Object.assign(run, { score: c.score, combo: c.combo, perfects: c.perfects, ringsPassed: c.ringsPassed, time: c.time, maxCombo: c.maxCombo });
  run.crashed = null;
  run.crashTimer = 0;
  run.rollout = false;
  run.touchdown = null;
  run.finished = false;
  run.popups.length = 0;
  popup(run, 'CHECKPOINT', CSS.lime, 30);
}

function ringBurst(particles, g, col, rng) {
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const dir = add(scale(g.right || [1, 0, 0], Math.cos(a)), scale(g.up || [0, 1, 0], Math.sin(a)));
    const pos = addScaled(g.pos, dir, g.radius);
    particles.spawn(pos, add(scale(dir, 12 + rng() * 10), scale(g.n, 20)), col, 1, 3.5, 0.7 + rng() * 0.4, 0, 1.5);
  }
}

export function sparks(particles, pos, vel, rng, n = 30) {
  for (let i = 0; i < n; i++) {
    const v = add(scale(vel, 0.4), [(rng() - 0.5) * 40, rng() * 25, (rng() - 0.5) * 40]);
    particles.spawn(pos, v, i % 2 ? PALETTE.amber : PALETTE.white, 0.9, 0.35 + rng() * 0.5, 0.4 + rng() * 0.6, 0.8, 0.5);
  }
}

function damage(run, amount, deps) {
  run.s.hull = Math.max(0, run.s.hull - amount);
  run.shake = Math.max(run.shake, 0.6 + amount * 4);
  if (run.s.hull <= 0) crash(run, 'hull destroyed', deps);
}

export function crash(run, cause, deps) {
  if (run.crashed) return;
  run.crashed = crashMessage(cause, speedOf(run.s));
  run.combo = 0;
  deps.debris.explode(run.s, deps.particles, deps.rng, deps.terrain.groundAt);
  deps.audio.crash();
  run.shake = 2.5;
}

// Space: boost. On the beat inside a ring zone = PERFECT (combo, big burst).
function handleBoost(run, deps) {
  if (run.boostCd > 0 || run.rollout) return;
  run.boostCd = 0.22;
  const { s } = run;
  const zone = ringInZone(run.rings, s.pos);
  const onBeat = deps.beat.isOnBeat(0.11);
  if (zone && onBeat && !zone.perfect) {
    zone.perfect = true;
    run.combo++;
    run.perfects++;
    run.maxCombo = Math.max(run.maxCombo, run.combo);
    run.score += 250 * run.combo;
    applyBoost(s, 13, 0.4);
    popup(run, `PERFECT x${run.combo}`, CSS.magenta, 40);
    deps.audio.perfect();
    ringBurst(deps.particles, zone, PALETTE.magenta, deps.rng);
  } else if (onBeat) {
    applyBoost(s, 7, 0.8);
    popup(run, 'ON BEAT', CSS.cyan, 22, 0.7);
    deps.audio.boost();
  } else {
    applyBoost(s, 3, 1.2);
    if (zone) run.combo = 0;
    popup(run, zone ? 'OFF BEAT' : 'BOOST', zone ? CSS.red : CSS.white, 20, 0.6);
    deps.audio.boost();
  }
}

function handleRingEvents(run, events, deps) {
  for (const e of events) {
    const g = e.ring;
    if (e.type === 'pass') {
      run.ringsPassed++;
      run.score += 100 + 50 * run.combo;
      const col = g.kind === 'fuel' ? PALETTE.amber : g.kind === 'gate' ? PALETTE.cyan : g.kind === 'checkpoint' ? PALETTE.lime : PALETTE.cyan;
      ringBurst(deps.particles, g, col, deps.rng);
      run.shock = { t: 0, color: g.perfect ? CSS.magenta : g.fuel ? CSS.amber : CSS.cyan, big: !!g.perfect };
      deps.audio.ring();
      if (g.fuel) {
        run.s.fuel = Math.min(run.s.fuelMax, run.s.fuel + (run.m.fuelRing || 20));
        popup(run, '+ FUEL', CSS.amber, 30);
        deps.audio.fuel();
      } else if (!g.perfect) {
        popup(run, e.lateral < 0.35 ? 'CENTRED' : 'GOOD', CSS.cyan, 26, 0.8);
      }
      if (g.checkpoint) {
        saveCheckpoint(run);
        popup(run, 'CHECKPOINT SAVED', CSS.lime, 20, 1.2);
      }
    } else if (e.type === 'gateHit') {
      run.combo = 0;
      popup(run, 'GATE STRIKE', CSS.red, 32);
      sparks(deps.particles, run.s.pos, run.s.vel, deps.rng, 60);
      deps.audio.hit();
      run.s.vel = scale(run.s.vel, 0.85);
      damage(run, 0.22, deps);
    } else {
      run.combo = 0;
      popup(run, g.fuel ? 'MISSED FUEL' : 'MISSED RING', CSS.red, 28);
      deps.audio.miss();
    }
  }
}

function checkCollisions(run, deps, dt) {
  const { s } = run;
  const { terrain } = deps;
  // Runways first: touching down there is a landing, not a crash.
  for (const rw of Object.values(RUNWAYS)) {
    if (!isOnRunway(rw, s.pos, 3)) continue;
    if (s.pos[1] - GEAR > rw.elev + 0.35) continue;
    if (run.rollout) return;
    if (rw !== run.runway) {
      crash(run, `wrong field (${run.runway.name} expected)`, deps);
      return;
    }
    const td = scoreTouchdown(rw, s);
    if (td.crashed) {
      crash(run, td.reason, deps);
      return;
    }
    run.rollout = true;
    run.touchdown = td;
    run.score += td.score * 20;
    popup(run, `TOUCHDOWN ${td.score}`, CSS.lime, 36, 2.2);
    deps.audio.touchdown();
    sparks(deps.particles, addScaled(s.pos, s.u, -GEAR), s.vel, deps.rng, 20);
    return;
  }
  const hRaw = terrain.heightAt(s.pos[0], s.pos[2]);
  const ground = Math.max(hRaw, 0);
  if (s.pos[1] - 0.6 <= ground) {
    crash(run, hRaw < 0 ? 'hit the water' : 'hit terrain', deps);
    return;
  }
  for (const b of terrain.towns.boxes) {
    if (s.pos[0] > b.min[0] - 3 && s.pos[0] < b.max[0] + 3 && s.pos[2] > b.min[2] - 3 && s.pos[2] < b.max[2] + 3 && s.pos[1] < b.max[1] + 1) {
      crash(run, 'hit a building', deps);
      return;
    }
  }
  // Wingtips and nose scrape canyon walls: damage, sparks and a shove back into the open.
  run.scrapeCd -= dt;
  for (const tip of [...WINGTIPS, [0, 0, -5.8]]) {
    const w = localToWorld(s, tip);
    const g = terrain.groundAt(w[0], w[2]);
    if (w[1] < g + 0.3) {
      const away = normalize(sub(s.pos, [w[0], g, w[2]]));
      s.pos = addScaled(s.pos, away, g + 0.3 - w[1] + 0.2);
      const vn = dot(s.vel, away);
      if (vn < 0) s.vel = addScaled(s.vel, away, -vn * 1.4);
      if (run.scrapeCd <= 0) {
        run.scrapeCd = 0.15;
        s.vel = scale(s.vel, 0.96);
        sparks(deps.particles, w, s.vel, deps.rng, 25);
        deps.audio.scrape();
        popup(run, 'SCRAPE', CSS.amber, 22, 0.5);
        damage(run, 0.05, deps);
      }
    }
  }
  // Spinning hazard blocks.
  for (const h of run.hazards) {
    h.cd = (h.cd || 0) - dt;
    const d = length(sub(s.pos, h.pos));
    if (d < h.size * 1.7 + 3 && h.cd <= 0) {
      h.cd = 1;
      const away = normalize(sub(s.pos, h.pos));
      s.vel = addScaled(scale(s.vel, 0.8), away, 12);
      sparks(deps.particles, s.pos, s.vel, deps.rng, 70);
      deps.audio.hit();
      run.combo = 0;
      popup(run, 'BLOCK HIT', CSS.red, 32);
      damage(run, 0.25, deps);
    }
  }
}

// Advance the sortie by dt seconds.
export function stepSession(run, controls, actions, deps, dt) {
  const { s } = run;
  run.time += run.crashed || run.finished ? 0 : dt;
  for (const p of run.popups) p.life -= dt;
  run.popups = run.popups.filter((p) => p.life > 0);
  run.shake = Math.max(0, run.shake - dt * 2.5);
  if (run.shock && (run.shock.t += dt) > 0.6) run.shock = null;
  updateHazards(run.hazards, deps.beat.now());
  for (const g of run.rings) if (g.kind === 'gate') g.spin = deps.beat.now() * g.spinRate;

  if (run.crashed) {
    run.crashTimer += dt;
    return;
  }
  if (actions.boost) handleBoost(run, deps);
  run.boostCd -= dt;
  const prev = [...s.pos];
  if (run.rollout) {
    const sp = stepGroundRoll(s, run.runway.elev + 0.35 + GEAR, dt);
    if (sp < 2 && !run.finished) run.finished = true;
    return;
  }
  stepFlight(s, controls, dt, deps.rng);
  handleRingEvents(run, checkRingCrossings(run.rings, prev, s.pos), deps);
  checkCollisions(run, deps, dt);
  run.stallCd -= dt;
  if (s.stallWarn && run.stallCd <= 0) {
    run.stallCd = 0.35;
    deps.audio.stall();
  }
  warnLowFuel(run, deps);
}

// One warning at a quarter tank and one at a tenth, so a thin tank becomes a decision, not a surprise.
function warnLowFuel(run, deps) {
  const frac = run.s.fuel / run.s.fuelMax;
  const level = frac < 0.1 ? 2 : frac < 0.25 ? 1 : 0;
  if (level > (run.fuelWarned || 0)) {
    run.fuelWarned = level;
    popup(run, level === 2 ? 'FUEL CRITICAL · THROTTLE BACK' : 'LOW FUEL', level === 2 ? CSS.red : CSS.amber, 26, 1.8);
    deps.audio.stall();
  } else if (level < (run.fuelWarned || 0)) {
    run.fuelWarned = level; // refuelled: warn again next time it runs low
  }
}

export function resultsOf(run) {
  const total = run.rings.length;
  const td = run.touchdown || { score: 0, vs: 0, touchdown: 0 };
  const stats = { ringsTotal: total, ringsPassed: run.ringsPassed, perfects: run.perfects, landingScore: td.score, hull: run.s.hull };
  const { grade } = gradeRun(run.m, stats);
  return {
    missionName: run.m.name, grade, time: run.time,
    ringLabel: run.m.id === 'storm' ? 'Gates' : 'Rings',
    ringsPassed: run.ringsPassed, ringsTotal: total, perfects: run.perfects, maxCombo: run.maxCombo,
    landingScore: td.score, touchdownVs: td.vs, touchdownPoint: td.touchdown, hull: run.s.hull,
    score: run.score + (grade === 'S' ? 5000 : grade === 'A' ? 2500 : 0),
  };
}

export function nextRingOf(run) {
  return run.rings.find((g) => !g.passed && !g.missed) || null;
}
