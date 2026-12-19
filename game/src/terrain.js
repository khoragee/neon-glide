// Height field with a carved river canyon, northern lowlands with a sea, flattened runway pads and glowing towns.
import { MeshBuilder } from './meshBuilder.js';
import { PALETTE } from './palette.js';
import { ridgedNoise, fractalNoise, smoothstep, lerp, mix3, makeRng, clamp } from './math.js';
import { nearestOnPath, canyonHalfWidth, pathPoint, PATH_LENGTH } from './canyonPath.js';

export const CELL = 60;
export const X0 = -4800, X1 = 4800, Z0 = -7200, Z1 = 6600;
const NX = (X1 - X0) / CELL, NZ = (Z1 - Z0) / CELL;
export const WATER_LEVEL = 0;

function padInfluence(x, z, pad) {
  // Distance outside the runway pad rectangle (in the pad's own frame).
  const dx = x - pad.cx, dz = z - pad.cz;
  const along = dx * pad.dirX + dz * pad.dirZ;
  const across = -dx * pad.dirZ + dz * pad.dirX;
  const ox = Math.max(0, Math.abs(across) - pad.halfWidth - 40);
  const oz = Math.max(0, Math.abs(along) - pad.halfLength - 120);
  return Math.hypot(ox, oz);
}

function rawHeight(x, z, pads) {
  const n = ridgedNoise(x / 1500, z / 1500, 4, 7);
  let base = 70 + 430 * n + 90 * fractalNoise(x / 520, z / 520, 3, 3);
  // Terraced low-poly look on the high ground.
  base = lerp(base, Math.round(base / 45) * 45, 0.35);
  const { d, s } = nearestOnPath(x, z);
  const w = canyonHalfWidth(s);
  const floor = -12 + 24 * smoothstep(0.32 * w, w, d);
  const blend = smoothstep(w, w + 160 + 0.6 * w, d);
  let h = lerp(floor, base, blend);
  // Northern lowlands open out at the canyon mouth, with the sea to the west.
  const low = smoothstep(-1800, -2600, z);
  const lowH = 10 + 26 * fractalNoise(x / 900, z / 900, 3, 11) - 70 * smoothstep(-700, -2000, x);
  h = lerp(h, lowH, low);
  // Mountain wall around the map border.
  const edge = Math.min(x - X0, X1 - x, z - Z0, Z1 - z);
  h += 650 * smoothstep(1100, 0, edge) * (0.6 + 0.4 * n) * Math.max(blend, low);
  for (const pad of pads) {
    h = lerp(pad.elev, h, smoothstep(0, 260, padInfluence(x, z, pad)));
  }
  return h;
}

export function buildTerrain(renderer, pads) {
  const H = new Float32Array((NX + 1) * (NZ + 1));
  for (let j = 0; j <= NZ; j++) {
    for (let i = 0; i <= NX; i++) H[j * (NX + 1) + i] = rawHeight(X0 + i * CELL, Z0 + j * CELL, pads);
  }
  const at = (i, j) => H[j * (NX + 1) + i];
  const mb = new MeshBuilder();
  const P = (i, j) => [X0 + i * CELL, at(i, j), Z0 + j * CELL];
  const faceColor = (a, b, c) => {
    const y = (a[1] + b[1] + c[1]) / 3;
    const hy = clamp(y / 520, 0, 1);
    const col = mix3(PALETTE.terrainLow, PALETTE.terrainHigh, hy);
    const edge = mix3(PALETTE.magenta, PALETTE.cyan, smoothstep(40, 380, y));
    const k = 0.35 + 0.65 * smoothstep(0, 120, y);
    return [col, [edge[0] * k, edge[1] * k, edge[2] * k]];
  };
  for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NX; i++) {
      const p00 = P(i, j), p10 = P(i + 1, j), p11 = P(i + 1, j + 1), p01 = P(i, j + 1);
      if (Math.max(p00[1], p10[1], p11[1], p01[1]) < WATER_LEVEL - 2) continue;
      let [c, e] = faceColor(p00, p11, p10);
      mb.tri(p00, p11, p10, c, 0, e);
      [c, e] = faceColor(p00, p01, p11);
      mb.tri(p00, p01, p11, c, 0, e);
    }
  }
  const mesh = renderer.createMesh(mb.toArray());

  // Water: one big plane with a faint cyan grid.
  const wb = new MeshBuilder();
  const WS = 400;
  for (let z = -16000; z < 16000; z += WS) {
    for (let x = -16000; x < 16000; x += WS) {
      wb.quad([x, 0, z + WS], [x + WS, 0, z + WS], [x + WS, 0, z], [x, 0, z], PALETTE.water, 0.0, [0.05, 0.35, 0.5]);
    }
  }
  const waterMesh = renderer.createMesh(wb.toArray());

  // Matches the rendered triangles exactly, so collision agrees with what you see.
  function heightAt(x, z) {
    const fx = (x - X0) / CELL, fz = (z - Z0) / CELL;
    if (fx < 0 || fz < 0 || fx >= NX || fz >= NZ) return 800;
    const i = Math.floor(fx), j = Math.floor(fz);
    const tx = fx - i, tz = fz - j;
    const h00 = at(i, j), h10 = at(i + 1, j), h01 = at(i, j + 1), h11 = at(i + 1, j + 1);
    if (tx > tz) return h00 + (h10 - h00) * tx + (h11 - h10) * tz;
    return h00 + (h11 - h01) * tx + (h01 - h00) * tz;
  }

  function groundAt(x, z) {
    return Math.max(heightAt(x, z), WATER_LEVEL);
  }

  const towns = buildTowns(renderer, heightAt, pads);
  return { mesh, waterMesh, heightAt, groundAt, towns };
}

// Towns: clusters of dark blocks with glowing roofs and edges on the river banks and the lowland plain.
function buildTowns(renderer, heightAt, pads) {
  const rng = makeRng(4242);
  const mb = new MeshBuilder();
  const boxes = [];
  const sites = [];
  for (let s = 600; s < PATH_LENGTH - 400; s += 820) {
    const p = pathPoint(s);
    const side = sites.length % 2 ? 1 : -1;
    const w = canyonHalfWidth(s);
    sites.push([p.x - p.dz * side * (w * 0.82), p.z + p.dx * side * (w * 0.82), p.dx, p.dz, 7]);
  }
  sites.push([-520, -3700, 0, -1, 14], [560, -4300, 0, -1, 14], [1050, -4600, 0, -1, 10], [2100, -5800, 0, -1, 12]);
  const roofCols = [PALETTE.amber, PALETTE.cyan, PALETTE.magenta];
  for (const [cx, cz, dx, dz, count] of sites) {
    for (let k = 0; k < count; k++) {
      const along = (rng() - 0.5) * 160, across = (rng() - 0.5) * 60;
      const x = cx + dx * along - dz * across, z = cz + dz * along + dx * across;
      const sx = 6 + rng() * 9, sz = 6 + rng() * 9, hgt = 8 + rng() * rng() * 34;
      let gmin = Infinity;
      for (const [ox, oz] of [[-sx, -sz], [sx, -sz], [-sx, sz], [sx, sz]]) gmin = Math.min(gmin, heightAt(x + ox, z + oz));
      if (gmin < 1) continue;
      if (pads.some((pad) => Math.hypot(x - pad.cx, z - pad.cz) < pad.halfLength + 60 && Math.abs(-(x - pad.cx) * pad.dirZ + (z - pad.cz) * pad.dirX) < 110)) continue;
      const roof = roofCols[Math.floor(rng() * 3)];
      const min = [x - sx, gmin - 2, z - sz], max = [x + sx, gmin + hgt, z + sz];
      mb.box(min, max, [0.05, 0.04, 0.12], 0, scale3(roof, 1.4), roof, 0.9);
      boxes.push({ min, max });
    }
  }
  return { mesh: renderer.createMesh(mb.toArray()), boxes };
}

function scale3(c, k) {
  return [c[0] * k, c[1] * k, c[2] * k];
}
