// Gives the page its pointers (ui/glass-pointers.js), one for each kind of target (data/targets.js), and says which one a canvas shows.
import { OUT_OF_REACH, picturing, POINTER_SIZE, POINTERS } from './glass-pointers.js';
import { readChoices } from './pointer-choices.js';
import { createStyleSheet } from '../platform/styles.js';
import { now, whenIdle } from '../platform/time.js';
import { wrap } from '../platform/view.js';

export { OUT_OF_REACH };

/** How long one may paint at a time: 4 ms, or a tenth of the time since the last piece where frames are slow. All pointers together take over half a second. */
const SLICE = 4, SHARE = .1, MOST = 40;

/** Paints the pointers in the pauses between frames, the plain one first, and adds the rule of each when it is ready. */
function* rules(add) {
  const choices = readChoices();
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
  const work = rules(createStyleSheet(`:root { cursor: var(--cursor, default); }
:where(button, select, summary, label, input:is([type=range], [type=checkbox], [type=radio], [type=color])) { cursor: var(--cursor-press, pointer); }`));
  let last = now();
  const go = () => {
    const start = now(), end = start + Math.min(MOST, Math.max(SLICE, (start - last) * SHARE));
    last = start;
    while (now() < end) if (work.next().done) return;
    whenIdle(go);
  };
  whenIdle(go);
}
/**
 * Returns set(kind), which says what lies under the pointer on `canvas`, an element or a view: one of TARGET, OUT_OF_REACH, or null. Styles written on the
 * canvas itself come first, such as the cross of the road editor.
 */
export function mountCursors(canvas) {
  styleCursors();
  const view = wrap(canvas).setData('target', undefined);
  let shown = null;
  return (kind) => {
    if (kind === shown) return;
    shown = kind;
    view.setData('target', kind || undefined);
  };
}
