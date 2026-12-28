// @ts-check
/** @import { LevelId, Scenery } from './types.js' */
// What grows and stands in each level of the campaign. Change this file and start a new campaign, or go on to the next level, to see it.
//
// `woods` are the trees that are scattered over the land, by the ground they grow on: forest, meadow, ash or other.
//     density   how many of the square metres carry a tree, from 0 to 1
//     scale     [smallest, largest]. A tree of scale 1 is 3 to 6 m high, and a door 1.5 m: in a dense wood larger ones hide the fighters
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
// The names come from enums.js: SPECIES.pine, SHAPE.tall. Items are ITEM.gold, chests and crates OBJECT.chest and OBJECT.crate. An encounter is named in quotes: near: 'g3'.
import { FACING, LEAN_TO, NEAR, ROOF, SHAPE, SKIN, SPECIES, WING } from './enums.js';
import { ITEM } from './items.js';
import { OBJECT } from './objects.js';

/** @type {Record<LevelId, Scenery>} */
export const SCENERY = {
  greenwood: {
    woods: {
      forest: { density: 0.3, scale: [0.33, 0.47], mix: [
        { share: 6, species: SPECIES.pine, shape: SHAPE.tall }, { share: 2, species: SPECIES.pine, shape: SHAPE.young },
        { share: 1, species: SPECIES.birch, shape: SHAPE.tall }, { share: 1, species: SPECIES.alder, shape: SHAPE.tall }] },
      meadow: { density: 0.05, scale: [0.42, 0.6], mix: [
        { share: 3, species: SPECIES.elm, shape: SHAPE.broad }, { share: 3, species: SPECIES.birch, shape: SHAPE.tall }, { share: 3, species: SPECIES.alder, shape: SHAPE.tall },
        { share: 1, species: SPECIES.pine, shape: SHAPE.tall }] },
    },
    houses: [
      { near: NEAR.start, x: -7, z: -4.8, facing: FACING.south, turn: 5, seed: 718, skin: SKIN.stone, roof: ROOF.thatch, storeys: 1, wing: WING.none, leanTo: LEAN_TO.none, size: 0.6,
        stores: [{ type: OBJECT.chest, items: [[ITEM.healing_potion, 2], [ITEM.string, 3], [ITEM.feather, 4], [ITEM.gold, 10]] }] },
      { near: NEAR.start, x: -7.4, z: 6, facing: FACING.north, turn: -4, seed: 7, skin: SKIN.timber, roof: ROOF.shingle, storeys: 1, wing: WING.none, leanTo: LEAN_TO.none, size: 0.6,
        stores: [{ type: OBJECT.crate, items: [[ITEM.wood, 3], [ITEM.raw_meat, 2]] }, { type: OBJECT.crate, items: [[ITEM.stone, 3], [ITEM.healroot, 2]] }] },
      { near: NEAR.start, x: -0.8, z: 7.6, facing: FACING.north, turn: 3, seed: 12, skin: SKIN.boards, roof: ROOF.shingle, storeys: 1, wing: WING.none, leanTo: LEAN_TO.none, size: 0 },
    ],
    trees: [
      { near: NEAR.start, x: -9.8, z: -0.4, species: SPECIES.elm, shape: SHAPE.aged, seed: 11, scale: 0.8 },
      { near: NEAR.start, x: 7.4, z: -2.6, species: SPECIES.birch, shape: SHAPE.multi, seed: 4, scale: 0.65 },
      { near: NEAR.start, x: 3.6, z: 8.2, species: SPECIES.alder, shape: SHAPE.broad, seed: 9, scale: 0.6 },
    ],
  },
  marsh: {
    woods: {
      forest: { density: 0.3, scale: [0.33, 0.47], mix: [
        { share: 5, species: SPECIES.pine, shape: SHAPE.tall }, { share: 3, species: SPECIES.alder, shape: SHAPE.tall }, { share: 2, species: SPECIES.alder, shape: SHAPE.young }] },
      meadow: { density: 0.05, scale: [0.42, 0.6], mix: [
        { share: 5, species: SPECIES.alder, shape: SHAPE.leaning }, { share: 4, species: SPECIES.alder, shape: SHAPE.multi }, { share: 2, species: SPECIES.birch, shape: SHAPE.tall }] },
    },
  },
  barrow: {
    woods: {
      forest: { density: 0.3, scale: [0.34, 0.5], mix: [
        { share: 7, species: SPECIES.pine, shape: SHAPE.tall }, { share: 2, species: SPECIES.pine, shape: SHAPE.young }, { share: 1, species: SPECIES.elm, shape: SHAPE.tall }] },
      meadow: { density: 0.05, scale: [0.42, 0.6], mix: [
        { share: 4, species: SPECIES.pine, shape: SHAPE.open }, { share: 3, species: SPECIES.elm, shape: SHAPE.aged }, { share: 2, species: SPECIES.birch, shape: SHAPE.leaning }] },
    },
  },
  ashlands: { // nothing is alive here: these trees have burnt down already
    woods: {
      ash: { density: 0.035, scale: [0.5, 0.75], mix: [
        { share: 3, species: SPECIES.elm, shape: SHAPE.open }, { share: 3, species: SPECIES.alder, shape: SHAPE.tall }, { share: 2, species: SPECIES.pine, shape: SHAPE.tall }] },
    },
  },
  dunes: {},
};
