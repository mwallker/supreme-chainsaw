// Gives the page its pointers (ui/glass-pointers.js), one for each kind of target (data/targets.js), and says which one a canvas shows.
import { OUT_OF_REACH, picturing, POINTER_SIZE, POINTERS } from './glass-pointers.js';
import { readChoices } from './pointer-choices.js';
import { make } from './dom.js';

export { OUT_OF_REACH };

/** How long one may paint at a time: 4 ms, or a tenth of the time since the last piece where frames are slow. All pointers together take over half a second. */
const SLICE = 4, SHARE = .1, MOST = 40;
const rest = (go) => (window.requestIdleCallback ? requestIdleCallback(go, { timeout: 60 }) : setTimeout(go, 16));

/** Paints the pointers in the pauses between frames, the plain one first, and adds the rule of each when it is ready. */
function* rules(sheet) {
  const add = (rule) => sheet.insertRule(rule, sheet.cssRules.length), choices = readChoices();
  for (const kind of ['plain', ...POINTERS.filter((k) => k !== 'plain')]) {
    const { css } = yield* picturing(kind, choices.size ?? POINTER_SIZE, choices);
    if (kind === 'plain') add(`:root { --cursor: ${css('default')}; --cursor-press: ${css('pointer')}; }`);
    else add(`canvas[data-target=${kind}] { cursor: ${css('pointer')}; }`);
  }
}

let styled = false;
/** Gives the page its pointers, once. Until one is painted, the plain one or that of the system stands in for it. Text fields keep the usual bar. */
export function styleCursors() {
  if (styled) return;
  styled = true;
  const style = make('style');
  style.textContent = `:root { cursor: var(--cursor, default); }
:where(button, select, summary, label, input:is([type=range], [type=checkbox], [type=radio], [type=color])) { cursor: var(--cursor-press, pointer); }`;
  document.head.append(style);
  const work = rules(style.sheet);
  let last = performance.now();
  const go = () => {
    const now = performance.now(), end = now + Math.min(MOST, Math.max(SLICE, (now - last) * SHARE));
    last = now;
    while (performance.now() < end) if (work.next().done) return;
    rest(go);
  };
  rest(go);
}
/**
 * Returns set(kind), which says what lies under the pointer on `canvas`: one of TARGET, OUT_OF_REACH, or null. Styles written on the canvas itself come
 * first, such as the cross of the road editor.
 */
export function mountCursors(canvas) {
  styleCursors();
  delete canvas.dataset.target;
  let now = null;
  return (kind) => {
    if (kind === now) return;
    now = kind;
    if (kind) canvas.dataset.target = kind; else delete canvas.dataset.target;
  };
}
