// Where bridges span what nobody can wade through: the lava of the Ashlands and the rift of the Voidscar. No DOM and no three, so
// tests can import it. crossings.js draws them, and walk-preview.js lets creatures walk on their cells.
import { BIOME, CROSSING } from '../enums.js';
import { T } from '../../data/tiles.js';
import { vnoise } from '../../rng.js';
import { CELL, ROW, hx, hz, worldToHex } from '../../sim/hex.js';

/** Metres from the middle of a bridge to its side, how much of that can be walked on, and how far it reaches over dry land at each end. */
export const HALF = 1.35, WALK = .82, REST = 1.3;
const APART = 3; // m: neither end is nearer to anything else that would close it

/** What leads over in each biome, see crossings.js. The seed says which stands where. */
export const KINDS = {
  [BIOME.ASHLANDS]:[CROSSING.STONE,CROSSING.ARCH,CROSSING.WOOD,CROSSING.NECK],
  [BIOME.VOID]:[CROSSING.CRYSTAL,CROSSING.ARCH,CROSSING.STONE,CROSSING.NECK]
};

/** How far a point lies along a bridge and across it, in metres from its middle. */
export const across = ({x,z,sin,cos},px,pz) => [(px-x)*sin+(pz-z)*cos,(px-x)*cos-(pz-z)*sin];

const SLOPE = 1.3; // m: how wide the sides of a neck of land are
/**
 * How much of a neck of land there is `s` metres along it and `t` across: 1 on its back, 0 beside it. It is narrowest in the middle. Its sides slope
 * gently: steep ones would become cliffs, and the points of the lattice would show in the line of the river.
 */
export function neckAt({x,z,half}, s, t) {
  const wide = .5+.42*Math.min(1.6,Math.abs(s)/half)**2+.3*(vnoise(s*.7+x,Math.sign(t)*5+z,31)-.5), v = Math.min(1,Math.max(0,(wide+SLOPE-Math.abs(t))/SLOPE));
  return v*v*(3-2*v);
}

/**
 * One bridge near each of the points `near` ({x, z} in metres, about on the river), as {kind, x, z, sin, cos, half, cells}: its middle, the way it leads,
 * half of the length between the banks, and the numbers of the wet cells that it carries one over. Among the places around a point it takes one
 * where the banks are level and dry and `long` metres apart, or close to that.
 */
export function crossingsPlan(map, near, kinds, seed, long = 3) {
  const wet = (x,z) => { const [i,j] = worldToHex(x,z); return map.inb(i,j) && map.tiles[map.idx(i,j)]===T.SHALLOW; };
  const level = (x,z) => { const [i,j] = worldToHex(x,z); return map.inb(i,j) ? map.elev[map.idx(i,j)] : 99; };
  const list = [];
  for (const spot of near) {
    let best = null, least = Infinity;
    for (let u=-5;u<=5;u+=.6) for (let v=-5;v<=5;v+=.5) {
      const x = spot.x+u, z = spot.z+v;
      if (!wet(x,z)) continue;
      for (let turn=-.7;turn<=.71;turn+=.2) {
        const sin = Math.sin(turn), cos = Math.cos(turn), rows = [-WALK,0,WALK];
        /** Steps to the first place that is dry over the whole width, or Infinity where something is in the way behind it. */
        const bank = way => {
          for (let s=.2;s<5;s+=.1) {
            if (rows.some(t=>wet(x+way*s*sin+t*cos,z+way*s*cos-t*sin))) continue;
            for (let e=s;e<s+REST+1.2;e+=.3) if (rows.some(t=>{ const px = x+way*e*sin+t*cos, pz = z+way*e*cos-t*sin; return wet(px,pz) || level(px,pz)>(e<s+REST ? 0 : 1); })) return Infinity;
            return s;
          }
          return Infinity;
        };
        const a = bank(1), b = a<Infinity ? bank(-1) : Infinity;
        if (b===Infinity || list.some(c=>Math.hypot(c.x-x,c.z-z)<c.half+HALF+APART)) continue;
        const cost = Math.abs(a+b-long)+.12*Math.hypot(u,v)+.4*Math.abs(turn);
        if (cost<least) { least = cost; best = {x:x+(a-b)/2*sin, z:z+(a-b)/2*cos, sin, cos, half:(a+b)/2}; }
      }
    }
    if (!best) continue;
    // One can walk on all of a neck that stands clear of the river.
    const kind = kinds[(seed+list.length)%kinds.length], neck = kind===CROSSING.NECK, dry = k => neckAt(best,...across(best,hx(k%map.W,Math.floor(k/map.W)),hz(k%map.W,Math.floor(k/map.W))))>.4;
    list.push({...best, kind, cells:cellsOf(map,best,neck ? 2.4 : WALK).filter(k=>map.tiles[k]===T.SHALLOW && (!neck || dry(k)))});
  }
  return list;
}

/** The cells of the map within `side` metres of the line from one end of a bridge to the other. */
export function cellsOf(map, bridge, side = WALK) {
  const far = bridge.half+REST+side, [i0,j0] = worldToHex(bridge.x-far,bridge.z-far), cells = [];
  for (let j=j0-1;j<=j0+2*far/(CELL*ROW)+2;j++) for (let i=i0-1;i<=i0+2*far/CELL+2;i++) {
    const [s,t] = across(bridge,hx(i,j),hz(i,j));
    if (map.inb(i,j) && Math.abs(s)<bridge.half+REST+side-WALK && Math.abs(t)<side) cells.push(map.idx(i,j));
  }
  return cells;
}
