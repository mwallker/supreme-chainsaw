// @ts-check
/** @import { ObjectId, TargetId } from './types.js' */
// What the things on a map are to whoever points at them. The ring round a target (render/target-ring.js) takes
// its colour from here. The pointers (ui/cursors.js) have the colours of docs/ui-style/pointers.webp.
import { KIND, TARGET } from './enums.js';
import { OBJECT, OBJECTS } from './objects.js';

/** @type {Record<TargetId, { n: string, color: string }>} */
export const TARGETS = {
  enemy: { n: 'Enemy', color: '#e8503f' },
  ally: { n: 'Member of the party', color: '#64b4f0' },
  npc: { n: 'Someone to talk to', color: '#86d068' },
  loot: { n: 'Something to open or to take', color: '#f5c84c' },
  gather: { n: 'Something to gather, chop or mine', color: '#5fd0b4' },
  use: { n: 'Something to use', color: '#f3ead6' },
  break: { n: 'Something to push, throw or smash', color: '#e8935a' },
  hazard: { n: 'Something dangerous', color: '#c78bf0' },
};

/** @typedef {{ kind: string, type?: string, dead?: boolean, picked?: number, items?: unknown[] }} Pointed */
/** What `e` is to whoever points at it, or null if there is nothing to do with it. @type {(e: Pointed) => TargetId | null} */
export function targetOf(e) {
  if (e.kind === KIND.PLAYER) return TARGET.ALLY;
  if (e.kind === KIND.NPC) return e.dead ? null : TARGET.NPC;
  if (e.kind === KIND.ENEMY) return !e.dead ? TARGET.ENEMY : e.items?.length ? TARGET.LOOT : null;
  if (e.kind !== KIND.OBJECT || e.type === OBJECT.BUSH && e.picked) return null;
  return OBJECTS[/** @type {ObjectId} */ (e.type)]?.target ?? null;
}
/** Which of the things on one cell counts: a living enemy before all else, as for a click, and then the first one. @type {<E extends Pointed>(list: E[]) => E | null} */
export const topTarget = (list) => list.find((e) => targetOf(e) === TARGET.ENEMY) || list.find((e) => targetOf(e)) || null;
