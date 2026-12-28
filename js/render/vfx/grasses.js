// The kinds of grass that belong to one biome each, besides the turf that grows everywhere: what they look like and where they stand.
// Their colours are in palettes.js under the same names. meadow.js plants them, in the campaign and in the playground alike.
import * as THREE from 'three';
import { EAR_SIDES } from '../enums.js';
import { hash, mulberry32, vnoise } from '../../rng.js';

/**
 * A plant of size 1, in metres; [from, to] is a range. Widths are half of the whole width.
 * - `leaves`: `n` blades with their tip `high` above the ground and `reach` away from the foot. `arch` lifts the middle: from 1 on the tip
 *   hangs. `curl` winds a blade around the plant, `even` ones point to all sides, `blunt` ones are broken off, and on `laden` ones lies snow, in
 *   the colour of the ear. `spread` is the radius of the foot.
 * - `stems`: the same for stalks, each with an `ear`. `nodes` are leaves on the stalk: [how many, how long, how wide].
 * - An ear with `round` is a solid spindle of that radius, with a flat end if it is `blunt`. Another ear is `long` and has `n` scales: each is
 *   `len` long and `wide`, stands off by the angle `open` and is widest at `belly`. They stand all `around`, on `two` sides or on `one`, get shorter
 *   towards the tip by `taper`, and hang by `droop`.
 * - `size` is how large it grows, and `dense` how many stand on a cell of the map in the middle of a colony. What `stays` is there at any
 *   distance, as flowers and reeds are, and the rest gets sparser like the turf. `bank` plants stand at the edge of water only, and `wet` ones there as well.
 */
export const GRASSES = {
  greenwood:{
    timothy:{name:'Timothy', size:[.8,1.15], dense:1.5, stays:true,
      leaves:{n:7, high:[.1,.22], reach:[.1,.22], wide:.011, arch:1.2, spread:.05},
      stems:{n:4, high:[.42,.6], reach:[.04,.17], wide:.0045, ear:{round:.0155, long:.125}}},
    quaking:{name:'Quaking grass', size:[.8,1.1], dense:1.5, stays:true,
      leaves:{n:6, high:[.07,.17], reach:[.08,.17], wide:.009, arch:1.2, spread:.05},
      stems:{n:4, high:[.32,.46], reach:[.05,.16], wide:.0035, arch:.25, ear:{n:8, long:.13, len:.062, wide:.013, open:1.15, belly:.78, taper:.45, droop:.75}}},
    fescue:{name:'Sheep’s fescue', size:[.75,1.2], dense:1.7,
      leaves:{n:36, high:[.03,.23], reach:[.03,.2], wide:.0045, arch:.8, spread:.05, even:true}},
    cocksfoot:{name:'Cocksfoot', size:[.8,1.15], dense:1.3, stays:true,
      leaves:{n:8, high:[.12,.3], reach:[.14,.3], wide:.017, arch:1.5, spread:.06},
      stems:{n:3, high:[.42,.56], reach:[.04,.14], wide:.0055, ear:{n:11, long:.15, len:.055, wide:.0155, open:.6, belly:.5, taper:.45, sides:EAR_SIDES.ONE}}},
  },
  marsh:{
    cattail:{name:'Cattail', size:[.8,1.15], dense:1.5, stays:true, bank:true,
      leaves:{n:8, high:[.6,1.05], reach:[.08,.32], wide:.016, arch:.35, spread:.06},
      stems:{n:2, high:[.76,.92], reach:[.02,.09], wide:.007, ear:{round:.024, long:.17, blunt:true}}},
    reed:{name:'Common reed', size:[.72,1.05], dense:1.25, stays:true, wet:true,
      leaves:{n:3, high:[.2,.4], reach:[.08,.2], wide:.012, arch:.6, spread:.07},
      stems:{n:4, high:[.72,1.02], reach:[.05,.2], wide:.0065, nodes:[3,.26,.012], ear:{n:8, long:.17, len:.1, wide:.012, open:.6, belly:.4, taper:.35, droop:.5, sides:EAR_SIDES.ONE}}},
    sedge:{name:'Tussock sedge', size:[.85,1.3], dense:.9, wet:true,
      leaves:{n:18, high:[.03,.26], reach:[.14,.4], wide:.0105, arch:3, spread:.06},
      stems:{n:3, high:[.34,.44], reach:[.08,.2], wide:.004, arch:.2, ear:{round:.0085, long:.065}}},
    rush:{name:'Soft rush', size:[.8,1.2], dense:1.2, wet:true,
      leaves:{n:17, high:[.28,.56], reach:[.03,.2], wide:.0055, spread:.05},
      stems:{n:4, high:[.34,.42], reach:[.05,.13], wide:.005, ear:{n:5, long:.03, len:.045, wide:.009, open:.95, belly:.6}}},
  },
  barrow:{
    cottongrass:{name:'Cottongrass', size:[.8,1.15], dense:1.4, stays:true,
      leaves:{n:6, high:[.08,.2], reach:[.05,.13], wide:.0065, arch:.6, spread:.05},
      stems:{n:5, high:[.24,.4], reach:[.03,.15], wide:.004, arch:.15, ear:{round:.03, long:.062}}},
    snowtussock:{name:'Snow tussock', size:[.8,1.35], dense:.7,
      leaves:{n:26, high:[.02,.15], reach:[.09,.29], wide:.0115, arch:5, spread:.06, laden:true}},
    matgrass:{name:'Mat grass', size:[.8,1.2], dense:1.5,
      leaves:{n:17, high:[.12,.22], reach:[.03,.17], wide:.005, spread:.06},
      stems:{n:4, high:[.2,.27], reach:[.04,.12], wide:.004, ear:{n:6, long:.09, len:.034, wide:.005, open:.55, belly:.3, sides:EAR_SIDES.ONE}}},
    hairgrass:{name:'Frosted hair grass', size:[.8,1.15], dense:1.2, stays:true,
      leaves:{n:9, high:[.08,.2], reach:[.12,.24], wide:.0065, arch:1.8, spread:.05},
      stems:{n:4, high:[.34,.5], reach:[.05,.17], wide:.0045, arch:.2, ear:{n:10, long:.17, len:.08, wide:.011, open:.8, belly:.6, taper:.6, droop:.15}}},
  },
  ashlands:{
    stubble:{name:'Charred stubble', size:[.8,1.3], dense:1.5,
      leaves:{n:15, high:[.05,.21], reach:[.0,.075], wide:.0075, spread:.085, blunt:true}},
    wiregrass:{name:'Rust wire grass', size:[.85,1.3], dense:1.1,
      leaves:{n:16, high:[.0,.2], reach:[.08,.27], wide:.0065, arch:2.2, curl:1.1, spread:.05}},
    smokegrass:{name:'Smoke grass', size:[.85,1.2], dense:1.2, stays:true,
      leaves:{n:6, high:[.06,.15], reach:[.06,.15], wide:.007, arch:1.2, spread:.05},
      stems:{n:4, high:[.27,.42], reach:[.05,.18], wide:.004, arch:.35, ear:{n:8, long:.12, len:.07, wide:.011, open:.45, belly:.4, taper:.45}}},
    bloodgrass:{name:'Blood grass', size:[.8,1.2], dense:1.3,
      leaves:{n:15, high:[.16,.38], reach:[.03,.19], wide:.011, arch:.25, spread:.06}},
  },
  dunes:{
    marram:{name:'Marram grass', size:[.8,1.2], dense:1.4, stays:true,
      leaves:{n:17, high:[.2,.6], reach:[.08,.36], wide:.0075, arch:.7, spread:.07},
      stems:{n:2, high:[.56,.68], reach:[.05,.14], wide:.005, ear:{round:.0125, long:.17}}},
    feathergrass:{name:'Feather grass', size:[.85,1.2], dense:1.3,
      leaves:{n:7, high:[.08,.2], reach:[.05,.14], wide:.0055, arch:.7, spread:.04},
      stems:{n:6, high:[.24,.38], reach:[.06,.2], wide:.003, arch:.3, ear:{n:3, long:.03, len:.24, wide:.0065, open:.35, belly:.4, droop:.45, sides:EAR_SIDES.ONE}}},
    spinifex:{name:'Spinifex', size:[.75,1.4], dense:.7,
      leaves:{n:44, high:[.02,.26], reach:[.02,.26], wide:.0055, spread:.06, even:true}},
    lymegrass:{name:'Lyme grass', size:[.8,1.15], dense:1.1, stays:true,
      leaves:{n:9, high:[.08,.3], reach:[.16,.34], wide:.0155, arch:1.7, spread:.05},
      stems:{n:2, high:[.4,.5], reach:[.03,.1], wide:.006, ear:{n:10, long:.15, len:.05, wide:.01, open:.35, belly:.4, taper:.3, sides:EAR_SIDES.TWO}}},
  },
  void:{
    grasper:{name:'Graspers', size:[.85,1.35], dense:1.1,
      leaves:{n:16, high:[.1,.42], reach:[.05,.2], wide:.0125, arch:.9, curl:1.9, spread:.07}},
    nightbarb:{name:'Nightbarb', size:[.75,1.3], dense:.9,
      leaves:{n:40, high:[.02,.25], reach:[.02,.24], wide:.006, spread:.05, even:true}},
    gloombell:{name:'Gloombell', size:[.8,1.2], dense:1.2, stays:true,
      leaves:{n:6, high:[.07,.17], reach:[.08,.17], wide:.011, arch:1.3, spread:.05},
      stems:{n:4, high:[.24,.42], reach:[.07,.2], wide:.0045, arch:.55, ear:{round:.022, long:.06}}},
    wraithgrass:{name:'Wraith grass', size:[.85,1.2], dense:1.2, stays:true,
      leaves:{n:7, high:[.1,.24], reach:[.06,.17], wide:.007, arch:.9, spread:.05},
      stems:{n:4, high:[.32,.52], reach:[.06,.2], wide:.004, arch:.35, ear:{n:8, long:.14, len:.085, wide:.01, open:.5, belly:.4, taper:.5, droop:.5}}},
  },
  city:{
    wallbarley:{name:'Wall barley', size:[1,1.4], dense:2.2, stays:true,
      leaves:{n:6, high:[.07,.17], reach:[.07,.16], wide:.0095, arch:1, spread:.05},
      stems:{n:5, high:[.2,.33], reach:[.06,.18], wide:.004, arch:.4, ear:{n:8, long:.07, len:.085, wide:.0055, open:.3, belly:.25, taper:.1, sides:EAR_SIDES.TWO}}},
    ryegrass:{name:'Ryegrass', size:[1,1.35], dense:1.9,
      leaves:{n:8, high:[.1,.24], reach:[.08,.2], wide:.009, arch:1, spread:.05},
      stems:{n:4, high:[.24,.36], reach:[.04,.17], wide:.004, ear:{n:10, long:.2, len:.036, wide:.008, open:.65, belly:.4, taper:.25, sides:EAR_SIDES.TWO}}},
    crabgrass:{name:'Crabgrass', size:[1.05,1.6], dense:1.5,
      leaves:{n:11, high:[.01,.06], reach:[.12,.26], wide:.0155, arch:2.4, spread:.03},
      stems:{n:4, high:[.12,.2], reach:[.1,.2], wide:.004, arch:.6, ear:{n:4, long:.012, len:.1, wide:.0055, open:1.15, belly:.4, droop:-.2}}},
    meadowgrass:{name:'Meadow grass', size:[1.05,1.5], dense:2.2,
      leaves:{n:13, high:[.06,.16], reach:[.05,.16], wide:.0085, arch:1.2, spread:.06},
      stems:{n:4, high:[.18,.26], reach:[.03,.11], wide:.0035, ear:{n:8, long:.085, len:.048, wide:.009, open:1.05, belly:.7, taper:.7}}},
  },
};
for (const list of Object.values(GRASSES)) for (const [id,kind] of Object.entries(list)) kind.id = id;
/** The kinds that belong to a biome. */
export const grassesOf = biome => Object.values(GRASSES[biome] || {});
// How wide a leaf counts when the level of detail is chosen. That is far more than it is: these kinds are few, and with fewer blades and scales their
// ears fall to pieces and the tufts look bare, long before that shows in the turf beside them.
export const GRASS_LEAF = .08;

const strips = [0,2,1,0,2,0,3,2,0,2,1,0];
const between = ([a,b],t) => a+(b-a)*t;
// Rows of [how far up a blade, how wide it is there], as in meadow.js: fewer of them further away, and wider ones for the area that is lost.
// A straight blade is a single triangle there.
const rowsOf = (lod,arched,smooth) => lod===0 ? smooth ? [[0,.55],[.36,1],[.72,.76],[1,0]] : [[0,.7],[.52,1],[1,0]] : arched ? [[0,0],[.5,lod===1 ? 1.5 : 2.1],[1,0]] : [[0,lod===1 ? 1.5 : 2.1],[1,0]];
const brokenRows = lod => lod===0 ? [[0,1],[.6,1],[1,.7]] : lod===1 ? [[0,1.2],[1,1]] : [[0,2.4],[1,0]];
const stalkRows = lod => lod===0 ? [[0,1],[.55,.9],[1,.6]] : lod===1 ? [[0,1.9],[1,0]] : [[0,2.4],[1,0]];

/** One plant of size 1. Its geometry has `ear`, which is 1 where the colour of the ear belongs and 0 on leaves. */
export function growGrass({leaves,stems},lod = 0) {
  const pos = [], colors = [], uv = [], ears = [], indices = [];
  let random; // every leaf and stalk has its own, so that it stays the same when others are left out
  function point(p,light,u,v,ear) {
    pos.push(p.x,p.y,p.z);
    colors.push(light,light,light);
    uv.push(u,v);
    ears.push(ear);
    return ears.length-1;
  }
  const flat = turn => new THREE.Vector3(Math.cos(turn),0,Math.sin(turn));
  /** Where a blade or a stalk is, `t` of the way up. */
  const along = ({foot,angle,high,reach,arch = 0,curl = 0},t) => flat(angle+curl*t*t).multiplyScalar(reach*t*(.3+.7*t)).add(foot).setY(foot.y+high*t*(1+arch*(1-t)));
  function blade(path,{wide,twist = 0,strip,flip = 1,rows,light = 1,top = 1,laden = false}) {
    let below = [];
    for (const [t,span] of rows) {
      const snow = +(laden && t>.2 && t<.9); // where the blade bends over
      const p = along(path,t), side = flat(path.angle+(path.curl || 0)*t*t+twist*t+Math.PI/2), row = [];
      for (const s of span ? [-1,1] : [0]) row.push(point(p.clone().addScaledVector(side,wide*span*s),light,(strip+.5+s*flip*.43)/4,t*top,snow));
      if (below.length>1) indices.push(...below,row[0]);
      if (below.length && row.length>1) indices.push(below.at(-1),row[1],row[0]);
      below = row;
    }
  }
  const earPoint = (p,t,s,light) => point(p,light,(1.5+.3*s)/4,.45+.5*t,1);
  /** A flat outline of a whole ear, for the distance. */
  function outline(at,up,long,wide,belly) {
    const side = flat(random()*6.28), mid = at.clone().addScaledVector(up,long*belly);
    const a = earPoint(at,0,0,.8), b = earPoint(mid.clone().addScaledVector(side,-wide),.5,-1,.9), c = earPoint(mid.addScaledVector(side,wide),.5,1,.9), d = earPoint(at.clone().addScaledVector(up,long),1,0,1);
    indices.push(a,b,c,b,d,c);
  }
  /** A solid ear around the end of its stalk. */
  function spindle(at,up,{round,long,blunt}) {
    if (lod===2) return outline(at,up,long,round*(blunt ? 1.5 : 1.35),.5);
    const u = flat(random()*6.28).cross(up).normalize(), v = u.clone().cross(up), sides = lod ? 3 : 4;
    const slim = long>4*round;
    const rings = blunt ? [[0,.7],[.12,1],[.9,1],[1,0]] : slim ? lod ? [[0,.85],[.78,1],[1,0]] : [[0,.55],[.15,1],[.8,.9],[1,0]] : lod ? [[0,.3],[.42,1.1],[1,0]] : [[0,.45],[.3,1],[.7,.85],[1,0]];
    let below = null;
    for (const [t,r] of rings) {
      const mid = at.clone().addScaledVector(up,long*t), ring = [];
      for (let k=0;k<(r ? sides : 1);k++) {
        const a = k/sides*6.283+t, w = round*r*(.9+.2*random());
        ring.push(earPoint(mid.clone().addScaledVector(u,Math.cos(a)*w).addScaledVector(v,Math.sin(a)*w),t,k%2 ? .5 : -.5,.72+.28*(k/sides)+.1*t));
      }
      if (below) for (let k=0;k<sides;k++) {
        const n = (k+1)%sides;
        if (ring.length===1) indices.push(below[k],ring[0],below[n]); else indices.push(below[k],ring[k],below[n],below[n],ring[k],ring[n]);
      }
      below = ring;
    }
  }
  /** An ear of loose scales. */
  function scales(at,up,angle,{n,long,len,wide,open,belly,taper = 0,droop = 0,sides = EAR_SIDES.AROUND}) {
    if (lod===2) return outline(at,up.clone().setY(up.y-droop*.5).normalize(),long+len*.7,Math.max(wide*1.6,(sides===EAR_SIDES.AROUND ? .42 : .3)*len*Math.sin(open)),belly);
    const step = lod ? 2 : 1, tip = belly>.6 ? 1 : 0; // one triangle each from further away, with the wide end where the scale is wide
    for (let i=0;i<n;i++) {
      const t = n>1 ? i/(n-1) : 0, turn = sides===EAR_SIDES.ONE ? angle+(i%3-1)*.7 : sides===EAR_SIDES.TWO ? angle+Math.PI*(i%2+.5) : angle+i*2.4;
      const size = len*(1-taper*t)*(.85+.3*random());
      if (i%step && n>4) continue;
      const out = up.clone().multiplyScalar(Math.cos(open)).addScaledVector(flat(turn),Math.sin(open));
      out.y -= droop;
      out.normalize();
      const from = at.clone().addScaledVector(up,long*t), side = out.clone().cross(flat(turn+1.2)).normalize(), w = wide*(1-.5*taper*t)*(lod ? 1.7 : 1);
      const light = .8+.2*random();
      if (lod && len<.15) {
        const broad = from.clone().addScaledVector(out,size*(tip ? .92 : .22)), narrow = tip ? from : from.clone().addScaledVector(out,size);
        indices.push(earPoint(narrow,tip ? .1 : 1,0,light),earPoint(broad.clone().addScaledVector(side,-w),.55,-1,light),earPoint(broad.addScaledVector(side,w),.55,1,light));
        continue;
      }
      const mid = from.clone().addScaledVector(out,size*belly);
      mid.y += size*droop*.22; // what hangs is bent
      const a = earPoint(from,.1,0,light*.85), b = earPoint(mid.clone().addScaledVector(side,-w),.55,-1,light), c = earPoint(mid.addScaledVector(side,w),.55,1,light), d = earPoint(from.clone().addScaledVector(out,size),1,0,1);
      indices.push(a,b,c,b,d,c);
    }
  }

  const {n,spread = .05,wide,blunt,even,laden} = leaves;
  for (let i=0;i<n;i++) {
    // The first leaves are young: they stand upright in the middle. `even` ones point to all sides like the spines of a hedgehog.
    random = mulberry32(419+i*31);
    const age = (i+.5)/n, angle = i*2.4+random()*.7, foot = flat(angle+random()-.5).multiplyScalar(spread*Math.sqrt(age));
    const a = random(), b = random(), lift = even ? Math.cos(age*1.5) : 1-age*.75-.25*a, far = even ? Math.sin(age*1.5) : .75*age+.25*b;
    const path = {foot, angle, high:between(leaves.high,lift), reach:between(leaves.reach,far), arch:(leaves.arch || 0)*(.5+.7*age), curl:(leaves.curl || 0)*(i%2 ? -1 : 1)*(.7+.6*a)};
    const twist = (random()-.5)*1.6, breadth = wide*(.75+.5*random()), strip = strips[i%12];
    // The rest keep their places when the plant gets simpler. A dense one can spare more of its blades.
    const dense = n>12 && !blunt, bent = !!(leaves.arch>.3 || leaves.curl);
    if (dense ? i%(bent ? [1,2,4] : [1,1,3])[lod] : (lod===1 && i%4===3) || (lod===2 && i%2)) continue;
    blade(path,{wide:breadth*(dense && (bent ? lod : lod===2) ? 1.35 : 1),twist,strip,flip:i%2 ? -1 : 1,laden:laden && i%5!==4,rows:blunt ? brokenRows(lod) : lod===0 && leaves.curl ? [[0,.6],[.25,1],[.5,1],[.76,.75],[1,0]] : rowsOf(lod,bent,bent && !even)});
  }
  for (let i=0;i<(stems?.n || 0);i++) {
    random = mulberry32(977+i*31);
    const age = (i+.5)/stems.n, angle = i*2.4+1.1+random()*.8, foot = flat(angle).multiplyScalar(spread*.5*random());
    const path = {foot, angle, high:between(stems.high,1-.8*age-.2*random()), reach:between(stems.reach,.7*age+.3*random()), arch:stems.arch || 0};
    // A plant keeps at least two of its ears.
    if (lod===2 && i%2 && stems.n>2) continue;
    blade(path,{wide:stems.wide,strip:1,rows:stalkRows(lod),light:.85,top:.9});
    const [count,long,breadth] = stems.nodes || [0];
    for (let k=0;k<count;k++) {
      const at = .3+.5*k/count, turn = angle+1.3+k*Math.PI;
      if (lod<2 || !k) blade({foot:along(path,at),angle:turn,high:long*.35,reach:long*.8,arch:1.2},{wide:breadth,strip:strips[(i+k)%12],rows:rowsOf(lod,true,true),top:.98});
    }
    const end = along(path,1), up = end.clone().sub(along(path,.94)).normalize();
    if (stems.ear.round) spindle(end,up,stems.ear); else scales(end,up,angle,stems.ear);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setAttribute('ear',new THREE.Float32BufferAttribute(ears,1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  // Lit like the turf around them, mostly from above.
  const normals = geo.attributes.normal, normal = new THREE.Vector3();
  for (let i=0;i<normals.count;i++) {
    normal.fromBufferAttribute(normals,i);
    normals.setXYZ(i,...normal.setY(Math.abs(normal.y)+1.2).normalize().toArray());
  }
  return geo;
}

/**
 * Where the kinds grow. Each has colonies of its own, a few steps wide, and neighbours are of different kinds. Of every `share` of the places
 * that could have a colony one does. With `gather` they keep to stretches of about so many metres, with bare land between them: evenly spread
 * over sand or snow they would look like speckles from afar. Returns a function that gives the `kind` at a point and how `strong` its colony is there, or null.
 */
export function colonies(kinds,seed,{step = 2.1,share = .8,gather = 0} = {}) {
  const spots = new Map();
  function spot(i,j) {
    const key = i*4096+j;
    const bare = hash(i,j,seed+11)>share || (gather && vnoise(i*step/gather,j*step/gather,seed+16)<.5);
    if (!spots.has(key)) spots.set(key,bare ? null : {x:(i+.2+.6*hash(i,j,seed+12))*step, z:(j+.2+.6*hash(i,j,seed+13))*step,
      reach:step*(.3+.24*hash(i,j,seed+14)), kind:kinds[(((i+2*j)%kinds.length)+kinds.length)%kinds.length]});
    return spots.get(key);
  }
  return (x,z)=>{
    if (!kinds.length) return null;
    const i = Math.floor(x/step), j = Math.floor(z/step), ragged = .7+.7*vnoise(x*2.6,z*2.6,seed+15);
    let best = null, strong = 0;
    for (let v=-1;v<=1;v++) for (let u=-1;u<=1;u++) {
      const s = spot(i+u,j+v), force = s ? 1-THREE.MathUtils.smoothstep(Math.hypot(x-s.x,z-s.z)*ragged/s.reach,.45,1.1) : 0;
      if (force>strong) { strong = force; best = s.kind; }
    }
    return best && {kind:best,strong};
  };
}
