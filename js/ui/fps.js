// Performance panel shared by the game, the VFX showroom and the stress test.
// Shows frame rate and frame times, what limits them, what the processor and the graphics card
// spend on a frame, memory, draw calls and triangles. A click on the draw calls lists where they
// come from, and one on the limit the stages of a frame and what happened in the slow ones.
// The last line colours the picture by the layers that are drawn over each other.
// F3 toggles the panel; the choices are saved, except for the colours. While it is hidden, nothing is measured.
import { GpuTimer, canvasSamples, gpuMemory, trackGpuWork } from '../render/gpu-cost.js';
import { PART_NAMES, Refresh, STAGE, STAGE_NAMES, frameCost, limitOf, part, partOf, timeShadows } from '../render/frame-cost.js';
import { LAYER_COLOURS } from '../render/overdraw-scale.js';
import { measureWith } from '../render/measure.js';
import { frameGraph, overdrawKey, whyTable } from './frame-table.js';
import { DrawList } from '../render/draw-list.js';
import { drawTable } from './draw-table.js';

const KEY = 'emberwake.fps.v1', LIST_KEY = 'emberwake.fps.draws.v1', WHY_KEY = 'emberwake.fps.why.v1';
const WINDOW_MS = 500;
const MB = 2 ** 20;

let el = null, visible = true, reports = null;
let layers = null, layersKey, layersView; // the last line, if the page has a view to show
let toggle, table, limit, why, graph, text, listed = false, explained = false;
const open = new Set(); // the groups of the list that show what is in them

const read = (key) => { try { return localStorage.getItem(key); } catch { return null; /* storage unavailable */ } };
const save = (key, value) => { try { localStorage.setItem(key, value); } catch { /* storage unavailable */ } };
const saveList = () => save(LIST_KEY, JSON.stringify({ listed, open: [...open] }));

function ensureOverlay(parent) {
  if (el) return;
  visible = read(KEY) !== 'off';
  try { const kept = JSON.parse(read(LIST_KEY)); listed = !!kept?.listed; for (const name of kept?.open || []) open.add(name); } catch { /* not ours */ }
  explained = read(WHY_KEY) === 'open';
  el = document.createElement('div');
  el.id = 'performance'; // pages make room for it by this name
  el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9999;padding:3px 7px;border-radius:4px;' +
    'font:11px/1.35 ui-monospace,Consolas,monospace;color:#cfe;background:rgba(0,0,0,.55);' +
    'pointer-events:none;white-space:pre;user-select:none';
  el.hidden = !visible;
  parent.appendChild(el);
  // From the top: each list with the line that opens it, and the other numbers. So a line stays where it is when its list opens.
  table = drawTable(el, open, saveList);
  toggle = opener('Draw calls ', 'List where the draw calls come from', () => { listed = !listed; saveList(); });
  why = whyTable(el);
  limit = opener('Limited by ', 'List the stages of a frame, and what happened in slow ones', () => { explained = !explained; save(WHY_KEY, explained ? 'open' : 'closed'); });
  graph = frameGraph(el);
  text = document.createElement('div');
  el.appendChild(text);
  expand();
  addEventListener('keydown', (e) => {
    if (e.key !== 'F3') return;
    e.preventDefault();
    visible = !visible;
    el.hidden = !visible;
    save(KEY, visible ? 'on' : 'off');
    if (!visible && layersView?.on) { layersView.on = false; expand(); } // or nobody would know how to get the picture back
    listen();
  });
  // Nothing is drawn in a tab that is not looked at. That is no slow frame.
  document.addEventListener?.('visibilitychange', () => frameCost.stop());
  listen();
}
function opener(name, title, press) {
  const button = document.createElement('button');
  button.type = 'button';
  button.title = title;
  button.style.cssText = 'display:block;margin:0;padding:0;border:0;background:none;box-shadow:none;min-width:0;min-height:0;font:inherit;color:inherit;text-align:left;cursor:pointer;pointer-events:auto';
  button.onmousedown = (e) => e.preventDefault(); // or it would keep the keyboard, and the space bar press it again
  button.onclick = () => { press(); expand(); };
  button.textContent = name;
  el.appendChild(button);
  return button;
}
const arrow = (on) => on ? '▾' : '▴';
function expand() {
  el.style.background = `rgba(0,0,0,${listed || explained || layersView?.on ? 0.8 : 0.55})`;
  // Side by side they would not fit on the screen.
  table.el.style.height = `min(${explained ? 24 : 45}vh,280px)`;
  why.el.style.height = `min(${listed ? 32 : 50}vh,420px)`;
  for (const [button, list, on] of [[toggle, table.el, listed], [limit, why.el, explained], [layers, layersKey, !!layersView?.on]]) {
    if (!button) continue;
    list.hidden = !on;
    button.setAttribute('aria-expanded', String(on));
    button.textContent = button.textContent.replace(/[▴▾]$/, '') + arrow(on);
  }
}
function offerLayers(view) {
  layersView = view;
  if (!view || layers) return;
  layersKey = overdrawKey(el, LAYER_COLOURS);
  layers = opener('Overdraw ', 'Colour the picture by the layers that are drawn over each other', () => { layersView.on = !layersView.on; });
  expand();
}
/** Have the browser tell what scripts and the layout of the page took in long frames, as long as the panel is there to show it. */
function listen() {
  reports?.disconnect();
  reports = null;
  if (!visible || !globalThis.PerformanceObserver?.supportedEntryTypes?.includes('long-animation-frame')) return;
  reports = new PerformanceObserver((list) => { for (const entry of list.getEntries()) frameCost.longFrame(entry); });
  reports.observe({ type: 'long-animation-frame' });
}

/** Run work that happens between frames, such as a step of the simulation, and count it as processor time. */
export function countWork(work) {
  const from = frameCost.mark();
  try { return work(); } finally { frameCost.between(STAGE.SIMULATION, from); }
}

const NONE = 'not available';
const cost = (ms, frame) => `${ms.toFixed(1)} ms per frame (${Math.round(100 * ms / frame)}%)`;
const mean = (records, of) => records.reduce((sum, r) => sum + of(r), 0) / records.length;
const typical = (records, of) => part(records.map(of), 0.5);
const megabytes = (bytes) => `${Math.round(bytes / MB).toLocaleString('en-US')} MB`;

/**
 * Mounts the overlay once (repeat calls reuse it) for a THREE.WebGLRenderer, and an OverdrawView of it to switch on and off.
 * Call begin(now) first in every animation frame, with the rAF timestamp, and end() when all is drawn.
 * Between the two nothing else may time the card.
 */
export function mountFps(renderer, { parent = document.body, overdraw = null } = {}) {
  ensureOverlay(parent);
  offerLayers(overdraw);
  const gl = renderer.getContext(), work = trackGpuWork(gl), refresh = new Refresh();
  const timer = new GpuTimer(gl, PART_NAMES.length), draws = new DrawList(renderer, work, (count, source) => frameCost.firstUse(count, source));
  timeShadows(renderer);
  measureWith(frameCost); // from now on the drawing code is measured too
  frameCost.work = work;
  frameCost.onStage = (stage) => timer.part(partOf(stage));
  let start = 0, frames = 0, measuring = false, detailed = false, display = '';
  const LIMITS = {
    cpu: (stages) => `CPU (${STAGE_NAMES[stages.indexOf(Math.max(...stages))].toLowerCase()})`,
    gpu: (_, parts) => parts ? `GPU (${PART_NAMES[parts.indexOf(Math.max(...parts))].toLowerCase()})` : 'GPU',
    screen: () => `screen, ${Math.round(1000 / refresh.ms)} Hz`,
    other: () => 'work outside of the frame',
    unknown: () => timer.supported ? 'measuring' : 'GPU or other work',
  };
  const show = (span, now) => {
    const fps = frames * 1000 / span, frame = span / frames, card = timer.take(), parts = timer.takeParts(), { calls, shadows, triangles } = draws.total;
    const heap = performance.memory?.usedJSHeapSize, held = gpuMemory(gl);
    const shown = frameCost.last(), latest = shown.slice(-frames), timed = shown.slice(-frames - 10).filter((r) => r.gpu >= 0);
    const usual = { frame: typical(latest, (r) => r.ms), cpu: typical(latest, (r) => r.cpu), gpu: timed.length ? typical(timed, (r) => r.gpu) : null };
    refresh.learn(shown.map((r) => r.ms));
    const stages = STAGE_NAMES.map((_, i) => mean(latest, (r) => r.stages[i])), pace = typical(shown, (r) => r.ms);
    frameCost.typical = pace;
    limit.textContent = `Limited by: ${LIMITS[limitOf({ ...usual, refresh: refresh.ms })](stages, parts)} ${arrow(explained)}`;
    graph(shown, frameCost.hitches, refresh.ms, pace);
    el.style.color = fps >= 50 ? '#cfe' : fps >= 30 ? '#fd8' : '#f99';
    toggle.textContent = `Draw calls: ${calls} + ${shadows} for shadows ${arrow(listed)}`;
    if (layers) {
      const seen = layersView.sample();
      layers.textContent = `Overdraw${seen ? `: ${seen.mean.toFixed(1)} layers per pixel, up to ${seen.most}` : ''} ${arrow(layersView.on)}`;
    }
    const samples = canvasSamples(gl);
    text.textContent = [
      `Triangles: ${triangles.toLocaleString('en-US')}`,
      `Picture: ${gl.drawingBufferWidth} × ${gl.drawingBufferHeight}, ratio ${+(renderer.getPixelRatio?.() ?? 1).toFixed(2)}${samples === null ? '' : `, ${samples || 'no'} samples`}`,
      `Frames per second: ${fps.toFixed(0)}`,
      `Average frame time: ${frame.toFixed(1)} ms`,
      `Slowest frame: ${Math.max(...shown.map((r) => r.ms)).toFixed(1)} ms`,
      `CPU: ${cost(mean(latest, (r) => r.cpu), frame)}`,
      `GPU: ${!timer.supported ? NONE : card === null ? 'measuring' : cost(card, frame)}`,
      `JavaScript memory: ${heap ? megabytes(heap) : NONE}`,
      `GPU memory: ${held === null ? 'not counted' : `about ${megabytes(held)}`}`,
    ].join('\n');
    if (listed && detailed) table.show(draws.groups());
    if (explained) why.show(stages, parts, timer.supported, frameCost.hitches, now);
  };
  return {
    begin(now) {
      if (!visible) { frameCost.stop(); display = ''; return; }
      const on = `${globalThis.screen?.width}x${globalThis.screen?.height}`;
      if (on !== display) { display = on; refresh.reset(); frameCost.stop(); frameCost.forget(); } // perhaps one with another pace
      if (frameCost.open) frames++; else { start = now; frames = 0; }
      frameCost.begin(now);
      measuring = true;
      if (frames && now - start >= WINDOW_MS) {
        frameCost.stage(STAGE.PANEL);
        show(now - start, now);
        start = now; frames = 0;
        frameCost.stage(STAGE.REST);
      }
      draws.begin(detailed = listed);
      timer.begin(frameCost.open, explained ? partOf(STAGE.REST) : -1);
    },
    end() {
      if (!measuring) return;
      timer.end();
      draws.end();
      frameCost.end();
      measuring = false;
    },
  };
}
