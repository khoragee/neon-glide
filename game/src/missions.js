// The three missions: their courses (rings, gates, hazards), start conditions, goals and grading.
import { pathPoint, PATH_LENGTH } from './canyonPath.js';
import { makeRing } from './rings.js';
import { makeRunway } from './runway.js';
import { normalize, cross, sub } from './math.js';

export const RUNWAYS = {
  north: makeRunway('RWY 36 NORTH FIELD', 0, -3400, 0, -1, 1300, 46, 12),
  far: makeRunway('RWY 36 FAR POINT', 1600, -5000, 0, -1, 1200, 46, 18),
};

export const BPM = 124;
const BEAT = 60 / BPM;

function courseRing(s, y, radius, kind, extra) {
  const p = pathPoint(s);
  return makeRing([p.x, y, p.z], [p.dx, 0, p.dz], radius, kind, { s, ...extra });
}

function pulseRunCourse() {
  // 20 rings, one every 8 beats at the 78 m/s target speed: fly the line and they arrive on the downbeat.
  const spacing = 78 * BEAT * 8;
  const rings = [];
  for (let i = 0; i < 20; i++) {
    const s = 520 + i * spacing;
    const y = 52 + 22 * Math.sin(i * 0.9) + 10 * Math.sin(i * 2.3);
    rings.push(courseRing(s, y, 15, (i + 1) % 5 === 0 ? 'checkpoint' : 'ring', { index: i, checkpoint: (i + 1) % 5 === 0 }));
  }
  return { rings, hazards: [] };
}

function courierCourse() {
  const rings = [];
  let i = 0;
  for (let s = 600; s < PATH_LENGTH - 200; s += 640) {
    const fuel = i % 2 === 1;
    rings.push(courseRing(s, 48 + 14 * Math.sin(i * 1.3), fuel ? 13 : 16, fuel ? 'fuel' : 'ring', { index: i, fuel, checkpoint: fuel }));
    i++;
  }
  // Leg across the lowlands to the far runway.
  const legs = [[700, 90, -3150], [1400, 85, -3700], [1600, 70, -4250]];
  let prev = [pathPoint(PATH_LENGTH).x, 60, pathPoint(PATH_LENGTH).z];
  for (const [x, y, z] of legs) {
    const pos = [x, y, z];
    rings.push(makeRing(pos, sub(pos, prev), 18, 'ring', { index: i++, s: PATH_LENGTH + rings.length * 500 }));
    prev = pos;
  }
  return { rings, hazards: [] };
}

function stormCourse() {
  const rings = [];
  const hazards = [];
  const spacing = 85 * BEAT * 8;
  for (let i = 0; i < 16; i++) {
    const s = 560 + i * spacing;
    const y = 58 + 14 * Math.sin(i * 1.1);
    const spinRate = (i % 2 ? -1 : 1) * (0.35 + 0.1 * (i % 3));
    rings.push(courseRing(s, y, 21, 'gate', { index: i, spinRate, checkpoint: (i + 1) % 4 === 0 }));
    // Hazards between gates: one orbiting the centre line, one parked to a side.
    const mid = pathPoint(s + spacing / 2);
    const dir = [mid.dx, 0, mid.dz];
    const ax = normalize(cross(dir, [0, 1, 0]));
    const anchor = [mid.x, y + 4, mid.z];
    hazards.push({ anchor, pos: anchor, ax, ay: [0, 1, 0], orbit: 22 + (i % 3) * 6, orbitRate: 0.9 + (i % 4) * 0.2, phase: i * 1.7, size: 4.5, spinRate: 1.3, angle: 0 });
    if (i % 2 === 0) {
      const side = i % 4 === 0 ? 1 : -1;
      const p = pathPoint(s + spacing * 0.3);
      const a2 = [p.x - p.dz * side * 30, y - 6, p.z + p.dx * side * 30];
      hazards.push({ anchor: a2, pos: a2, ax, ay: [0, 1, 0], orbit: 0, size: 5.5, spinRate: -0.9, angle: 0 });
    }
  }
  return { rings, hazards };
}

export const MISSIONS = [
  {
    id: 'pulse',
    name: 'PULSE RUN',
    tagline: 'Fly 20 rings laid on the beat, then land at North Field.',
    goal: 'Thread every ring. Tap SPACE on the beat inside a ring for PERFECT.',
    startS: 140, startY: 60, startSpeed: 78, fuel: 100, burnScale: 0.6,
    runway: 'north', storm: 0, mood: 'pulse',
    build: pulseRunCourse,
  },
  {
    id: 'courier',
    name: 'CANYON COURIER',
    tagline: 'Haul cargo through the narrow gorge to Far Point on a thin tank.',
    goal: 'Fuel is short: fly through amber FUEL rings to refill. Protect the cargo.',
    startS: 40, startY: 55, startSpeed: 72, fuel: 40, burnScale: 1.35,
    runway: 'far', storm: 0, mood: 'pulse', fuelRing: 18,
    build: courierCourse,
  },
  {
    id: 'storm',
    name: 'STORM GATE',
    tagline: 'Rotating gates and spinning blocks in a lightning storm.',
    goal: 'Pass the rotating gates. Walls and blocks tear the hull. Land it anyway.',
    startS: 140, startY: 62, startSpeed: 84, fuel: 100, burnScale: 0.6,
    runway: 'north', storm: 0.9, mood: 'storm',
    build: stormCourse,
  },
];

// Overall grade from rings, perfect taps, landing quality and hull/cargo.
export function gradeRun(m, stats) {
  const ringPct = stats.ringsTotal ? stats.ringsPassed / stats.ringsTotal : 1;
  const perfectPct = stats.ringsTotal ? Math.min(1, stats.perfects / (stats.ringsTotal * 0.6)) : 0;
  const land = stats.landingScore / 100;
  let v;
  if (m.id === 'courier') v = ringPct * 0.35 + land * 0.35 + stats.hull * 0.2 + perfectPct * 0.1;
  else if (m.id === 'storm') v = ringPct * 0.4 + land * 0.3 + stats.hull * 0.15 + perfectPct * 0.15;
  else v = ringPct * 0.4 + land * 0.35 + perfectPct * 0.25;
  const grade = v >= 0.86 ? 'S' : v >= 0.72 ? 'A' : v >= 0.55 ? 'B' : 'C';
  return { grade, value: v };
}
