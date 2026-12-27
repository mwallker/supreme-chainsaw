// The part of the performance panel that says why frames take their time: a graph of the last frames, and a list with the stages of a
// frame and with what happened in the slow ones. All numbers come from render/frame-cost.js.
import { FRAMES, PART_NAMES, STAGE_NAMES, causesOf } from '../render/frame-cost.js';

const make = (tag, style, parent, text = '') => { const el = document.createElement(tag); el.style.cssText = style; el.textContent = text; parent?.appendChild(el); return el; };
const write = (el, text) => { if (el.textContent !== text) el.textContent = text; };
const WIDE = 278, HIGH = 44;
const LINES = [['cpu', 'CPU', '#3987e5'], ['gpu', 'GPU', '#d95926']]; // told apart by colour-blind people too, on a dark ground
const SLOW = '#fab219', FRAME = '#cfe5';

/** The last frames, the newest on the right: how long each was, and what the processor and the card needed for it. Point at one to read it. */
export function frameGraph(parent) {
  const box = make('div', `width:${WIDE}px;pointer-events:auto;margin:2px 0`, parent);
  const legend = make('div', 'height:15px;overflow:hidden;text-overflow:ellipsis', box), key = make('div', 'display:flex;gap:10px', legend), reading = make('div', 'overflow:hidden;text-overflow:ellipsis', legend);
  for (const [name, colour] of [['Frame', FRAME], ...LINES.map(([, n, c]) => [n, c]), ['Slow frame', SLOW]]) {
    const item = make('span', '', key);
    make('span', `display:inline-block;width:8px;height:8px;margin-right:4px;border-radius:2px;background:${colour}`, item);
    make('span', '', item, name);
  }
  const canvas = make('canvas', `display:block;width:${WIDE}px;height:${HIGH}px`, box), pen = canvas.getContext?.('2d');
  let frames = [], held = false;
  reading.hidden = true;
  const step = WIDE / FRAMES, left = () => WIDE - frames.length * step;
  canvas.onmousemove = ({ offsetX }) => {
    const r = frames[Math.floor((offsetX - left()) / step)];
    held = true; // the frames stay where they are while one is read
    key.style.display = r ? 'none' : 'flex'; reading.hidden = !r;
    if (r) write(reading, `${r.ms.toFixed(1)} ms: CPU ${r.cpu.toFixed(1)}, GPU ${r.gpu < 0 ? '?' : r.gpu.toFixed(1)}`);
  };
  canvas.onmouseleave = () => { held = false; key.style.display = 'flex'; reading.hidden = true; };
  /** `records` in order of time, `slow` those that count as slow, `refresh` the time between two pictures of the screen and `typical` the usual frame. */
  return (records, slow, refresh, typical) => {
    if (!pen || held) return;
    frames = records.map(({ ms, cpu, gpu }, i) => ({ ms, cpu, gpu, slow: slow.includes(records[i]) }));
    const scale = globalThis.devicePixelRatio || 1, top = Math.max(4 * refresh, 2 * typical), y = (ms) => HIGH - HIGH * Math.min(1, ms / top);
    if (canvas.width !== Math.round(WIDE * scale)) { canvas.width = Math.round(WIDE * scale); canvas.height = Math.round(HIGH * scale); }
    pen.setTransform(scale, 0, 0, scale, 0, 0);
    pen.clearRect(0, 0, WIDE, HIGH);
    frames.forEach((r, i) => {
      pen.fillStyle = r.slow ? SLOW : FRAME;
      const wide = r.slow ? 3 : step;
      pen.fillRect(left() + i * step, y(r.ms), wide, HIGH - y(r.ms));
    });
    pen.strokeStyle = '#fff6'; pen.lineWidth = 1; // the pace of the screen
    pen.beginPath(); pen.moveTo(0, y(refresh)); pen.lineTo(WIDE, y(refresh)); pen.stroke();
    pen.lineWidth = 1.5;
    for (const [what, , colour] of LINES) {
      pen.strokeStyle = colour;
      pen.beginPath();
      let on = false;
      frames.forEach((r, i) => {
        if (r[what] < 0 || r.slow) { on = false; return; } // no answer from the card, or a line that would hide the slow frame
        const x = left() + (i + 0.5) * step, at = Math.min(HIGH - 1, y(r[what]));
        if (on) pen.lineTo(x, at); else pen.moveTo(x, at);
        on = true;
      });
      pen.stroke();
    }
  };
}

/** What the colours of the overdraw view mean, see render/overdraw.js. */
export function overdrawKey(parent, colours) {
  const el = make('div', `width:${WIDE}px;margin:4px 0`, parent);
  make('div', '', el, 'Layers drawn at each pixel');
  make('div', `height:10px;border:1px solid #cfe6;background:linear-gradient(90deg,${colours.map(([, colour]) => colour).join()})`, el);
  const scale = make('div', 'display:flex;justify-content:space-between', el);
  colours.forEach(([n], i) => make('span', '', scale, i === colours.length - 1 ? `${n}+` : String(n)));
  make('div', 'opacity:.75', el, 'CPU and GPU times include this view');
  return el;
}

const ROW = 'display:grid;grid-template-columns:1fr 62px;gap:0 6px;text-align:right';
/** The list: the stages of the processor, the parts of the card, and the slow frames with what happened in them. */
export function whyTable(parent) {
  const el = make('div', `height:min(50vh,420px);width:${WIDE}px;overflow-y:auto;overscroll-behavior:contain;pointer-events:auto;scrollbar-width:thin;scrollbar-color:#cfe6 transparent;padding-right:6px;margin:4px 0;border-top:1px solid #cfe6;border-bottom:1px solid #cfe6`, parent);
  const head = (name, unit) => { const row = make('div', ROW + ';margin-top:3px;opacity:.75', el); make('span', 'text-align:left', row, name); return make('span', '', row, unit); };
  const lines = (names) => names.map((name) => { const row = make('div', ROW, el); row.hidden = true; row.style.display = 'none'; make('span', 'text-align:left', row, name); return { row, value: make('span', '', row) }; });
  // What a page does not have, such as the minimap in the showroom, never takes a line. What it has keeps its line, so that nothing jumps.
  const fill = (rows, means) => rows.forEach(({ row, value }, i) => {
    if (row.hidden && means?.[i] >= 0.005) { row.hidden = false; row.style.display = 'grid'; }
    if (!row.hidden) write(value, means ? means[i].toFixed(2) : '-');
  });
  head('CPU', 'ms'); const stages = lines(STAGE_NAMES);
  const card = head('GPU', 'ms'), parts = lines(PART_NAMES);
  head('Slow frames', '');
  const none = make('div', '', el, 'None so far'), slow = make('div', '', el), rows = [];
  /** `cpu` and `gpu` are averages for each stage and part, `gpu` null if there are none, and `hitches` the slow frames, the latest first. */
  const show = (cpu, gpu, supported, hitches, now) => {
    fill(stages, cpu); fill(parts, gpu);
    write(card, supported ? 'ms' : 'unknown');
    none.hidden = hitches.length > 0;
    hitches.forEach((r, i) => {
      rows[i] ||= (() => { const row = make('div', 'margin-bottom:3px', slow); return { title: make('div', '', row), causes: make('div', 'opacity:.75;padding-left:12px;white-space:normal;overflow-wrap:anywhere', row) }; })();
      write(rows[i].title, `${Math.round(r.ms)} ms, ${ago(now - r.start)}`);
      write(rows[i].causes, causesOf(r).join('; '));
    });
  };
  return { el, show };
}
const ago = (ms) => ms < 60000 ? `${Math.round(ms / 1000)} s ago` : `${Math.round(ms / 60000)} min ago`;
