import { planGlass } from './plan.js';
import { paintGlass } from './paint.js';
import { edgeOf, planTile } from './tile.js';

/** A task with a `cut` is a square, any other a frame. */
const planOf = (task) => (task.cut ? planTile(task) : planGlass(task));
/** Where there is room for content. */
export const roomIn = (task) => (task.cut ? edgeOf(task) : planGlass(task)).content;

/** Plans and paints one frame, on the page or in glass-thread.js. The task has the options of both. */
export function perform(task) {
  const picture = paintGlass(planOf(task), task);
  return { result: picture, move: [picture.data.buffer] };
}
