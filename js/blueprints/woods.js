// The colours that the wood of houses, barrels, crates and chests can have. All of them are the same painted wood: a stain is what its colour is multiplied by, in
// linear light, in the corners of the mesh. So a new one costs no painting, no shader and no draw call. No rendering here, so it runs in Node.
import { AUTO } from '../data/enums.js';
import { mulberry32 } from '../rng.js';

/**
 * The first is the wood as it is painted, and what everything has unless told otherwise. Keep stains brown enough: the shader knows wood by its red being well
 * above its blue, and takes very dark boards for the gaps between them, see `wornFragment` in render/shaders/buildings.glsl.js.
 */
export const stains = {
  oak:{title:'Oak', by:null},
  walnut:{title:'Dark walnut', by:[.46,.45,.49]},
  russet:{title:'Russet', by:[.90,.62,.60]},
  honey:{title:'Honey pine', by:[1.45,1.58,1.20]},
  weathered:{title:'Weathered grey', by:[.90,1.40,1.78]},
};
export const woods = Object.keys(stains);
/** The wood for what was asked. Only 'auto' follows the seed, so whatever names no wood stays as it was. */
export const woodFor = (asked,seed) => asked===AUTO ? woods[Math.floor(mulberry32((seed>>>0)+90001)()*woods.length)] : woods.includes(asked) ? asked : woods[0];

