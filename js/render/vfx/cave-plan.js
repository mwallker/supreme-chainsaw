// Where the rock of the caverns ends and their halls begin, on the stage of the playground. No DOM, so tests can import it.
// caverns.js draws them, and goes only by the heights of the map: a level may have any other plan.
import { hash, mulberry32, vnoise } from '../../rng.js';
import { T } from '../../data/tiles.js';
import { CELL, ROW, hx, hz, neighbors, worldToHex } from '../../gameplay/hex.js';
import { HOME, SIDE, meander } from './relief.js';

/** How many levels the solid rock stands above the lowest floor. What is at least `SOLID` levels high is rock and no floor. */
export const ROCK = 10, SOLID = 7;

const MIDDLE = (([x,y])=>({x:hx(x,y), z:hz(x,y)}))(worldToHex(HOME.x+20.25,HOME.z+17.57)); // the stage, in metres. All below counts from there: x to the east, z to the south
const START = worldToHex(MIDDLE.x,MIDDLE.z);
const EAST = (SIDE-1)*CELL, SOUTH = (SIDE-1)*ROW*CELL;

const clamp = (v,a,b) => Math.max(a,Math.min(b,v)), lerp = (a,b,t) => a+(b-a)*t;
/** The highest floor: a ceiling has to go over it, and caverns.js takes what is higher for the foot of a wall. */
const HIGHEST = 4;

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
 * The halls around the plot, in metres from the stage. They lie in rows, moved about by chance, and each has a tunnel to the nearest one that has
 * a way to the stage already. `doors` are the places on the plot where the first tunnels begin, and the banks of the river are two more on each side.
 */
function farHalls(seed, river, doors) {
  const rand = mulberry32(seed^0x3ca7e), halls = [], tunnels = [], cuts = [], bank = (x,side) => ({x, z:river+meander(x,seed)+side*2.4});
  const [west,east,north,south] = [2.5-MIDDLE.x,EAST-2.5-MIDDLE.x,2.5-MIDDLE.z,SOUTH-2.5-MIDDLE.z];
  for (let z=-44;z<46;z+=12.5) for (let x=-54;x<56;x+=15) {
    const hall = {x:x+(rand()-.5)*6, z:z+(rand()-.5)*5, rx:4.6+3.4*rand(), rz:3.8+2.2*rand(), level:Math.floor(rand()*(HIGHEST+1)), turn:rand()*6.28, odd:rand()};
    const {rx,rz} = hall;
    hall.x = clamp(hall.x,west+rx,east-rx); hall.z = clamp(hall.z,north+rz,south-rz);
    if (Math.abs(hall.x)<21+rx && hall.z>-19-rz && hall.z<20+rz) continue; // the plot
    const off = hall.z-river-meander(hall.x,seed);
    if (Math.abs(off)<rz+4) hall.level = 0; // beside the river, and open to it
    halls.push(hall);
  }
  // The nearest hall first, and always from where one can get to.
  const known = [doors.north,doors.east,doors.west,...[-24,24,-40,40].flatMap(x=>[bank(x,-1),bank(x,1)])].map(p=>({...p,level:p===doors.north || p.x===doors.north.x ? 3 : p.x===doors.east.x ? 2 : 0}));
  const same = (a,b) => (a.z-river-meander(a.x,seed))*(b.z-river-meander(b.x,seed))>0; // no tunnel crosses the river
  const inPlot = p => Math.abs(p.x)<20 && p.z>-17 && p.z<17;
  const left = new Set(halls);
  while (left.size) {
    let best = null, short = Infinity;
    for (const hall of left) for (const from of known) {
      const far = Math.hypot(hall.x-from.x,hall.z-from.z);
      // Straight through the plot is no way.
      if (far<short && same(hall,from) && ![.35,.5,.65,.8].some(t=>inPlot({x:lerp(from.x,hall.x,t),z:lerp(from.z,hall.z,t)}))) { short = far; best = {hall,from}; }
    }
    if (!best) break;
    const {hall,from} = best, side = (rand()-.5)*.35, mx = (hall.x+from.x)/2-(hall.z-from.z)*side, mz = (hall.z+from.z)/2+(hall.x-from.x)*side;
    tunnels.push({points:[[from.x,from.z],[mx,mz],[hall.x,hall.z]], from:from.level, to:hall.level, wide:1.35+.7*rand()});
    left.delete(hall);
    known.push(hall);
  }
  const open = halls.filter(h=>!left.has(h));
  for (const h of open) {
    const r = Math.min(h.rx,h.rz), kind = h.level>=3 ? h.odd<.6 ? 'chasm' : 'pit' : h.level<2 && h.odd<.55 ? 'ledge' : null;
    // A tunnel comes in at the middle, so what is deep keeps to one side of it.
    const c = Math.cos(h.turn), s = Math.sin(h.turn);
    if (kind) cuts.push({kind, ...h, x:h.x+c*r*.42, z:h.z+s*r*.42, c, s, r});
  }
  const roads = (x,z) => tunnels.some(({points,wide})=>tunnel(x,z,points,wide*.62)[0]>0);
  return {
    halls:open.map(h=>({...h,x:h.x+MIDDLE.x,z:h.z+MIDDLE.z})),
    hearts:open.map((h,i)=>({x:h.x,z:h.z,reach:Math.min(h.rx,h.rz)*.85,tint:i%5===1 ? 1 : i%5===3 ? 2 : 0,...(i%4===1 && {great:1})}))
      .concat(cuts.filter(c=>c.kind==='chasm').map((c,i)=>({x:c.x,z:c.z,reach:Math.min(1.4,c.r*.3),tint:i%3,deep:true}))),
    chasm:cuts.filter(c=>c.kind==='chasm').sort((a,b)=>b.r-a.r)[0] || cuts[0],
    /** How far a point lies inside of a hall or tunnel, and at which level its floor is there. */
    at(x,z,rough) {
      let deep = -99, level = 0;
      if (Math.abs(x)<17 && Math.abs(z)<15) return {deep,level};
      for (const h of open) {
        if (Math.abs(x-h.x)>h.rx+4 || Math.abs(z-h.z)>h.rz+4) continue;
        const d = oval(x,z,h.x,h.z,h.rx,h.rz)+rough;
        if (d>deep) { deep = d; level = h.level; }
      }
      for (const t of tunnels) {
        const [a,b,c] = t.points;
        if (x<Math.min(a[0],b[0],c[0])-5 || x>Math.max(a[0],b[0],c[0])+5 || z<Math.min(a[1],b[1],c[1])-5 || z>Math.max(a[1],b[1],c[1])+5) continue;
        const [d,way] = tunnel(x,z,t.points,t.wide), own = d+rough*.45;
        if (own>deep) { deep = own; level = lerp(t.from,t.to,clamp((way-.2)/.6,0,1)); }
      }
      return {deep,level};
    },
    cut(x,z) {
      for (const {kind,x:cx,z:cz,c,s,r} of cuts) {
        const dx = x-cx, dz = z-cz;
        if (Math.hypot(dx,dz)>r*1.6) continue;
        const out = dx*c+dz*s, side = dz*c-dx*s, ragged = .8*(vnoise(x*.7+60,z*.7+60,seed+31)-.5);
        const inside = kind==='chasm' ? .9-Math.abs(out+.5*Math.sin(side*.8))-.25*Math.max(0,Math.abs(side)-r*.9)+ragged : kind==='pit' ? r*.36-Math.hypot(dx,dz)+ragged : out+ragged;
        if (inside>0 && !roads(x,z)) return kind==='ledge' ? {up:3} : {floor:0};
      }
      return null;
    },
  };
}

/**
 * The caverns of a seed. A hall lies around the stage and opens on a river, that comes out of the rock in the west and leaves in the east. Tunnels
 * lead up to a grotto in the north-east, to a gallery in the north and into an old mine in the west. All of that lies on the plot in the middle of
 * the map. More halls lie around it on several floors, with chasms and pits in the higher ones and ledges in others, see `farHalls`.
 * - `floor(x,z,wet)` is the level of the floor at a point of the map in metres, or `ROCK`. `wet` says whether the river runs there.
 * - `mine` are the points of the tunnel with the rails, and `hearts` the places where most crystals grow, as {x, z, reach, tint}, and `great` how many of them are the largest of all. A `deep` one is the floor of a chasm, away from the walls of its hall.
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
  const RIVER = 7.1, far = farHalls(seed,RIVER,{north:gallery, east:grotto, west:{x:-17.6,z:mine[3][1]}});
  function room(x,z,wet) {
    const rough = 1.15*(vnoise(x*.55+60,z*.55+60,seed+11)-.5)+.6*(vnoise(x*1.5+60,z*1.5+60,seed+12)-.5);
    let deep = oval(x,z,-.7,.5,8.8,7.3)+rough*1.3;
    const river = RIVER+meander(x,seed), slot = Math.abs(x)<9.5 ? 3.9 : 2.7+.9*vnoise(x*.4,3,seed+14); // the bed is about 3.5 m wide, and there is a bank on both sides
    deep = Math.max(deep,slot-Math.abs(z-river)+rough);
    const inGrotto = oval(x,z,grotto.x,grotto.z,4.9,4.1)+rough, inGallery = oval(x,z,gallery.x,gallery.z,5.2,3.2)+rough;
    deep = Math.max(deep,inGrotto,inGallery,oval(x,z,pit.x,pit.z,3.1,2.6)+rough*.8);
    const [up,way] = tunnel(x,z,climb,1.5), [north,high] = tunnel(x,z,rise,1.45), [west] = tunnel(x,z,mine,1.45);
    deep = Math.max(deep,up+rough*.55,north+rough*.55,west+rough*.4);
    for (const [px,pz,wide] of pillars) deep = Math.min(deep,Math.hypot(x-px,z-pz)-wide-.35*rough);
    const outer = far.at(x,z,rough);
    deep = Math.max(deep,outer.deep);
    if (wet) deep = Math.max(deep,.6);
    return {deep, level:outer.level, climb:inGrotto>up ? 1 : up>-3 ? way : 0, rise:inGallery>north ? 1 : north>-3 ? high : 0};
  }
  return {
    grotto, gallery, mine:mine.map(([x,z])=>({x:x+MIDDLE.x,z:z+MIDDLE.z})),
    halls:far.halls,
    origin:HOME, // where the pattern of the ceiling starts
    hearts:[{x:grotto.x+1.2,z:grotto.z-.6,reach:4.4,tint:1,great:3},{x:grotto.x-3.2,z:grotto.z+1.2,reach:2.6,tint:0},{x:-6.6,z:-4.6,reach:3.6,tint:0},{x:gallery.x,z:gallery.z,reach:5,tint:0},{x:2.4,z:-6.4,reach:3,tint:0},{x:-8.6,z:3.4,reach:3,tint:2},{x:pit.x,z:pit.z,reach:2.6,tint:2},{x:7,z:8.8,reach:3.4,tint:0},...far.hearts]
      .map(h=>({...h,x:h.x+MIDDLE.x,z:h.z+MIDDLE.z})),
    beam:{x:MIDDLE.x, z:MIDDLE.z, wide:3.5},
    views:{hall:{x:MIDDLE.x-1.4, z:MIDDLE.z-1.2, zoom:1.15}, grotto:{x:grotto.x+MIDDLE.x-.4, z:grotto.z+MIDDLE.z+.4, zoom:2}, gallery:{x:gallery.x+MIDDLE.x, z:gallery.z+MIDDLE.z+.4, zoom:2}, mine:{x:pit.x+MIDDLE.x+.6, z:pit.z+MIDDLE.z+.6, zoom:2.4}, inside:{x:MIDDLE.x-1.6, z:MIDDLE.z-1.8, zoom:2.3, pitch:.17, yaw:.62},
      ...(far.chasm && {chasm:{x:far.chasm.x+MIDDLE.x, z:far.chasm.z+MIDDLE.z, zoom:1.3, yaw:Math.atan2(-far.chasm.s,far.chasm.c)}})},
    floor(px,pz,wet = false) {
      // Rock closes the map all around. Only the river goes on.
      if (!wet && (px<1.25 || pz<1.25 || px>EAST-.8 || pz>SOUTH-.8)) return ROCK;
      const x = px-MIDDLE.x, z = pz-MIDDLE.z, {deep,level,climb,rise} = room(x,z,wet);
      if (deep<=0) return ROCK;
      if (wet || Math.hypot(x,z)<7) return 0;
      return Math.round(Math.max(2.4*clamp((climb-.25)/.5,0,1),3.4*clamp((rise-.2)/.6,0,1),level));
    },
    /** How a point of the floor is cut down or raised after all slopes are laid: `floor` of what is deep, or how many levels it is `up`. Null for the rest. */
    cut:(px,pz) => far.cut(px-MIDDLE.x,pz-MIDDLE.z),
  };
}

/** Cuts the caverns into the stage map. `water(x,y)` says which cells the river takes. What nobody could reach from the stage stays rock. */
export function layoutCave(map, seed, water) {
  const {floor,cut} = cavePlan(seed), levels = new Uint8Array(SIDE*SIDE), reached = new Uint8Array(SIDE*SIDE), next = [START];
  for (let y=0;y<SIDE;y++) for (let x=0;x<SIDE;x++) levels[map.idx(x,y)] = floor(hx(x,y),hz(x,y),water(x,y));
  reached[map.idx(...START)] = 1;
  for (let at;(at = next.pop());) for (const [x,y] of neighbors(...at)) {
    if (x<0 || y<0 || x>=SIDE || y>=SIDE || reached[map.idx(x,y)] || levels[map.idx(x,y)]===ROCK) continue;
    reached[map.idx(x,y)] = 1;
    next.push([x,y]);
  }
  // Halls of different heights meet in slopes: no cell of the floor lies more than a level above the one beside it. What is cut into them comes later.
  for (let level=0;level<SOLID;level++) for (let y=0;y<SIDE;y++) for (let x=0;x<SIDE;x++) {
    if (!reached[map.idx(x,y)] || levels[map.idx(x,y)]!==level) continue;
    for (const [a,b] of neighbors(x,y)) if (map.inb(a,b) && reached[map.idx(a,b)]) levels[map.idx(a,b)] = Math.min(levels[map.idx(a,b)],level+1);
  }
  for (let y=0;y<SIDE;y++) for (let x=0;x<SIDE;x++) {
    const k = map.idx(x,y);
    map.tiles[k] = water(x,y) ? T.SHALLOW : T.DIRT;
    const own = reached[k] && !water(x,y) ? cut(hx(x,y),hz(x,y)) : null;
    map.elev[k] = !reached[k] ? ROCK : !own ? levels[k] : own.up ? Math.min(HIGHEST,levels[k]+own.up) : Math.min(levels[k],own.floor);
  }
}
