import { mulberry32 } from '../../rng.js';
import { species } from './species.js';

// Turns a seed and options into a tree as plain data: trunks, limbs, and the pads of leaves or whorls of boughs that they
// carry. No rendering, so it runs in Node and in workers. Lengths are metres, y is up and the foot stands at the origin.
//
// The crown comes first, as in the sheets: its pads are laid out in layers, and then every pad gets a limb that reaches it.

/** Sliders from 0 to 1. */
export const options = {size:{initial:.5}, leaves:{initial:.6}, age:{initial:.35}};
export const kinds = Object.keys(species);
const TAU = Math.PI*2, clamp = (v,a=0,b=1) => Math.max(a,Math.min(b,v)), lerp = (a,b,t) => a+(b-a)*t;
const slider = (v,{initial}) => Number.isFinite(v) ? clamp(v) : initial;

/** A point on a line of [x, y, z, radius], `t` from 0 to 1 by the number of its points. */
export function along(points,t) {
  const s = clamp(t)*(points.length-1), i = Math.min(points.length-2,Math.floor(s)), f = s-i;
  return points[i].map((v,k)=>lerp(v,points[i+1][k],f));
}
/** The point of a trunk at a height, and its place `t` on the line. */
function atHeight(points,y) {
  let i = 1;
  while (i<points.length-1 && points[i][1]<y) i++;
  const a = points[i-1], b = points[i], f = clamp((y-a[1])/(b[1]-a[1] || 1));
  return {p:a.map((v,k)=>lerp(v,b[k],f)), t:(i-1+f)/(points.length-1)};
}

/** `species`, `shape` and `season` may be 'auto', and then follow the seed. */
export function treePlan({seed=718, species:kind='auto', shape='auto', season='spring', size, leaves, age}={}) {
  const rand = mulberry32(Math.imul(seed,2654435761)), first = [rand(),rand(),rand()]; // drawn before anything uses them, so that one choice does not change another
  if (!species[kind]) kind = kinds[Math.floor(first[0]*kinds.length)];
  const own = species[kind], shapes = Object.keys(own.shapes);
  if (!own.shapes[shape]) shape = shapes[Math.floor(first[1]*shapes.length)];
  if (!own.seasons[season]) season = Object.keys(own.seasons)[Math.floor(first[2]*4)];
  size = slider(size,options.size); leaves = slider(leaves,options.leaves); age = slider(age,options.age);
  const form = own.shapes[shape], S = (a,b) => lerp(a,b,rand()), scale = lerp(.78,1.22,size)*S(.95,1.05);
  const high = form.high*scale, wide = scale*(.94+.12*rand()), face = S(-.5,.5)+(form.lean>1 ? 0 : rand()*TAU); // a tree that leans does so across the usual view
  const thick = form.thick*own.slim*scale*lerp(.86,1.3,age), roots = own.roots*(form.roots || 1)*lerp(.75,1.25,age);

  // ---- trunks
  const trunks = [], count = form.stems ? Math.max(2,form.stems-Math.floor(rand()*2)) : 1, dir = a => [Math.cos(a),Math.sin(a)], [lx,lz] = dir(face);
  for (let s=0;s<count;s++) {
    const turn = face+s/count*TAU+S(-.3,.3), [ox,oz] = dir(turn), apart = count>1 ? (form.spread*scale)*S(.8,1.15) : 0, top = high*(count>1 && s ? S(.72,.9) : own.evergreen ? 1 : .9);
    const crook = form.bend*scale*lerp(.75,1.35,age), sway = S(0,TAU), points = [], n = own.evergreen || form.bend>.5 ? 9 : 7, r = thick*(count>1 ? S(.8,1.05) : 1);
    for (let i=0;i<=n;i++) {
      const t = i/n, free = Math.sin(Math.min(1,t*1.15)*Math.PI/2);
      // It leaves the ground upright, leans over, and winds a little. Several stems part at the foot and stand up again above.
      const lean = form.lean*scale*(form.lean>1 ? t**1.25*(1.25-.25*t) : t), wind = crook*free, a = sway+t*(form.bend>.5 ? 5.6 : 4.2);
      const out = apart*Math.sin(t*Math.PI/2)**1.15+(count>1 ? r*1.15 : 0), k = i ? 1 : 0;
      points.push([lx*lean+ox*out+(Math.cos(a)-Math.cos(sway))*wind*.55*k,t*top,lz*lean+oz*out+(Math.sin(a)-Math.sin(sway))*wind*.55*k,
        r*lerp(1,own.evergreen ? .1 : .3,t**.85)*(i && i<n ? S(.94,1.07) : 1)]);
    }
    trunks.push({points, roots, turn:rand()*TAU, lobes:5+Math.floor(rand()*2), twist:own.evergreen ? S(-.1,.1) : S(-.5,.5)*(form.bend>.5 ? 1.6 : 1)});
  }

  // ---- crown
  const pads = [], whorls = [], limbs = [], fruit = [];
  const layers = form.plates || form.layers || [], full = lerp(.86,1.12,leaves);
  for (const [h,n,out,r] of layers) {
    const start = rand()*TAU, many = n>3 && leaves<.25 ? n-1 : n;
    for (let i=0;i<many;i++) {
      const a = start+(i+S(-.2,.2))/many*TAU, y = high*(h+S(-.035,.035));
      // With several stems each pad belongs to the one on its side.
      const trunk = trunks.length>1 ? trunks.reduce((p,q)=>{ const f = t=>{ const [x,,z] = atHeight(t.points,y).p; return x*Math.cos(a)+z*Math.sin(a); }; return f(q)>f(p) ? q : p; }) : trunks[0];
      const top = trunk.points.at(-1)[1], {p:axis} = atHeight(trunk.points,Math.min(y,top)), base = trunks.length>1 ? [lx*form.lean*scale*h,0,lz*form.lean*scale*h] : axis;
      const d = out*wide*S(.86,1.12), radius = r*scale*S(.9,1.1)*full, at = [base[0]+Math.cos(a)*d,y,base[2]+Math.sin(a)*d];
      const pad = {at, r:radius, h:radius*(own.evergreen ? .32 : S(.48,.6)), turn:rand()*TAU, phase:rand(), lean:own.evergreen ? 0 : .16*Math.min(1,d/1.2), out:a};
      if (own.evergreen) whorls.push({at:[at[0],y+pad.h*.35,at[2]], r:radius*1.18, n:7, turn:pad.turn, droop:S(.42,.52), phase:pad.phase, rise:.14, wind:[0,0], plate:true});
      pads.push(pad);
      if (d>.12) limbs.push(limb(trunk,pad,d));
      // Smaller clumps at the rim, outside and to the sides, so that no pad looks like a cap.
      if (!own.evergreen) for (let q=0,m=leaves>.75 ? 3 : 2;q<m;q++) {
        const b = a+(d>.12 ? lerp(-1.25,1.25,(q+S(.15,.85))/m) : (q+rand())/m*TAU), far = radius*S(.72,.98), small = radius*S(.44,.6);
        pads.push({at:[at[0]+Math.cos(b)*far,y+radius*S(-.26,.22),at[2]+Math.sin(b)*far], r:small, h:small*S(.5,.66), turn:rand()*TAU, phase:(pad.phase+S(.04,.16))%1, lean:.3, out:b, small:true});
      }
    }
  }
  // No trunk may end in the open.
  if (!own.evergreen) for (const {points} of trunks) {
    const [x,y,z] = points.at(-1), r = .56*scale*full;
    if (!pads.some(p=>Math.hypot(p.at[0]-x,p.at[2]-z)<p.r*.6 && p.at[1]+p.h*.4>y && p.at[1]<y+.5)) pads.push({at:[x,y+r*.1,z], r, h:r*.58, turn:rand()*TAU, phase:rand(), lean:0, out:0});
  }
  /** A limb leaves the trunk below its pad, reaches out and bends up into it. */
  function limb(trunk,{at,r,h},d) {
    const {points} = trunk, top = points.at(-1)[1], foot = Math.max(high*(form.fork || .2),Math.min(top*.96,at[1]-h*.2-d*S(.5,.75))), {p:from} = atHeight(points,foot);
    const to = [at[0],at[1]-h*.12,at[2]], flat = Math.hypot(to[0]-from[0],to[2]-from[2]), n = 4, line = [], thin = Math.min(from[3]*.66,.035+.05*flat*lerp(.9,1.25,age)*own.slim), side = S(-.12,.12)*flat;
    const [ux,uz] = flat ? [(to[0]-from[0])/flat,(to[2]-from[2])/flat] : [1,0];
    for (let i=0;i<=n;i++) {
      const t = i/n, s = Math.sin(t*Math.PI), k = i && i<n ? 1 : 0, off = side*s+S(-.035,.035)*k*flat, sag = -.13*flat*Math.sin(t*Math.PI)*(own.evergreen ? .5 : 1);
      line.push([lerp(from[0],to[0],t)-uz*off,lerp(from[1],to[1],t)+sag+S(-.03,.03)*k*flat,lerp(from[2],to[2],t)+ux*off,lerp(thin,.022,t**.8)]);
    }
    return {points:line, twigs:own.evergreen ? 1 : 2+Math.floor(rand()*2), reach:r*.62, phase:rand()};
  }

  // ---- whorls of boughs
  if (form.tiers) {
    const {points} = trunks[0], tiers = Math.round(form.tiers*lerp(.9,1.1,leaves)), blown = (form.blown || 0)*scale;
    for (let i=0;i<tiers;i++) {
      const q = i/(tiers-1), y = high*lerp(form.from,.94,q**.86), {p} = atHeight(points,y);
      const r = form.wide*wide*full*lerp(1,.17,q**.86)*(i%2 ? .93 : 1.04)*S(.94,1.06);
      const gap = high*(.955-form.from)/(tiers-1)*lerp(1.1,.8,q); // each skirt reaches down over the next one
      whorls.push({at:[p[0],y,p[2]], r, n:Math.max(4,Math.round(lerp(8,4.6,q))), turn:rand()*TAU, droop:Math.max(lerp(.36,.8,q),gap*1.3/r), phase:rand(), rise:lerp(.05,.12,q), wind:[lx*blown*(1-.5*q),lz*blown*(1-.5*q)]});
    }
    // The spire stands on the last whorl and goes on the way the trunk does. `wind` is how far it leans.
    const [x,y,z] = along(points,1), {p:under} = atHeight(points,y-.55*scale);
    whorls.push({at:[x,y+.27*scale,z], r:.27*scale, n:3, turn:rand()*TAU, droop:1, phase:rand(), rise:0, wind:[x-under[0],z-under[2]], tip:true});
  }

  // ---- what hangs in the crown, and what grows at the foot
  const hang = own.evergreen ? whorls.filter(w=>!w.tip && w.r>.55) : pads.filter(p=>!p.small);
  for (let i=0;i<Math.round(hang.length*.75);i++) {
    const p = hang[Math.floor(rand()*hang.length)], a = rand()*TAU, d = own.evergreen ? S(.35,.72) : S(.72,.96), y = own.evergreen ? -p.r*p.droop*d**1.25*.9-.06 : -p.h*.34;
    fruit.push({at:[p.at[0]+Math.cos(a)*d*p.r,p.at[1]+y,p.at[2]+Math.sin(a)*d*p.r], turn:rand()*Math.PI, size:S(.16,.22)*Math.sqrt(scale), kind:Math.floor(rand()*4), phase:p.phase});
  }
  const herbs = [], foot = trunks.map(t=>t.points[0]);
  for (let i=0;i<7+Math.round(4*rand());i++) {
    const a = i*2.4+S(-.4,.4), t = foot[i%foot.length], d = thick*(1.5+roots*.75)+S(.02,.34);
    herbs.push({at:[t[0]+Math.cos(a)*d,0,t[2]+Math.sin(a)*d], turn:rand()*TAU, size:S(.3,.56)*Math.sqrt(scale), piece:Math.floor(rand()*2), phase:rand()});
  }
  const reach = Math.max(...pads.map(p=>Math.hypot(p.at[0],p.at[2])+p.r),...whorls.map(w=>Math.hypot(w.at[0]+w.wind[0],w.at[2]+w.wind[1])+w.r));
  const tallest = Math.max(...pads.map(p=>p.at[1]+p.h),...whorls.map(w=>w.at[1]));
  return {seed, species:kind, shape, season, size, leaves, age, scale, high:tallest, reach, thick, face, trunks, limbs, pads:own.evergreen ? [] : pads, whorls, fruit, herbs};
}
