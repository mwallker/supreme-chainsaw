// The land around the plot of the playground: uplands with bluffs, rifts, sinkholes and stacks. The plot itself, 40 m wide with the stage, the hill
// and its fall, lies in the middle and stays as biome-profiles.js lays it out. No DOM and no three, so tests can import it.
//
// The map has one level of water and no ground below it, so the land rises first, and what is deep is cut down into that.
import { hash, mulberry32, vnoise } from '../../rng.js';
import { CELL, ROW } from '../../gameplay/hex.js';

/** Cells of the plot to each side. The map is three plots wide and three deep. */
export const PLOT = Math.round(40/CELL), SIDE = PLOT*3;
/** Where the plot begins, in cells and in metres. The number of rows is even, so that cells lie in the plot as they do in a map of its own. */
export const FIRST = {x:PLOT, y:PLOT-1}, HOME = {x:FIRST.x*CELL, z:FIRST.y*ROW*CELL};
const WIDE = PLOT*CELL, DEEP = PLOT*ROW*CELL, EAST = SIDE*CELL, SOUTH = SIDE*ROW*CELL;

const clamp = (v,a,b) => Math.max(a,Math.min(b,v)), lerp = (a,b,t) => a+(b-a)*t;
const smoothstep = (v,a,b) => { const t = clamp((v-a)/(b-a),0,1); return t*t*(3-2*t); };

/** How far a river leaves its straight course, in metres to the south, `x` metres from the stage. It keeps to it on the plot. */
export function meander(x, seed) {
  const out = smoothstep(Math.abs(x),20,34);
  return out ? out*(5.5*Math.sin(x*.115+hash(1,3,seed)*6.28)+5*(vnoise(x*.09+90,4,seed+71)-.5)) : 0;
}
/** How much of its width a river keeps there: it has a ford on each side of the plot, where one can wade. */
export function narrows(x, seed) {
  const at = side => 27+5*hash(side,8,seed);
  return 1-.55*Math.max(1-smoothstep(Math.abs(x-at(1)),1.5,5),1-smoothstep(Math.abs(x+at(2)),1.5,5));
}

/** Metres from a point to a line through `points`, and how far along it the nearest place is, from 0 to 1. */
function along(points,x,z) {
  let far = Infinity, t = 0;
  for (let i=1;i<points.length;i++) {
    const a = points[i-1], b = points[i], ux = b.x-a.x, uz = b.z-a.z, s = clamp(((x-a.x)*ux+(z-a.z)*uz)/(ux*ux+uz*uz),0,1), d = Math.hypot(x-a.x-s*ux,z-a.z-s*uz);
    if (d<far) { far = d; t = (i-1+s)/(points.length-1); }
  }
  return {far,t};
}

/**
 * The land around the plot for one biome and seed. `form` is `relief` of its profile: `roll` levels of gentle hills, `bluffs` levels of each of two
 * steps on top of them, `sheer` how much of their edges breaks off instead of sloping, from 0 to 1, how many `rifts`, `holes` and `stacks` there are,
 * and `wet`, how many of the holes and rifts reach down to the water of the biome.
 * - `river(x,z)` is how many metres a point lies from the river, and `path(x,z)` from the middle of the nearest road. Roads run through cuttings.
 * - `level(x,z)` is the height in levels at a point of the map in metres, without the plot, where it is 0.
 * - `pool(x,z)` says whether the water of the biome stands there, and `bare(x,z)` whether it is the floor of something deep.
 * - `views` are places for a camera, in metres.
 */
export function reliefPlan(form, seed, {river = () => Infinity, path = () => Infinity} = {}) {
  const rand = mulberry32(seed^0x51de), {roll,bluffs,sheer} = form;
  const out = (x,z) => Math.hypot(Math.max(HOME.x-x,x-HOME.x-WIDE,0),Math.max(HOME.z-z,z-HOME.z-DEEP,0));
  const gentle = (x,z) => roll*(.25+.75*vnoise(x*.062+7,z*.062+7,seed+201));
  /** One step of the uplands: 0 below it, 1 on top. Its edge is a cliff in some places and a slope in others, and seldom anything between: rock and turf would take turns there and look torn. */
  function step(x,z,n) {
    const high = .7*vnoise(x*.052+n*31,z*.052+n*17,seed+210+n)+.22*vnoise(x*.13,z*.13,seed+220+n)+.08*vnoise(x*.42,z*.42,seed+230+n);
    const soft = smoothstep(vnoise(x*.055+n*13,z*.055+40,seed+240+n),sheer-.03,sheer+.04), wide = lerp(.006,.23,soft), edge = n ? .55 : .46;
    return smoothstep(high,edge-wide,edge+wide);
  }
  /** The land before anything is cut into it. */
  function upland(x,z) {
    const far = out(x,z);
    if (!far) return 0;
    const ragged = vnoise(x*.16+3,z*.16+3,seed+203), rise = smoothstep(far+4*(ragged-.5),1.5,14)*smoothstep(river(x,z),1.2+2.5*ragged,9+6*ragged);
    const high = rise*(gentle(x,z)+bluffs*(step(x,z,0)+step(x,z,1)));
    return Math.min(high,rise*gentle(x,z)+Math.max(0,path(x,z)-2)*1.1);
  }

  const cuts = [], stacks = [];
  const box = (points,r) => ({x0:Math.min(...points.map(p=>p.x))-r, x1:Math.max(...points.map(p=>p.x))+r, z0:Math.min(...points.map(p=>p.z))-r, z1:Math.max(...points.map(p=>p.z))+r});
  /** Whether something of radius `r` fits in there: on the map, off the plot, the river and the roads, and not into another one. */
  const free = (x,z,r) => x>r+2 && z>r+2 && x<EAST-r-2 && z<SOUTH-r-2 && out(x,z)>r+4 && river(x,z)>r+3 && path(x,z)>r+3
    && [...cuts,...stacks].every(c=>along(c.points,x,z).far>r+c.wide+2.5);
  const anywhere = () => ({x:rand()*EAST, z:rand()*SOUTH});
  /** Looks for the best of several free places, the highest or whatever `worth` likes. */
  function site(r, worth = p=>upland(p.x,p.z), tries = 160) {
    let best = null, most = -Infinity;
    for (let n=0;n<tries;n++) { const p = anywhere(); if (!free(p.x,p.z,r)) continue; const w = worth(p)+2.5*rand(); if (w>most) { most = w; best = p; } }
    return best;
  }
  const least = Math.max(3,Math.min(5,(roll+bluffs)*.7)); // levels that the land has to be high for something deep

  for (let n=0,tries=0;n<form.rifts && tries<form.rifts*14;tries++) {
    const start = site(3,undefined,40);
    if (!start) break;
    // It goes both ways from there, as long as there is room, and bends a little at each step.
    const turn = rand()*6.28, wide = 1.7+1.5*rand(), most = 9+9*rand(), arms = [1,-1].map(way=>{
      const arm = [];
      let {x,z} = start, a = turn+(way<0 ? Math.PI : 0);
      for (let l=0;l<most;l+=1.8) {
        a += (rand()-.5)*.75;
        x += Math.cos(a)*1.8; z += Math.sin(a)*1.8;
        if (!free(x,z,2.2) || upland(x,z)<least*.6) break;
        arm.push({x,z});
      }
      return arm;
    });
    const points = [...arms[1].reverse(),start,...arms[0]], length = (points.length-1)*1.8;
    if (length<12 || upland(start.x,start.z)<least) continue;
    if (upland(points[0].x,points[0].z)>upland(points.at(-1).x,points.at(-1).z)) points.reverse(); // the lower end is the way in
    cuts.push({kind:'rift', points, wide, length, wet:n/form.rifts<form.wet && !!form.liquid, open:rand()<.75, at:start, ...box(points,wide+2)});
    n++;
  }
  for (let n=0;n<form.holes;n++) {
    const r = n ? 2.2+2.4*rand() : 4.2+rand(), at = site(r+1);
    if (!at || upland(at.x,at.z)<least) continue;
    cuts.push({kind:'hole', points:[at,{x:at.x+.01,z:at.z}], wide:r, length:0, wet:(n+.5)/form.holes<form.wet, at, ...box([at],r+2)});
  }
  for (let n=0;n<form.stacks;n++) {
    const r = 1.5+1.1*rand(), at = site(r,p=>4-upland(p.x,p.z)*.5);
    if (at) stacks.push({points:[at,{x:at.x+.01,z:at.z}], wide:r, high:4+Math.floor(5*rand()), at, ...box([at],r+1)});
  }
  for (const s of stacks) s.top = Math.round(upland(s.at.x,s.at.z))+s.high;

  const inBox = (c,x,z) => x>c.x0 && x<c.x1 && z>c.z0 && z<c.z1;
  /** How many metres a point lies inside of a cut, and how far along it. */
  function within(c,x,z) {
    const {far,t} = along(c.points,x,z), rough = .55*(vnoise(x*.55,z*.55,seed+251)-.5)+.3*(vnoise(x*1.3,z*1.3,seed+252)-.5);
    const wide = c.kind==='rift' ? c.wide*Math.min(1,.45+2.6*Math.min(t,1-t))*(.8+.5*vnoise(t*c.length*.3,c.wide*9,seed+253)) : c.wide*(1+.5*rough);
    return {deep:wide-far+rough, t, wide};
  }
  /** The floor of a cut: down to the bottom, but one end of an open rift leads up to the land. */
  const floorOf = (c,t,land) => c.wet ? 0 : c.kind==='rift' && c.open ? Math.max(1,Math.round(lerp(land,1,clamp(t*c.length/(land*1.15),0,1)))) : 1;
  const cutAt = (x,z) => { for (const c of cuts) if (inBox(c,x,z)) { const w = within(c,x,z); if (w.deep>0) return {c,...w}; } return null; };

  function level(x,z) {
    let land = upland(x,z);
    for (const s of stacks) if (inBox(s,x,z) && Math.hypot(x-s.at.x,z-s.at.z)<s.wide+.7*(vnoise(x*.9,z*.9,seed+254)-.5)) land = s.top-Math.round(1.4*vnoise(x*.8,z*.8,seed+255));
    land = Math.round(land);
    const cut = land>0 && cutAt(x,z);
    return cut ? Math.min(land,floorOf(cut.c,cut.t,land)) : land;
  }
  const pick = list => list.map(c=>({c,high:upland(c.at.x,c.at.z)-out(c.at.x,c.at.z)*.05})).sort((a,b)=>b.high-a.high)[0]?.c.at;
  const view = (at,rest) => at && {x:at.x, z:at.z, ...rest};
  // One looks into a rift along it, from the lower end.
  const rift = cuts.filter(c=>c.kind==='rift').sort((a,b)=>b.wide*b.length-a.wide*a.length)[0], ends = rift && [0,.5].map(t=>rift.points[Math.round((rift.points.length-1)*t)]);
  // The best look at a bluff: from below its highest and steepest edge.
  let bluff = null, most = 4;
  for (let z=6;z<SOUTH-6;z+=1.5) for (let x=6;x<EAST-6;x+=1.5) {
    if (out(x,z)<4 || cutAt(x,z)) continue;
    const drop = upland(x-.8,z-.8)-upland(x+.8,z+.8)-out(x,z)*.03; // it faces the usual camera
    if (drop>most) { most = drop; bluff = {x:x+.8, z:z+.8}; }
  }
  return {
    cuts, stacks, upland, level, out,
    pool(x,z) { const cut = cutAt(x,z); return !!cut && cut.c.wet && cut.deep>(cut.c.kind==='rift' ? .1 : .5); },
    bare(x,z) { return !!cutAt(x,z); },
    views:{bluff:view(bluff,{zoom:.9}), rift:rift && view(ends[1],{zoom:1, yaw:Math.atan2(ends[0].x-ends[1].x,ends[0].z-ends[1].z)}), hole:view(pick(cuts.filter(c=>c.kind==='hole')),{zoom:1.1})},
  };
}
