// Where a waterfall runs on the hill of the playground, and what falls there. No DOM, so tests can import it. waterfalls.js draws it.
import { FALL, RELIEF } from '../enums.js';
import { vnoise } from '../../rng.js';
import { CELL, ROW, hx } from '../../gameplay/hex.js';
import { biomeWater, hill, hillLevel } from './biome-profiles.js';
import { stage } from './stage.js';
import { HOME } from './relief.js';

/** What pours over the cliff of each biome. A land with next to no water has sand instead. Biomes without a hill have no fall. */
export const FALLS = {
  greenwood:{kind:FALL.WATER, name:'Waterfall'}, marsh:{kind:FALL.WATER, name:'Waterfall'}, barrow:{kind:FALL.WATER, name:'Icefall'},
  ashlands:{kind:FALL.LAVA, name:'Lavafall'}, dunes:{kind:FALL.SAND, name:'Sandfall'}, void:{kind:FALL.VOID, name:'Voidfall'},
};

const SPRING = {x:HOME.x+15.2, z:HOME.z+5.2}; // on the level top of the hill, so that the stream runs down from there
const POOL = {x:1.65, z:1.35}, BROOK = .85; // half of its width, in metres
const rowAt = z => (z/CELL-.5)/ROW;

/** The southern edge of the rock at `x`. */
function edgeAt(x,seed) {
  let z = hill.front+3;
  while (z>hill.back && !hillLevel(x,z,seed)) z -= .05;
  return z;
}

/**
 * The fall of a biome on a `ground` of layoutBiome, or null. All in metres:
 * - `stream` are the points that the stream goes through on the hill. The last one lies on the edge of the rock, and there it falls south.
 * - `wide` is half the width of what falls, and `foot` the place below the edge where it lands.
 * - `wet(x,z)` tells the pool and the brook that runs on to the river of the biome. Sand has neither: it piles up in a `heap`, {high, wide}.
 * - `view` is the place for a camera.
 */
export function fallsPlan(biome, seed, ground = RELIEF.HILL) {
  const own = FALLS[biome.id];
  if (!own || ground!==RELIEF.HILL || !hill.stands(biome)) return null;
  // Where the edge runs straight, or one side of the fall would hang far in front of the rock. The higher the better.
  let x = 0, best = Infinity;
  for (let at=HOME.x+11.8;at<=HOME.x+14.2;at+=.1) {
    const bend = [.5,1,1.4].reduce((sum,d)=>sum+Math.abs(edgeAt(at+d,seed)-edgeAt(at-d,seed))+Math.abs(edgeAt(at+d,seed)+edgeAt(at-d,seed)-2*edgeAt(at,seed)),0)-.12*at;
    if (bend<best) { best = bend; x = at; }
  }
  const z = edgeAt(x,seed), sand = own.kind===FALL.SAND, foot = {x,z:z+(sand ? .72 : .95)};
  const stream = [[SPRING.x,SPRING.z],[(SPRING.x+x)/2+.75,SPRING.z+(z-SPRING.z)*.36],[x+.2,z-1.9],[x,z-.7],[x,z]].map(([x,z])=>({x,z}));
  const plan = {...own, seed, stream, foot, wide:.78, heap:sand ? {high:.85, wide:2} : null, view:{x:x-.2, z:z-.1, zoom:1.7}};
  if (sand) return {...plan, wet:()=>false};

  // The brook winds to the river, away from the stage and its boulders.
  const middle = {x:x-.1, z:z+1.25}, bends = at => { const far = at-middle.z; return middle.x-1.9*(1-Math.exp(-far*.22))+.62*Math.sin(far*.95+.4)*Math.min(1,far/2)+.7*(vnoise((at-HOME.z)*.5,7,seed+61)-.5)*Math.min(1,far/2); };
  let end = middle.z+1;
  while (end<hill.front+22 && !biomeWater(biome,bends(end)-hx(stage.x,stage.y),rowAt(end),seed)) end += .1;
  const mouth = end+.8;
  return {...plan, wet(px,pz) {
    const ragged = .3*(vnoise((px-HOME.x)*1.1+30,(pz-HOME.z)*1.1,seed+62)-.5);
    if (((px-middle.x)/POOL.x)**2+((pz-middle.z)/POOL.z)**2<1+1.6*ragged) return true;
    return pz>middle.z && pz<mouth && Math.abs(px-bends(pz))<BROOK+ragged;
  }, brook:bends, mouth};
}

/**
 * The way out from the rock for what would fly along `ideal` but may not come nearer than `least`, both in metres row by row. What leaves a ledge keeps
 * its speed: it goes on from there in the same arc, and does not drop straight down until it would have got there anyway.
 */
export function clearArc(ideal, least) {
  let most = 0, push = ideal.map((z,j)=>most = Math.max(most,least[j]-z));
  for (let round=0;round<5;round++) push = push.map((v,j)=>Math.max(v,((push[j-1] ?? v)+(push[j+1] ?? v))/2)); // without a sudden bend
  return ideal.map((z,j)=>z+push[j]);
}

/**
 * Which rows of a mesh it needs, as a list of their numbers. `rows` are lists of the same length, with `size` numbers for each point. A row goes when all its
 * points lie within `slack` of the straight line between those that are kept before and after it. A finer slack keeps every row of a coarser one.
 */
export function needed(rows, slack, size = 3) {
  const keep = [0], points = rows[0].length/size;
  function split(a, b) {
    let worst = slack, at = 0;
    for (let i=a+1;i<b;i++) for (let k=0;k<points;k++) {
      let along = 0, long = 0, off = 0;
      for (let n=k*size;n<(k+1)*size;n++) { const way = rows[b][n]-rows[a][n]; long += way*way; along += way*(rows[i][n]-rows[a][n]); }
      const t = long ? Math.max(0,Math.min(1,along/long)) : 0;
      for (let n=k*size;n<(k+1)*size;n++) off += (rows[a][n]+t*(rows[b][n]-rows[a][n])-rows[i][n])**2;
      if (Math.sqrt(off)>worst) { worst = Math.sqrt(off); at = i; }
    }
    if (at) { split(a,at); split(at,b); } else keep.push(b);
  }
  if (rows.length>1) split(0,rows.length-1);
  return keep;
}
