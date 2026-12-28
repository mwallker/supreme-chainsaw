// Biome definitions and the ground layout of the showroom stage. No DOM, so tests can import it.
import { BIOME, RELIEF, RIVER } from '../enums.js';
import { LEVELS } from '../../data/levels.js';
import { vnoise } from '../../rng.js';
import { T } from '../../data/tiles.js';
import { CELL, ROW, hx, hz, worldToHex } from '../../sim/hex.js';
import { palettes } from './palettes.js';
import { layoutCave } from './cave-plan.js';
import { fathom } from './water-depth.js';

// Every effect plays on the same spot in every biome. Keep it flat, dry and clear.
// It lies in the middle of a map of SIDE x SIDE cells, which is 40 m wide whatever the size of a cell.
export const SIDE = Math.round(40/CELL);
const [middleX,middleY] = worldToHex(20.25,17.57);
export const stage = {x:middleX, y:middleY, radius:4.3};

// The land below was laid out in rows of half-metre cells, and still counts in them: the stage is in row 40.
const zOf = row => (row*ROW+.5)*.5, rowOf = z => (z/.5-.5)/ROW;

// `bank` is the row the camera visits when no effect is selected. `river` is how the
// biome's own water starts out, and is missing where there is none to change. `pit` is what
// flows there instead, with the same mark as in data/blocking.js.
// `look` holds all its colours, see palettes.js.

const profiles = {
  greenwood: { bank:51, river:RIVER.FLOWING, cover:1 },
  marsh: { bank:52, river:RIVER.STILL, cover:1.2 },
  barrow: { bank:51, river:RIVER.FROZEN, cover:.12 },
  ashlands: { bank:52, cover:.045, pit:{n:'Lava', block:true} },
  dunes: { bank:54, river:RIVER.FLOWING, cover:.12 },
};
export const biomes = LEVELS.filter(l=>profiles[l.id]).map(l=>({
  ...profiles[l.id], id:l.id, look:palettes[l.id], name:l.name.replace(/^[IV]+\. (The )?/,'')
}));

// Land that the void has corrupted. It has no campaign level yet.
biomes.push({id:BIOME.VOID, name:'The Voidscar', bank:52, cover:.14, pit:{n:'Rift', block:true}, look:palettes.void});

// Halls and tunnels under solid rock, see cave-plan.js and caverns.js. It has no campaign level yet.
biomes.push({id:BIOME.CAVERNS, name:'Crystal Caverns', bank:52, river:RIVER.FLOWING, cover:0, look:palettes.caverns});

// Standalone architectural study, outside the campaign.
biomes.push({id:BIOME.CITY, name:'Old Town', bank:40, cover:.55, look:palettes.city});

// Plain grey floor for judging an effect without scenery. See empty.js.
biomes.unshift({id:BIOME.EMPTY, name:'Empty', bank:40});
// Where that is in metres, or null for a land without a bank.
for (const b of biomes) b.shore = b.bank===40 ? null : zOf(b.bank);

/** Whether the biome's own water covers a point: `x` in metres from the stage, `cy` a row of the map. */
export function biomeWater({id,bank},x,cy,seed) {
  const y = rowOf(hz(0,cy));
  if (id===BIOME.CITY || id===BIOME.EMPTY) return false;
  if (Math.hypot(x,(cy-stage.y)*ROW*CELL)<stage.radius) return false;
  const edge = (vnoise(x*.65,2,seed)-.5)*3;
  if (id===BIOME.DUNES) return (x/3.6)**2+((y-56)/4.3)**2 < 1+edge*.18;
  if (id===BIOME.MARSH) return y>48 && y<63 && (Math.abs(y-56)<2 || vnoise(x*.55,y*.21,seed)>.48);
  const width = id===BIOME.ASHLANDS ? 5 : id===BIOME.CAVERNS ? 7.5 : id===BIOME.VOID ? 6+3.5*vnoise(x*.5,9,seed) : 10; // the rift is as ragged on the other side
  const near = bank+edge+1.6*Math.sin(x*(id===BIOME.ASHLANDS ? 1.6 : .88));
  return y>near && y<near+width;
}

/** Whether a point lies on the patch of loose sand beside the stage: a slanted oval with uneven lobes. In metres from the stage. */
function sandPatch(x,z,seed) {
  const dx = x-11, dz = z+4.6, along = (dx*.8-dz*.6)/7, across = (dx*.6+dz*.8)/4.4, a = Math.atan2(across,along);
  const lobes = .13*Math.sin(2*a+seed)+.12*Math.sin(3*a+seed*1.7)+.06*Math.sin(5*a+seed*2.3);
  return Math.hypot(x,z)>stage.radius && Math.hypot(along,across) < 1+lobes+.16*(vnoise(x*.8,z*.8+30,seed)-.5);
}

/**
 * A hill beside the stage that rises gently from the west and breaks off to the south, the east and the north. The camera of the stage
 * looks at the corner between the southern face, which lies in the sun, and the eastern one in the shade. In metres; `high` in levels of
 * the map, as high as the rocks of a campaign level. The camera visits two spots: `side` shows how the cliff grows out of the gentle slope,
 * and `foot` lies below the corner. The town and the empty plot stay flat, and the caverns have rock of their own.
 */
export const hill = {from:.6, to:17.6, back:2.2, front:11.6, round:2.4, top:15, high:7, side:{x:10.3, z:10.6, yaw:-.6, zoom:.9}, foot:{x:14.4, z:12.6, zoom:1.15}, stands:({id,look})=>id!==BIOME.EMPTY && id!==BIOME.CITY && !look.cave};
/** How many levels the hill rises at a point. */
export function hillLevel(x,z,seed) {
  const {from,to,back,front,round,top,high} = hill, half = (front-back)/2;
  // How far the point lies outside of the rock, whose edge is wavy and has a few bays.
  const dx = x-to+round, dz = Math.abs(z-back-half)-half+round;
  const bays = 1.5*(vnoise(x*.42+z*.3,z*.42-x*.3+40,seed)-.5)+.5*(vnoise(x*1.3,z*1.3+9,seed)-.5);
  if (Math.hypot(Math.max(0,dx),Math.max(0,dz))+Math.min(0,Math.max(dx,dz))-round+bays>0) return 0;
  return Math.round(high*Math.min(1,Math.max(0,(x-from+1.3*(vnoise(x*.3,z*.35,seed+3)-.5))/(top-from))));
}

/**
 * Writes a biome's tiles and elevation into the stage map. `ground` is 'flat', 'slope' for a low bank across the stage, or 'hill'.
 * The caverns are the same on each of them. `turf` leaves out the worn paths, and `falls` is the plan of a waterfall, see falls-plan.js.
 * Water is deep far from its banks, see water-depth.js. Where something else flows in its bed, `map.pit` says what.
 */
export function layoutBiome(map, biome, seed, ground = RELIEF.FLAT, turf = false, falls = null) {
  map.depth = null;
  map.pit = biome.pit || null;
  if (biome.look?.cave) layoutCave(map,seed,(x,y)=>biomeWater(biome,hx(x,y)-hx(stage.x,stage.y),y,seed));
  else layoutLand(map,biome,seed,ground,turf,falls);
  if (biome.river) fathom(map);
}
function layoutLand(map, biome, seed, ground, turf, falls) {
  const bare = biome.id === BIOME.EMPTY, flat = bare || biome.id === BIOME.CITY;
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    const k = map.idx(x,y), row = rowOf(hz(x,y));
    // Worn wheel tracks meet a side path in the clearing.
    const dx = hx(x,y)-hx(stage.x,stage.y), dz = hz(x,y)-hz(stage.x,stage.y);
    const road = Math.abs(dx+.48*Math.sin(dz*.85));
    const fork = Math.abs(dz+.24*dx+.26*Math.cos(dx*1.8));
    const worn = !turf && (Math.hypot(dx,dz)<1.17 || Math.abs(road-.53)<.39 || (dx<0 && fork<.57));
    map.tiles[k] = bare ? T.DIRT : flat ? T.GRASS : biomeWater(biome,dx,y,seed) ? T.SHALLOW
      : row >= 49 ? T.GRASS : sandPatch(dx,dz,seed) ? T.SAND : worn ? T.DIRT : T.GRASS;
    map.elev[k] = ground===RELIEF.SLOPE ? +(x > stage.x && row < 48) : ground===RELIEF.HILL && !flat ? hillLevel(hx(x,y),hz(x,y),seed) : 0;
    if (!map.elev[k] && falls?.wet(hx(x,y),hz(x,y))) map.tiles[k] = T.SHALLOW;
  }
}
