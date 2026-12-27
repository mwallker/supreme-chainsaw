// Performance panel shared by the game, the VFX showroom and the stress test.
// Shows frame rate and frame times over a short window, what the processor and the graphics card
// spend on a frame, memory, draw calls and triangles. A click on the draw calls lists where they
// come from. F3 toggles the panel; both choices are saved. While it is hidden, nothing is measured.
import { GpuTimer, gpuMemory } from '../render/gpu-cost.js';
import { DrawList } from '../render/draw-list.js';
import { drawTable } from './draw-table.js';

const KEY = 'emberwake.fps.v1', LIST_KEY = 'emberwake.fps.draws.v1';
const WINDOW_MS = 500;
const MB = 2 ** 20;

let el = null, visible = true, busy = 0;
let toggle, table, text, listed = false;
const open = new Set(); // the groups of the list that show what is in them

const read = (key) => { try { return localStorage.getItem(key); } catch { return null; /* storage unavailable */ } };
const save = (key, value) => { try { localStorage.setItem(key, value); } catch { /* storage unavailable */ } };
const saveList = () => save(LIST_KEY, JSON.stringify({ listed, open: [...open] }));

function ensureOverlay(parent) {
  if (el) return;
  visible = read(KEY) !== 'off';
  try { const kept = JSON.parse(read(LIST_KEY)); listed = !!kept?.listed; for (const name of kept?.open || []) open.add(name); } catch { /* not ours */ }
  el = document.createElement('div');
  el.id = 'performance'; // pages make room for it by this name
  el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9999;padding:3px 7px;border-radius:4px;' +
    'font:11px/1.35 ui-monospace,Consolas,monospace;color:#cfe;background:rgba(0,0,0,.55);' +
    'pointer-events:none;white-space:pre;user-select:none';
  el.hidden = !visible;
  parent.appendChild(el);
  // From the top: the list, the line that opens it, and the other numbers. So the line stays where it is when the list opens.
  table = drawTable(el, open, saveList);
  toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.title = 'List where the draw calls come from';
  toggle.style.cssText = 'display:block;margin:0;padding:0;border:0;background:none;box-shadow:none;min-width:0;min-height:0;font:inherit;color:inherit;text-align:left;cursor:pointer;pointer-events:auto';
  toggle.onmousedown = (e) => e.preventDefault(); // or it would keep the keyboard, and the space bar press it again
  toggle.onclick = () => { listed = !listed; saveList(); expand(); };
  el.appendChild(toggle);
  toggle.textContent = 'Draw calls ';
  text = document.createElement('div');
  el.appendChild(text);
  expand();
  addEventListener('keydown', (e) => {
    if (e.key !== 'F3') return;
    e.preventDefault();
    visible = !visible;
    el.hidden = !visible;
    save(KEY, visible ? 'on' : 'off');
  });
}
function expand() {
  table.el.hidden = !listed;
  el.style.background = `rgba(0,0,0,${listed ? 0.8 : 0.55})`;
  toggle.setAttribute('aria-expanded', String(listed));
  toggle.textContent = toggle.textContent.replace(/[▴▾]$/, '') + (listed ? '▾' : '▴');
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
  const gl = renderer.getContext(), timer = new GpuTimer(gl), draws = new DrawList(renderer);
  let prev = 0, start = 0, frames = 0, worst = 0, from = null, detailed = false;
  const show = (span) => {
    const fps = frames * 1000 / span, frame = span / frames, card = timer.take(), { calls, shadows, triangles } = draws.total;
    const heap = performance.memory?.usedJSHeapSize, held = gpuMemory(gl);
    el.style.color = fps >= 50 ? '#cfe' : fps >= 30 ? '#fd8' : '#f99';
    toggle.textContent = `Draw calls: ${calls} + ${shadows} for shadows ${listed ? '▾' : '▴'}`;
    text.textContent = [
      `Triangles: ${triangles.toLocaleString('en-US')}`,
      `Frames per second: ${fps.toFixed(0)}`,
      `Average frame time: ${frame.toFixed(1)} ms`,
      `Slowest frame: ${worst.toFixed(1)} ms`,
      `CPU: ${cost(busy / frames, frame)}`,
      `GPU: ${!timer.supported ? NONE : card === null ? 'measuring' : cost(card, frame)}`,
      `JavaScript memory: ${heap ? megabytes(heap) : NONE}`,
      `GPU memory: ${held === null ? 'not counted' : `about ${megabytes(held)}`}`,
    ].join('\n');
    if (listed && detailed) table.show(draws.groups());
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
      draws.begin(detailed = listed);
      timer.begin();
    },
    end() {
      if (from === null) return;
      timer.end();
      draws.end();
      busy += performance.now() - from;
      from = null;
    },
  };
}
