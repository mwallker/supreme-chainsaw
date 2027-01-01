// What one has chosen for the pointers (ui/glass-pointers.js) in the editor of the interface page. It is kept in the browser, so that the game
// and the playground show the same pointers. Only what differs from the usual is kept.
import { POINTER_SIZE, SIGNS, signOf } from './glass-pointers.js';

export const KEY = 'emberwake.pointers.v1';
export const SIZES = [32, 40, 48, 64];
/** The limits of the numbers, each [least, most]. `x` and `y` move a sign right and down from where the reference has it. */
export const LIMITS = { arrow: [60, 130], x: [-150, 20], y: [-150, 20], size: [50, 130] };

const within = (value, [least, most]) => (Number.isFinite(value) ? Math.round(Math.min(most, Math.max(least, value))) : undefined);
/**
 * Choices read from anything, with whatever is unknown, out of bounds or as usual left out.
 * @returns {{ size?: number, arrow?: number, signs?: Record<string, { over?: boolean, x?: number, y?: number, size?: number }> }}
 */
export function checkedChoices(data) {
  const out = {}, signs = {}, arrow = within(data?.arrow, LIMITS.arrow);
  if (SIZES.includes(data?.size) && data.size !== POINTER_SIZE) out.size = data.size;
  if (arrow !== undefined && arrow !== 100) out.arrow = arrow;
  for (const kind of SIGNS) {
    const own = data?.signs?.[kind], usual = signOf(kind), kept = {};
    if (typeof own?.over === 'boolean' && own.over !== usual.over) kept.over = own.over;
    for (const id of ['x', 'y', 'size']) { const value = within(own?.[id], LIMITS[id]); if (value !== undefined && value !== usual[id]) kept[id] = value; }
    if (Object.keys(kept).length) signs[kind] = kept;
  }
  if (Object.keys(signs).length) out.signs = signs;
  return out;
}
export function readChoices() {
  try { return checkedChoices(JSON.parse(localStorage.getItem(KEY))); } catch { return {}; } // no storage, or nothing of use in it
}
export function keepChoices(choices) {
  try { if (Object.keys(choices).length) localStorage.setItem(KEY, JSON.stringify(choices)); else localStorage.removeItem(KEY); } catch { /* no storage */ }
}
