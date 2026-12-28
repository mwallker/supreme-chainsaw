// @ts-check
/** @import { LevelId, Scenery } from './types.js' */
// What grows and stands in each level of the campaign. Change this file and start a new campaign, or go on to the next level, to see it.
//
// `woods` are the trees that are scattered over the land, by the ground they grow on: forest, meadow, ash or other.
//     density   how many of the square metres carry a tree, from 0 to 1
//     scale     [smallest, largest]. A tree of scale 1 is as high as in reality, 12 to 30 m when it is grown, see scale.js
//     mix       which trees, and `share` is how often each of them comes up
//
// `trees` are single ones on a chosen spot, on top of the woods. They block the way, burn and can be chopped like all others.
//     near      what x and z are measured from: 'start' (the middle of the village or of the first camp), 'exit', or the id of an
//               encounter in levels.js such as 'g3'. Without it they count from the corner of the map
//     x, z      metres to the east and to the south
//
// `houses` can be entered: their walls stop everyone, their doors open by themselves, and nobody walks through the furniture.
//     near, x, z   the middle of the house, measured like that of a tree
//     facing       the side that the door looks to: north, east, south or west, and `turn` degrees from there
//     seed         another house of the same kind. What is left out below follows it
//     skin         stone, timber, plaster or boards
//     roof         shingle or thatch.    storeys  1 or 2, and 2 is taller outside but has no upper floor yet
//     wing, leanTo, canopy, chimney, gables, and size, wear and ivy from 0 to 1: see docs/BUILDINGS.md
//     stores       what is kept inside, along the walls: chests and crates with their items as [id, how many]
// The large hall of the village is not among them. It has two floors to walk on, and is built in sim/worldgen.js.
//
// What a tree can be told, in both lists: `species` alder, birch, elm or pine. `shape` tall, broad, open, young, leaning, multi or aged; not
// every species has them all, see trees/species.js. `leaves` and `age` run from 0 to 1. A single one also takes `scale`, `seed` for another
// tree of the same kind, and `yaw` to turn it. What is left out follows the seed. The colours are those of the biome, see palettes.js.
//
// The names come from enums.js: SPECIES.PINE, SHAPE.TALL. Items are ITEM.GOLD, chests and crates OBJECT.CHEST and OBJECT.CRATE. An encounter is named in quotes: near: 'g3'.
import { FACING, LEAN_TO, NEAR, ROOF, SHAPE, SKIN, SPECIES, WING } from './enums.js';
import { ITEM } from './items.js';
import { OBJECT } from './objects.js';

/** @type {Record<LevelId, Scenery>} */
export const SCENERY = {
  greenwood: {
    woods: {
      forest: { density: 0.033, scale: [0.7, 1.05], mix: [
        { share: 6, species: SPECIES.PINE, shape: SHAPE.TALL }, { share: 2, species: SPECIES.PINE, shape: SHAPE.YOUNG },
        { share: 1, species: SPECIES.BIRCH, shape: SHAPE.TALL }, { share: 1, species: SPECIES.ALDER, shape: SHAPE.TALL }] },
      meadow: { density: 0.006, scale: [0.75, 1.1], mix: [
        { share: 3, species: SPECIES.ELM, shape: SHAPE.BROAD }, { share: 3, species: SPECIES.BIRCH, shape: SHAPE.TALL }, { share: 3, species: SPECIES.ALDER, shape: SHAPE.TALL },
        { share: 1, species: SPECIES.PINE, shape: SHAPE.TALL }] },
    },
    houses: [
      { near: NEAR.START, x: -7, z: -4.8, facing: FACING.SOUTH, turn: 5, seed: 718, skin: SKIN.STONE, roof: ROOF.THATCH, storeys: 1, wing: WING.NONE, leanTo: LEAN_TO.NONE, size: 0.6,
        stores: [{ type: OBJECT.CHEST, items: [[ITEM.HEALING_POTION, 2], [ITEM.STRING, 3], [ITEM.FEATHER, 4], [ITEM.GOLD, 10]] }] },
      { near: NEAR.START, x: -7.4, z: 6, facing: FACING.NORTH, turn: -4, seed: 7, skin: SKIN.TIMBER, roof: ROOF.SHINGLE, storeys: 1, wing: WING.NONE, leanTo: LEAN_TO.NONE, size: 0.6,
        stores: [{ type: OBJECT.CRATE, items: [[ITEM.WOOD, 3], [ITEM.RAW_MEAT, 2]] }, { type: OBJECT.CRATE, items: [[ITEM.STONE, 3], [ITEM.HEALROOT, 2]] }] },
      { near: NEAR.START, x: -0.8, z: 7.6, facing: FACING.NORTH, turn: 3, seed: 12, skin: SKIN.BOARDS, roof: ROOF.SHINGLE, storeys: 1, wing: WING.NONE, leanTo: LEAN_TO.NONE, size: 0 },
    ],
    trees: [
      { near: NEAR.START, x: -9.8, z: -0.4, species: SPECIES.ELM, shape: SHAPE.AGED, seed: 11, scale: 1 },
      { near: NEAR.START, x: 7.4, z: -2.6, species: SPECIES.BIRCH, shape: SHAPE.MULTI, seed: 4, scale: 0.95 },
      { near: NEAR.START, x: 3.6, z: 8.2, species: SPECIES.ALDER, shape: SHAPE.BROAD, seed: 9, scale: 0.9 },
    ],
  },
  marsh: {
    woods: {
      forest: { density: 0.033, scale: [0.7, 1.05], mix: [
        { share: 5, species: SPECIES.PINE, shape: SHAPE.TALL }, { share: 3, species: SPECIES.ALDER, shape: SHAPE.TALL }, { share: 2, species: SPECIES.ALDER, shape: SHAPE.YOUNG }] },
      meadow: { density: 0.006, scale: [0.75, 1.1], mix: [
        { share: 5, species: SPECIES.ALDER, shape: SHAPE.LEANING }, { share: 4, species: SPECIES.ALDER, shape: SHAPE.MULTI }, { share: 2, species: SPECIES.BIRCH, shape: SHAPE.TALL }] },
    },
  },
  barrow: {
    woods: {
      forest: { density: 0.033, scale: [0.7, 1.05], mix: [
        { share: 7, species: SPECIES.PINE, shape: SHAPE.TALL }, { share: 2, species: SPECIES.PINE, shape: SHAPE.YOUNG }, { share: 1, species: SPECIES.ELM, shape: SHAPE.TALL }] },
      meadow: { density: 0.006, scale: [0.75, 1.1], mix: [
        { share: 4, species: SPECIES.PINE, shape: SHAPE.OPEN }, { share: 3, species: SPECIES.ELM, shape: SHAPE.AGED }, { share: 2, species: SPECIES.BIRCH, shape: SHAPE.LEANING }] },
    },
  },
  ashlands: { // nothing is alive here: these trees have burnt down already
    woods: {
      ash: { density: 0.004, scale: [0.7, 1], mix: [
        { share: 3, species: SPECIES.ELM, shape: SHAPE.OPEN }, { share: 3, species: SPECIES.ALDER, shape: SHAPE.TALL }, { share: 2, species: SPECIES.PINE, shape: SHAPE.TALL }] },
    },
  },
  dunes: {},
};
