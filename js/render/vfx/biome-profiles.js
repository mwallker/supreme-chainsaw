// Biome definitions and the ground layout of the showroom stage. No DOM, so tests can import it.
import { BIOME, RELIEF, RIVER } from '../enums.js';
import { vnoise } from '../../rng.js';
import { T } from '../../data/tiles.js';
import { CELL, ROW, hx, hz, neighbors, worldToHex } from '../../gameplay/hex.js';
import { HOME, SIDE, meander, narrows, reliefPlan } from './relief.js';
import { palettes } from '../../data/palettes.js';
import { part } from './biome-parts.js';
import { fathom } from './water-depth.js';
import { KINDS, crossingsPlan } from './crossings-plan.js';

// Every effect plays on the same spot in every biome. Keep it flat, dry and clear.
// It lies in the middle of a plot 40 m wide, and that in the middle of a map of SIDE x SIDE cells, see relief.js.
export { SIDE };
const [middleX,middleY] = worldToHex(HOME.x+20.25,HOME.z+17.57);
export const stage = {x:middleX, y:middleY, radius:4.3};

// The plot was laid out in rows of half-metre cells, and still counts in them: the stage is in row 40. `z` is that on the map.
const zOf = row => HOME.z+(row*ROW+.5)*.5, rowOf = z => ((z-HOME.z)/.5-.5)/ROW, ROWS = 1/(.5*ROW); // rows in a metre

// `bank` is the row the camera visits when no effect is selected. `river` is how the
// biome's own water starts out, and is missing where there is none to change. `pit` is what
// flows there instead, with the same mark as in data/blocking.js.
// `look` holds all its colours, see palettes.js, and `relief` the shape of the land around the plot, see relief.js.

const profiles = {
  greenwood: { name:'Greenwood Road', bank:51, river:RIVER.FLOWING, cover:1, relief:{roll:3.4, bluffs:5, sheer:.52, rifts:4, holes:7, stacks:3, wet:.45} },
  marsh: { name:"Smugglers' Marsh", bank:52, river:RIVER.STILL, cover:1.2, relief:{roll:2.6, bluffs:4.6, sheer:.56, rifts:3, holes:12, stacks:2, wet:.85} },
  barrow: { name:'Frozen Barrow', bank:51, river:RIVER.FROZEN, cover:.12, relief:{roll:3, bluffs:6, sheer:.62, rifts:8, holes:4, stacks:4, wet:.5} },
  ashlands: { name:'Ashlands', bank:52, cover:.045, pit:{n:'Lava', block:true}, relief:{roll:3, bluffs:5, sheer:.56, rifts:8, holes:7, stacks:6, wet:.6, liquid:true} },
  dunes: { name:'Dune Wastes', bank:54, river:RIVER.FLOWING, cover:.12, relief:{roll:3.6, bluffs:5.4, sheer:.6, rifts:5, holes:4, stacks:8, wet:.3} },
};
export const biomes = Object.entries(profiles).map(([id,profile])=>({...profile, id, look:palettes[id]}));

// Land that the void has corrupted. It has no campaign level yet.
biomes.push({id:BIOME.VOID, name:'The Voidscar', bank:52, cover:.14, pit:{n:'Rift', block:true}, relief:{roll:2.6, bluffs:5.6, sheer:.66, rifts:10, holes:6, stacks:9, wet:.6, liquid:true}, look:palettes.void});

// Halls and tunnels under solid rock, see cave-plan.js and caverns.js. It has no campaign level yet.
biomes.push({id:BIOME.CAVERNS, name:'Crystal Caverns', bank:52, river:RIVER.FLOWING, cover:0, look:palettes.caverns});

// Standalone architectural study, outside the campaign.
biomes.push({id:BIOME.CITY, name:'Old Town', bank:40, cover:.55, relief:{roll:3.2, bluffs:4.6, sheer:.5, rifts:3, holes:4, stacks:0, wet:0}, look:palettes.city});

// Plain grey floor for judging an effect without scenery. See empty.js.
biomes.unshift({id:BIOME.EMPTY, name:'Empty', bank:40});
// Where that is in metres, or null for a land without a bank.
for (const b of biomes) b.shore = b.bank===40 ? null : zOf(b.bank);

/** Where to look for bridges, in metres to the east of the stage: two on the plot and one on each side of it. */
const CROSSINGS = [9,-28,29,-13];

/** Whether the biome's own water covers a point: `x` in metres from the stage, `cy` a row of the map. */
export function biomeWater({id,bank,pit},x,cy,seed) {
  const y = rowOf(hz(0,cy));
  if (id===BIOME.CITY || id===BIOME.EMPTY) return false;
  if (Math.hypot(x,(cy-stage.y)*ROW*CELL)<stage.radius) return false;
  const edge = at => (vnoise(at*.65,2,seed)-.5)*3;
  if (id===BIOME.DUNES) return (x/3.6)**2+((y-56)/4.3)**2 < 1+edge(x)*.18;
  if (id===BIOME.MARSH) { const at = y-meander(x,seed)*ROWS; return at>48 && at<63 && (Math.abs(at-56)<2 || vnoise(x*.55,at*.21,seed)>.48); }
  const width = (pit ? 1 : narrows(x,seed))*(id===BIOME.ASHLANDS ? 5 : id===BIOME.CAVERNS ? 7.5 : id===BIOME.VOID ? 6+3.5*vnoise(x*.5,9,seed) : 10); // the rift is as ragged on the other side
  const bankAt = at => bank+meander(at,seed)*ROWS+edge(at)+1.6*Math.sin(at*(id===BIOME.ASHLANDS ? 1.6 : .88));
  // It is as wide across its course where that turns north or south, so it takes up more rows there.
  const near = bankAt(x), turn = (bankAt(x+.3)-bankAt(x-.3))/.6/ROWS, more = id===BIOME.CAVERNS ? 0 : width*(Math.min(2.2,Math.hypot(1,turn))-1); // the halls are cut around their river
  return y>near-more/2 && y<near+width+more/2;
}

/** How many metres a point lies from the river of a biome, about: 0 in its bed, and Infinity in a land without one. `x` in metres from the stage, `z` on the map. */
function fromRiver({id,bank},x,z,seed) {
  if (id===BIOME.CITY || id===BIOME.DUNES || id===BIOME.EMPTY) return Infinity;
  const y = rowOf(z)-meander(x,seed)*ROWS, [from,to] = id===BIOME.MARSH ? [48,63] : [bank-2,bank+(id===BIOME.ASHLANDS || id===BIOME.VOID ? 9 : 12)];
  return Math.max(0,from-y,y-to)/ROWS;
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
export const hill = {from:HOME.x+.6, to:HOME.x+17.6, back:HOME.z+2.2, front:HOME.z+11.6, round:2.4, top:HOME.x+15, high:7, side:{x:HOME.x+10.3, z:HOME.z+10.6, yaw:-.6, zoom:.9}, foot:{x:HOME.x+14.4, z:HOME.z+12.6, zoom:1.15}, stands:({id,look})=>id!==BIOME.EMPTY && id!==BIOME.CITY && !look.cave};
/** How many levels the hill rises at a point. */
export function hillLevel(x,z,seed) {
  const {from,to,back,front,round,top,high} = hill, half = (front-back)/2;
  // How far the point lies outside of the rock, whose edge is wavy and has a few bays.
  const dx = x-to+round, dz = Math.abs(z-back-half)-half+round, u = x-HOME.x, v = z-HOME.z;
  const bays = 1.5*(vnoise(u*.42+v*.3,v*.42-u*.3+40,seed)-.5)+.5*(vnoise(u*1.3,v*1.3+9,seed)-.5);
  if (Math.hypot(Math.max(0,dx),Math.max(0,dz))+Math.min(0,Math.max(dx,dz))-round+bays>0) return 0;
  return Math.round(high*Math.min(1,Math.max(0,(x-from+1.3*(vnoise(u*.3,v*.35,seed+3)-.5))/(top-from))));
}

/** How far a point lies from the wheel tracks that cross the plot, in metres. `dx` and `dz` count from the stage. */
const fromTrack = (dx,dz) => Math.min(Math.abs(dx+.48*Math.sin(dz*.85)),dx<0 ? Math.abs(dz+.24*dx*Math.min(1,20/Math.max(1,-dx))+.26*Math.cos(dx*1.8)) : Infinity);
/** The same for the streets of the town, which go on to the edge of the map if they are straight. `road` is what the panel of the page has set. */
function fromStreet(road,dx,dz) {
  if (road?.shape==='cross') return Math.min(Math.abs(dx),Math.abs(dz));
  const a = (road?.angle || 0)*Math.PI/180;
  return road?.shape==='straight' ? Math.abs(dz*Math.cos(a)-dx*Math.sin(a)) : Infinity;
}

/** The land around the plot, or null where all of it is flat: in the empty plot, in the caverns and on a `ground` without hills. See relief.js. */
export function reliefOf(biome, seed, ground = RELIEF.HILL, road = null) {
  if (!biome.relief || ground!==RELIEF.HILL) return null;
  const sx = hx(stage.x,stage.y), sz = hz(stage.x,stage.y);
  return reliefPlan(biome.relief,seed,{
    river:(x,z)=>fromRiver(biome,x-sx,z,seed),
    path:(x,z)=>biome.id===BIOME.CITY ? fromStreet(road,x-sx,z-sz) : fromTrack(x-sx,z-sz),
  });
}

/**
 * Writes a biome's tiles and elevation into the stage map. `ground` is 'flat', 'slope' for a low bank across the stage, or 'hill' for the hill beside
 * the stage and the uplands around the plot. The caverns are the same on each of them. `turf` leaves out the worn paths, and `falls` is the plan of a waterfall, see falls-plan.js.
 * `relief` is that of the land around the plot, if it is worked out already.
 * `map.crossings` are the bridges over what nobody can wade through, see crossings-plan.js.
 * Water is deep far from its banks, see water-depth.js. Where something else flows in its bed, `map.pit` says what.
 */
export function layoutBiome(map, biome, seed, ground = RELIEF.FLAT, turf = false, falls = null, relief = reliefOf(biome,seed,ground)) {
  map.depth = null;
  map.pit = biome.pit || null;
  map.crossings = null;
  if (biome.look?.cave) part.halls.layoutCave(map,seed,(x,y)=>biomeWater(biome,hx(x,y)-hx(stage.x,stage.y),y,seed));
  else layoutLand(map,biome,seed,ground,turf,falls,relief);
  if (biome.id!==BIOME.CAVERNS && biome.shore!==null) roundBanks(map);
  if (biome.river) fathom(map);
  if (biome.pit) map.crossings = crossingsPlan(map,CROSSINGS.map(dx=>({x:hx(stage.x,stage.y)+dx, z:zOf(biome.bank+3)+meander(dx,seed)})),KINDS[biome.id],seed);
}
/** Takes the points and notches of single cells off the banks. Only low ground changes, and what stays of a ford is two cells wide. */
function roundBanks(map) {
  const {W,H,tiles,elev} = map, wet = k => tiles[k]===T.SHALLOW;
  for (let round=0;round<3;round++) {
    const turned = [];
    for (let y=1;y<H-1;y++) for (let x=1;x<W-1;x++) {
      const k = y*W+x, own = wet(k), beside = neighbors(x,y).map(([a,b])=>b*W+a), other = beside.filter(n=>wet(n)!==own);
      if (other.length>3 && !elev[k] && beside.every(n=>!elev[n])) turned.push([k,tiles[other[0]]]);
    }
    for (const [k,tile] of turned) tiles[k] = tile;
  }
}
function layoutLand(map, biome, seed, ground, turf, falls, relief) {
  const bare = biome.id === BIOME.EMPTY, flat = bare || biome.id === BIOME.CITY, hilly = ground===RELIEF.HILL && hill.stands(biome);
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    const k = map.idx(x,y), px = hx(x,y), pz = hz(x,y), row = rowOf(pz);
    // Worn wheel tracks meet a side path in the clearing.
    const dx = px-hx(stage.x,stage.y), dz = pz-hz(stage.x,stage.y);
    const road = Math.abs(dx+.48*Math.sin(dz*.85));
    const fork = Math.abs(dz+.24*dx*Math.min(1,20/Math.max(1,-dx))+.26*Math.cos(dx*1.8)); // further out it runs west
    const worn = !turf && (Math.hypot(dx,dz)<1.17 || Math.abs(road-.53)<.39 || (dx<0 && fork<.57));
    const wet = !bare && biomeWater(biome,dx,y,seed), floor = !wet && !!relief?.bare(px,pz);
    map.tiles[k] = bare ? T.DIRT : wet || relief?.pool(px,pz) ? T.SHALLOW : floor ? T.DIRT : flat ? T.GRASS
      : row >= 49 ? T.GRASS : sandPatch(dx,dz,seed) ? T.SAND : worn ? T.DIRT : T.GRASS;
    map.elev[k] = ground===RELIEF.SLOPE ? +(x > stage.x && row < 48) : map.tiles[k]===T.SHALLOW ? 0 : (hilly ? hillLevel(px,pz,seed) : 0) || (relief?.level(px,pz) ?? 0);
    if (!map.elev[k] && falls?.wet(px,pz)) map.tiles[k] = T.SHALLOW;
  }
}
