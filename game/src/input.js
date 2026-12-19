// Keyboard and mouse. The mouse works as a virtual stick while the pointer is locked to the canvas.
import { clamp } from './math.js';

export function createInput(canvas) {
  const down = new Set();
  const pressed = new Set();
  const stick = { x: 0, y: 0 };
  let locked = false;

  window.addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (!down.has(e.code)) pressed.add(e.code);
    down.add(e.code);
  });
  window.addEventListener('keyup', (e) => down.delete(e.code));
  window.addEventListener('blur', () => down.clear());
  canvas.addEventListener('click', () => {
    if (canvas.requestPointerLock && !locked) canvas.requestPointerLock();
  });
  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === canvas;
    stick.x = stick.y = 0;
  });
  window.addEventListener('mousemove', (e) => {
    if (!locked) return;
    stick.x = clamp(stick.x + e.movementX / 220, -1, 1);
    stick.y = clamp(stick.y + e.movementY / 220, -1, 1);
  });
  window.addEventListener('mousedown', (e) => {
    if (locked && e.button === 0) pressed.add('Space');
  });

  const axis = (neg, pos) => (down.has(pos) ? 1 : 0) - (down.has(neg) ? 1 : 0);

  return {
    // Flight controls, each in [-1, 1]. W pushes the nose down, S pulls it up (stick convention).
    controls(dt) {
      // The virtual stick drifts back to centre so the mouse never sticks in a turn.
      const k = Math.exp(-1.6 * dt);
      stick.x *= k;
      stick.y *= k;
      return {
        pitch: clamp(axis('KeyW', 'KeyS') + axis('ArrowUp', 'ArrowDown') + stick.y, -1, 1),
        roll: clamp(axis('KeyA', 'KeyD') + axis('ArrowLeft', 'ArrowRight') + stick.x, -1, 1),
        yaw: axis('KeyQ', 'KeyE'),
        throttleDelta: (down.has('ShiftLeft') || down.has('ShiftRight') ? 1 : 0) - (down.has('ControlLeft') || down.has('ControlRight') ? 1 : 0),
      };
    },
    // One-shot key presses since the last call.
    take(code) {
      if (pressed.has(code)) {
        pressed.delete(code);
        return true;
      }
      return false;
    },
    clearPresses() {
      pressed.clear();
    },
    get mouseLocked() {
      return locked;
    },
  };
}
