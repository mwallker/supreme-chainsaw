// Performance panel shared by the game, the VFX showroom and the stress test.
// Shows frame rate and frame times over a short window, what the processor and the graphics card
// spend on a frame, memory, draw calls and triangles. F3 toggles it; the choice is saved.
// While it is hidden, nothing is measured.
import { GpuTimer, gpuMemory } from '../render/gpu-cost.js';

const KEY = 'emberwake.fps.v1';
const WINDOW_MS = 500;
const MB = 2 ** 20;

let el = null, visible = true, busy = 0;

function ensureOverlay(parent) {
  if (el) return;
  try { visible = localStorage.getItem(KEY) !== 'off'; } catch { /* storage unavailable */ }
  el = document.createElement('div');
  el.id = 'performance'; // pages make room for it by this name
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

/** Run work that happens between frames, such as a step of the simulation, and count it as processor time. */
export function countWork(work) {
  const from = performance.now();
  try { return work(); } finally { busy += performance.now() - from; }
}

const NONE = 'not available';
const cost = (ms, frame) => `${ms.toFixed(1)} ms per frame (${Math.round(100 * ms / frame)}%)`;
const megabytes = (bytes) => `${Math.round(bytes / MB).toLocaleString('en-US')} MB`;

/**
 * Mounts the overlay once (repeat calls reuse it) for a THREE.WebGLRenderer.
 * Call begin(now) first in every animation frame, with the rAF timestamp, and end() when all is drawn.
 * Between the two nothing else may time the card.
 */
export function mountFps(renderer, { parent = document.body } = {}) {
  ensureOverlay(parent);
  const gl = renderer.getContext(), timer = new GpuTimer(gl);
  let prev = 0, start = 0, frames = 0, worst = 0, from = null;
  const show = (span) => {
    const fps = frames * 1000 / span, frame = span / frames, card = timer.take(), { calls, triangles } = renderer.info.render;
    const heap = performance.memory?.usedJSHeapSize, held = gpuMemory(gl);
    el.style.color = fps >= 50 ? '#cfe' : fps >= 30 ? '#fd8' : '#f99';
    el.textContent = [
      `Frames per second: ${fps.toFixed(0)}`,
      `Average frame time: ${frame.toFixed(1)} ms`,
      `Slowest frame: ${worst.toFixed(1)} ms`,
      `CPU: ${cost(busy / frames, frame)}`,
      `GPU: ${!timer.supported ? NONE : card === null ? 'measuring' : cost(card, frame)}`,
      `JavaScript memory: ${heap ? megabytes(heap) : NONE}`,
      `GPU memory: ${held === null ? 'not counted' : `about ${megabytes(held)}`}`,
      `Draw calls: ${calls}`,
      `Triangles: ${triangles.toLocaleString('en-US')}`,
    ].join('\n');
  };
  return {
    begin(now) {
      if (prev) { frames++; worst = Math.max(worst, now - prev); } else start = now;
      prev = now;
      const span = now - start;
      if (span >= WINDOW_MS && frames) {
        if (visible) show(span);
        start = now; frames = 0; worst = 0; busy = 0;
      }
      if (!visible) return;
      from = performance.now();
      timer.begin();
    },
    end() {
      if (from === null) return;
      timer.end();
      busy += performance.now() - from;
      from = null;
    },
  };
}
