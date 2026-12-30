import { real } from '../data/scale.js';
import { AUTO } from '../data/enums.js';
import { mulberry32 } from '../rng.js';
import { palettes } from '../data/palettes.js';
import { atHeight, along, clamp, lerp } from './tree-lines.js';
import { species } from './tree-species.js';
import { wither } from './tree-wither.js';

// Turns a seed and options into a tree as plain data: trunks, limbs, and the pads of leaves or whorls of boughs that they
// carry. No rendering, so it runs in Node and in workers. Lengths are units of the world (see data/scale.js), y is up and the foot stands at the origin.
//
// The crown comes first, as in the sheets: its pads are laid out in layers, and then every pad gets a limb that reaches it.

/** Sliders from 0 to 1. `burnt` is how far the tree has burnt down: the same tree, up to a charred skeleton. */
export const options = {size:{initial:.5}, leaves:{initial:.6}, age:{initial:.35}, burnt:{initial:0}};
export const kinds = Object.keys(species);
export const SIDES = 16; // corners round the foot of a trunk
const TAU = Math.PI*2;
const LEAFY = 6; // the height that leaves of the usual size belong to, see `detail` below
const slider = (v,{initial}) => Number.isFinite(v) ? clamp(v) : initial;

/**
 * The layers of a crown for a tree `more` times as high as the one they were drawn for. A tall tree is no small one seen through a glass: it has
 * more layers, which start lower and reach furthest a little above the lowest.
 */
function taller(layers,more) {
  if (more<=1.15 || layers.length<2) return layers;
  const low = layers[0][0], top = layers.at(-1)[0], start = low*more**-.2, many = Math.round((layers.length-1)*more**.85)+1;
  return Array.from({length:many},(_,i)=>{
    const u = i/(many-1), h = lerp(low,top,u);
    let k = 1; while (k<layers.length-1 && layers[k][0]<h) k++;
    const f = clamp((h-layers[k-1][0])/(layers[k][0]-layers[k-1][0])), [,n,out,r] = layers[k-1].map((v,j)=>lerp(v,layers[k][j],f));
    return [lerp(start,top,u),Math.max(1,Math.round(n)),out*(.82+.36*Math.sin(Math.PI*Math.min(1,.12+u*1.25))),r];
  });
}

/**
 * `species`, `shape` and `season` may be 'auto', and then follow the seed. In a biome with a palette the season is that of the biome.
 * A tree is as high as trees are in reality, and the seed says where in the range of its species. A `stunted` one is as high as its
 * shape was drawn, 5 to 11 m at a scale of 1, for low halls.
 */
export function treePlan({seed=718, stunted=false, species:kind=AUTO, shape=AUTO, season=AUTO, size, leaves, age, burnt, biome}=/** @type {any} */ ({})) {
  const look = palettes[biome];
  const rand = mulberry32(Math.imul(seed,2654435761)), first = [rand(),rand(),rand()]; // drawn before anything uses them, so that one choice does not change another
  if (!species[kind]) kind = kinds[Math.floor(first[0]*kinds.length)];
  const own = species[kind], shapes = Object.keys(own.shapes);
  if (!own.shapes[shape]) shape = shapes[Math.floor(first[1]*shapes.length)];
  if (!own.seasons[season]) season = look ? look.season : Object.keys(own.seasons)[Math.floor(first[2]*4)];
  size = slider(size,options.size); leaves = slider(leaves,options.leaves); age = slider(age,options.age); burnt = slider(burnt,options.burnt);
  const form = own.shapes[shape], S = (a,b) => lerp(a,b,rand()), grew = rand(), scale = lerp(.78,1.22,size)*(stunted ? lerp(.95,1.05,grew) : lerp(.86,1.12,grew));
  const high = stunted ? form.high*scale : real(lerp(...own.grown,grew)*form.part*lerp(.75,1.25,size)), more = stunted ? 1 : high/(form.high*scale); // how much higher it is than its shape was drawn
  // Height comes first, then the crown, and the trunk and the single pads grow least.
  const spread = scale*more**.4*(own.crown && !stunted ? own.crown : 1), mass = scale*more**.3, tilt = form.lean*scale*(form.lean>1 ? more**.75 : more**.4);
  const wide = spread*(.94+.12*rand()), face = S(-.5,.5)+(form.lean>1 ? 0 : rand()*TAU); // a tree that leans does so across the usual view
  const thick = form.thick*own.slim*scale*more**.25*lerp(.86,1.3,age), roots = own.roots*(form.roots || 1)*lerp(.75,1.25,age);

  /** Where roots leave a trunk, as [corner, strength]: the foot has SIDES corners, and the gaps between roots are uneven. */
  const feet = () => { const list = [], n = 4+Math.floor(rand()*2), start = Math.floor(rand()*SIDES); for (let i=0;i<n;i++) list.push([(start+Math.round((i+S(-.27,.27))/n*SIDES)+SIDES)%SIDES,S(.6,1.25)]); return list; };

  // ---- trunks
  const trunks = [], count = form.stems ? Math.max(2,form.stems-Math.floor(rand()*2)) : 1, dir = a => [Math.cos(a),Math.sin(a)], [lx,lz] = dir(face);
  for (let s=0;s<count;s++) {
    const turn = face+s/count*TAU+S(-.3,.3), [ox,oz] = dir(turn), apart = count>1 ? (form.spread*spread)*S(.8,1.15) : 0, top = high*(count>1 && s ? S(.72,.9) : own.evergreen ? 1 : .9);
    const crook = form.bend*spread*lerp(.75,1.35,age), sway = S(0,TAU), points = [], n = own.evergreen || form.bend>.5 ? 9 : 7, r = thick*(count>1 ? S(.8,1.05) : 1);
    for (let i=0;i<=n;i++) {
      const t = i/n, free = Math.sin(Math.min(1,t*1.15)*Math.PI/2);
      // It leaves the ground upright, leans over, and winds a little. Several stems part at the foot and stand up again above.
      const lean = tilt*(form.lean>1 ? t**1.25*(1.25-.25*t) : t), wind = crook*free, a = sway+t*(form.bend>.5 ? 5.6 : 4.2);
      const out = apart*Math.sin(t*Math.PI/2)**1.15+(count>1 ? r*1.15 : 0), k = i ? 1 : 0;
      points.push([lx*lean+ox*out+(Math.cos(a)-Math.cos(sway))*wind*.55*k,t*top,lz*lean+oz*out+(Math.sin(a)-Math.sin(sway))*wind*.55*k,
        r*lerp(1,own.evergreen ? .05 : .3,t**.85)*(i && i<n ? S(.94,1.07) : 1)]);
    }
    trunks.push({points, roots, turn:rand()*TAU, feet:feet(), twist:own.evergreen ? S(-.1,.1) : (rand()<.5 ? -1 : 1)*S(.25,.6)*(form.bend>.5 ? 1.6 : 1)});
  }

  // ---- crown
  const pads = [], whorls = [], sprigs = [], limbs = [], fruit = [], carried = [];
  const layers = taller(form.plates || form.layers || [],more), full = lerp(.86,1.12,leaves);
  for (const [h,n,out,r] of layers) {
    const start = rand()*TAU, many = n>3 && leaves<.25 ? n-1 : n;
    for (let i=0;i<many;i++) {
      const a = start+(i+S(-.2,.2))/many*TAU, y = high*(h+S(-.035,.035)/more);
      // With several stems each pad belongs to the one on its side.
      const trunk = trunks.length>1 ? trunks.reduce((p,q)=>{ const f = t=>{ const [x,,z] = atHeight(t.points,y).p; return x*Math.cos(a)+z*Math.sin(a); }; return f(q)>f(p) ? q : p; }) : trunks[0];
      const top = trunk.points.at(-1)[1], {p:axis} = atHeight(trunk.points,Math.min(y,top)), base = trunks.length>1 ? [lx*tilt*h,0,lz*tilt*h] : axis;
      const d = out*wide*S(.86,1.12), radius = r*mass*S(.9,1.1)*full, at = [base[0]+Math.cos(a)*d,y,base[2]+Math.sin(a)*d];
      const pad = {at, r:radius, h:radius*(own.evergreen ? .32 : S(.36,.46)), turn:rand()*TAU, phase:rand(), lean:own.evergreen ? 0 : .16*Math.min(1,d/1.2), out:a};
      if (own.evergreen) whorls.push({at:[at[0],y+pad.h*.35,at[2]], r:radius*1.18, n:7, turn:pad.turn, droop:S(.42,.52), phase:pad.phase, rise:.14, wind:[0,0], plate:true});
      pads.push(pad);
      if (d>.12) carried.push({trunk,pad,d,layer:h,small:[]});
      // Smaller clumps beside it, lower or higher and further out, so that a layer has an uneven edge and no pad looks like a cap.
      if (!own.evergreen) for (let q=0,m=leaves>.75 ? 3 : 2;q<m;q++) {
        const b = a+(d>.12 ? lerp(-1.25,1.25,(q+S(.15,.85))/m) : (q+rand())/m*TAU), far = radius*S(.82,1.12), small = radius*S(.5,.66);
        const clump = {at:[at[0]+Math.cos(b)*far,y+radius*S(-.3,.16),at[2]+Math.sin(b)*far], r:small, h:small*S(.4,.52), turn:rand()*TAU, phase:(pad.phase+S(.04,.16))%1, lean:.24, out:b, small:true};
        pads.push(clump); if (d>.12) carried.at(-1).small.push(clump);
      }
    }
  }
  // A trunk with a pad right above it grows up into that pad.
  if (!own.evergreen && trunks.length===1) {
    const {points} = trunks[0], [x,y,z] = points.at(-1), above = pads.filter(p=>!p.small && p.at[1]>y && Math.hypot(p.at[0]-x,p.at[2]-z)<p.r*.3).toSorted((p,q)=>p.at[1]-q.at[1])[0];
    if (above) for (const q of points) q[1] *= (above.at[1]+above.h*.1)/y;
  }
  // A trunk with a fork parts into heavy boughs, each on its way to a pad well out in the crown.
  const boughs = [];
  if (form.fork && !own.evergreen && trunks.length===1) {
    const {points} = trunks[0], many = 2+Math.floor(rand()*1.6), chosen = [], y0 = high*form.fork, thickAt = y=>atHeight(points,y).p[3];
    for (const c of carried.filter(c=>c.layer>.6 && c.layer<.93).toSorted((p,q)=>q.d-p.d)) if (chosen.length<many && chosen.every(b=>Math.cos(b.pad.out-c.pad.out)<=.25)) chosen.push(c);
    const starts = chosen.map((_,i)=>{ const y = y0+high*i*S(.05,.09); return {y,r:thickAt(y)*S(.62,.74)}; });
    // Above the fork the trunk itself is thinner, and bends away from the boughs, so that it parts like a Y.
    const [bx,bz] = chosen.reduce(([x,z],{pad})=>[x+Math.cos(pad.out),z+Math.sin(pad.out)],[0,0]), much = Math.hypot(bx,bz) || 1;
    for (const q of points) if (q[1]>y0) {
      const t = (q[1]-y0)/(points.at(-1)[1]-y0), off = -Math.sin(Math.min(1,t)*Math.PI)*.34*scale*Math.min(1,much);
      q[0] += bx/much*off; q[2] += bz/much*off; q[3] *= lerp(1,.74,clamp((q[1]-y0)/(high*.12)));
    }
    chosen.forEach((c,i)=>{
      const {y} = starts[i], {p:from} = atHeight(points,y), to = c.pad.at, r = Math.min(starts[i].r,from[3]*.86), side = S(-.1,.1)*c.d, n = 6, line = [];
      for (let i=0;i<=n;i++) {
        // It leaves aslant and goes on with elbows.
        const t = i/n, s = Math.sin(t*Math.PI), k = i && i<n ? 1 : 0, u = t**.92;
        line.push([lerp(from[0],to[0],u)-Math.sin(c.pad.out)*(side*s+S(-.08,.08)*k),lerp(from[1],to[1]-c.pad.h*.1,t**1.06)+S(-.07,.07)*k,lerp(from[2],to[2],u)+Math.cos(c.pad.out)*(side*s+S(-.08,.08)*k),r*lerp(1,.24,t**.8)]);
      }
      // It starts further down inside the trunk and parts from it slowly, or its end looks sawn off.
      const deep = Math.max(high*.04,y-r*2.2), [x,,z] = atHeight(points,deep).p; line[0] = [x,deep,z,r*.55];
      boughs.push({points:line, phase:c.pad.phase}); c.done = true; c.limb = {points:line.slice(3), phase:c.pad.phase};
    });
  }
  for (const c of carried) {
    const own = c.limb ||= limb(c.trunk,c.pad,c.d);
    if (!c.done) limbs.push(own);
    twigs(own,c);
  }
  // No trunk may end in the open.
  if (!own.evergreen) for (const {points} of trunks) {
    const [x,y,z] = points.at(-1), r = .56*mass*full;
    if (!pads.some(p=>Math.hypot(p.at[0]-x,p.at[2]-z)<p.r*.6 && p.at[1]+p.h*.4>y && p.at[1]<y+.12)) pads.push({at:[x,y+r*.1,z], r, h:r*.58, turn:rand()*TAU, phase:rand(), lean:0, out:0});
  }
  /** A limb leaves its trunk, or a bough that is nearer, below its pad, reaches out and bends up into it. */
  function limb(trunk,{at,r,h,phase},d) {
    let from, short = Infinity;
    for (const {points} of trunks.length>1 ? [trunk] : [trunk,...boughs]) {
      const main = points===trunk.points, top = points.at(-1)[1];
      for (let q=main ? 0 : .25;q<=.92;q+=.04) {
        const p = along(points,q), flat = Math.hypot(at[0]-p[0],at[2]-p[2]), up = at[1]-p[1];
        if (main && p[1]<high*(form.fork ? form.fork*.9 : .2) || p[1]>top*.97) continue;
        const far = Math.hypot(flat,up)+Math.abs(up-flat*.62-h*.2)*.9; // it likes to climb at half a right angle or less
        if (far<short) { short = far; from = p; }
      }
    }
    from ||= along(trunk.points,.7);
    const to = [at[0],at[1]-h*.1,at[2]], flat = Math.hypot(to[0]-from[0],to[2]-from[2]), n = 5, line = [], thick = Math.min(from[3]*.64,(.045+.055*flat)*lerp(.9,1.25,age)*own.slim), side = S(-.14,.14)*flat;
    const [ux,uz] = flat ? [(to[0]-from[0])/flat,(to[2]-from[2])/flat] : [1,0];
    for (let i=0;i<=n;i++) {
      const t = i/n, s = Math.sin(t*Math.PI), k = i && i<n ? 1 : 0, off = side*s+S(-.03,.03)*k*flat, arch = .07*flat*Math.sin(t*Math.PI);
      line.push([lerp(from[0],to[0],t)-uz*off,lerp(from[1],to[1],t)+arch+S(-.02,.02)*k*flat,lerp(from[2],to[2],t)+ux*off,lerp(thick,.024,t**.8)]);
    }
    return {points:line, phase};
  }
  /** Twigs part from the outer half of a limb. Each ends inside the leaves: in a clump at the side, or in the pad itself. */
  function twigs(limb,carrier) {
    const {pad:{at,r,h,out,phase},small} = carrier;
    carrier.twigs = [];
    if (own.evergreen) return;
    const ends = [...small.map(s=>[s.at[0],s.at[1]-s.h*.1,s.at[2]]),...[rand()<.5 ? -1 : 1].map(s=>{ const a = out+s*S(.7,1.5), d = r*S(.42,.6); return [at[0]+Math.cos(a)*d,at[1]+h*S(.05,.3),at[2]+Math.sin(a)*d]; })];
    ends.forEach((to,i)=>{
      const from = along(limb.points,S(.5,.66)+i*.07), long = Math.hypot(...to.map((v,k)=>v-from[k])), wide = Math.min(from[3]*.75,.018+.03*long);
      limbs.push({points:[[from[0],from[1],from[2],wide],[lerp(from[0],to[0],.42)+S(-.05,.05)*long,lerp(from[1],to[1],.34)-.02*long,lerp(from[2],to[2],.42)+S(-.05,.05)*long,wide*.72],[...to,.012]], phase, twig:true});
      carrier.twigs.push(limbs.at(-1));
    });
  }

  // ---- whorls of boughs
  if (form.tiers) {
    const {points} = trunks[0], tiers = Math.round(form.tiers*more**.85*lerp(.9,1.1,leaves)), blown = (form.blown || 0)*spread, top = 1-.06/more;
    const from = form.plates ? form.from : Math.min(.5,form.from+.09*(more-1)); // the lower boughs of a tall pine are gone
    for (let i=0;i<tiers;i++) {
      const q = i/(tiers-1), y = high*lerp(from,top,q**.86), {p} = atHeight(points,y);
      const r = form.wide*wide*full*lerp(1,.17,q**.86)*(i%2 ? .93 : 1.04)*S(.94,1.06);
      const gap = high*(top+.015-from)/(tiers-1)*lerp(1.1,.8,q); // each skirt reaches down over the next one
      whorls.push({at:[p[0],y,p[2]], r, n:Math.max(4,Math.round(lerp(8,4.6,q))), turn:rand()*TAU, droop:Math.max(lerp(.34,.85,q),gap*1.16/r), phase:rand(), rise:lerp(.05,.12,q), wind:[lx*blown*(1-.5*q),lz*blown*(1-.5*q)]});
    }
    // The spire stands on the last whorl and goes on the way the trunk does. `wind` is how far it leans.
    const [x,y,z] = along(points,1), {p:under} = atHeight(points,y-.55*scale);
    whorls.push({at:[x,y+.16*scale,z], r:.22*scale, n:3, turn:rand()*TAU, droop:1, phase:rand(), rise:0, wind:[x-under[0],z-under[2]], tip:true});
  }

  // ---- what hangs in the crown, and what grows at the foot
  const hang = own.evergreen ? whorls.filter(w=>!w.tip && w.r>.55) : pads.filter(p=>!p.small);
  for (let i=0;i<Math.round(hang.length*.75);i++) {
    const p = hang[Math.floor(rand()*hang.length)], a = rand()*TAU, d = own.evergreen ? S(.35,.72) : S(.72,.96), y = own.evergreen ? -p.r*p.droop*d**1.25*.9-.06 : -p.h*.34;
    fruit.push({at:[p.at[0]+Math.cos(a)*d*p.r,p.at[1]+y,p.at[2]+Math.sin(a)*d*p.r], turn:rand()*Math.PI, size:S(.12,.165)*Math.sqrt(scale), kind:Math.floor(rand()*4), phase:p.phase});
  }
  const herbs = [], foot = trunks.map(t=>t.points[0]);
  for (let i=0;i<7+Math.round(4*rand());i++) {
    const a = i*2.4+S(-.4,.4), t = foot[i%foot.length], d = thick*(1.5+roots*.75)+S(.02,.34);
    herbs.push({at:[t[0]+Math.cos(a)*d,0,t[2]+Math.sin(a)*d], turn:rand()*TAU, size:S(.19,.35)*Math.sqrt(scale), piece:Math.floor(rand()*2), phase:rand()});
  }
  // Roots run out from the corners of the trunk (see grow.js) into the ground; `ground` is how high it lies under each point. Several stems have them only on their outer side.
  const spurs = [], tufts = [], stones = [];
  for (const {points:[[x,,z,r]],feet,turn,roots:k} of trunks) for (const [corner,strong] of feet) {
    const a = -(turn+corner/SIDES*TAU), long = r*(2.2+1.3*k)*strong*S(.85,1.2), side = S(-.55,.55), fat = r*S(.36,.46)*strong**.6*Math.min(1.15,.7+.35*k), skip = count>1 && Math.cos(a)*x+Math.sin(a)*z<.3*Math.hypot(x,z);
    const at = (d,y,b,w)=>[x+Math.cos(a+b)*d,y,z+Math.sin(a+b)*d,w];
    if (!skip) spurs.push({points:[at(r*.45,r*1.5,0,fat*.9),at(r*1.15,r*.5,side*.1,fat),at(lerp(r*1.15,long,.4),r*.12,side*.45,fat*.74),at(lerp(r*1.15,long,.72),-r*.02,side*.95,fat*.46),at(long,-r*.2-.03,side*1.5,fat*.2)], ground:[0,0,0,0,0], from:rand()});
  }
  // Grass closes in on the trunk, and a few stones lie together on one side.
  for (let i=0,n=11+Math.round(thick*22);i<n;i++) {
    const a = (i+S(-.4,.4))/n*TAU, t = trunks[i%trunks.length], [x,,z,r] = t.points[0], d = r*(1.2+.5*t.roots)+S(-.02,.05)+(i%3 ? 0 : S(.05,.3));
    tufts.push({at:[x+Math.cos(a)*d,0,z+Math.sin(a)*d], turn:rand()*TAU, size:S(.15,.27)*Math.sqrt(scale), piece:Math.floor(rand()*2), phase:rand()});
  }
  const heap = rand()*TAU, span = count>1 ? form.spread*spread*.5 : 0;
  for (let i=0,n=2+Math.floor(rand()*2);i<n;i++) {
    const size = (S(.1,.15)*Math.sqrt(scale)+thick*.28)*(i ? S(.5,.72) : 1), a = heap+(i ? (i%2 ? 1 : -1)*S(.35,.6) : 0), d = span+thick*(1.9+.8*roots)+size*S(.7,1.1)+(i ? S(0,.12) : 0);
    stones.push({at:[Math.cos(a)*d,0,Math.sin(a)*d], turn:rand()*TAU, size, seed:Math.floor(rand()*1e6)});
  }
  // The size of the whole tree, before leaves fall, so that it takes the same room in every biome. `detail` goes with the size of the leaves, as in grow.js, and not with the
  // height: a young tree has leaves as large as an old one, and has to keep them as long when the camera moves away. `crownFrom` is where the leaves begin.
  const reach = Math.max(...pads.map(p=>Math.hypot(p.at[0],p.at[2])+p.r),...whorls.map(w=>Math.hypot(w.at[0]+w.wind[0],w.at[2]+w.wind[1])+w.r));
  const tallest = Math.max(...pads.map(p=>p.at[1]+p.h),...whorls.map(w=>w.at[1]));
  const low = [...pads.map(p=>p.at[1]-p.h),...whorls.map(w=>w.at[1]-w.r*w.droop)];
  const crown = look ? look.crown[own.evergreen ? 1 : 0] : 1;
  wither({seed,evergreen:own.evergreen,scale,tallest,trunks,limbs,pads,whorls,sprigs,carried,fruit,herbs,tufts},{crown,burnt});
  return {seed, species:kind, shape, season, biome:look ? biome : null, moss:(look ? look.moss : 1)*(1-burnt), leaf:look ? look.leaf : 1, burnt, char:Math.max(burnt,look ? look.char : 0), size, leaves, age, scale, detail:LEAFY*Math.sqrt(scale), crownFrom:Math.min(...low), high:tallest, reach, thick, face, trunks, boughs, limbs, pads:own.evergreen ? [] : pads, whorls, sprigs, fruit, herbs, spurs, tufts, stones};
}
