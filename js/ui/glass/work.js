import { planGlass } from './plan.js';
import { paintGlass } from './paint.js';

/** Plans and paints one frame, on the page or in glass-thread.js. The task has the options of both. */
export function perform(task) {
  const picture = paintGlass(planGlass(task), task);
  return { result: picture, move: [picture.data.buffer] };
}
