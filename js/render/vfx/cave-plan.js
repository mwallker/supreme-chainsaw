// Where the rock of the caverns ends and their halls begin, on the stage of the playground. No DOM, so tests can import it.
// caverns.js draws them, and goes only by the heights of the map: a level may have any other plan.
import { hash, vnoise } from '../../rng.js';
import { T } from '../../data/tiles.js';
import { CELL, ROW, hx, hz, neighbors, worldToHex } from '../../sim/hex.js';

/** How many levels the solid rock stands above the lowest floor. What is at least `SOLID` levels high is rock and no floor. */
export const ROCK = 10, SOLID = 7;

const MIDDLE = (([x,y])=>({x:hx(x,y), z:hz(x,y)}))(worldToHex(20.25,17.57)); // the stage, in metres. All below counts from there: x to the east, z to the south
const SIDE = Math.round(40/CELL), HOME = worldToHex(MIDDLE.x,MIDDLE.z); // the same as in biome-profiles.js, which imports this
const EAST = (SIDE-1)*CELL, SOUTH = (SIDE-1)*ROW*CELL;

const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
/** How far a point lies inside of an oval, in metres, about. */
const oval = (x,z,cx,cz,rx,rz) => (1-Math.hypot((x-cx)/rx,(z-cz)/rz))*Math.min(rx,rz);
/** The same for a tunnel through `points`, half as wide as `wide`. Also how far along it the point is, from 0 to 1. */
function tunnel(x,z,points,wide) {
  let best = -99, along = 0;
  for (let i=1;i<points.length;i++) {
    const [ax,az] = points[i-1], [bx,bz] = points[i], ux = bx-ax, uz = bz-az, t = clamp(((x-ax)*ux+(z-az)*uz)/(ux*ux+uz*uz),0,1);
    const d = wide-Math.hypot(x-ax-t*ux,z-az-t*uz);
    if (d>best) { best = d; along = (i-1+t)/(points.length-1); }
  }
  return [best,along];
}

/**
 * The caverns of a seed. A hall lies around the stage and opens on a river, that comes out of the rock in the west and leaves in the east. Tunnels
 * lead up to a grotto in the north-east, to a gallery in the north and into an old mine in the west.
 * - `floor(x,z,wet)` is the level of the floor at a point of the map in metres, or `ROCK`. `wet` says whether the river runs there.
 * - `mine` are the points of the tunnel with the rails, and `hearts` the places where most crystals grow, as {x, z, reach, tint}, and `great` how many of them are the largest of all.
 * - `beam` is where daylight falls through the ceiling: the middle of the spot on the floor, and its radius.
 * - `views` are places for a camera.
 */
export function cavePlan(seed) {
  const roam = (n,far) => (hash(n,17,seed)-.5)*2*far;
  const grotto = {x:10.2+roam(1,.8), z:-9+roam(2,.7)}, gallery = {x:-4+roam(3,1), z:-12.6+roam(4,.6)}, pit = {x:-13.4+roam(5,.8), z:-6.4+roam(6,.6)};
  const climb = [[4.6,-4],[7.4,-5.4+roam(7,.4)],[grotto.x,grotto.z]], rise = [[-1.6,-5],[-1+roam(8,.7),-8.4],[gallery.x,gallery.z]];
  const mine = [[-7.2,-1.6],[-10+roam(9,.4),-4.2],[pit.x,pit.z],[-17.6,-7.6+roam(10,.8)]];
  // Pillars that hold the ceiling, none of them near the stage.
  const pillars = [[-5.9+roam(11,.3),-3.6,.75],[1.9+roam(13,.4),-5.9,.6],[gallery.x+1.7,gallery.z+.5,.55],[-9.6,5+roam(14,.3),.6]];
  function room(x,z,wet) {
    const rough = 1.15*(vnoise(x*.55+60,z*.55+60,seed+11)-.5)+.6*(vnoise(x*1.5+60,z*1.5+60,seed+12)-.5);
    let deep = oval(x,z,-.7,.5,8.8,7.3)+rough*1.3;
    const river = 7.1, slot = Math.abs(x)<9.5 ? 3.9 : 2.7+.9*vnoise(x*.4,3,seed+14); // the bed is about 3.5 m wide, and there is a bank on both sides
    deep = Math.max(deep,slot-Math.abs(z-river)+rough);
    const inGrotto = oval(x,z,grotto.x,grotto.z,4.9,4.1)+rough, inGallery = oval(x,z,gallery.x,gallery.z,5.2,3.2)+rough;
    deep = Math.max(deep,inGrotto,inGallery,oval(x,z,pit.x,pit.z,3.1,2.6)+rough*.8);
    const [up,far] = tunnel(x,z,climb,1.5), [north,high] = tunnel(x,z,rise,1.45), [west] = tunnel(x,z,mine,1.45);
    deep = Math.max(deep,up+rough*.55,north+rough*.55,west+rough*.4);
    for (const [px,pz,wide] of pillars) deep = Math.min(deep,Math.hypot(x-px,z-pz)-wide-.35*rough);
    if (wet) deep = Math.max(deep,.6);
    return {deep, climb:inGrotto>up ? 1 : up>-3 ? far : 0, rise:inGallery>north ? 1 : north>-3 ? high : 0};
  }
  return {
    grotto, gallery, mine:mine.map(([x,z])=>({x:x+MIDDLE.x,z:z+MIDDLE.z})),
    hearts:[{x:grotto.x+1.2,z:grotto.z-.6,reach:4.4,tint:1,great:3},{x:grotto.x-3.2,z:grotto.z+1.2,reach:2.6,tint:0},{x:-6.6,z:-4.6,reach:3.6,tint:0},{x:gallery.x,z:gallery.z,reach:5,tint:0},{x:2.4,z:-6.4,reach:3,tint:0},{x:-8.6,z:3.4,reach:3,tint:2},{x:pit.x,z:pit.z,reach:2.6,tint:2},{x:7,z:8.8,reach:3.4,tint:0}]
      .map(h=>({...h,x:h.x+MIDDLE.x,z:h.z+MIDDLE.z})),
    beam:{x:MIDDLE.x, z:MIDDLE.z, wide:3.5},
    views:{hall:{x:MIDDLE.x-1.4, z:MIDDLE.z-1.2, zoom:1.15}, grotto:{x:grotto.x+MIDDLE.x-.4, z:grotto.z+MIDDLE.z+.4, zoom:2}, gallery:{x:gallery.x+MIDDLE.x, z:gallery.z+MIDDLE.z+.4, zoom:2}, mine:{x:pit.x+MIDDLE.x+.6, z:pit.z+MIDDLE.z+.6, zoom:2.4}, inside:{x:MIDDLE.x-1.6, z:MIDDLE.z-1.8, zoom:2.3, pitch:.17, yaw:.62}},
    floor(px,pz,wet = false) {
      // Rock closes the map all around. Only the river goes on.
      if (!wet && (px<1.25 || pz<1.25 || px>EAST-.8 || pz>SOUTH-.8)) return ROCK;
      const x = px-MIDDLE.x, z = pz-MIDDLE.z, {deep,climb,rise} = room(x,z,wet);
      if (deep<=0) return ROCK;
      if (wet || Math.hypot(x,z)<7) return 0;
      return Math.round(Math.max(2.4*clamp((climb-.25)/.5,0,1),3.4*clamp((rise-.2)/.6,0,1)));
    },
  };
}

/** Cuts the caverns into the stage map. `water(x,y)` says which cells the river takes. What nobody could reach from the stage stays rock. */
export function layoutCave(map, seed, water) {
  const {floor} = cavePlan(seed), levels = new Uint8Array(SIDE*SIDE), reached = new Uint8Array(SIDE*SIDE), next = [HOME];
  for (let y=0;y<SIDE;y++) for (let x=0;x<SIDE;x++) levels[map.idx(x,y)] = floor(hx(x,y),hz(x,y),water(x,y));
  reached[map.idx(...HOME)] = 1;
  for (let at;(at = next.pop());) for (const [x,y] of neighbors(...at)) {
    if (x<0 || y<0 || x>=SIDE || y>=SIDE || reached[map.idx(x,y)] || levels[map.idx(x,y)]===ROCK) continue;
    reached[map.idx(x,y)] = 1;
    next.push([x,y]);
  }
  // Halls of different heights meet in slopes: no cell of the floor lies more than a level above the one beside it.
  for (let level=0;level<SOLID;level++) for (let y=0;y<SIDE;y++) for (let x=0;x<SIDE;x++) {
    if (!reached[map.idx(x,y)] || levels[map.idx(x,y)]!==level) continue;
    for (const [a,b] of neighbors(x,y)) if (map.inb(a,b) && reached[map.idx(a,b)]) levels[map.idx(a,b)] = Math.min(levels[map.idx(a,b)],level+1);
  }
  for (let y=0;y<SIDE;y++) for (let x=0;x<SIDE;x++) {
    const k = map.idx(x,y);
    map.tiles[k] = water(x,y) ? T.SHALLOW : T.DIRT;
    map.elev[k] = reached[k] ? levels[k] : ROCK;
  }
}
