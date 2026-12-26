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
// What a tree can be told, in both lists: `species` alder, birch, elm or pine. `shape` tall, broad, open, young, leaning, multi or aged; not
// every species has them all, see trees/species.js. `leaves` and `age` run from 0 to 1. A single one also takes `scale`, `seed` for another
// tree of the same kind, and `yaw` to turn it. What is left out follows the seed. The colours are those of the biome, see palettes.js.
export const SCENERY = {
  greenwood: {
    woods: {
      forest: { density: 0.3, scale: [0.33, 0.47], mix: [
        { share: 6, species: 'pine', shape: 'tall' }, { share: 2, species: 'pine', shape: 'young' },
        { share: 1, species: 'birch', shape: 'tall' }, { share: 1, species: 'alder', shape: 'tall' }] },
      meadow: { density: 0.05, scale: [0.42, 0.6], mix: [
        { share: 3, species: 'elm', shape: 'broad' }, { share: 3, species: 'birch', shape: 'tall' }, { share: 3, species: 'alder', shape: 'tall' },
        { share: 1, species: 'pine', shape: 'tall' }] },
    },
    trees: [
      { near: 'start', x: -5.5, z: -1.8, species: 'elm', shape: 'aged', seed: 11, scale: 0.8 },
      { near: 'start', x: 7.4, z: -2.6, species: 'birch', shape: 'multi', seed: 4, scale: 0.65 },
      { near: 'start', x: 3.6, z: 8.2, species: 'alder', shape: 'broad', seed: 9, scale: 0.6 },
    ],
  },
  marsh: {
    woods: {
      forest: { density: 0.3, scale: [0.33, 0.47], mix: [
        { share: 5, species: 'pine', shape: 'tall' }, { share: 3, species: 'alder', shape: 'tall' }, { share: 2, species: 'alder', shape: 'young' }] },
      meadow: { density: 0.05, scale: [0.42, 0.6], mix: [
        { share: 5, species: 'alder', shape: 'leaning' }, { share: 4, species: 'alder', shape: 'multi' }, { share: 2, species: 'birch', shape: 'tall' }] },
    },
  },
  barrow: {
    woods: {
      forest: { density: 0.3, scale: [0.34, 0.5], mix: [
        { share: 7, species: 'pine', shape: 'tall' }, { share: 2, species: 'pine', shape: 'young' }, { share: 1, species: 'elm', shape: 'tall' }] },
      meadow: { density: 0.05, scale: [0.42, 0.6], mix: [
        { share: 4, species: 'pine', shape: 'open' }, { share: 3, species: 'elm', shape: 'aged' }, { share: 2, species: 'birch', shape: 'leaning' }] },
    },
  },
  ashlands: { // nothing is alive here: these trees have burnt down already
    woods: {
      ash: { density: 0.035, scale: [0.5, 0.75], mix: [
        { share: 3, species: 'elm', shape: 'open' }, { share: 3, species: 'alder', shape: 'tall' }, { share: 2, species: 'pine', shape: 'tall' }] },
    },
  },
  dunes: {},
};
