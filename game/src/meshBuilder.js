// Collects flat-shaded triangles in the renderer's vertex layout (pos, normal, color+emissive, edge color, barycentric).
import { sub, cross, normalize, add, scale, rotateAxis } from './math.js';
import { MESH_STRIDE } from './renderer.js';

export class MeshBuilder {
  constructor() {
    this.data = [];
  }

  // hide: [ab, bc, ca] edges that should not draw a neon line (used for quad diagonals).
  tri(a, b, c, color, emissive = 0, edge = [0, 0, 0], hide = null) {
    const n = normalize(cross(sub(b, a), sub(c, a)));
    const off = hide ? [hide[1] ? 1 : 0, hide[2] ? 1 : 0, hide[0] ? 1 : 0] : [0, 0, 0];
    const bary = [
      [1 + off[0], off[1], off[2]],
      [off[0], 1 + off[1], off[2]],
      [off[0], off[1], 1 + off[2]],
    ];
    const verts = [a, b, c];
    for (let i = 0; i < 3; i++) {
      const v = verts[i];
      this.data.push(v[0], v[1], v[2], n[0], n[1], n[2], color[0], color[1], color[2], emissive,
        edge[0], edge[1], edge[2], bary[i][0], bary[i][1], bary[i][2]);
    }
  }

  // Quad a-b-c-d (counter-clockwise), drawn as two triangles with the diagonal hidden.
  quad(a, b, c, d, color, emissive = 0, edge = [0, 0, 0]) {
    this.tri(a, b, c, color, emissive, edge, [false, false, true]);
    this.tri(a, c, d, color, emissive, edge, [true, false, false]);
  }

  // Axis-aligned box from min corner to max corner.
  box(min, max, color, emissive = 0, edge = [0, 0, 0], topColor = null, topEmissive = null) {
    const [x0, y0, z0] = min, [x1, y1, z1] = max;
    const p = (x, y, z) => [x, y, z];
    const tc = topColor || color;
    const te = topEmissive ?? emissive;
    this.quad(p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), p(x0, y1, z0), tc, te, edge); // top
    this.quad(p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1), color, emissive, edge); // bottom
    this.quad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), color, emissive, edge); // +z
    this.quad(p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), color, emissive, edge); // -z
    this.quad(p(x1, y0, z1), p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), color, emissive, edge); // +x
    this.quad(p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), color, emissive, edge); // -x
  }

  // Box centred on c with half extents h, rotated by basis (right, up, back).
  orientedBox(c, h, basis, color, emissive = 0, edge = [0, 0, 0]) {
    const [r, u, b] = basis;
    const corner = (sx, sy, sz) => add(add(add(c, scale(r, sx * h[0])), scale(u, sy * h[1])), scale(b, sz * h[2]));
    const P = [];
    for (let i = 0; i < 8; i++) P.push(corner(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1));
    const faces = [[2, 3, 7, 6], [0, 4, 5, 1], [4, 6, 7, 5], [1, 3, 2, 0], [1, 5, 7, 3], [0, 2, 6, 4]];
    for (const f of faces) this.quad(P[f[0]], P[f[1]], P[f[2]], P[f[3]], color, emissive, edge);
  }

  // Torus around the local Z axis (ring facing +Z), low poly.
  torus(radius, tube, segs, sides, color, emissive, edge) {
    const pt = (i, j) => {
      const a = (i / segs) * Math.PI * 2, b = (j / sides) * Math.PI * 2;
      const rr = radius + Math.cos(b) * tube;
      return [Math.cos(a) * rr, Math.sin(a) * rr, Math.sin(b) * tube];
    };
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < sides; j++) {
        this.quad(pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1), color, emissive, edge);
      }
    }
  }

  // Octahedron spike used by hazard blocks and shards.
  octahedron(c, r, color, emissive, edge) {
    const P = [[r, 0, 0], [-r, 0, 0], [0, r, 0], [0, -r, 0], [0, 0, r], [0, 0, -r]].map((p) => add(c, p));
    const F = [[0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0], [4, 3, 0], [1, 3, 4], [5, 3, 1], [0, 3, 5]];
    for (const f of F) this.tri(P[f[0]], P[f[1]], P[f[2]], color, emissive, edge);
  }

  toArray() {
    return new Float32Array(this.data);
  }

  get vertexCount() {
    return this.data.length / MESH_STRIDE;
  }
}

export { rotateAxis };
