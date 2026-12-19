// Crash effects: the glider breaks into tumbling triangle shards with a fireball, plus the crash message.
import { MeshBuilder } from './meshBuilder.js';
import { GLIDER_TRIANGLES, localToWorld } from './aircraft.js';
import { PALETTE } from './palette.js';
import { add, sub, scale, rotateAxis, normalize, addScaled } from './math.js';
import { KT } from './flightModel.js';

export function crashMessage(cause, speed) {
  return `CRASHED: ${cause} at ${Math.round(speed * KT)} kt`;
}

export function createDebris(renderer) {
  const shards = [];
  const mesh = renderer.createMesh(new Float32Array(0), true);

  function explode(s, particles, rng, groundAt) {
    shards.length = 0;
    for (const [a, b, c, col, em, edge] of GLIDER_TRIANGLES) {
      const wa = localToWorld(s, a), wb = localToWorld(s, b), wc = localToWorld(s, c);
      const centre = scale(add(add(wa, wb), wc), 1 / 3);
      const vel = add(scale(s.vel, 0.35), [(rng() - 0.5) * 40, 10 + rng() * 30, (rng() - 0.5) * 40]);
      shards.push({
        centre, vel, axis: normalize([rng() - 0.5, rng() - 0.5, rng() - 0.5]), spin: (rng() - 0.5) * 14,
        local: [sub(wa, centre), sub(wb, centre), sub(wc, centre)], col, em: Math.max(em, 0.4), edge, ground: groundAt,
      });
    }
    for (let i = 0; i < 260; i++) {
      const dir = normalize([rng() - 0.5, rng() * 0.8, rng() - 0.5]);
      const col = i % 3 === 0 ? PALETTE.magenta : i % 3 === 1 ? PALETTE.amber : PALETTE.white;
      particles.spawn(s.pos, add(scale(dir, 15 + rng() * 55), scale(s.vel, 0.2)), col, 1, 3 + rng() * 6, 0.8 + rng() * 1.8, 0.4, 1.2);
    }
  }

  function update(dt) {
    const mb = new MeshBuilder();
    for (const sh of shards) {
      sh.vel[1] -= 9.81 * dt;
      sh.centre = addScaled(sh.centre, sh.vel, dt);
      const g = sh.ground(sh.centre[0], sh.centre[2]) + 0.4;
      if (sh.centre[1] < g) {
        sh.centre[1] = g;
        sh.vel = [sh.vel[0] * 0.5, Math.abs(sh.vel[1]) * 0.3, sh.vel[2] * 0.5];
        sh.spin *= 0.6;
      }
      sh.local = sh.local.map((p) => rotateAxis(p, sh.axis, sh.spin * dt));
      mb.tri(add(sh.centre, sh.local[0]), add(sh.centre, sh.local[1]), add(sh.centre, sh.local[2]), sh.col, sh.em, sh.edge);
    }
    mesh.update(mb.toArray());
  }

  return { explode, update, mesh, shards, clear: () => { shards.length = 0; mesh.update(new Float32Array(0)); } };
}
