// Moves the camera over the land with WASD, for pages without a character to follow. The game has its own keys in hud/input.js.
// Keys count by their place on the keyboard, so they also work in layouts that have other letters there.
const KEYS = { KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0] };
const SPEED = 14; // metres in a second at zoom 1, as in the game

/** Text and numbers are typed into these. Sliders, checkboxes and lists have no use for the letters. */
const typing = (el) => el?.isContentEditable || el?.tagName === 'TEXTAREA'
  || (el?.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'button', 'color'].includes(el.type));

/**
 * Mounts the keys for `cam` ({x, y, yaw, zoom}, where x and y are world x and z) and returns move(dt).
 * Call it once per frame with the seconds since the last one; it tells whether the camera has moved.
 * `bounds` ({left, right, top, bottom}, in metres) is where the camera has to stay.
 */
export function mountCameraKeys(cam, bounds, page = window) {
  const held = new Set();
  page.addEventListener('keydown', (ev) => {
    if (!KEYS[ev.code] || ev.ctrlKey || ev.metaKey || ev.altKey || typing(ev.target)) return;
    ev.preventDefault(); // a list in focus would jump to the entry that starts with the letter
    held.add(ev.code);
  });
  page.addEventListener('keyup', (ev) => held.delete(ev.code));
  page.addEventListener('blur', () => held.clear());
  return function move(dt) {
    let dx = 0, dy = 0;
    for (const code of held) { dx += KEYS[code][0]; dy += KEYS[code][1]; }
    if (!dx && !dy) return false;
    const step = SPEED * dt / cam.zoom / Math.hypot(dx, dy), sin = Math.sin(cam.yaw), cos = Math.cos(cam.yaw), { x, y } = cam;
    cam.x = Math.max(bounds.left, Math.min(bounds.right, x + (dx * cos + dy * sin) * step));
    cam.y = Math.max(bounds.top, Math.min(bounds.bottom, y + (dy * cos - dx * sin) * step));
    return cam.x !== x || cam.y !== y;
  };
}
