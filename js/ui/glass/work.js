import { planGlass } from './plan.js';
import { paintGlass } from './paint.js';
import { planClose, planWindow, windowRoom } from './window.js';
import { edgeOf, planSheet, planTile } from './tile.js';

/** A task with a `cut` is a square, a `sheet` has no frame, `close` is a round button with a cross, a `window` is one with its title, and any other is a frame. */
const planOf = (task) => (task.sheet ? planSheet(task) : task.close ? planClose(task) : task.window ? planWindow(task) : task.cut ? planTile(task) : planGlass(task));
/** Where there is room for content. */
export const roomIn = (task) => (task.sheet || task.close ? { x: 0, y: 0 } : task.window ? windowRoom(task) : (task.cut ? edgeOf(task) : planGlass(task)).content);

/** Plans and paints one frame, on the page or in glass-thread.js. The task has the options of both. */
export function perform(task) {
  const picture = paintGlass(planOf(task), task);
  return { result: picture, move: [picture.data.buffer] };
}
