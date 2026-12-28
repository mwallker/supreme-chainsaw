// @ts-check
/** @import { Tile } from './types.js' */
import { idsOf } from './enums.js';
export const T = { DEEP: 0, SHALLOW: 1, SAND: 2, GRASS: 3, FOREST: 4, DIRT: 5, ROCKY: 6, MOUNTAIN: 7, FLOOR: 8, WALL: 9, ASH: 10, LAVA: 11 };
export const TILE_ID = idsOf(T);
/** `block` says whether the ground itself keeps creatures out, see blocking.js. @type {Tile[]} */
export const TILES = [
  { n: 'Deep Water', c: '#1f4f7c', block: true, water: true },
  { n: 'Shallows', c: '#3a7fae', block: false, water: true },
  { n: 'Sand', c: '#cbb47a', block: false },
  { n: 'Grass', c: '#4f7d3b', block: false },
  { n: 'Forest Floor', c: '#355d2c', block: false },
  { n: 'Dirt Road', c: '#8c6c45', block: false },
  { n: 'Rocky Ground', c: '#7b7568', block: false },
  { n: 'Mountain', c: '#4a4540', block: true, sight: true },
  { n: 'Wooden Floor', c: '#7b5534', block: false },
  { n: 'Wall', c: '#38322d', block: true, sight: true },
  { n: 'Ash', c: '#6d6a68', block: false },
  { n: 'Lava', c: '#e8541a', block: true, lava: true },
];
