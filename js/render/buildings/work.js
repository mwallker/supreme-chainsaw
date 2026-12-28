import { TASK } from '../enums.js';
import { bakeJoints } from './joints.js';
import { keep, recall } from './keepsake.js';
import { paint } from './painter.js';

/** Do one task of a workshop.js. `rest` is called between the parts of a long one. Returns {result, move}: `move` lists buffers that can be handed over. */
export async function perform(task,rest=()=>{}) {
  if (task.kind===TASK.BAKE) {
    const baked = bakeJoints(task.house,task.turn,task.of);
    return {result:baked, move:[baked.data.buffer,baked.spots.buffer]};
  }
  if (task.kind===TASK.KEEP) return {result:await keep(task.size,task.textures), move:[]};
  if (task.kind===TASK.RECALL) {
    const kept = await recall(task.size);
    return {result:kept, move:Object.values(kept || {}).map(d=>d.buffer)};
  }
  const result = [], move = [];
  for (const id of task.list) {
    result.push(...await paint(id,task.size));
    await rest();
  }
  for (const {data,color,normal} of result) for (const d of [data,color?.data,normal?.data]) if (d) move.push(d.buffer);
  return {result, move};
}
