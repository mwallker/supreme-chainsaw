import { TASK } from '../enums.js';
import { bakeJoints } from '../buildings/joints.js';
import { paintAshlarBand } from './paint/ashlar.js';
import { paintPiece } from './paint/sheet.js';

/** Do one task of the masonry's workshop (see buildings/workshop.js): paint a band of the ashlar or a piece of the sheet, or bake the joints of a model. */
export async function perform(task) {
  if (task.kind === TASK.BAKE) {
    const baked = bakeJoints(task.house, task.turn, task.of);
    return { result: baked, move: [baked.data.buffer, baked.spots.buffer] };
  }
  const done = task.band !== undefined ? { band: task.band, ...paintAshlarBand(task.band, task.size) } : paintPiece(task.piece, task.size);
  return { result: done, move: [done.color.buffer, done.normal.buffer] };
}
