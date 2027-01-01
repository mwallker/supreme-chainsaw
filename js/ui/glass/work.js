import { planBar } from './bar.js';
import { planGlass } from './plan.js';
import { paintGlass } from './paint.js';
import { planClose, planPlate, planWindow, windowRoom } from './window.js';
import { edgeOf, planSheet, planTile } from './tile.js';

/** A task with a `cut` is a square, a `sheet` has no frame, `close` is a round button with a cross, a `plate` is for the buttons and fields in a window, a `window` is one with its title, a `part` belongs to a progress bar, and any other is a frame. */
const planOf = (task) => (task.part ? planBar(task) : task.sheet ? planSheet(task) : task.close ? planClose(task) : task.plate ? planPlate(task) : task.window ? planWindow(task) : task.cut ? planTile(task) : planGlass(task));
/** Where there is room for content. */
export const roomIn = (task) => (task.part || task.sheet || task.close || task.plate ? { x: 0, y: 0 } : task.window ? windowRoom(task) : (task.cut ? edgeOf(task) : planGlass(task)).content);

/** Plans and paints one frame, on the page or in glass-thread.js. The task has the options of both. */
export function perform(task) {
  const picture = paintGlass(planOf(task), task);
  return { result: picture, move: [picture.data.buffer] };
}
