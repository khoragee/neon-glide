// Fixed, repeatable scenes for screenshots: ?shot=1 cover, 2 runway approach, 3 storm gate, 4 results.
import { createAircraftState } from './flightModel.js';
import { RUNWAYS } from './missions.js';
import { GLIDE_SLOPE_DEG, AIM_POINT } from './runway.js';
import { localToWorld, WINGTIPS } from './aircraft.js';
import { popup, sparks } from './flightSession.js';
import { CSS } from './palette.js';
import { addScaled, normalize } from './math.js';

function place(run, pos, dir, speed) {
  const fresh = createAircraftState(pos, dir, speed);
  Object.assign(run.s, { pos: fresh.pos, vel: fresh.vel, f: fresh.f, u: fresh.u, r: fresh.r });
}

function pickRing(run, minIndex) {
  for (let i = minIndex; i < run.rings.length; i++) if (run.rings[i].n[2] < -0.85) return i;
  return minIndex;
}

function passUpTo(run, k, perfectFrom = 0) {
  for (let i = 0; i < k; i++) {
    run.rings[i].passed = true;
    run.rings[i].perfect = i >= perfectFrom;
  }
  run.ringsPassed = k;
}

function warm(ctx, seconds) {
  const n = Math.round(seconds * 60);
  for (let i = 0; i < n; i++) ctx.simulate(1 / 60);
}

export function setupShot(id, ctx) {
  const { game, beat, renderer } = ctx;
  // Freeze music time just after a downbeat so rings and the beat meter are at full pulse.
  beat.freeze(beat.origin + 64 * beat.beatSec + 0.04);
  if (id === 1) {
    ctx.startMission(0, true);
    const run = game.run;
    const k = pickRing(run, 5);
    passUpTo(run, k, k - 4);
    const g = run.rings[k];
    place(run, addScaled(addScaled(g.pos, g.n, -270), [0, 1, 0], -2), g.n, 80);
    run.s.throttle = 0.7;
    warm(ctx, 1.4);
    Object.assign(run, { combo: 4, perfects: 4, maxCombo: 4, score: 4350 });
    run.popups.length = 0;
    popup(run, 'PERFECT x4', CSS.magenta, 40, 1.3);
    run.popups[0].life = 1.2;
    // Just after the perfect boost: streaks at full rush and the pass shockwave mid-flight.
    run.s.boostGlow = 0.85;
    run.shock = { t: 0.16, color: CSS.magenta, big: true };
  } else if (id === 2) {
    ctx.startMission(0, true);
    const run = game.run;
    passUpTo(run, run.rings.length, 6);
    Object.assign(run, { combo: 0, perfects: 14, maxCombo: 9, score: 11840 });
    const rw = RUNWAYS.north;
    const dist = 1050;
    const along = AIM_POINT - dist;
    const h = dist * Math.tan((GLIDE_SLOPE_DEG * Math.PI) / 180) + 4;
    const pos = [rw.thrX + rw.dirX * along + 9, rw.elev + h, rw.thrZ + rw.dirZ * along];
    const tan = Math.tan((GLIDE_SLOPE_DEG * Math.PI) / 180);
    place(run, pos, normalize([rw.dirX, -tan, rw.dirZ]), 60);
    run.s.throttle = 0.32;
    warm(ctx, 0.9);
    run.s.vel[1] = -60 * tan;
    run.popups.length = 0;
  } else if (id === 3) {
    ctx.startMission(2, true);
    const run = game.run;
    const k = pickRing(run, 4);
    passUpTo(run, k, k - 2);
    const g = run.rings[k];
    place(run, addScaled(g.pos, g.n, -250), g.n, 84);
    run.s.hull = 0.38;
    run.s.throttle = 0.75;
    warm(ctx, 1.2);
    Object.assign(run, { combo: 2, perfects: 3, maxCombo: 3, score: 3120 });
    run.popups.length = 0;
    popup(run, 'SCRAPE', CSS.amber, 26, 0.8);
    for (const tip of WINGTIPS) ctx.deps.particles && sparks(ctx.deps.particles, localToWorld(run.s, tip), run.s.vel, ctx.deps.rng, 45);
    warm(ctx, 0.12);
    renderer.env.flash = 0.22;
  } else if (id === 4) {
    ctx.startMission(0, true);
    const run = game.run;
    passUpTo(run, run.rings.length, 4);
    const rw = RUNWAYS.north;
    place(run, [rw.thrX + rw.dirX * 760, rw.elev + 1.25, rw.thrZ + rw.dirZ * 760], [rw.dirX, 0, rw.dirZ], 0.5);
    run.rollout = true;
    run.touchdown = { score: 94, vs: 1.1, touchdown: 338 };
    Object.assign(run, { combo: 9, perfects: 15, maxCombo: 11, score: 16420, time: 191.6 });
    warm(ctx, 0.5);
    game.mode = 'results';
    ctx.showResults({
      missionName: 'PULSE RUN', grade: 'S', time: 191.6, ringLabel: 'Rings', ringsPassed: 20, ringsTotal: 20,
      perfects: 15, maxCombo: 11, landingScore: 94, touchdownVs: 1.1, touchdownPoint: 338, hull: 1, score: 21420,
    });
  }
  game.frozen = true;
}
