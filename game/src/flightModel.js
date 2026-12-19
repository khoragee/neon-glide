// Flight model: thrust, drag, lift from angle of attack with a stall, gravity, banked turns, fuel burn and damage.
import { add, sub, scale, addScaled, dot, cross, length, normalize, rotateAxis, clamp, damp } from './math.js';

export const G = 9.81;
export const STALL_SPEED = 40; // m/s, about 78 kt
export const KT = 1.94384; // m/s -> knots
const LIFT_C = 0.0307; // lift accel per (m/s)^2 per radian of angle of attack
const STALL_AOA = 0.27;
const MAX_G = 6;
const MAX_THRUST = 21;
const DRAG_K = 0.00128;

export function createAircraftState(pos, forward, speed) {
  const f = normalize(forward);
  const r = normalize(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  return {
    pos: [...pos], vel: scale(f, speed), f, u, r,
    throttle: 0.6, fuel: 100, fuelMax: 100, burnScale: 1, hull: 1,
    aoa: 0, stall: false, stallWarn: false, gLoad: 1,
    onGround: false, boostGlow: 0, shake: 0,
  };
}

export function speedOf(s) {
  return length(s.vel);
}

// Attitude helpers in degrees for the HUD.
export function headingDeg(s) {
  const h = (Math.atan2(s.f[0], -s.f[2]) * 180) / Math.PI;
  return (h + 360) % 360;
}
export function pitchDeg(s) {
  return (Math.asin(clamp(s.f[1], -1, 1)) * 180) / Math.PI;
}
export function bankDeg(s) {
  return (Math.atan2(-s.r[1], s.u[1]) * 180) / Math.PI;
}
export function verticalSpeed(s) {
  return s.vel[1];
}

function rotateBasis(s, axis, ang) {
  s.f = rotateAxis(s.f, axis, ang);
  s.u = rotateAxis(s.u, axis, ang);
  s.r = rotateAxis(s.r, axis, ang);
}

function orthonormalize(s) {
  s.f = normalize(s.f);
  s.r = normalize(cross(s.f, s.u));
  s.u = normalize(cross(s.r, s.f));
}

// Lift coefficient curve: linear up to the stall angle, then it falls away.
function liftCurve(aoa) {
  const a = Math.abs(aoa);
  const cl = a < STALL_AOA ? a : STALL_AOA * Math.max(0.35, 1 - (a - STALL_AOA) * 3);
  return Math.sign(aoa) * cl;
}

// controls: pitch, roll, yaw in [-1, 1] (pitch +1 = nose up, roll +1 = right), throttle delta, boost impulse.
export function stepFlight(s, c, dt, rng) {
  const speed = Math.max(length(s.vel), 0.1);
  const vdir = scale(s.vel, 1 / speed);
  const authority = 0.6 + 0.4 * clamp(speed / 70, 0, 1);
  const damage = 1 - s.hull;

  s.throttle = clamp(s.throttle + c.throttleDelta * dt * 0.7, 0, 1);
  if (s.fuel <= 0) s.throttle = 0;

  // Control rotations in the body frame.
  rotateBasis(s, s.r, c.pitch * 1.25 * authority * dt);
  rotateBasis(s, s.f, c.roll * 2.5 * authority * dt);
  rotateBasis(s, s.u, -c.yaw * 0.45 * authority * dt);
  if (Math.abs(c.roll) < 0.05) {
    const bank = Math.atan2(-s.r[1], s.u[1]);
    if (Math.abs(bank) < 1.2) rotateBasis(s, s.f, -Math.sin(bank) * 0.4 * dt);
  }
  // Damage makes the airframe buffet.
  if (damage > 0.05 && rng) {
    const j = damage * damage * 0.9 * dt * (1 + speed / 80);
    rotateBasis(s, s.r, (rng() - 0.5) * j);
    rotateBasis(s, s.f, (rng() - 0.5) * j * 1.5);
  }

  // Fly-by-wire trim: the nose weathervanes to the flight path plus the angle of attack that holds 1 g.
  const uPerp = normalize(sub(s.u, scale(vdir, dot(s.u, vdir))));
  const trimAoa = clamp(G / (LIFT_C * speed * speed * Math.max(s.u[1], 0.35)), 0, STALL_AOA * 0.95);
  const target = normalize(add(scale(vdir, Math.cos(trimAoa)), scale(uPerp, Math.sin(trimAoa))));
  const axis = cross(s.f, target);
  const sinA = length(axis);
  if (sinA > 1e-5) rotateBasis(s, scale(axis, 1 / sinA), Math.asin(Math.min(sinA, 1)) * damp(3.2, dt));
  orthonormalize(s);

  // Angle of attack measured in the pitch plane.
  const aoa = Math.atan2(-dot(vdir, s.u), dot(vdir, s.f));
  s.aoa = aoa;
  let lift = LIFT_C * speed * speed * liftCurve(aoa);
  lift = clamp(lift, -MAX_G * G * 0.5, MAX_G * G);
  s.gLoad = lift / G;
  s.stall = Math.abs(aoa) > STALL_AOA || speed < STALL_SPEED * 0.92;
  s.stallWarn = s.stall || speed < STALL_SPEED * 1.12 || Math.abs(aoa) > STALL_AOA * 0.88;

  const thrust = s.throttle * MAX_THRUST * (0.55 + 0.45 * s.hull);
  const drag = DRAG_K * speed * speed * (1 + damage * 0.6) + Math.abs(lift * aoa) * 0.22;

  let acc = scale(s.f, thrust);
  acc = addScaled(acc, s.u, lift);
  acc = addScaled(acc, vdir, -drag);
  acc[1] -= G;
  s.vel = addScaled(s.vel, acc, dt);

  // Side force from the fins: a little of any sideslip is turned back toward the nose.
  const sp = length(s.vel);
  const side = dot(s.vel, s.r);
  s.vel = addScaled(s.vel, s.r, -side * damp(0.4, dt));
  s.vel = scale(normalize(s.vel), sp);
  s.pos = addScaled(s.pos, s.vel, dt);

  // Fuel burns with throttle (and boosts, handled by the caller).
  s.fuel = Math.max(0, s.fuel - (0.25 + 1.25 * s.throttle) * s.burnScale * dt);
  s.boostGlow = Math.max(0, s.boostGlow - dt * 1.8);
  return s;
}

// Speed burst along the nose; on-beat boosts are much stronger.
export function applyBoost(s, amount, fuelCost) {
  if (s.fuel <= 0) return false;
  s.vel = addScaled(s.vel, s.f, amount);
  s.fuel = Math.max(0, s.fuel - fuelCost);
  s.boostGlow = 1;
  return true;
}

// Rolling on the runway after touchdown: wheels hold height, brakes slow the aircraft.
export function stepGroundRoll(s, groundY, dt) {
  s.throttle = Math.max(0, s.throttle - dt);
  const flat = normalize([s.f[0], 0, s.f[2]]);
  s.f = normalize(add(s.f, scale(sub(flat, s.f), damp(4, dt))));
  s.u = normalize(add(s.u, scale(sub([0, 1, 0], s.u), damp(4, dt))));
  orthonormalize(s);
  const sp = Math.max(0, length([s.vel[0], 0, s.vel[2]]) - 7 * dt);
  s.vel = scale(flat, sp);
  s.pos = addScaled(s.pos, s.vel, dt);
  s.pos[1] = groundY;
  return sp;
}

export { sub, add, scale, dot, length, normalize };
