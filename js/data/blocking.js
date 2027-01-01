// @ts-check
/** @import { Being, Fixture, Thing, WorldObject } from './types.js' */
// What keeps creatures from walking where it is. Everything on a map is of some kind, and every kind has a row of data with `block`:
// the ground in tiles.js, the objects of the game in objects.js, and all the rest here. Ask blocks(), and never go by the name of a kind.
//
// Two things are no mark of a kind: a step that is too high (CLIMB in gameplay/map.js), and the body of a creature, which is in the way of all
// others but not in its own (`footprint` there).
import { KIND } from './enums.js';
import { OBJECTS } from './objects.js';

/** What is only scenery, on the land and in and around houses. Smaller than `from`, in metres from the middle to the side, it is stepped over. */
const fixtures = /** @satisfies {Record<string, Fixture>} */ ({
  // what the painter of the land puts there, see render/vfx/meadow.js. The stones of the campaign are kept below the limit: there a boulder is an object
  boulder: { n: 'Boulder', block: true, from: 0.36 },
  crystal: { n: 'Crystal', block: true, from: 0.36 },
  spar: { n: 'Crystal', block: true, from: 0.36 },
  thorn: { n: 'Thorns', block: true, from: 0.36 },
  stalagmite: { n: 'Stalagmite', block: true, from: 0.36 },
  cliff: { n: 'Cliff', block: true }, // the wall itself, on cells that are tooSteep(), see gameplay/walking.js
  stone: { n: 'Pebbles', block: false },
  grass: { n: 'Grass', block: false },
  herb: { n: 'Herbs', block: false },
  flower: { n: 'Flowers', block: false },
  lupine: { n: 'Lupines', block: false },
  pad: { n: 'Lily Pads', block: false },
  // what belongs to a house, see blueprints/house.js. Chests are objects
  chimney: { n: 'Chimney', block: true },
  hearth: { n: 'Hearth', block: true },
  bed: { n: 'Bed', block: true },
  table: { n: 'Table', block: true },
  bench: { n: 'Bench', block: true },
  shelf: { n: 'Shelf', block: true },
  stool: { n: 'Stool', block: false },
  rug: { n: 'Rug', block: false },
  barrel: { n: 'Barrel', block: true },
  crate: { n: 'Crate', block: true },
  sack: { n: 'Sack', block: true },
  woodpile: { n: 'Woodpile', block: true },
  shrub: { n: 'Shrub', block: false },
});
/** @type {Record<keyof typeof fixtures, Fixture>} */
export const FIXTURES = fixtures;
/** Those who stand still for good are in the way like a thing. @satisfies {Record<string, Being>} */
export const BEINGS = {
  npc: { block: true },
  player: { block: false },
  enemy: { block: false },
};

/** The row of a thing: { kind: 'object' | 'fixture', type }, or a creature by its kind. @type {(e: Thing) => Fixture | WorldObject | Being | undefined} */
export const rowOf = (e) => (e.kind === KIND.OBJECT ? OBJECTS[e.type] : e.kind === KIND.FIXTURE ? FIXTURES[e.type] : BEINGS[e.kind]);
/**
 * Does it keep creatures from standing where it is? `half` is how far it goes to its side, if it comes in many sizes.
 * Without `half`, or without a limit in the row, the comparison is false and the mark alone decides.
 * @param {Thing} e
 */
export function blocks(e) {
  const row = /** @type {Fixture | undefined} */ (rowOf(e));
  return !!row?.block && !(/** @type {number} */ (e.half) < /** @type {number} */ (row.from));
}
