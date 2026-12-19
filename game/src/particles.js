// Additive glow points: engine trail, sparks, ring bursts, rain, plus static lights rebuilt every frame.
import { POINT_STRIDE } from './renderer.js';

const MAX = 6000;

export function createParticles() {
  const live = [];
  const buf = new Float32Array(MAX * POINT_STRIDE);
  let staticCount = 0;
  const staticBuf = new Float32Array(MAX * POINT_STRIDE);

  // pos, vel, colour, alpha, size, life seconds, gravity factor
  function spawn(pos, vel, col, alpha, size, life, gravity = 0, drag = 0.6) {
    if (live.length >= MAX - 1000) live.shift();
    live.push({ p: [...pos], v: [...vel], c: col, a: alpha, s: size, life, max: life, g: gravity, drag });
  }

  function addStatic(pos, col, alpha, size) {
    if (staticCount >= MAX) return;
    const o = staticCount * POINT_STRIDE;
    staticBuf[o] = pos[0]; staticBuf[o + 1] = pos[1]; staticBuf[o + 2] = pos[2];
    staticBuf[o + 3] = col[0]; staticBuf[o + 4] = col[1]; staticBuf[o + 5] = col[2];
    staticBuf[o + 6] = alpha; staticBuf[o + 7] = size;
    staticCount++;
  }

  function update(dt) {
    for (let i = live.length - 1; i >= 0; i--) {
      const q = live[i];
      q.life -= dt;
      if (q.life <= 0) { live.splice(i, 1); continue; }
      const k = Math.exp(-q.drag * dt);
      q.v[0] *= k; q.v[1] = q.v[1] * k - 9.81 * q.g * dt; q.v[2] *= k;
      q.p[0] += q.v[0] * dt; q.p[1] += q.v[1] * dt; q.p[2] += q.v[2] * dt;
    }
  }

  function draw(renderer) {
    let n = 0;
    for (const q of live) {
      const t = q.life / q.max;
      const o = n * POINT_STRIDE;
      buf[o] = q.p[0]; buf[o + 1] = q.p[1]; buf[o + 2] = q.p[2];
      buf[o + 3] = q.c[0]; buf[o + 4] = q.c[1]; buf[o + 5] = q.c[2];
      buf[o + 6] = q.a * t; buf[o + 7] = q.s * (0.5 + 0.5 * t);
      n++;
    }
    renderer.drawPoints(buf, n);
    renderer.drawPoints(staticBuf, staticCount);
    staticCount = 0;
  }

  function clear() {
    live.length = 0;
  }

  return { spawn, addStatic, update, draw, clear, live };
}
