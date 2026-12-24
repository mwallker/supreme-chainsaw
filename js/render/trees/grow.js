import { mulberry32 } from '../../rng.js';
import { add, cross, dot, scale, sub, unit } from '../buildings/vector.js';
import { BARK, BOUGHS, LOOSE, SPRAYS, at as spot } from './atlas.js';
import { along } from './plan.js';
import { species } from './species.js';

// Grows the mesh of a tree from its plan, at one of three levels of detail, or the shape that casts its shadow. It returns plain
// typed arrays and does not import `three`, so workers can do it.
//
// A pad of leaves is a low dome covered with cards like a roof with shingles: rings of painted sprays, each hanging over the next,
// around a dark core. Its light comes from the shape of the dome and not from the cards, so that a pad reads as one mass.
//
// Every corner has, besides place, normal and texture:
//   tone  for wood its tint; for leaves [light, openness, turn], where `openness` is how much of the sky the other pads leave.
//         The last number tells wood (0), herbs (.5) and leaves (1) apart.
//   sway  how far wind moves it: with the whole tree, with its own pad, the phase of that pad, and how much it flutters.

const TAU = Math.PI*2, clamp = (v,a=0,b=1) => v<a ? a : v>b ? b : v, lerp = (a,b,t) => a+(b-a)*t, UP = [0,1,0];
const WOOD = 0, HERB = .5, LEAF = 1;

class Mesh {
  position = []; normal = []; uv = []; tone = []; sway = []; index = [];
  get count() { return this.position.length/3; }
  vertex(p,n,uv,tone,sway) { this.position.push(...p); this.normal.push(...n); this.uv.push(...uv); this.tone.push(...tone); this.sway.push(...sway); return this.count-1; }
  /** Rows of corners by their numbers. The sheet faces the way its normals point. */
  weave(rows) {
    const at = i=>this.position.slice(i*3,i*3+3), [low,up] = rows, a = at(low[0]), n = this.normal.slice(up[1]*3,up[1]*3+3);
    if (dot(cross(sub(at(up.at(-1)),a),sub(at(up[0]),at(low.at(-1)))),n)>0) rows = rows.map(r=>r.toReversed());
    for (let i=1;i<rows.length;i++) for (let k=1;k<rows[i].length;k++) this.index.push(rows[i-1][k-1],rows[i][k-1],rows[i][k],rows[i-1][k-1],rows[i][k],rows[i-1][k]);
  }
  /** As arrays for the graphics card, as small as their use allows. */
  pack() {
    const small = (list,Type,k)=>Type.from(list,v=>Math.round(clamp(v,Type===Int8Array ? -1 : 0,1)*k));
    const normal = new Int8Array(this.count*4);
    for (let i=0;i<this.count;i++) for (let k=0;k<3;k++) normal[i*4+k] = Math.round(clamp(this.normal[i*3+k],-1,1)*127);
    return {position:new Float32Array(this.position), normal, uv:small(this.uv,Uint16Array,65535), tone:small(this.tone,Uint8Array,255), sway:small(this.sway,Uint8Array,255),
      index:new (this.count>65535 ? Uint32Array : Uint16Array)(this.index)};
  }
}

/** How much each level of detail spends: near, middle and far, and the shadow. */
const DETAIL = [
  {sides:12, stem:9, limb:5, rings:1, twigs:true, cols:2, rows:2, cards:1, under:true, core:8, loose:true, fruit:true, herbs:2},
  {sides:7, stem:6, limb:4, rings:.6, cols:1, rows:2, cards:.62, under:false, core:6, fruit:false, herbs:1},
  {sides:4, stem:4, limb:3, rings:.3, cols:1, rows:1, cards:.36, under:false, core:6, big:1.3, herbs:0, few:true},
];
const SHADOW = {sides:6, stem:5, limb:3, rings:.4, cols:1, rows:1, cards:.5, under:false, core:6, herbs:0, shrink:.93};

/** `level` is 0, 1, 2 or 'shadow'. */
export function growTree(plan,level=0) {
  const how = level==='shadow' ? SHADOW : DETAIL[level], mesh = new Mesh(), own = species[plan.species], rand = mulberry32(plan.seed*31+7), S = (a,b)=>lerp(a,b,rand());
  const {high,scale:big} = plan, whole = y=>clamp(y/high)**1.6; // how far a point goes with the whole tree
  const masses = [...plan.pads.map(p=>({at:p.at, r:p.r, h:p.h})),...plan.whorls.map(w=>({at:[w.at[0],w.at[1]-w.r*w.droop*.35,w.at[2]], r:w.r*.92, h:.2}))];
  /** How open a point is to the sky: 1 on top of the crown, less below other pads. */
  const open = ([x,y,z],self) => {
    let sum = 0;
    for (const m of masses) {
      const dy = m.at[1]-y;
      if (m===self || dy<.12 || dy>2.4) continue;
      const near = 1-Math.hypot(m.at[0]-x,m.at[2]-z)/(m.r*1.3);
      if (near>0) sum += Math.min(1,near*1.8)*(1-dy/2.4)*Math.min(1,dy*3);
    }
    return Math.exp(-1.5*sum);
  };

  // ---- wood
  /** A round limb through [x, y, z, radius]. `swell(p, angle, length)` may widen it. The bark lies once round a trunk, and there and back on thin ones. */
  const tube = (line,sides,{local=()=>0,phase=0,turn=0,twist=0,swell,wrap=false,from=rand(),tint=()=>1,cap})=>{
    const rows = [], grid = [], n = line.length;
    let X = unit(cross(UP,Math.abs(line[1][1]-line[0][1])>.9*Math.hypot(...sub(line[1],line[0]).slice(0,3)) ? [0,0,1] : UP)), length = 0;
    if (!(Math.hypot(...X)>.5)) X = [1,0,0];
    const frames = line.map((p,i)=>{
      const Z = unit(sub(line[Math.min(n-1,i+1)],line[Math.max(0,i-1)]).slice(0,3));
      X = unit(sub(X,scale(Z,dot(X,Z)))); // carried along, so that the limb does not twist by itself
      if (i) length += Math.hypot(...sub(p,line[i-1]).slice(0,3));
      return {p, X, Y:cross(Z,X), length};
    });
    const part = wrap ? 1 : clamp(line[0][3]*TAU/BARK.round,.14,.5), begin = wrap ? 0 : from*(1-part), long = wrap ? 1 : Math.min(1,length/BARK.long), slide = (from*7.3%1)*(1-long);
    frames.forEach(({p,X,Y,length:l},i)=>{
      grid.push(Array.from({length:sides+1},(_,k)=>{
        const a = turn+k%sides/sides*TAU+twist*l, r = p[3]*(swell ? swell(p,a-twist*l,l) : 1);
        return [0,1,2].map(m=>p[m]+(X[m]*Math.cos(a)+Y[m]*Math.sin(a))*r);
      }));
      frames[i].v = wrap ? 1-Math.abs(1-(l/BARK.long)%2) : slide+l/BARK.long*Math.min(1,BARK.long/length);
    });
    grid.forEach((ring,i)=>rows.push(ring.map((p,k)=>{
      const [a,b] = [ring[(k+1)%sides],ring[(k+sides-1)%sides]], [c,d] = [grid[Math.min(n-1,i+1)][k],grid[Math.max(0,i-1)][k]];
      let normal = unit(cross(sub(c,d),sub(a,b)));
      if (dot(normal,sub(p,frames[i].p))<0) normal = scale(normal,-1);
      const t = i/(n-1), u = wrap ? k/sides : begin+part*(1-Math.abs(1-2*k/sides)), c3 = tint(p,normal,t);
      return mesh.vertex(p,normal,spot('bark',u,clamp(frames[i].v)),[...c3,WOOD],[whole(p[1]),local(t),phase,0]);
    })));
    // The rows run up the limb, so turn them if the faces would look inwards.
    const [a,b,c] = [grid[0][0],grid[1][0],grid[1][1]], out = dot(cross(sub(b,a),sub(c,a)),sub(a,frames[0].p))>0;
    mesh.weave(out ? rows : rows.map(r=>r.toReversed()));
    if (cap) { const end = rows.at(-1), top = mesh.vertex(frames.at(-1).p.slice(0,3),UP,spot('bark',.5,.5),[.7,.66,.62,WOOD],[whole(frames.at(-1).p[1]),0,phase,0]); for (let k=0;k<sides;k++) mesh.index.push(end[k],top,end[k+1]); }
  };
  /** The tint of wood: a warm shade below the crown and near the ground, and moss on what faces up at the foot. */
  const wood = k=>(p,n)=>{
    const o = open(p), foot = clamp(p[1]/.5), shade = lerp(.66,1,o)*lerp(.8,1,foot)*k, moss = clamp(1-p[1]/(.5*big))*clamp(n[1]*1.6+.15)*.8;
    return [shade*lerp(1,.66,moss),shade*lerp(.95+.05*o,.8,moss),shade*lerp(.92+.08*o,.36,moss)];
  };
  for (const {points,roots,turn,lobes,twist} of plan.trunks) {
    const thick = points[0][3], single = plan.trunks.length===1, sides = level===0 ? (single ? lobes*2 : 7) : how.sides, reach = thick*(1.5+.9*roots);
    // Close rings at the foot carry the roots, and then the rings of the plan.
    const heights = (level===0 ? [-.3,.02,.12,.3,.6,1] : level===1 ? [-.3,.03,.25,.8] : [-.3,.1,.7]).map(k=>k<0 ? k : k*reach), stem = [], top = points.at(-1)[1], many = level===0 ? points.length : how.stem;
    for (const y of heights) { const p = along(points,Math.max(0,y)/top); stem.push([p[0],y,p[2],p[3]]); }
    const begin = heights.at(-1)/top;
    for (let i=1;i<=many;i++) stem.push(along(points,lerp(begin,1,i/many)));
    const swell = ([,y],a)=>{ const k = clamp(1-Math.max(0,y)/reach)**2; return 1+k*(.12+Math.min(1.45,roots*1.15)*(.5+.5*Math.cos(a*lobes))**1.6)+.05*Math.sin(a*3+y*5); };
    tube(stem,sides,{turn,twist:twist/Math.max(1,top)*2,swell,wrap:true,tint:wood(1),cap:!own.evergreen && level!=='shadow'});
  }
  if (!how.few) for (const {points,twigs,reach,phase} of plan.limbs) {
    const line = level===0 ? points : [0,.5,1].map(t=>along(points,t)), local = t=>.3*t*t;
    tube(line.map((p,i)=>i ? p : [...p.slice(0,3),p[3]*1.3]),how.limb,{local,phase,tint:wood(.9)});
    if (!how.twigs) continue;
    for (let q=0;q<twigs;q++) {
      const t = S(.55,.8), a = along(points,t), end = points.at(-1), turn = Math.atan2(end[2]-points[0][2],end[0]-points[0][0])+(q%2 ? 1 : -1)*S(.5,1.15), long = reach*S(.7,1.05);
      const mid = [a[0]+Math.cos(turn)*long*.5,a[1]+long*.16,a[2]+Math.sin(turn)*long*.5,a[3]*.62], tip = [a[0]+Math.cos(turn)*long,a[1]+long*.42,a[2]+Math.sin(turn)*long,.012];
      tube([[...a.slice(0,3),a[3]*.8],mid,tip],3,{local:()=>.3*t*t,phase,tint:wood(.85)});
    }
  }

  // ---- leaves
  /**
   * A card along a line of places: `line(t)` gives {p, n, side, wide, light, sway}, and `piece` hangs on it from its upper edge. The middle
   * stands `fold` metres above the sides.
   */
  const card = (piece,line,{rows=how.rows,cols=how.cols,fold=0,mirror=false,turn=0,kind=LEAF,self,phase=0})=>{
    const lines = [];
    for (let i=0;i<=rows;i++) {
      const t = i/rows, {p,n,side,wide,light,local=.3} = line(t);
      lines.push(Array.from({length:cols+1},(_,k)=>{
        const s = k/cols*2-1, q = add(add(p,side,s*wide/2),n,cols>1 ? (s ? -fold*.5 : fold*.5) : 0), tilt = unit(add(n,side,s*.28));
        return mesh.vertex(q,tilt,spot(piece,mirror ? 1-k/cols : k/cols,t),kind===WOOD ? [light,light,light,kind] : [light,open(q,self),turn,kind],[whole(q[1]),local+.25*t,phase,(.25+.75*t)*(.6+.4*Math.abs(s))]);
      }));
    }
    mesh.weave(lines);
  };
  const shrink = how.shrink || 1, sprays = SPRAYS, droop = own.droop;
  for (const pad of plan.pads) {
    const self = masses.find(m=>m.at===pad.at), {at,phase} = pad, r = pad.r*shrink, h = pad.h*shrink, [ox,oz] = [Math.cos(pad.out),Math.sin(pad.out)];
    // The dome: `s` runs from its top (0) over the rim (1) down the skirt.
    const lobe = a=>1+.13*Math.sin(2*a+pad.turn)+.1*Math.sin(3*a+pad.turn*2.7); // no pad is round
    const dome = (s,a,lift=0)=>{
      const q = Math.min(1,Math.abs(s))*Math.PI/2, over = Math.max(0,s-1), flat = (Math.sin(q)+over*.2)*Math.sign(s || 1)*lobe(a), y = Math.cos(q)*h-over*r*droop*1.7;
      const n = unit([Math.cos(a)*flat/r*.9,Math.max(.12,Math.cos(q))/h*.62,Math.sin(a)*flat/r*.9]);
      const p = [at[0]+Math.cos(a)*flat*r,at[1]+y,at[2]+Math.sin(a)*flat*r];
      p[1] -= pad.lean*((p[0]-at[0])*ox+(p[2]-at[2])*oz); // it hangs a little outwards
      return {p:add(p,n,lift), n};
    };
    const ring = (n,from,to,wide,{light:[l0,l1],lift:[f0,f1]=[-.05,.07],inner=1,loose,cols,start=rand()*TAU})=>{
      const many = Math.max(3,Math.round(n*(loose ? 1 : how.cards)));
      for (let i=0;i<many;i++) {
        const a = start+(i+S(-.22,.22))/many*TAU, k = S(.82,1.16), s0 = from+S(-.06,.06), s1 = lerp(s0,to,k)+S(-.12,.16), own = S(-.13,.13), roll = S(-.24,.24), veer = S(-.22,.22), w = wide*r*k*(n/many)**.72*(how.big || 1);
        card('spray'+(loose ? sprays+Math.floor(rand()*LOOSE) : Math.floor(rand()*sprays)),t=>{
          const b = a+veer*t, {p,n:up} = dome(lerp(s0,s1,t),b,lerp(f0,f1,t)*r), c = inner===1 ? p : add(at,sub(p,at),inner), side = unit(add([-Math.sin(b),0,Math.cos(b)],up,roll));
          return {p:c, n:unit(add(up,UP,.25)), side, wide:w, light:clamp(lerp(l0,l1,t)+own), local:.3};
        },{fold:w*.14,mirror:rand()<.5,turn:rand(),self,phase,...(cols && {cols})});
      }
    };
    if (pad.small) { ring(5,.4,1.3,1.2,{light:[.26,.48],lift:[-.06,.12],cols:1}); if (level!==2 && level!=='shadow') ring(3,-.1,.8,1.3,{light:[.5,.82],lift:[0,.14],cols:1}); }
    else {
      if (how.under) ring(6,.7,1.5,.9,{light:[.1,0],inner:.84,cols:1});
      ring(6,.52,1.3,1.06,{light:[.26,.5],lift:[-.06,.12]});
      if (level!==2 && level!=='shadow') ring(4,.2,.94,1.1,{light:[.4,.72],lift:[-.05,.15]});
      if (level!=='shadow') ring(3,-.12,.62,1.06,{light:[.62,.95],lift:[-.02,.15]});
    }
    if (how.loose && !pad.small) ring(3,.84,1.75,.72,{light:[.36,.34],lift:[0,.04],loose:true,cols:1});
    // The core closes every gap with dark leaves.
    if (pad.small && (level===2 || level==='shadow')) continue;
    const n = pad.small ? 6 : how.core, folds = n>6 ? 4 : 2, // the texture goes there and back; its turns must fall on corners
       far = level===2, few = far || level==='shadow' || pad.small, core = [[-.02,.0],[.55,.35],[1,.8],[1.2,1]].filter((_,i)=>!few || i!==1), rows = core.map(([s,v])=>Array.from({length:n+1},(_,k)=>{
      const a = pad.turn+k/n*TAU, {p,n:up} = dome(s,a), q = add(at,sub(p,at),far || level==='shadow' ? .97 : .84);
      return mesh.vertex(q,up,spot('mass',Math.abs((k/n*folds)%2-1),v*.94+.02),[far ? lerp(.8,.3,s) : lerp(.34,.1,s),open(q,self),.5,LEAF],[whole(q[1]),.3,phase,0]);
    }));
    mesh.weave(rows);
    if (!few) { const m = mesh.vertex([at[0],at[1]-h*.1,at[2]],[0,-1,0],spot('mass',.5,.3),[.06,open(at,self),.5,LEAF],[whole(at[1]),.3,phase,0]), low = rows.at(-1); for (let k=0;k<n;k++) mesh.index.push(low[k],low[k+1],m); }
  }

  // ---- boughs
  for (const w of plan.whorls) {
    const self = masses.find(m=>m.at[0]===w.at[0] && m.at[2]===w.at[2] && m.r===w.r*.92), {at,r:reach,phase} = w, r = reach*shrink;
    /** A point of the skirt, `d` from the trunk (0) to the tips (1). */
    const skirt = (d,a,drop,lift=0)=>{
      const y = w.rise*r*Math.sin(Math.min(1,d*2.2)*Math.PI/2)-drop*r*(w.plate ? d**1.7 : d**1.22)+(w.tip ? 0 : .07*r*Math.max(0,d-.7)/.3), slope = w.plate ? drop*1.7*d**.7 : drop*1.22*d**.22;
      const n = unit([Math.cos(a)*slope,1,Math.sin(a)*slope]);
      return {p:add([at[0]+Math.cos(a)*r*d+w.wind[0]*d*d*.6,at[1]+y,at[2]+Math.sin(a)*r*d+w.wind[1]*d*d*.6],n,lift), n};
    };
    const ring = (from,to,{light:[l0,l1],down=0,fewer=1,start=w.turn})=>{
      const long = (to-from)*r*Math.hypot(1,w.droop*.8), broad = Math.min(long*.74,w.tip ? .3 : 1.02), n = w.tip ? w.n : Math.max(4,Math.round(TAU*r*lerp(from,to,.66)/(broad*.66)*how.cards*fewer));
      const wide = broad*(how.cards<1 && !w.tip ? how.cards**-.62 : 1);
      for (let i=0;i<n;i++) {
        const a = start+(i+S(-.24,.24))/n*TAU, k = S(.86,1.13), drop = w.droop*S(.88,1.14), veer = S(-.13,.13), roll = S(-.14,.14), own = S(-.1,.1);
        card('bough'+Math.floor(rand()*BOUGHS),t=>{
          const d = lerp(from,to*k,t), b = a+veer*t, {p,n:up} = skirt(d,b,drop,lerp(-.03,.05,t)-down);
          return {p, n:unit(add(up,[Math.cos(b),0,Math.sin(b)],.35)), side:unit(add([-Math.sin(b),0,Math.cos(b)],up,roll)), wide, light:clamp(lerp(l0,l1,t)+own), local:.2+.4*d};
        },{rows:how.rows+(level===0 && long>.7 ? 1 : 0),fold:wide*.2,mirror:rand()<.5,turn:rand(),self,phase});
      }
    };
    if (w.tip) {
      // The spire: boughs that point up, crossed, with their roots among the last whorl.
      const tall = r*3.1, foot = at[1]-tall, [dx,dz] = w.wind;
      for (let i=0,n=level===0 ? w.n : 2;i<n;i++) {
        const a = w.turn+i*Math.PI/n, side = [Math.cos(a),0,Math.sin(a)], out = [-Math.sin(a),0,Math.cos(a)];
        card('bough'+Math.floor(rand()*BOUGHS),t=>({p:[at[0]-dx*(1-t),foot+tall*t,at[2]-dz*(1-t)], n:unit(add(out,UP,.8)), side, wide:r*1.5, light:lerp(.35,.95,t), local:.2}),{rows:1,cols:1,turn:rand(),self,phase});
      }
      continue;
    }
    if (how.under) ring(r>1.2 ? .3 : .1,.95,{light:[.06,0],down:.15+.05*r,fewer:.72,start:w.turn+.4});
    if (r>1.25) { ring(.42,1,{light:[.26,.8]}); ring(.02,.66,{light:[.36,.95],start:w.turn+.3}); }
    else ring(.02,1,{light:[.3,.98]});
  }

  // ---- fruit and herbs
  if (how.fruit) for (const {at,turn,size,kind,phase} of plan.fruit) for (const a of [turn,turn+Math.PI/2]) {
    const side = [Math.cos(a),0,Math.sin(a)];
    card('fruit'+kind,t=>({p:[at[0],at[1]-t*size*2,at[2]], n:unit([-Math.sin(a)*.5,.8,Math.cos(a)*.5]), side, wide:size*.95, light:1, local:.5}),{rows:1,cols:1,kind:WOOD,phase});
  }
  // Their colours are painted, so their tint only darkens them below the crown.
  if (how.herbs) for (const {at,turn,size,piece,phase} of plan.herbs) for (let q=0;q<how.herbs;q++) {
    const a = turn+q*Math.PI/how.herbs, side = [Math.cos(a),0,Math.sin(a)], lean = [-Math.sin(a)*.5,0,Math.cos(a)*.5];
    card('herb'+piece,t=>({p:add([at[0],at[1]+(1-t)*size-.03,at[2]],lean,(1-t)*size), n:unit(add(UP,[at[0],0,at[2]],.3)), side, wide:size*1.3, light:lerp(.62,.1,t), local:.35*(1-t)}),{rows:1,cols:1,kind:HERB,turn:.5,phase});
  }
  return {...mesh.pack(), triangles:mesh.index.length/3};
}
