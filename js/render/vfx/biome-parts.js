// What only some biomes need. Its code is not loaded until one of those is named, before a world is built: the game names the biomes of
// the campaign's locations, see data/levels.js, and the pages of the developers all of them. Painting stays synchronous and takes what is
// here from `part`. Without imports of its own that need three, so tests and tools/deps-map.mjs can read it.
import { BIOME } from '../enums.js';

// One line each, with the path written out: tools/deps-map.mjs reads them.
const PARTS = {
  dry: () => import('./drylands.js'),
  blight: () => import('./void.js'),
  cave: () => import('./caverns.js'),
  halls: () => import('./cave-plan.js'),
  town: () => import('./city.js'),
  empty: () => import('./empty.js'),
};
const NEEDS = {
  [BIOME.ASHLANDS]: ['dry'],
  [BIOME.DUNES]: ['dry'],
  [BIOME.VOID]: ['blight'],
  [BIOME.CAVERNS]: ['cave', 'halls'],
  [BIOME.CITY]: ['town'],
  [BIOME.EMPTY]: ['empty'],
};

/** The modules that have been loaded, by their names in PARTS. */
export const part = {};
/** The names of the parts that these biomes need. The other biomes are painted by what is always there. */
export const partsOf = (ids) => [...new Set(ids.flatMap((id) => NEEDS[id] || []))];
/** Whether all that a biome needs is here. */
export const isLoaded = (id) => partsOf([id]).every((name) => part[name]);
/** Brings in parts by their names. A test that only lays out the ground asks for `halls` alone, which needs no three. */
export const loadParts = (names) => Promise.all(names.map(async (name) => { part[name] = await PARTS[name](); }));
/** Brings in what the biomes of `ids` need, or what any biome needs. */
export const loadBiomes = (ids = Object.keys(NEEDS)) => loadParts(partsOf(ids));
