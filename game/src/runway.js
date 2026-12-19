// Runways: lit strips with approach lights, a glide-slope indicator and touchdown scoring.
import { MeshBuilder } from './meshBuilder.js';
import { PALETTE } from './palette.js';
import { clamp, mat4Identity } from './math.js';
import { headingDeg, bankDeg, KT } from './flightModel.js';

export const GLIDE_SLOPE_DEG = 3.2;
export const AIM_POINT = 320; // metres past the threshold

// Threshold position, landing direction (unit, ground plane), length and width.
export function makeRunway(name, thrX, thrZ, dirX, dirZ, length, width, elev) {
  const l = Math.hypot(dirX, dirZ);
  dirX /= l; dirZ /= l;
  return {
    name, thrX, thrZ, dirX, dirZ, length, width, elev,
    halfLength: length / 2, halfWidth: width / 2,
    cx: thrX + dirX * length / 2, cz: thrZ + dirZ * length / 2,
    heading: ((Math.atan2(dirX, -dirZ) * 180) / Math.PI + 360) % 360,
  };
}

// Aircraft position in runway coordinates: along (past threshold), across (right of centreline), height.
export function runwayFrame(rw, pos) {
  const dx = pos[0] - rw.thrX, dz = pos[2] - rw.thrZ;
  return {
    along: dx * rw.dirX + dz * rw.dirZ,
    across: dx * -rw.dirZ + dz * rw.dirX,
    height: pos[1] - rw.elev,
  };
}

export function isOnRunway(rw, pos, margin = 4) {
  const f = runwayFrame(rw, pos);
  return f.along >= -2 && f.along <= rw.length && Math.abs(f.across) <= rw.halfWidth + margin;
}

// Glide-path deviation: positive = above the ideal 3.2 degree path, in metres.
export function glideSlopeError(rw, pos) {
  const f = runwayFrame(rw, pos);
  const toAim = AIM_POINT - f.along;
  const ideal = Math.max(0, toAim) * Math.tan((GLIDE_SLOPE_DEG * Math.PI) / 180);
  return { vertical: f.height - ideal, lateral: f.across, distance: toAim, ideal, frame: f };
}

function worldAt(rw, along, across, h = 0.35) {
  return [rw.thrX + rw.dirX * along - rw.dirZ * across, rw.elev + h, rw.thrZ + rw.dirZ * along + rw.dirX * across];
}

export function buildRunwayMesh(renderer, rw) {
  const mb = new MeshBuilder();
  const q = (a0, a1, c0, c1, col, em, edge = [0, 0, 0], h = 0.35) =>
    mb.quad(worldAt(rw, a0, c0, h), worldAt(rw, a0, c1, h), worldAt(rw, a1, c1, h), worldAt(rw, a1, c0, h), col, em, edge);
  q(-30, rw.length + 30, -rw.halfWidth - 6, rw.halfWidth + 6, [0.04, 0.035, 0.08], 0, [0, 0, 0], 0.25);
  q(0, rw.length, -rw.halfWidth, rw.halfWidth, PALETTE.runway, 0, [0.15, 0.6, 0.8]);
  // Edge stripes and centreline dashes.
  q(0, rw.length, -rw.halfWidth, -rw.halfWidth + 3, PALETTE.cyan, 1, [0, 0, 0], 0.4);
  q(0, rw.length, rw.halfWidth - 3, rw.halfWidth, PALETTE.cyan, 1, [0, 0, 0], 0.4);
  for (let a = 60; a < rw.length - 40; a += 50) q(a, a + 26, -0.6, 0.6, PALETTE.white, 0.7, [0, 0, 0], 0.4);
  // Threshold piano keys and aim-point blocks.
  for (let k = -4; k <= 4; k++) {
    if (k === 0) continue;
    const c = (k * rw.halfWidth) / 5;
    q(4, 34, c - 1.4, c + 1.4, PALETTE.white, 0.75, [0, 0, 0], 0.4);
  }
  for (const s of [-1, 1]) q(AIM_POINT - 25, AIM_POINT + 25, s * 5, s * 10, PALETTE.magenta, 0.85, [0, 0, 0], 0.4);
  return { mesh: renderer.createMesh(mb.toArray()), model: mat4Identity() };
}

// Runway lights: edge lights, threshold/end bars, sequenced approach strobes and a glide-slope light bar.
export function emitRunwayLights(rw, particles, time, aircraftPos) {
  const add = (along, across, col, a, size, h = 1) => particles.addStatic(worldAt(rw, along, across, h), col, a, size);
  for (let a = 0; a <= rw.length; a += 60) {
    add(a, -rw.halfWidth - 2, PALETTE.white, 0.9, 6);
    add(a, rw.halfWidth + 2, PALETTE.white, 0.9, 6);
  }
  for (let c = -rw.halfWidth; c <= rw.halfWidth; c += 5) {
    add(-1, c, PALETTE.lime, 1, 6);
    add(rw.length + 1, c, PALETTE.red, 1, 6);
  }
  // Approach lighting: bars of lights before the threshold with a running "rabbit" strobe.
  const rabbit = Math.floor((time * 2.2 % 1) * 14);
  for (let i = 1; i <= 14; i++) {
    const along = -i * 55;
    const lit = 14 - i === rabbit;
    for (let c = -12; c <= 12; c += 4) add(along, c, PALETTE.amber, 0.8, 5, 2);
    add(along, 0, lit ? PALETTE.white : PALETTE.amber, lit ? 1 : 0.7, lit ? 22 : 6, 3);
  }
  // Glide-slope lights (4 lamps): white above the path, red below, as seen from the aircraft.
  if (aircraftPos) {
    const f = runwayFrame(rw, aircraftPos);
    const dist = Math.max(AIM_POINT - f.along, 1);
    const angle = (Math.atan2(f.height, dist) * 180) / Math.PI;
    const thresholds = [2.5, 2.9, 3.5, 3.9];
    for (let i = 0; i < 4; i++) {
      const white = angle > thresholds[i];
      add(AIM_POINT, -rw.halfWidth - 12 - i * 9, white ? PALETTE.white : PALETTE.red, 1, 8, 1.5);
    }
  }
}

// Touchdown scoring: vertical speed, alignment with the centreline heading and touchdown point.
export function scoreTouchdown(rw, s) {
  const f = runwayFrame(rw, s.pos);
  const vs = -s.vel[1];
  let hdgErr = Math.abs(headingDeg(s) - rw.heading);
  if (hdgErr > 180) hdgErr = 360 - hdgErr;
  const bank = Math.abs(bankDeg(s));
  const speedKt = Math.hypot(s.vel[0], s.vel[2]) * KT;
  if (vs > 6) return { crashed: true, reason: `hard landing at ${vs.toFixed(1)} m/s` };
  if (bank > 18) return { crashed: true, reason: `wingtip strike at ${bank.toFixed(0)}° bank` };
  if (hdgErr > 25) return { crashed: true, reason: `landed sideways, ${hdgErr.toFixed(0)}° off` };
  const vsScore = clamp(40 - Math.max(0, vs - 1.2) * 11, 0, 40);
  const alignScore = clamp(30 - Math.max(0, hdgErr - 1.5) * 3 - Math.abs(f.across) * 0.8 - bank * 0.8, 0, 30);
  const tdErr = Math.abs(f.along - AIM_POINT);
  const pointScore = clamp(30 - Math.max(0, tdErr - 60) * 0.08, 0, 30);
  return {
    crashed: false,
    score: Math.round(vsScore + alignScore + pointScore),
    vs, hdgErr, touchdown: f.along, speedKt,
    parts: { vs: Math.round(vsScore), align: Math.round(alignScore), point: Math.round(pointScore) },
  };
}
