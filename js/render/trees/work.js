import { TASK } from '../enums.js';
import { growTree } from './grow.js';
import { paintSpecies } from './painter.js';

/** Do one task for trees, for a workshop.js of the buildings. Returns {result, move}: `move` lists buffers that can be handed over. */
export async function perform(task) {
  if (task.kind===TASK.PAINT) {
    const result = paintSpecies(task.species,task.wide);
    return {result, move:[result.data.buffer]};
  }
  const result = task.levels.map(level=>growTree(task.plan,level));
  return {result, move:result.flatMap(m=>[m.position,m.normal,m.uv,m.tone,m.sway,m.index].map(d=>d.buffer))};
}
