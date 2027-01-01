// The scene of the stress test: a meadow full of grass, a village that grows house by house, and a wood all round it. Only puts together
// what the shared modules draw. stress-test.html shows it, tools/stress.mjs measures it.
import { BIOME } from './enums.js';
import { ROOF, SKIN } from '../data/enums.js';
import { WorldMap } from '../gameplay/map.js';
import { CELL, ROW } from '../gameplay/hex.js';
import { T } from '../data/tiles.js';
import { mulberry32 } from '../rng.js';
import { biomes } from './vfx/biome-profiles.js';
import { cottagePlan, PATH } from '../blueprints/house.js';
import { kinds, treePlan } from '../blueprints/tree.js';
import { createHouse, createTrees, houseFootprint, prepareHouses, prepareTrees } from './models/world-models.js';

export const SIDE = 100; // metres
export const MOST = 20; // houses
const MIDDLE = SIDE/2, GAP = 1.6, TREE_GAP = 2.3;
const SKINS = [SKIN.STONE,SKIN.TIMBER,SKIN.PLASTER,SKIN.BOARDS];

/** The outline of a house with its lean-to, the way to its door and its yard goods, about its own origin. */
function outline({main,wing,annex,door}) {
  const out = side => annex?.side===side ? annex.out : 0;
  return {x0:main.x0-out(-1)-.5, x1:main.x1+out(1)+.5, z0:main.z0-.5, z1:Math.max(main.z1,wing?.z1 ?? 0,door[1]+PATH)+.3};
}

/** Where everything stands: `houses` as {plan, x, z}, from the middle of the village outwards, and `trees` as {plan, x, z, yaw, scale, tint}. */
export function layOut({seed = 718, trees:many = 400, biome = BIOME.GREENWOOD} = {}) {
  const rand = mulberry32(seed), houses = [];
  for (let i=0;i<MOST;i++) {
    const plan = cottagePlan({seed:seed+i, skin:SKINS[i%SKINS.length], roof:i%3===1 ? ROOF.THATCH : ROOF.SHINGLE}), own = outline(plan);
    // Outwards along a spiral, to the first free plot.
    for (let step=0;;step++) {
      const a = step*2.4+i, away = .56*Math.sqrt(step), x = MIDDLE+away*Math.cos(a), z = MIDDLE+away*Math.sin(a);
      const box = {x0:x+own.x0, x1:x+own.x1, z0:z+own.z0, z1:z+own.z1};
      if (houses.some(({box:b})=>box.x0<b.x1+GAP && box.x1>b.x0-GAP && box.z0<b.z1+GAP && box.z1>b.z0-GAP)) continue;
      houses.push({plan,x,z,box});
      break;
    }
  }
  // Small trees that stand close, so that the numbers can be compared with those measured before trees had their real height.
  const plans = kinds.flatMap(species=>[0,1,2].map(i=>treePlan({seed:seed+i*17,species,biome,stunted:true}))), trees = [];
  for (let tries=0;tries<many*60 && trees.length<many;tries++) {
    const x = 2+rand()*(SIDE-4), z = 2+rand()*(SIDE-4), own = Math.floor(rand()*plans.length), scale = .75+.5*rand(), warm = .92+.16*rand(), yaw = rand()*Math.PI*2;
    const clear = 2.8; // room for a crown beside a roof
    if (houses.some(({box:b})=>x>b.x0-clear && x<b.x1+clear && z>b.z0-clear && z<b.z1+clear) || Math.hypot(x-MIDDLE,z-MIDDLE)<17) continue;
    if (trees.some(t=>Math.hypot(t.x-x,t.z-z)<TREE_GAP)) continue;
    trees.push({plan:plans[own],x,z,yaw,scale,tint:[warm,.95+.1*rand(),1.94-warm]});
  }
  return {houses,trees};
}

/** What the renderer needs before it is made: a level plot of grass at noon. */
export function stressView(time = 720) {
  const W = Math.round(SIDE/CELL), H = Math.round(SIDE/CELL/ROW);
  return {map:new WorldMap(W,H,new Uint8Array(W*H).fill(T.GRASS)), state:{entities:{},surfaces:{},time}};
}

/**
 * Lays the ground and plants the wood. `grass` is {full, none} in metres, see SPARSE in vfx/meadow.js, or null for that of the game.
 * `far` draws the distant models of the houses. Returns the scene once all of it but the houses stands.
 */
export async function mountStress(r,{seed,trees:many,biome = BIOME.GREENWOOD,grass = null,far = false} = {}) {
  const profile = biomes.find(b=>b.id===biome && b.id!==BIOME.CITY && b.id!==BIOME.EMPTY); // the town needs streets, and nothing grows on the empty plot
  if (!profile) throw new Error(`No meadow in the biome "${biome}"`);
  const plot = layOut({seed,trees:many,biome}), taken = plot.houses.map(houseFootprint), buildings = prepareHouses(r);
  let houses = 0;
  await Promise.all([buildings.begun,prepareTrees(r).begun]); // the painters work while the ground is made
  // The ground of all houses is bare from the start: the grass stays the same whatever is built. The clearing of the playground lies
  // far outside, so that the plot has the open edge of the playground, but neither its boulders nor its bare spot.
  const away = -1000;
  r.scenery = {biome:profile, seed, stage:{x:away,z:away,bank:away},
    built:(x,z)=>taken.some(covers=>covers(x,z))};
  Object.assign(r.cam,{x:MIDDLE,y:MIDDLE});
  r.resetWorld();
  if (grass) r.land.thinning?.set(grass);
  if (plot.trees.length) await createTrees(r,plot.trees).ready;
  await buildings.ready;
  await r.warm();

  return {
    get houses() { return houses; },
    trees:plot.trees.length,
    /** Build the next house. It is there, with its shade, when the promise is done. */
    async build() {
      const {plan,x,z} = plot.houses[houses++];
      await createHouse(r,{plan,x,z,distant:far}).ready;
    },
  };
}
