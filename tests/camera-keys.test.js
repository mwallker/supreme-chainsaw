// WASD in the playground: the directions follow the view, a diagonal is no faster, and the camera stays over the land.
import assert from 'node:assert/strict';
import { mountCameraKeys } from '../js/ui/camera-keys.js';

const page = new EventTarget(), cam = { x: 0, y: 0, yaw: 0, zoom: 1 };
const move = mountCameraKeys(cam, { left: -20, right: 20, top: -20, bottom: 20 }, page);
const send = (type, code, more = {}) => {
  const ev = Object.assign(new Event(type, { cancelable: true }), { code }, more);
  if (more.on) Object.defineProperty(ev, 'target', { value: more.on });
  page.dispatchEvent(ev);
  return ev;
};
const near = (x, y, what) => assert.ok(Math.hypot(cam.x - x, cam.y - y) < 1e-9, `${what}: ${cam.x}, ${cam.y}`);
const walk = (codes, dt = 1) => {
  cam.x = cam.y = 0;
  codes.forEach((c) => send('keydown', c));
  const moved = move(dt);
  codes.forEach((c) => send('keyup', c));
  return moved;
};

assert.equal(move(1), false, 'no key, no movement');
// The camera stands at +z of its aim when yaw is 0, and at +x after a quarter turn.
assert.equal(walk(['KeyW']), true); near(0, -14, 'W goes away from the viewer');
walk(['KeyD']); near(14, 0, 'D goes to the right');
cam.yaw = Math.PI / 2;
walk(['KeyW']); near(-14, 0, 'W after a quarter turn');
walk(['KeyD']); near(0, -14, 'D after a quarter turn');
cam.yaw = 0;
walk(['KeyW', 'KeyD']); assert.ok(Math.abs(Math.hypot(cam.x, cam.y) - 14) < 1e-9, 'a diagonal is as fast');
assert.equal(walk(['KeyA', 'KeyD']), false, 'opposite keys cancel out');
cam.zoom = 2; walk(['KeyS']); near(0, 7, 'slower close up'); cam.zoom = 1;
walk(['KeyA'], 9); near(-20, 0, 'the camera stops at the edge');

assert.equal(move(1), false, 'released keys do nothing');
send('keydown', 'KeyW'); page.dispatchEvent(new Event('blur'));
assert.equal(move(1), false, 'leaving the window releases the keys');
for (const more of [{ ctrlKey: true }, { on: { tagName: 'INPUT', type: 'number' } }, { on: { tagName: 'TEXTAREA' } }]) {
  assert.equal(send('keydown', 'KeyS', more).defaultPrevented, false);
  assert.equal(move(1), false, 'shortcuts and typing are left alone');
}
assert.equal(send('keydown', 'KeyS', { on: { tagName: 'SELECT' } }).defaultPrevented, true, 'a list must not jump to a letter');
assert.equal(move(1), true);
console.log('camera keys: ok');
