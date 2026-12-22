// Frame counter overlay shared by the game and the VFX showroom.
// Shows average FPS, average and worst frame time over a short window, and
// optional extra text (draw calls etc.). F3 toggles it; the choice is saved.
const KEY = 'emberwake.fps.v1';
const WINDOW_MS = 500;

let el = null, visible = true;

function ensureOverlay(parent) {
  if (el) return;
  try { visible = localStorage.getItem(KEY) !== 'off'; } catch { /* storage unavailable */ }
  el = document.createElement('div');
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9999;padding:3px 7px;border-radius:4px;' +
    'font:11px/1.35 ui-monospace,Consolas,monospace;color:#cfe;background:rgba(0,0,0,.55);' +
    'pointer-events:none;white-space:pre;user-select:none';
  el.hidden = !visible;
  parent.appendChild(el);
  addEventListener('keydown', (e) => {
    if (e.key !== 'F3') return;
    e.preventDefault();
    visible = !visible;
    el.hidden = !visible;
    try { localStorage.setItem(KEY, visible ? 'on' : 'off'); } catch { /* storage unavailable */ }
  });
}

// Mounts the overlay once (repeat calls reuse it) and returns a tick function.
// Call tick(now) once per animation frame with the rAF timestamp.
export function mountFps({ extra, parent = document.body } = {}) {
  ensureOverlay(parent);
  let prev = 0, start = 0, frames = 0, worst = 0;
  return function tick(now) {
    if (prev) { frames++; worst = Math.max(worst, now - prev); } else start = now;
    prev = now;
    const span = now - start;
    if (span < WINDOW_MS || !frames) return;
    if (visible) {
      const fps = frames * 1000 / span;
      el.style.color = fps >= 50 ? '#cfe' : fps >= 30 ? '#fd8' : '#f99';
      const more = extra ? extra() : '';
      el.textContent = `Frames per second: ${fps.toFixed(0)}\nAverage frame time: ${(span / frames).toFixed(1)} ms\nSlowest frame: ${worst.toFixed(1)} ms` + (more ? `\n${more}` : '');
    }
    start = now; frames = 0; worst = 0;
  };
}
