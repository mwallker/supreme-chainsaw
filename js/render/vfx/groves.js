// The trees that stand in each biome of the playground: which ones, and where. No DOM and no three, so tests can import it.
// models/world-models.js draws them. The campaign has woods of its own, see data/levels.js.
import { SHAPE, SPECIES } from '../../data/enums.js';
import { hash, mulberry32, vnoise } from '../../rng.js';
import { T } from '../../data/tiles.js';
import { CELL, ROW, hx, hz, worldToHex } from '../../gameplay/hex.js';
import { treePlan } from '../../blueprints/tree.js';
import { SIDE } from './biome-profiles.js';
import { stage } from './stage.js';
import { HOME } from './relief.js';

/**
 * `many` trees of these `kinds` on the plot in the middle, and `AROUND` times as many on the land around it, which is eight times as large. Each is grown from one of so many `seeds`: every seed is a tree of its own, and costs up to four draw calls. The
 * trees of one seed are turned and sized differently, within `scale`: at 1 a tree is as high as in reality, see data/scale.js. Colours and lost leaves come from the palette of the biome.
 * What a kind can be told is in blueprints/tree.js. "Empty" has no trees: it is there to judge things without any scenery.
 */
export const groves = {
  greenwood:{many:3, scale:[.8,1.1], kinds:[
    {species:SPECIES.ELM, shape:SHAPE.BROAD, seeds:2}, {species:SPECIES.BIRCH, shape:SHAPE.TALL, seeds:2}, {species:SPECIES.ALDER, shape:SHAPE.MULTI, seeds:1}, {species:SPECIES.PINE, shape:SHAPE.TALL, seeds:2}, {species:SPECIES.BIRCH, shape:SHAPE.YOUNG, seeds:1}]},
  marsh:{many:3, scale:[.7,1], kinds:[
    {species:SPECIES.ALDER, shape:SHAPE.LEANING, seeds:2}, {species:SPECIES.ALDER, shape:SHAPE.MULTI, seeds:2}, {species:SPECIES.BIRCH, shape:SHAPE.OPEN, seeds:2}, {species:SPECIES.PINE, shape:SHAPE.OPEN, seeds:1}, {species:SPECIES.ELM, shape:SHAPE.AGED, seeds:1}]},
  barrow:{many:3, scale:[.7,1.05], kinds:[
    {species:SPECIES.PINE, shape:SHAPE.TALL, seeds:2}, {species:SPECIES.PINE, shape:SHAPE.BROAD, seeds:1}, {species:SPECIES.PINE, shape:SHAPE.YOUNG, seeds:1}, {species:SPECIES.BIRCH, shape:SHAPE.LEANING, seeds:2}, {species:SPECIES.ELM, shape:SHAPE.AGED, seeds:1}]},
  ashlands:{many:2, scale:[.75,1.05], kinds:[
    {species:SPECIES.ELM, shape:SHAPE.OPEN, seeds:2, burnt:.55}, {species:SPECIES.ALDER, shape:SHAPE.TALL, seeds:2, burnt:.8}, {species:SPECIES.PINE, shape:SHAPE.AGED, seeds:1, burnt:.6}, {species:SPECIES.BIRCH, shape:SHAPE.MULTI, seeds:1, burnt:.7}]},
  dunes:{many:1, scale:[.45,.7], kinds:[
    {species:SPECIES.ELM, shape:SHAPE.AGED, seeds:2, age:.9}, {species:SPECIES.PINE, shape:SHAPE.LEANING, seeds:2, age:.8}, {species:SPECIES.BIRCH, shape:SHAPE.AGED, seeds:1, age:.8}, {species:SPECIES.ALDER, shape:SHAPE.YOUNG, seeds:1}]},
  void:{many:2, scale:[.55,.9], kinds:[
    {species:SPECIES.ELM, shape:SHAPE.AGED, seeds:2, age:1}, {species:SPECIES.BIRCH, shape:SHAPE.AGED, seeds:2, age:.9}, {species:SPECIES.PINE, shape:SHAPE.LEANING, seeds:1, age:.9}, {species:SPECIES.ALDER, shape:SHAPE.LEANING, seeds:1, age:.8}]},
  caverns:{many:1, scale:[.3,.48], stunted:true, kinds:[ // small and starved: the halls are low, and little light comes down
    {species:SPECIES.BIRCH, shape:SHAPE.YOUNG, seeds:2}, {species:SPECIES.ALDER, shape:SHAPE.LEANING, seeds:1}, {species:SPECIES.ELM, shape:SHAPE.AGED, seeds:1}, {species:SPECIES.PINE, shape:SHAPE.YOUNG, seeds:1}]},
  city:{many:2, scale:[.65,.95], kinds:[
    {species:SPECIES.ELM, shape:SHAPE.TALL, seeds:2}, {species:SPECIES.ELM, shape:SHAPE.BROAD, seeds:1}, {species:SPECIES.BIRCH, shape:SHAPE.TALL, seeds:2}, {species:SPECIES.ALDER, shape:SHAPE.YOUNG, seeds:1}, {species:SPECIES.PINE, shape:SHAPE.YOUNG, seeds:1}]},
};

const AROUND = 5;
const MIDDLE = {x:hx(stage.x,stage.y), z:hz(stage.x,stage.y)};
const TAU = Math.PI*2, WET = new Set([T.SHALLOW,T.DEEP,T.LAVA]), ring = (n,far) => Array.from({length:n},(_,i)=>[Math.cos(i/n*TAU)*far,Math.sin(i/n*TAU)*far]);
const FOOT = ring(6,.5), ROUND = ring(8,1), ROOM = 6, STEEP = .76; // in front of a view a tree would hide it: that far at least, and further the higher it is, as the camera looks down

/**
 * The trees of a biome as places for createTrees(). The same seed gives the same trees.
 * - `height(x,z)` is that of the ground, and `taken(x,z)` says where no tree can be: on a street, in a house, a stream or solid rock.
 * - `solids` are the stones and walls that stand there, as in meadow.js.
 * - `views` are the points {x, z, yaw} that cameras are sent to. Nothing hides them, and each gets a tree behind it first.
 * - `share` is the part of the usual number to plant.
 */
export function planGrove({biome, seed, map, height, taken = ()=>false, solids = [], views = [], share = 1}) {
  const grove = groves[biome.id];
  if (!grove) return [];
  const rand = mulberry32(seed^0x67e55), cave = !!biome.look?.cave, [least,most] = grove.scale, list = [];
  const plans = grove.kinds.flatMap(({seeds,...kind},k)=>Array.from({length:seeds},(_,i)=>treePlan({...kind, stunted:grove.stunted, biome:biome.id, seed:1+Math.floor(hash(k,i,seed)*1e6)})));
  // Different species follow each other, so that even a few trees are a mixture.
  const turns = plans.map((plan,i)=>({plan,at:hash(i,3,seed)})).sort((a,b)=>a.at-b.at).map(p=>p.plan);
  const eyes = views.map(({x,z,yaw = Math.PI/4})=>({x,z,sin:Math.sin(yaw),cos:Math.cos(yaw)})), many = Math.round(grove.many*share), all = many*(1+AROUND);
  const wet = (x,z) => { const [i,j] = worldToHex(x,z); return !map.inb(i,j) || WET.has(map.tile(i,j)); };

  function fits(x,z,plan,scale) {
    const reach = plan.reach*scale, [i,j] = worldToHex(x,z);
    if (x<1 || z<1 || i>=SIDE-2 || j>=SIDE-2 || wet(x,z) || !cave && map.tile(i,j)===T.DIRT) return false; // bare earth is a worn path
    if (Math.hypot(x-MIDDLE.x,z-MIDDLE.z)<stage.radius+reach*.55) return false;
    if (list.some(t=>Math.hypot(t.x-x,t.z-z)<.75*(reach+t.plan.reach*t.scale))) return false;
    // A camera stands towards (sin, cos) of its yaw.
    for (const e of eyes) {
      const dx = x-e.x, dz = z-e.z, front = dx*e.sin+dz*e.cos, side = Math.abs(dx*e.cos-dz*e.sin);
      if (front>-1.2 && front<Math.max(ROOM,Math.min(11,plan.high*scale*STEEP))+reach && side<1.4+reach) return false;
    }
    if (taken(x,z)) return false;
    // Trees of one plan share their roots, which cannot follow the ground: it has to be even.
    const y = height(x,z);
    for (const [u,v] of FOOT) if (wet(x+u,z+v) || taken(x+u,z+v) || Math.abs(height(x+u,z+v)-y)>.16) return false;
    // No crown grows into a cliff or a house.
    for (const [u,v] of ROUND) for (const far of [.5,.9]) {
      const px = x+u*reach*far, pz = z+v*reach*far;
      if (height(px,pz)>y+plan.high*scale*.3 || !wet(px,pz) && taken(px,pz,true)) return false;
    }
    return !solids.some(s=>Math.hypot(s.x-x,s.z-z)<Math.max(s.w,s.d)+.4);
  }
  function plant(px,pz) {
    const [i,j] = worldToHex(px,pz), x = hx(i,j), z = hz(i,j); // the trunk takes up one cell of the walking grid
    const plan = turns[list.length%turns.length], scale = least+(most-least)*rand(), warm = .94+.12*rand(), yaw = rand()*TAU;
    if (!fits(x,z,plan,scale)) return false;
    return !!list.push({plan, x, z, yaw, scale, tint:[warm,.96+.08*rand(),2-warm-.05]});
  }
  // First one in the sight of every camera, behind what it looks at or beside it.
  for (const {x,z,sin,cos} of eyes) for (let tries=0,stands=0;tries<160 && stands<1 && list.length<all;tries++) {
    const back = -1.5-4.5*rand(), side = (rand()-.5)*10;
    if (plant(x+sin*back+cos*side,z+cos*back-sin*side)) stands++;
  }
  // Then the others, in loose groups with open land between them.
  const wood = (x,z) => { if (vnoise(x*.17,z*.17,seed+31)+.35*rand()>.56) plant(HOME.x+x,HOME.z+z); };
  for (let tries=0;tries<2500 && list.length<many;tries++) wood(rand()*40,rand()*36);
  const wide = (map.W+1)*CELL, deep = (map.H*ROW+1)*CELL;
  for (let tries=0;tries<14000 && list.length<all;tries++) wood(rand()*wide-HOME.x,rand()*deep-HOME.z);
  return list;
}
