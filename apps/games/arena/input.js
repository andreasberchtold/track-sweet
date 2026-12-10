// Steering: WASD or arrow keys, or drag anywhere on the game (touch or
// mouse) for a joystick that appears under the finger. Other keys are passed
// to onCommand(code) (Esc, I, E, ...); it returns true when it used the key.

import { keyDirection, stickDirection } from './logic.js';

const STICK_MAX = 50; // pixels for full speed

export function createInput({ surface, stickBase, stickKnob, onCommand }) {
  const pressed = new Set();
  let pointer = null; // { id, x, y, dx, dy }

  function onKeyDown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return;
    if (!/^(Arrow|Key[WASD]$)/.test(event.code) && onCommand(event.code, event)) {
      event.preventDefault();
      return;
    }
    if (/^(INPUT|BUTTON)$/.test(event.target.tagName) && /^(Enter|Space)$/.test(event.code)) return;
    if (/^(Arrow|Key[WASD]$|Space)/.test(event.code)) event.preventDefault();
    pressed.add(event.code);
  }
  const onKeyUp = (event) => pressed.delete(event.code);
  const clear = () => {
    pressed.clear();
    endPointer();
  };

  function onPointerDown(event) {
    if (pointer || event.button > 0) return;
    if (event.target.closest('button, a, input, .ar-overlay, .ar-minimap')) return; // taps on buttons stay taps
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, dy: 0 };
    surface.setPointerCapture?.(event.pointerId);
    const box = surface.getBoundingClientRect();
    stickBase.style.left = `${event.clientX - box.left}px`;
    stickBase.style.top = `${event.clientY - box.top}px`;
    stickKnob.style.transform = 'translate(-50%, -50%)';
    stickBase.hidden = false;
  }
  function onPointerMove(event) {
    if (!pointer || event.pointerId !== pointer.id) return;
    pointer.dx = event.clientX - pointer.x;
    pointer.dy = event.clientY - pointer.y;
    const length = Math.hypot(pointer.dx, pointer.dy);
    const k = length > STICK_MAX ? STICK_MAX / length : 1;
    stickKnob.style.transform = `translate(calc(-50% + ${pointer.dx * k}px), calc(-50% + ${pointer.dy * k}px))`;
  }
  function endPointer(event) {
    if (event && pointer && event.pointerId !== pointer.id) return;
    pointer = null;
    stickBase.hidden = true;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clear);
  surface.addEventListener('pointerdown', onPointerDown);
  surface.addEventListener('pointermove', onPointerMove);
  surface.addEventListener('pointerup', endPointer);
  surface.addEventListener('pointercancel', endPointer);

  return {
    /** { x, z }, length 0..1; the stick wins over the keys while dragging. */
    direction() {
      if (pointer) return stickDirection(pointer.dx, pointer.dy, STICK_MAX);
      return keyDirection(pressed);
    },
    clear,
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clear);
    },
  };
}
