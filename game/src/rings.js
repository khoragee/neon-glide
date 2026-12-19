// Beat-placed rings, fuel rings, rotating storm gates and spinning hazard blocks, with pass/miss detection.
import { MeshBuilder } from './meshBuilder.js';
import { PALETTE } from './palette.js';
import { sub, dot, cross, normalize, addScaled, length, mat4FromBasis, rotateAxis, scale } from './math.js';

export const RING_KINDS = {
  ring: { color: PALETTE.cyan, edge: PALETTE.white },
  next: { color: PALETTE.magenta, edge: PALETTE.white },
  fuel: { color: PALETTE.amber, edge: PALETTE.white },
  checkpoint: { color: PALETTE.lime, edge: PALETTE.white },
};

export function makeRing(pos, dir, radius, kind = 'ring', extra = {}) {
  const n = normalize(dir);
  const right = normalize(cross(n, [0, 1, 0]));
  const up = cross(right, n);
  return { pos, n, right, up, radius, kind, passed: false, missed: false, perfect: false, spin: 0, ...extra };
}

export function buildRingMeshes(renderer) {
  const meshes = {};
  for (const [k, v] of Object.entries(RING_KINDS)) {
    const mb = new MeshBuilder();
    mb.torus(1, 0.09, 28, 5, v.color, 0.85, v.color);
    meshes[k] = renderer.createMesh(mb.toArray());
  }
  // Storm gate: a square frame of four bars around an opening of half-size 1 (scaled later).
  const gb = new MeshBuilder();
  const t = 0.14;
  const bars = [
    [[-1 - t, 1, -t], [1 + t, 1 + t * 1.6, t]],
    [[-1 - t, -1 - t * 1.6, -t], [1 + t, -1, t]],
    [[-1 - t * 1.6, -1, -t], [-1, 1, t]],
    [[1, -1, -t], [1 + t * 1.6, 1, t]],
  ];
  for (const [mn, mx] of bars) gb.box(mn, mx, [0.12, 0.05, 0.25], 0.15, PALETTE.magenta, PALETTE.magenta, 0.3);
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) gb.octahedron([x * 1.08, y * 1.08, 0], 0.22, PALETTE.cyan, 0.9, PALETTE.white);
  meshes.gate = renderer.createMesh(gb.toArray());
  // Hazard block: a spiky cube.
  const hb = new MeshBuilder();
  hb.box([-1, -1, -1], [1, 1, 1], [0.2, 0.03, 0.1], 0.2, PALETTE.red);
  for (const d of [[1.4, 0, 0], [-1.4, 0, 0], [0, 1.4, 0], [0, -1.4, 0], [0, 0, 1.4], [0, 0, -1.4]]) hb.octahedron(d, 0.5, PALETTE.red, 0.9, PALETTE.amber);
  meshes.hazard = renderer.createMesh(hb.toArray());
  return meshes;
}

// Frame of a (possibly rotating) gate: the opening axes after spin about the normal.
function gateAxes(g) {
  const r = rotateAxis(g.right, g.n, g.spin);
  const u = rotateAxis(g.up, g.n, g.spin);
  return [r, u];
}

export function ringMatrix(g, pulse) {
  const s = g.radius * (g.kind === 'gate' ? 1 : 1 + 0.07 * pulse);
  if (g.kind === 'gate') {
    const [r, u] = gateAxes(g);
    return mat4FromBasis(r, u, scale(g.n, -1), g.pos, s);
  }
  return mat4FromBasis(g.right, g.up, scale(g.n, -1), g.pos, s);
}

// Called once per frame with the aircraft's previous and current position.
// Returns events: {type:'pass'|'miss'|'gateHit', ring, lateral}.
export function checkRingCrossings(rings, prev, cur) {
  const events = [];
  let considered = 0;
  for (const g of rings) {
    if (g.passed || g.missed) continue;
    if (++considered > 3) break; // only the next few rings along the course
    const d0 = dot(sub(prev, g.pos), g.n), d1 = dot(sub(cur, g.pos), g.n);
    if (d0 < 0 && d1 >= 0) {
      const t = d0 / (d0 - d1);
      const hit = addScaled(prev, sub(cur, prev), t);
      const rel = sub(hit, g.pos);
      if (g.kind === 'gate') {
        const [r, u] = gateAxes(g);
        const lx = Math.abs(dot(rel, r)) / g.radius, ly = Math.abs(dot(rel, u)) / g.radius;
        const m = Math.max(lx, ly);
        if (m <= 0.97) { g.passed = true; events.push({ type: 'pass', ring: g, lateral: m }); }
        else if (m <= 1.3) { g.missed = true; events.push({ type: 'gateHit', ring: g }); }
        else { g.missed = true; events.push({ type: 'miss', ring: g }); }
      } else {
        const lat = length(rel);
        if (lat <= g.radius * 1.05) { g.passed = true; events.push({ type: 'pass', ring: g, lateral: lat / g.radius }); }
        else { g.missed = true; events.push({ type: 'miss', ring: g }); }
      }
    } else if (d1 > 60 && d0 > 60 && !g.passed) {
      // Flew past without ever crossing the plane (went around or over it).
      const rel = sub(cur, g.pos);
      if (length(rel) > 80 && length(rel) < 400 && dot(rel, g.n) > 0) {
        g.missed = true;
        events.push({ type: 'miss', ring: g });
      }
    }
  }
  return events;
}

// True when the aircraft is in the "beat zone" of a ring: close to its plane and inside its radius.
export function ringInZone(rings, pos) {
  for (const g of rings) {
    if (g.passed && g.perfect) continue;
    if (g.missed) continue;
    const rel = sub(pos, g.pos);
    const along = dot(rel, g.n);
    if (along < -55 || along > 25) continue;
    const lat = length(addScaled(rel, g.n, -along));
    if (lat < g.radius * 1.25) return g;
  }
  return null;
}

// Hazards: spinning blocks; some orbit around their anchor.
export function updateHazards(hazards, t) {
  for (const h of hazards) {
    h.angle = t * h.spinRate;
    if (h.orbit) {
      const a = t * h.orbitRate + h.phase;
      h.pos = addScaled(addScaled(h.anchor, h.ax, Math.cos(a) * h.orbit), h.ay, Math.sin(a) * h.orbit);
    }
  }
}

export function hazardMatrix(h) {
  const r = rotateAxis([1, 0, 0], normalize([0.3, 1, 0.2]), h.angle);
  const u = rotateAxis([0, 1, 0], normalize([0.3, 1, 0.2]), h.angle);
  const f = cross(u, r);
  return mat4FromBasis(r, u, f, h.pos, h.size);
}
