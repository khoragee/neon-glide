// The river canyon's centre line: a smooth curve through hand-placed points, sampled by arc length.

const CONTROL_POINTS = [
  [0, 6100], [0, 5400], [160, 4700], [-90, 4000], [-330, 3200], [-150, 2400], [210, 1700],
  [330, 1000], [90, 300], [-210, -400], [-270, -1100], [-40, -1700], [60, -2250], [0, -2700],
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
}

function buildSamples(step) {
  const pts = CONTROL_POINTS;
  const raw = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(i - 1, 0)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(i + 2, pts.length - 1)];
    for (let k = 0; k < 40; k++) raw.push(catmullRom(p0, p1, p2, p3, k / 40));
  }
  raw.push(pts[pts.length - 1]);
  // Resample at constant spacing.
  const out = [{ x: raw[0][0], z: raw[0][1], s: 0 }];
  let acc = 0, s = 0;
  for (let i = 1; i < raw.length; i++) {
    const dx = raw[i][0] - raw[i - 1][0], dz = raw[i][1] - raw[i - 1][1];
    const seg = Math.hypot(dx, dz);
    let t0 = 0;
    while (acc + seg * (1 - t0) >= step) {
      const need = step - acc;
      t0 += need / seg;
      s += step;
      out.push({ x: raw[i - 1][0] + dx * t0, z: raw[i - 1][1] + dz * t0, s });
      acc = 0;
    }
    acc += seg * (1 - t0);
  }
  for (let i = 0; i < out.length; i++) {
    const a = out[Math.max(i - 1, 0)], b = out[Math.min(i + 1, out.length - 1)];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    out[i].dx = (b.x - a.x) / l;
    out[i].dz = (b.z - a.z) / l;
  }
  return out;
}

const STEP = 12;
const SAMPLES = buildSamples(STEP);
export const PATH_LENGTH = SAMPLES[SAMPLES.length - 1].s;

// Point and unit direction on the centre line at arc length s.
export function pathPoint(s) {
  const f = Math.max(0, Math.min(PATH_LENGTH, s)) / STEP;
  const i = Math.min(Math.floor(f), SAMPLES.length - 2);
  const t = f - i;
  const a = SAMPLES[i], b = SAMPLES[i + 1];
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx: a.dx + (b.dx - a.dx) * t, dz: a.dz + (b.dz - a.dz) * t, s };
}

// Nearest centre-line distance and arc length for a ground point (brute force over a coarse pass, then refine).
export function nearestOnPath(x, z) {
  let best = Infinity, bi = 0;
  for (let i = 0; i < SAMPLES.length; i += 8) {
    const p = SAMPLES[i];
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < best) { best = d; bi = i; }
  }
  const lo = Math.max(0, bi - 10), hi = Math.min(SAMPLES.length - 1, bi + 10);
  for (let i = lo; i <= hi; i++) {
    const p = SAMPLES[i];
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < best) { best = d; bi = i; }
  }
  return { d: Math.sqrt(best), s: SAMPLES[bi].s };
}

// Half width of the canyon floor; a narrow gorge in the middle third (the Courier squeeze).
export function canyonHalfWidth(s) {
  const u = s / PATH_LENGTH;
  const narrow = smooth(0.42, 0.5, u) * (1 - smooth(0.7, 0.78, u));
  return 175 - 85 * narrow;
}

function smooth(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
