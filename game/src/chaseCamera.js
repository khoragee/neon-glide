// Smooth chase camera: behind and above the aircraft, lags a little, never dips into the terrain.
import { addScaled, add, sub, normalize, scale, damp, mix3, length, mat4LookAt, mat4Perspective, mat4Multiply, mat4Invert } from './math.js';

export function createChaseCamera() {
  return { pos: null, look: null, up: [0, 1, 0], fov: 62, shake: 0, distance: 27, height: 9.5 };
}

export function updateChaseCamera(cam, s, groundAt, dt, rng, snap = false) {
  const flatUp = [0, 1, 0];
  // Lean with the aircraft only while it is upright, so loops and rolls never swing the camera under it.
  const upBlend = s.u[1] > 0.2 ? normalize(mix3(flatUp, s.u, 0.3)) : flatUp;
  // Follow the nose, but flatten it a little so steep climbs and dives keep the horizon in view.
  const back = normalize(mix3(s.f, normalize([s.f[0], 0, s.f[2]]), Math.abs(s.f[1]) > 0.95 ? 0 : 0.25));
  const target = addScaled(addScaled(s.pos, back, -cam.distance), upBlend, cam.height);
  const look = addScaled(addScaled(s.pos, s.f, 30), s.u, 1.5);
  if (!cam.pos || snap) {
    cam.pos = target;
    cam.look = look;
  }
  cam.pos = mix3(cam.pos, target, damp(6, dt));
  cam.look = mix3(cam.look, look, damp(12, dt));
  cam.up = normalize(mix3(cam.up, s.u[1] > 0.2 ? normalize(mix3(flatUp, s.u, 0.3)) : flatUp, damp(5, dt)));
  // Keep the camera, and the line from it to the aircraft, above the ground.
  for (let i = 0; i <= 4; i++) {
    const p = mix3(cam.pos, s.pos, i / 5);
    const g = groundAt(p[0], p[2]) + 4;
    if (p[1] < g) cam.pos[1] += (g - p[1]) * (1 - i / 5);
  }
  const shake = cam.shake;
  if (shake > 0 && rng) {
    cam.pos = add(cam.pos, [(rng() - 0.5) * shake, (rng() - 0.5) * shake, (rng() - 0.5) * shake]);
  }
  // Wider view at high speed.
  const sp = length(s.vel);
  cam.fov += ((58 + Math.min(sp, 140) * 0.09) - cam.fov) * damp(2, dt);
}

export function cameraMatrices(cam, aspect) {
  const view = mat4LookAt(cam.pos, cam.look, cam.up);
  const proj = mat4Perspective((cam.fov * Math.PI) / 180, aspect, 1.5, 22000);
  const viewProj = mat4Multiply(proj, view);
  return { view, proj, viewProj, invViewProj: mat4Invert(viewProj) };
}

export { sub, scale };
