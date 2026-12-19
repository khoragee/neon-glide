// The delta-wing glider: built from flat triangles, glowing canopy, engine nozzle, nav lights and engine trail.
import { MeshBuilder } from './meshBuilder.js';
import { PALETTE } from './palette.js';
import { sub, cross, dot, normalize, mat4FromBasis, add, scale, addScaled } from './math.js';

const BODY = [0.11, 0.09, 0.26];
const WING = [0.16, 0.12, 0.34];
const BELLY = [0.07, 0.06, 0.16];

// Triangles of the glider in model space (x right, y up, -z forward), as [a, b, c, color, emissive, edge].
function gliderTriangles() {
  const N = [0, 0.15, -5.8], R = [0, 0.75, 0.4], T = [0, 0.35, 3.4], B = [0, -0.55, 0.6];
  const L = [-5.8, -0.05, 3.2], Rt = [5.8, -0.05, 3.2];
  const LR = [-1.2, 0.35, -1.4], RR = [1.2, 0.35, -1.4];
  const cy = PALETTE.cyan, mg = PALETTE.magenta;
  const tris = [
    [N, LR, R, BODY, 0, cy], [N, R, RR, BODY, 0, cy],
    [LR, L, R, WING, 0, mg], [RR, R, Rt, WING, 0, mg],
    [R, L, T, WING, 0, mg], [R, T, Rt, WING, 0, mg],
    [N, B, LR, BELLY, 0, mg], [N, RR, B, BELLY, 0, mg],
    [LR, B, L, BELLY, 0, mg], [RR, Rt, B, BELLY, 0, mg],
    [B, T, L, BELLY, 0, mg], [B, Rt, T, BELLY, 0, mg],
  ];
  // Canopy.
  const C1 = [0, 0.62, -3.1], C2 = [-0.6, 0.42, -1.3], C3 = [0.6, 0.42, -1.3], C4 = [0, 1.05, -0.7];
  tris.push([C1, C2, C4, PALETTE.cyan, 0.9, PALETTE.white], [C1, C4, C3, PALETTE.cyan, 0.9, PALETTE.white]);
  // Twin fins.
  for (const sx of [-1, 1]) {
    const a = [sx * 1.3, 0.45, 1.6], b = [sx * 1.9, 2.3, 3.9], c = [sx * 1.6, 0.4, 3.6];
    tris.push([a, b, c, WING, 0, cy]);
  }
  // Engine nozzle.
  const E = [[-0.7, 0.05, 3.3], [0.7, 0.05, 3.3], [0.7, 0.6, 3.5], [-0.7, 0.6, 3.5]];
  const Eb = [0, 0.32, 4.1];
  for (let i = 0; i < 4; i++) tris.push([E[i], E[(i + 1) % 4], Eb, PALETTE.magenta, 1, PALETTE.white]);
  // Wing leading-edge glow strips.
  tris.push([LR, [-5.6, 0.02, 3.0], L, PALETTE.magenta, 1, PALETTE.magenta]);
  tris.push([RR, Rt, [5.6, 0.02, 3.0], PALETTE.magenta, 1, PALETTE.magenta]);
  return tris;
}

export const GLIDER_TRIANGLES = gliderTriangles();

export function buildAircraft(renderer) {
  const mb = new MeshBuilder();
  const centre = [0, 0.1, 0.5];
  for (const [a, b, c, col, em, edge] of GLIDER_TRIANGLES) {
    // Keep normals pointing outward for the flat lighting.
    const n = cross(sub(b, a), sub(c, a));
    const mid = scale(add(add(a, b), c), 1 / 3);
    if (dot(n, sub(mid, centre)) < 0) mb.tri(a, c, b, col, em, edge);
    else mb.tri(a, b, c, col, em, edge);
  }
  return renderer.createMesh(mb.toArray());
}

export const AIRCRAFT_SCALE = 1.6;

export function aircraftMatrix(s) {
  return mat4FromBasis(s.r, s.u, s.f, s.pos, AIRCRAFT_SCALE);
}

// World position of a point given in model space.
export function localToWorld(s, p) {
  let w = addScaled(s.pos, s.r, p[0] * AIRCRAFT_SCALE);
  w = addScaled(w, s.u, p[1] * AIRCRAFT_SCALE);
  return addScaled(w, s.f, -p[2] * AIRCRAFT_SCALE);
}

export const WINGTIPS = [[-5.8, 0, 3.2], [5.8, 0, 3.2]];
const EXHAUST = [0, 0.32, 4.2];

// Engine trail particles plus wingtip nav lights, emitted into the shared particle system.
export function emitAircraftFx(s, particles, dt, rng) {
  const ex = localToWorld(s, EXHAUST);
  const power = 0.25 + s.throttle * 0.75 + s.boostGlow;
  const count = Math.ceil(dt * 70);
  for (let i = 0; i < count; i++) {
    const t = rng();
    const p = add(ex, scale(sub(s.pos, ex), 0));
    const back = scale(s.f, -(10 + 25 * power));
    const jitter = [(rng() - 0.5) * 2, (rng() - 0.5) * 2, (rng() - 0.5) * 2];
    const col = t < 0.5 ? PALETTE.cyan : PALETTE.magenta;
    particles.spawn(addScaled(p, s.vel, -dt * t), add(add(scale(s.vel, 0.85), back), jitter), col, 0.22 + 0.25 * power, 0.32 + power * 0.3, 0.7, 0);
  }
}

export function aircraftLights(s, particles, time) {
  const blink = Math.sin(time * 6) > 0.6 ? 1 : 0.35;
  particles.addStatic(localToWorld(s, WINGTIPS[0]), PALETTE.red, blink, 1.2);
  particles.addStatic(localToWorld(s, WINGTIPS[1]), PALETTE.lime, blink, 1.2);
  particles.addStatic(localToWorld(s, EXHAUST), PALETTE.magenta, 0.8, 1.6 + s.boostGlow * 2 + s.throttle * 0.8);
  
}
