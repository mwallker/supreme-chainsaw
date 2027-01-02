// The part of the performance panel that says why frames take their time: a graph of the last frames, and a list with the stages of a
// frame and with what happened in the slow ones. All numbers come from render/frame-cost.js.
import { FRAMES, PART_NAMES, STAGE_NAMES, causesOf } from '../render/frame-cost.js';
import { styled } from './tools/styled.js';
import { ELEMENT } from '../platform/enums.js';
import { drawGraph } from '../platform/canvas.js';

const WIDE = 278, HIGH = 44;
const LINES = [['cpu', 'CPU', '#3987e5'], ['gpu', 'GPU', '#d95926']]; // told apart by colour-blind people too, on a dark ground
const SLOW = '#fab219', FRAME = '#cfe5';

/** The last frames, the newest on the right: how long each was, and what the processor and the card needed for it. Point at one to read it. */
export function frameGraph(parent) {
  const box = styled(ELEMENT.BOX, `width:${WIDE}px;pointer-events:auto;margin:2px 0`, parent);
  const legend = styled(ELEMENT.BOX, 'height:15px;overflow:hidden;text-overflow:ellipsis', box), key = styled(ELEMENT.BOX, 'display:flex;gap:10px', legend), reading = styled(ELEMENT.BOX, 'overflow:hidden;text-overflow:ellipsis', legend);
  for (const [name, colour] of [['Frame', FRAME], ...LINES.map(([, n, c]) => [n, c]), ['Slow frame', SLOW]]) {
    const item = styled(ELEMENT.TEXT, '', key);
    styled(ELEMENT.TEXT, `display:inline-block;width:8px;height:8px;margin-right:4px;border-radius:2px;background:${colour}`, item);
    styled(ELEMENT.TEXT, '', item, name);
  }
  const canvas = styled(ELEMENT.CANVAS, `display:block;width:${WIDE}px;height:${HIGH}px`, box);
  let frames = [], held = false;
  reading.set({ hidden: true });
  const step = WIDE / FRAMES, left = () => WIDE - frames.length * step;
  const read = (r) => { key.setStyle('display', r ? 'none' : 'flex'); reading.set({ hidden: !r }); };
  canvas.onHover(({ x }) => {
    const r = frames[Math.floor((x - left()) / step)];
    held = true; // the frames stay where they are while one is read
    read(r);
    if (r) reading.setText(`${r.ms.toFixed(1)} ms: CPU ${r.cpu.toFixed(1)}, GPU ${r.gpu < 0 ? '?' : r.gpu.toFixed(1)}`);
  }, () => { held = false; read(null); });
  /** `records` in order of time, `slow` those that count as slow, `refresh` the time between two pictures of the screen and `typical` the usual frame. */
  return (records, slow, refresh, typical) => {
    if (held) return;
    frames = records.map(({ ms, cpu, gpu }, i) => ({ ms, cpu, gpu, slow: slow.includes(records[i]) }));
    const top = Math.max(4 * refresh, 2 * typical), y = (ms) => HIGH - HIGH * Math.min(1, ms / top);
    const bars = frames.map((r, i) => ({ x: left() + i * step, y: y(r.ms), width: r.slow ? 3 : step, height: HIGH - y(r.ms), color: r.slow ? SLOW : FRAME }));
    const lines = [{ color: '#fff6', width: 1, parts: [[[0, y(refresh)], [WIDE, y(refresh)]]] }]; // the pace of the screen
    for (const [what, , color] of LINES) {
      const parts = [];
      let on = false;
      frames.forEach((r, i) => {
        if (r[what] < 0 || r.slow) { on = false; return; } // no answer from the card, or a line that would hide the slow frame
        if (!on) parts.push([]);
        parts.at(-1).push([left() + (i + 0.5) * step, Math.min(HIGH - 1, y(r[what]))]);
        on = true;
      });
      lines.push({ color, width: 1.5, parts });
    }
    drawGraph(canvas, { width: WIDE, height: HIGH, bars, lines });
  };
}

/** What the colours of the overdraw view mean, see render/overdraw.js. */
export function overdrawKey(parent, colours) {
  const el = styled(ELEMENT.BOX, `width:${WIDE}px;margin:4px 0`, parent);
  styled(ELEMENT.BOX, '', el, 'Layers drawn at each pixel');
  styled(ELEMENT.BOX, `height:10px;border:1px solid #cfe6;background:linear-gradient(90deg,${colours.map(([, colour]) => colour).join()})`, el);
  const scale = styled(ELEMENT.BOX, 'display:flex;justify-content:space-between', el);
  colours.forEach(([n], i) => styled(ELEMENT.TEXT, '', scale, i === colours.length - 1 ? `${n}+` : String(n)));
  styled(ELEMENT.BOX, 'opacity:.75', el, 'CPU and GPU times include this view');
  return el;
}

const ROW = 'display:grid;grid-template-columns:1fr 62px;gap:0 6px;text-align:right';
/** The list: the stages of the processor, the parts of the card, and the slow frames with what happened in them. */
export function whyTable(parent) {
  const el = styled(ELEMENT.BOX, `height:min(50vh,420px);width:${WIDE}px;overflow-y:auto;overscroll-behavior:contain;pointer-events:auto;scrollbar-width:thin;scrollbar-color:#cfe6 transparent;padding-right:6px;margin:4px 0;border-top:1px solid #cfe6;border-bottom:1px solid #cfe6`, parent);
  const head = (name, unit) => { const row = styled(ELEMENT.BOX, ROW + ';margin-top:3px;opacity:.75', el); styled(ELEMENT.TEXT, 'text-align:left', row, name); return styled(ELEMENT.TEXT, '', row, unit); };
  const lines = (names) => names.map((name) => { const row = styled(ELEMENT.BOX, ROW, el); row.set({ hidden: true }).setStyle('display', 'none'); styled(ELEMENT.TEXT, 'text-align:left', row, name); return { row, value: styled(ELEMENT.TEXT, '', row) }; });
  // What a page does not have, such as the minimap in the showroom, never takes a line. What it has keeps its line, so that nothing jumps.
  const fill = (rows, means) => rows.forEach(({ row, value }, i) => {
    if (row.hidden && means?.[i] >= 0.005) row.set({ hidden: false }).setStyle('display', 'grid');
    if (!row.hidden) value.setText(means ? means[i].toFixed(2) : '-');
  });
  head('CPU', 'ms'); const stages = lines(STAGE_NAMES);
  const card = head('GPU', 'ms'), parts = lines(PART_NAMES);
  head('Slow frames', '');
  const none = styled(ELEMENT.BOX, '', el, 'None so far'), slow = styled(ELEMENT.BOX, '', el), rows = [];
  /** `cpu` and `gpu` are averages for each stage and part, `gpu` null if there are none, and `hitches` the slow frames, the latest first. */
  const show = (cpu, gpu, supported, hitches, now) => {
    fill(stages, cpu); fill(parts, gpu);
    card.setText(supported ? 'ms' : 'unknown');
    none.set({ hidden: hitches.length > 0 });
    hitches.forEach((r, i) => {
      rows[i] ||= (() => { const row = styled(ELEMENT.BOX, 'margin-bottom:3px', slow); return { title: styled(ELEMENT.BOX, '', row), causes: styled(ELEMENT.BOX, 'opacity:.75;padding-left:12px;white-space:normal;overflow-wrap:anywhere', row) }; })();
      rows[i].title.setText( `${Math.round(r.ms)} ms, ${ago(now - r.start)}`);
      rows[i].causes.setText(causesOf(r).join('; '));
    });
  };
  return { el, show };
}
const ago = (ms) => ms < 60000 ? `${Math.round(ms / 1000)} s ago` : `${Math.round(ms / 60000)} min ago`;
