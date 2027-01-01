import { SHADOW_LEVEL, TREE_REGION } from '../enums.js';
import { mulberry32 } from '../../rng.js';
import { add, cross, dot, scale, sub, unit } from '../buildings/vector.js';
import { BARK, LEAF_LONG, LEAF_TOP, LEAVES, LOOSE, SPRAYS, TWIGS, at as spot } from './atlas.js';
import { CARD, STRIP, boughFor, boughs } from './bough.js';
import { along } from '../../blueprints/tree-lines.js';
import { SIDES } from '../../blueprints/tree.js';
import { species } from '../../blueprints/tree-species.js';

// Grows the mesh of a tree from its plan, at one of three levels of detail, or the shape that casts its shadow. It returns plain
// typed arrays and does not import `three`, so workers can do it.
//
// A pad of leaves is a low dome covered with cards like a roof with shingles: rings of painted sprays, each hanging over the next,
// around a dark core. Its light comes from the shape of the dome and not from the cards, so that a pad reads as one mass.
//
// Every corner has, besides place, normal and texture:
//   tone  for wood its tint; for leaves [light, openness, turn], where `openness` is how much of the sky the other pads leave.
//         The last number tells wood (0), fruit and stones (.1), herbs (.5) and leaves (1) apart.
//         A leaf that fire has scorched goes down from 1 to .8.
//   sway  how far wind moves it: with the whole tree, with its own pad, the phase of that pad, and how much it flutters. Wood does
//         not flutter, and says there how charred it is.

const TAU = Math.PI*2, clamp = (v,a=0,b=1) => v<a ? a : v>b ? b : v, lerp = (a,b,t) => a+(b-a)*t, UP = [0,1,0];
const WOOD = 0, FRUIT = .1, HERB = .5, LEAF = 1;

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

/** How much each level of detail spends: near, middle and far, and the shadow. `bough` and `below` are the rows and columns of a card, and one of so many `shoots` is left at the top of a pine. */
const DETAIL = [
  {sides:12, limb:6, needles:1, blade:1, twigs:true, cols:2, rows:2, cards:1, under:true, core:6, loose:true, fruit:true, herbs:3, spurs:6, stones:7, shoots:1},
  {sides:8, stem:6, limb:4, needles:.5, blade:1.7, cols:1, rows:2, cards:.62, under:false, core:6, fruit:false, herbs:1, spurs:3, stones:5, bough:[3,2], below:[2,1], shoots:2},
  {sides:4, stem:4, limb:3, needles:.4, blade:3, cols:1, rows:1, cards:.36, under:false, core:6, big:1.3, herbs:0, spurs:3, stones:5, few:true, bough:[2,1], below:[1,1], shoots:3},
];
const SHADOW = {sides:6, stem:5, limb:3, needles:.2, blade:3.4, cols:1, rows:1, cards:.5, under:false, core:6, herbs:0, stones:5, shrink:.93, bough:[1,1], below:[1,1], shoots:5};

/** `level` is 0, 1, 2 or 'shadow'. */
export function growTree(plan,level=0) {
  const how = level===SHADOW_LEVEL ? SHADOW : DETAIL[level], mesh = new Mesh(), own = species[plan.species], S = (a,b)=>lerp(a,b,rand());
  let rand = mulberry32(plan.seed*31+7);
  /** Lays something out with numbers of its own, so that it is the same at every level of detail, whatever was drawn before it. */
  const apart = (k,layOut)=>{ const before = rand; rand = mulberry32(Math.imul(plan.seed,2246822519)+k*7919+3); layOut(); rand = before; };
  const {high,scale:big} = plan, whole = y=>clamp(y/high)**1.6; // how far a point goes with the whole tree
  const masses = [...plan.pads.filter(p=>!p.scrap).map(p=>({at:p.at, r:p.r, h:p.h})),...plan.whorls.filter(w=>!w.tip && !w.scrap).map(w=>({at:[w.at[0],w.at[1]-w.r*w.droop*.35,w.at[2]], r:w.r*.92, h:.2}))];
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
  /** How charred wood is. Fire climbs from the foot, and thin wood burns through before thick. */
  const burn = (y,r)=>plan.char ? clamp(plan.char*2.25-.75*clamp(y/high)-1.6*Math.min(.2,r)) : 0, scorched = LEAF-.2*clamp(plan.burnt*2.4);
  /**
   * A limb through [x, y, z, radius]. `swell(p, angle, length)` may widen it. The bark lies `wraps` times round a trunk, and there and
   * back on thin limbs. Its corners are shared and lit as if it were round, so that a trunk needs few of them and shows no edges.
   *
   * A limb that `parts` from a trunk or another limb takes its bark from the place where it comes out, and its light too, which becomes
   * its own a little further on. Otherwise a dark limb would sit on a light trunk like a peg. `ring` tells what to do with its corners
   * there: 'move' the nearest ones to that place, or 'add' some.
   */
  const grown = [];
  const tube = (line,sides,{local=()=>0,phase=0,turn=0,twist=0,swell,wraps=0,from=rand(),tint=()=>[1,1,1],cap,parts,ring,dim=1})=>{
    const join = parts && leaves(line);
    if (join && ring) line = ring==='add' ? line.toSpliced(join.i,0,join.p) : line.with(Math.max(1,join.i-1),join.p);
    const n = line.length;
    let X = unit(cross(UP,Math.abs(line[1][1]-line[0][1])>.9*Math.hypot(...sub(line[1],line[0]).slice(0,3)) ? [0,0,1] : UP)), length = 0;
    if (!(Math.hypot(...X)>.5)) X = [1,0,0];
    const frames = line.map((p,i)=>{
      const Z = unit(sub(line[Math.min(n-1,i+1)],line[Math.max(0,i-1)]).slice(0,3));
      X = unit(sub(X,scale(Z,dot(X,Z)))); // carried along, so that the limb does not twist by itself
      if (i) length += Math.hypot(...sub(p,line[i-1]).slice(0,3));
      return {p, X, Y:cross(Z,X), length};
    });
    const part = clamp(join ? join.p[3]*Math.PI/BARK.round : line[0][3]*TAU/BARK.round,.14,.5), begin = join ? clamp(join.u-part/2,0,1-part) : from*(1-part), long = wraps ? 1 : Math.min(1,length/BARK.long), slide = (from*7.3%1)*(1-long), lap = wraps ? sides/wraps : 0;
    /** Across the bark at corner `k`; `side` tells which plane asks, because the bark starts anew at a seam. */
    const across = (k,side)=>wraps ? clamp(k/lap-Math.floor((side+.5)/lap)) : begin+part*(1-Math.abs(1-2*k/sides));
    const grid = frames.map(({p,X,Y,length:l})=>Array.from({length:sides},(_,k)=>{
      const a = turn+k/sides*TAU+twist*l, r = p[3]*(swell ? swell(p,a-twist*l,l) : 1);
      return [0,1,2].map(m=>p[m]+(X[m]*Math.cos(a)+Y[m]*Math.sin(a))*r);
    }));
    const there = v=>1-Math.abs(1-((v%2)+2)%2); // up the bark and down again
    for (const f of frames) f.v = wraps ? there(f.length/BARK.long) : join ? there(join.v+join.way*(f.length-join.length)/BARK.long) : slide+f.length/BARK.long*Math.min(1,BARK.long/length);
    const normals = grid.map((ring,i)=>ring.map((p,k)=>{
      const [a,b] = [ring[(k+1)%sides],ring[(k+sides-1)%sides]], [c,d] = [grid[Math.min(n-1,i+1)][k],grid[Math.max(0,i-1)][k]];
      const normal = unit(cross(sub(c,d),sub(a,b)));
      return dot(normal,sub(p,frames[i].p))<0 ? scale(normal,-1) : normal;
    }));
    /** How much a corner still belongs to what the limb grows from: 1 where it comes out, 0 a few of its radii further on. */
    const bound = grid.map(ring=>ring.map(()=>0));
    if (join) grid.forEach((ring,i)=>ring.forEach((p,k)=>{
      const near = join.of(p), t = clamp((near.d/join.p[3]-.6)/2.6), w = bound[i][k] = 1-t*t*(3-2*t);
      if (w) normals[i][k] = unit(add(scale(normals[i][k],1-w),scale(near.normal,w)));
    }));
    const put = (i,k,normal,side)=>{ const p = grid[i][k%sides], shade = lerp(dim,1,bound[i][k%sides]); return mesh.vertex(p,normal,spot(TREE_REGION.BARK,across(k,side),clamp(frames[i].v)),[...tint(p,normal,i/(n-1)).map(v=>v*shade),WOOD],[whole(p[1]),local(i/(n-1)),phase,burn(p[1],frames[i].p[3])]); };
    // The rows run up the limb, so turn the faces if they would look inwards.
    const [a,b,c] = [grid[0][0],grid[1][0],grid[1][1]], out = dot(cross(sub(b,a),sub(c,a)),sub(a,frames[0].p))>0, face = (a,b,c)=>mesh.index.push(...(out ? [a,b,c] : [a,c,b]));
    // Where the bark starts anew, a corner is there twice: for the plane before it and for the one behind it.
    const columns = [];
    for (let k=0;k<=sides;k++) { if (k) columns.push([k,k-1]); if (k<sides && (!k || wraps>1 && k%lap===0)) columns.push([k,k]); }
    const rows = grid.map((_,i)=>columns.map(([k,side])=>put(i,k,normals[i][k%sides],side)));
    for (let i=1;i<n;i++) for (let j=1;j<columns.length;j++) if (columns[j][0]!==columns[j-1][0]) { face(rows[i-1][j-1],rows[i][j-1],rows[i][j]); face(rows[i-1][j-1],rows[i][j],rows[i-1][j]); }
    if (cap) { const p = frames.at(-1).p.slice(0,3), top = put(n-1,0,UP,0), at = i=>mesh.position.splice(i*3,3,...p); at(top); for (let k=0;k<sides;k++) mesh.index.push(put(n-1,k,UP,k),top,put(n-1,k+1,UP,k)); }
    /** The place on this limb that is nearest to a point: how far out the point is, the bark there and which way it faces. */
    grown.push(q=>{
      let best, short = Infinity;
      for (let i=1;i<n;i++) {
        const a = frames[i-1].p, ab = sub(frames[i].p,a).slice(0,3), t = clamp(dot(sub(q,a),ab)/(dot(ab,ab) || 1)), away = Math.hypot(...[0,1,2].map(m=>q[m]-a[m]-ab[m]*t));
        if (away<short) { short = away; best = [i,t,ab]; }
      }
      const [i,t,ab] = best, [a,b] = [frames[i-1],frames[i]], at = a.p.map((v,m)=>lerp(v,b.p[m],t)), Z = unit(ab), rel = [0,1,2].map(m=>q[m]-at[m]), flat = sub(rel,scale(Z,dot(rel,Z))), l = lerp(a.length,b.length,t);
      const angle = Math.atan2(dot(flat,b.Y),dot(flat,b.X))-twist*l, k = (((angle-turn)/TAU)%1+1)%1*sides, far = Math.hypot(...flat);
      return {d:far-at[3]*(swell ? swell(at,angle,l) : 1), normal:far>1e-4 ? scale(flat,1/far) : UP, u:wraps ? k/lap%1 : begin+part*(1-Math.abs(1-2*k/sides)), v:lerp(a.v,b.v,t), way:Math.sign(b.v-a.v) || 1, Z};
    });
  };
  /** Where the line of a limb comes out of the trunk or limb that it starts in. Nothing, if it starts in the open. */
  const leaves = line=>{
    let of, deep = 0;
    for (const near of grown) { const {d} = near(line[0]); if (d<deep) { deep = d; of = near; } }
    if (of) for (let i=1,length=0;i<line.length;i++) {
      const a = line[i-1], b = line[i], long = Math.hypot(...sub(b,a).slice(0,3));
      for (let k=1;k<=12;k++) { const p = a.map((v,m)=>lerp(v,b[m],k/12)), near = of(p); if (near.d>0) return {of, i, p, u:near.u, v:near.v, way:near.way*(dot(near.Z,sub(b,a))<0 ? -1 : 1), length:length+long*k/12}; }
      length += long;
    }
  };
  /** The tint of wood: a warm shade below the crown and near the ground, and moss on what faces up at the foot. */
  const wood = (k,root=0)=>(p,n,t)=>{
    const o = open(p), foot = clamp(p[1]/.5), shade = lerp(.8,1,o)*lerp(.9,1,foot)*k, moss = clamp(1-p[1]/(.45*big))*clamp(n[1]*1.8-.1)*.75*plan.moss;
    const soil = (.8+root*t)*(1-clamp(p[1]/(.42*big)))**1.5; // the earth has coloured its foot, and a root more towards its end
    return [shade*lerp(1,.72,moss)*(1-.3*soil),shade*lerp(.95+.05*o,.84,moss)*(1-.5*soil),shade*lerp(.93+.07*o,.36,moss)*(1-.72*soil)];
  };
  const turned = (a,b)=>Math.abs(((a-b)%TAU+TAU*1.5)%TAU-Math.PI);
  for (const {points,roots,turn,feet,twist} of plan.trunks) {
    const thick = points[0][3], single = plan.trunks.length===1, sides = level===0 && !single ? 10 : how.sides, reach = thick*(1.7+1.1*roots), wraps = level===0 && thick*TAU*1.15>BARK.round*1.5 ? 2 : 1;
    // Close rings at the foot carry the roots, and then the rings of the plan.
    const heights = (level===0 ? [-.3,.02,.16,.42,1] : level===1 ? [-.3,.03,.25,.8] : [-.3,.1,.7]).map(k=>k<0 ? k : k*reach), stem = [], top = points.at(-1)[1], many = level===0 ? points.length-2 : how.stem;
    for (const y of heights) { const p = along(points,Math.max(0,y)/top); stem.push([p[0],y,p[2],p[3]]); }
    const begin = heights.at(-1)/top;
    for (let i=1;i<=many;i++) stem.push(along(points,lerp(begin,1,i/many)));
    // The foot spreads towards every root of the plan, which runs out from there, and draws in between them.
    const swell = ([,y],a)=>{ const k = clamp(1-Math.max(0,y)/reach)**1.8; let far = 0; for (const [corner,strong] of feet) far += strong*Math.exp(-((turned(a,turn+corner/SIDES*TAU)/.34)**2)); return 1+k*(.06+Math.min(1.2,.42+roots*.62)*Math.min(1.3,far)); };
    tube(stem,sides,{turn,twist:twist/Math.max(1,top)*2,swell,wraps,tint:wood(1),cap:!own.evergreen && level!==SHADOW_LEVEL});
  }
  // A limb is thin where it starts inside the trunk, so that its end does not show on the other side, and thick where it comes out.
  const collar = (p,i)=>[p[0],p[1],p[2],p[3]*(i>1 ? 1 : i ? 1.12 : .8)];
  for (const {points,phase} of plan.boughs) {
    const line = level===0 ? points : Array.from({length:how.few ? 3 : 4},(_,i,n=how.few ? 2 : 3)=>along(points,i/n));
    tube(line.map(collar),level===0 ? 8 : how.limb,{local:t=>.22*t*t,phase,tint:wood(1),dim:.97,parts:true,ring:level===0 && 'add'});
  }
  if (how.spurs) for (const {points,ground,from} of plan.spurs) {
    const line = points.map(([x,y,z,r],i)=>[x,y+ground[i],z,r]);
    tube(how.spurs>3 ? line : [line[0],line[1],line[4]],how.spurs,{from,tint:wood(1,.6),dim:.97,parts:true});
  }
  // Bare branches are all that is left of a crown, so they stay at every distance, and only the thinnest are left out. The limbs of a pine
  // show between its tiers.
  const bare = plan.limbs.some(l=>l.dead);
  if (!how.few || bare || own.evergreen) for (const {points,twig,phase,dead,broken} of plan.limbs) {
    if (dead ? dead>(how.few || level===SHADOW_LEVEL ? 2 : 3) : twig && !how.twigs) continue;
    const line = level===0 ? points : (dead>1 || how.few && !dead ? [0,1] : [0,.5,1]).map(t=>along(points,t));
    tube(twig ? line : line.map(collar),twig ? 3 : how.limb,{local:t=>twig ? .3 : .3*t*t,phase,tint:wood(1),dim:.93,parts:true,cap:broken && !how.few,ring:level===0 && !twig && 'move'});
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
        return mesh.vertex(q,tilt,spot(piece,mirror ? 1-k/cols : k/cols,t),kind===FRUIT ? [light,light,light,kind] : [light,kind===HERB ? lerp(.5,1,open(q,self)) : open(q,self),turn,kind===LEAF ? scorched : kind],[whole(q[1]),local+.25*t,phase,(.25+.75*t)*(.6+.4*Math.abs(s))]);
      }));
    }
    mesh.weave(lines);
  };
  /**
   * A single leaf: a blade folded along its rib, that hangs from `p` towards `d` and faces `n`. `lit` is the light of the pad there, and `sky` how open it is.
   * Its two halves catch the light differently, which is what makes a crown of them look round and deep.
   */
  const LONG = own.leaf.size*Math.sqrt(big);
  const blade = (p,d,n,long,{lit,sky,turn,phase,local=.3})=>{
    const side = unit(cross(d,n)), up = cross(side,d), sways = whole(p[1]), piece = TREE_REGION.LEAF+Math.floor(rand()*LEAVES), fold = S(.05,.17), curl = S(.04,.26);
    const corner = (u,v,rise,lean)=>{
      const q = add(add(add(p,d,v*long),side,u*long),up,rise*long); q[1] -= curl*long*v*v;
      return mesh.vertex(q,unit(add(add(n,up,.5),side,lean)),spot(piece,.5+u*LEAF_LONG,LEAF_TOP+v*LEAF_LONG),[lit,sky,turn,scorched],[sways,local,phase,.25+.75*Math.max(0,v)]);
    };
    const stalk = corner(0,-.1,0,0), left = corner(-.5,.4,fold,.55), right = corner(.5,.4,fold,-.55), tip = corner(0,1.08,0,0);
    mesh.index.push(stalk,left,tip,stalk,tip,right);
  };
  /** A twig from `p` along `d`, with leaves on both sides and one at its end. They hang, each a little its own way. */
  const sprig = (p,d,n,long,many,size,{lit:[l0,l1],sky,turn,phase})=>{
    const side = unit(cross(d,n));
    for (let i=0;i<many;i++) {
      const t = (i+.7)/many, last = i===many-1, hand = i%2 ? 1 : -1, q = add(p,d,long*t), own = S(-.1,.1); q[1] -= .16*long*t*t;
      const way = unit(add(add(add(d,side,last ? S(-.25,.25) : hand*lerp(1.25,.7,t)),UP,S(-.35,.15)),n,S(-.35,.35))), face = unit(add(add(n,UP,.45),[S(-1,1),S(-.4,.4),S(-1,1)],.5));
      blade(q,way,face,size*S(.78,1.14),{lit:clamp(lerp(l0,l1,t)+own),sky,turn:turn+S(-.05,.05),phase});
    }
  };
  const shrink = how.shrink || 1, sprays = SPRAYS, droop = own.droop;
  for (const pad of plan.pads) {
    const {scrap} = pad, self = masses.find(m=>m.at===pad.at), {at,phase} = pad, r = pad.r*shrink, h = pad.h*shrink*(scrap ? .35 : 1), [ox,oz] = [Math.cos(pad.out),Math.sin(pad.out)];
    // The dome: `s` runs from its top (0) over the rim (1) and hangs down outside it. It is flat, like the layers on the sheets.
    const lobe = a=>1+.13*Math.sin(2*a+pad.turn)+.1*Math.sin(3*a+pad.turn*2.7); // no pad is round
    const dome = (s,a,lift=0)=>{
      const over = Math.max(0,s-.8), far = s*lobe(a), y = h*(1-.95*s*s)-over*over*r*droop*1.2;
      const n = unit([Math.cos(a)*s*h*1.5/r,1-.25*over,Math.sin(a)*s*h*1.5/r]);
      const p = [at[0]+Math.cos(a)*far*r,at[1]+y,at[2]+Math.sin(a)*far*r];
      p[1] -= pad.lean*((p[0]-at[0])*ox+(p[2]-at[2])*oz); // it hangs a little outwards
      return {p:add(p,n,lift), n};
    };
    // Every spray grows from inside the pad and points out of it, at an angle of its own, so that its tips stand free of the others. Leaves have
    // much the same size on every pad.
    const broad = lerp(.46,.62,clamp(r/1.1))*Math.sqrt(big)+.4*r;
    const ring = (n,from,to,{light:[l0,l1],lift:[f0,f1],free=.1,wide=1,loose,cols,start=rand()*TAU})=>{
      const many = Math.max(loose ? 2 : 3,Math.round(n*(loose ? 1 : how.cards)));
      for (let i=0;i<many;i++) {
        const a = start+(i+S(-.26,.26))/many*TAU, k = S(.86,1.14), s0 = from+S(-.08,.08), s1 = to*k, tip = f1+S(-free,free), own = S(-.09,.09), roll = S(-.34,.34), veer = S(-.3,.3), w = wide*broad*S(.9,1.1)*(n/many)**.6*(how.big || 1);
        card(TREE_REGION.SPRAY+(loose ? sprays+Math.floor(rand()*LOOSE) : Math.floor(rand()*sprays)),t=>{
          const b = a+veer*t, {p,n:up} = dome(lerp(s0,s1,t),b,lerp(f0,tip,t)*r), side = unit(add([-Math.sin(b),0,Math.cos(b)],up,roll));
          return {p, n:unit(add(up,UP,.2)), side, wide:w, light:clamp(lerp(l0,l1,t)+own), local:.3};
        },{fold:w*.12,mirror:rand()<.5,turn:rand(),self,phase,...(cols && {cols})});
      }
    };
    const near = level!==2 && level!==SHADOW_LEVEL;
    if (scrap && level!==SHADOW_LEVEL) {
      // The few leaves of a withered pad hang on thin twigs of their own, which start where the limb ends. One can count them, so they are the same
      // at every distance: leaves that came and went with the level of detail looked like another tree.
      const size = LONG*lerp(.7,1,plan.leaf), n = Math.max(3,Math.round(r*r*16*plan.leaf));
      apart(plan.pads.indexOf(pad),()=>{
        const first = rand()*TAU;
        for (let i=0;i<n;i++) {
          const a = first+i*2.4+S(-.3,.3), way = unit([Math.cos(a),S(-.15,.5),Math.sin(a)]), far = Math.min(r*.9,size*S(2.2,3.4)), end = add(at,way,far*.95); end[1] -= .15*far;
          tube([[...at,.012],[...end,.005]],3,{local:()=>.3,phase,tint:wood(1),dim:.93,parts:true});
          sprig(add(at,way,far*.25),way,unit(add(UP,way,-way[1])),far*.75,5,size,{lit:[.4,.8],sky:open(at,self),turn:rand(),phase});
        }
      });
      continue;
    }
    if (level===0) {
      // Near by every leaf is a blade of its own, on twigs that grow out of the pad. Below them lies the core, and a layer in the shade between.
      const size = LONG, many = 7, area = Math.PI*r*r*1.25/size**2/many, layers = [[area*.34,.35,.98,[.02,.2],-.3],[area*.5,.3,1.02,[.2,.5],-.08],[area*.95,0,1,[.5,1],.06]];
      for (const [many0,from,to,lit,lift] of layers) {
        const n = Math.max(3,Math.round(many0)), first = rand()*TAU;
        for (let i=0;i<n;i++) {
          const a = first+i*2.4+S(-.3,.3), s = Math.sqrt(lerp(from*from,to*to,(i+rand())/n)), {p,n:out} = dome(s,a,lift*r+S(-.05,.04)*r), {p:next} = dome(s+.12,a+S(-.12,.12),lift*r);
          const d = unit(add(add(unit(sub(next,p)),out,S(.05,.5)*(1-.5*s)),[S(-1,1),0,S(-1,1)],.35)), long = size*S(1.5,2.3), root = add(p,d,-.45*long), dark = lift>0 ? -.2*s*s : 0;
          sprig(root,d,out,long,many,size,{lit:[lit[0]+dark,lit[1]+dark],sky:open(p,self),turn:rand(),phase});
        }
      }
      // What shows between them is a dark layer of painted sprays, and through that the sky.
      ring(pad.small ? 3 : 7,-.1,.88,{light:[0,.16],lift:[-.3,-.22],cols:1}); if (!pad.small) ring(4,-.3,.5,{light:[0,.18],lift:[-.24,-.1],cols:1});
      continue;
    }
    if (scrap) { // the shadow of withered leaves
      ring(pad.small ? 2 : 3,0,1.1*plan.leaf,{light:[.3,.8],lift:[-.14,.02],free:.2,wide:.9*plan.leaf,loose:true,cols:1});
      continue;
    }
    if (pad.small) { ring(5,.15,1.3,{light:[.2,.52],lift:[-.12,.02],cols:1}); if (near) ring(3,-.1,.86,{light:[.45,.76],lift:[.02,.2],cols:1}); }
    else {
      if (how.under) ring(6,.3,1.08,{light:[.02,.12],lift:[-.34,-.3],cols:1});
      ring(8,.42,1.26,{light:[.2,.5],lift:[-.12,.02]});
      if (near) ring(5,.16,.94,{light:[.34,.64],lift:[-.02,.12]});
      if (level!==SHADOW_LEVEL) ring(4,-.2,.6,{light:[.52,.84],lift:[.03,.18],wide:.95});
    }
    // The core closes every gap with dark leaves.
    if (pad.small && (level===2 || level===SHADOW_LEVEL)) continue;
    const n = pad.small ? 6 : how.core, folds = n>6 ? 4 : 2, // the texture goes there and back; its turns must fall on corners
       far = level===2, few = far || level===SHADOW_LEVEL || pad.small, core = [[-.02,.0],[.45,.35],[.8,.8],[1,1]].filter((_,i)=>i!==1 && (i!==2 || !pad.small)), rows = core.map(([s,v])=>Array.from({length:n+1},(_,k)=>{
      const a = pad.turn+k/n*TAU, {p,n:up} = dome(s,a), q = add(at,sub(p,at),far || level===SHADOW_LEVEL ? .97 : .74);
      return mesh.vertex(q,up,spot(TREE_REGION.MASS,Math.abs((k/n*folds)%2-1),v*.94+.02),[far ? lerp(.8,.3,s) : lerp(.34,.1,s),open(q,self),.5,scorched],[whole(q[1]),.3,phase,0]);
    }));
    mesh.weave(rows);
    if (!few) { const m = mesh.vertex([at[0],at[1]-h*.1,at[2]],[0,-1,0],spot(TREE_REGION.MASS,.5,.3),[.06,open(at,self),.5,scorched],[whole(at[1]),.3,phase,0]), low = rows.at(-1); for (let k=0;k<n;k++) mesh.index.push(low[k],low[k+1],m); }
  }

  // ---- boughs
  // They are laid out before the level of detail comes in, with numbers of their own. If every level drew its own, all of them would
  // jump to other places when the camera moves away.
  const numbers = w=>mulberry32(Math.floor(w.phase*2**31)+plan.seed);
  const strips = own.leaf.size*2*Math.sqrt(big);
  /** The boughs of a whorl as {a, k, drop, veer, lit, turn, bough, mirror, down, light}: where each points, how long it is and how it hangs. */
  const layOut = w=>{
    const rand = numbers(w), S = (a,b)=>lerp(a,b,rand()), count = Math.max(4,Math.round(w.n*lerp(.95,1.25,clamp(w.r-.8)))), list = [];
    const layer = (first,{to=1.02,down=0,light,dense=1})=>{
      for (let i=0;i<count;i++) {
        const a = first+(i+S(-.22,.22))/count*TAU, k = to*S(.84,1.12), drop = w.droop*S(.86,1.16), veer = S(-.12,.12), lit = S(-.07,.07), turn = rand(), bough = boughFor(w.r*k*dense,strips,rand()), mirror = rand()<.5, fate = rand();
        if (!w.scrap || fate<=w.share) list.push({a,k,drop,veer,lit,turn,bough,mirror,down,light});
      }
    };
    layer(w.turn,{light:[.1,1.05]});
    if (!w.scrap && w.r>.7) layer(w.turn+.4,{to:.88,down:.1+.07*w.r,light:[.02,.2],dense:.7}); // a dark layer below
    return list;
  };
  for (const w of plan.whorls) {
    const self = masses.find(m=>m.at[0]===w.at[0] && m.at[2]===w.at[2] && m.r===w.r*.92), {at,r:reach,phase} = w, r = reach*shrink;
    /** A point of the skirt, `d` from the trunk (0) to the tips (1). */
    const skirt = (d,a,drop,lift=0)=>{
      const y = w.rise*r*Math.sin(Math.min(1,d*2.2)*Math.PI/2)-drop*r*(w.plate ? d**1.7 : d**1.22)+(w.tip ? 0 : .07*r*Math.max(0,d-.7)/.3), slope = w.plate ? drop*1.7*d**.7 : drop*1.22*d**.22;
      const n = unit([Math.cos(a)*slope,1,Math.sin(a)*slope]);
      return {p:add([at[0]+Math.cos(a)*r*d+w.wind[0]*d*d*.6,at[1]+y,at[2]+Math.sin(a)*r*d+w.wind[1]*d*d*.6],n,lift), n};
    };
    /** A strip of needles from `p` along `d`, folded like a roof and hanging a little. Far away it can be `flat`. */
    const strip = (p,d,n,long,wide,{lit:[l0,l1],turn,sag=S(.05,.3),thin=.8,flat=how.few})=>{
      const side = unit(cross(d,n)), up = cross(side,d), piece = TREE_REGION.NEEDLES+Math.floor(rand()*TWIGS), start = 1-Math.min(1,long/STRIP.long), list = [], sky = open(add(p,d,long*.6),self);
      for (const t of [0,1]) {
        const q = add(p,d,long*t); q[1] -= sag*long*t*t;
        list.push((flat ? [-1,1] : [-1,0,1]).map(s=>mesh.vertex(add(add(q,side,s*wide/2*lerp(1,thin,t)),up,s ? -wide*.2 : .02),unit(add(add(n,UP,.35),side,s*.6)),spot(piece,.5+s*.5,lerp(start,1,t)),[lerp(l0,l1,t)-(s ? .05 : 0),sky,turn,scorched],[whole(q[1]),.2+.3*t,phase,.2+.5*t])));
      }
      mesh.weave(list);
    };
    if (w.tip) {
      // The leader, and shoots around it that point up. Further away there are fewer, but wider ones in the same places.
      const own = numbers(w), tall = r*2.9, foot = [at[0]-w.wind[0],at[1]-tall,at[2]-w.wind[1]], up = unit(sub(at,foot)), wide = strips*how.shoots**.4;
      for (let q=0;q<2;q++) strip(foot,up,[Math.cos(w.turn+q*1.57),0,Math.sin(w.turn+q*1.57)],tall*1.2,wide,{lit:[.4,.95],turn:own(),sag:0,thin:.3,flat:false});
      for (let i=0,m=29;i<=m;i++) {
        const t = i/m, a = w.turn+i*2.4, out = [Math.cos(a),0,Math.sin(a)], d = unit(add(out,UP,lerp(.05,1.5,t))), long = r*lerp(2.6,.75,t)*lerp(.85,1.1,own()), turn = own();
        if (i%how.shoots===0) strip(add(foot,up,tall*lerp(-.45,.95,t)),d,unit(add(UP,out,-.4)),long,wide*lerp(1,.7,t),{lit:[.3,.6+.35*t],turn,thin:.5});
      }
      continue;
    }
    for (const {a,k,drop,veer,lit,turn,bough,mirror,down,light:[l0,l1]} of layOut(w)) {
      const {twigs} = boughs[bough], long = r*k, lie = (d,lift=0)=>skirt(d*k,a+veer*d,drop,lift-down);
      if (level===0) {
        // Near by a bough is a limb with twigs on both sides, and every twig a strip of needles. All of them hang a little.
        for (const twig of twigs) {
          const {d,slope} = twig, hand = mirror ? -twig.hand : twig.hand, {p,n} = lie(d), ahead = unit(sub(lie(d+.06).p,p)), side = unit(cross(n,ahead));
          strip(p,unit(add(add(ahead,side,hand*slope),n,S(-.26,.1))),n,twig.long*long*S(.94,1.06),strips,{lit:[lerp(l0,l1,d*.7)+lit,lerp(l0,l1,Math.min(1,d*.7+.42))+lit],turn});
        }
        for (let j=0,m=3;j<m;j++) { const {p,n} = lie(lerp(.06,1,j/m)), {p:end} = lie(lerp(.06,1,(j+1.12)/m)), way = sub(end,p); strip(p,unit(way),n,Math.hypot(...way),strips,{lit:[lerp(l0,l1,j/m)+lit,lerp(l0,l1,(j+1)/m)+lit+.06],turn,sag:0}); }
        continue;
      }
      // Further away it is one card with the same twigs, bent down at the sides as far as they hang.
      const [rows,cols] = down ? how.below : how.bough, fold = .14*long;
      card(TREE_REGION.BOUGH+bough,t=>{
        const d = t*CARD.long, {p,n} = lie(d,-fold*.5), ahead = unit(sub(lie(d+.06).p,lie(d).p));
        return {p, n:unit(add(n,UP,.4)), side:unit(cross(n,ahead)), wide:CARD.wide*long, light:clamp(lerp(l0,l1,.08+.82*t)+lit), local:.2+.4*d};
      },{rows,cols,fold,mirror,turn,self,phase});
    }
  }
  // Dry needles on bare branches: each is a thin blade of its own, all around the twig, leaning forward and hanging a little. Painted boughs on
  // cards look like torn leaves here, because nothing hides where they cross.
  // Further away every second or third is left, a little wider, and those stay in their places.
  const every = Math.round(1/how.needles);
  plan.sprigs.forEach(({lines,phase},s)=>lines.forEach((line,l)=>apart(1000+s*50+l,()=>{
    const long = Math.hypot(...sub(line.at(-1),line[0])), n = Math.max(3,Math.round(8+long*46)), size = Math.min(.26,.12+long*.22)*Math.sqrt(big)*lerp(.75,1.1,plan.leaf), first = rand()*TAU;
    for (let i=0;i<n;i++) {
      const t = lerp(.3,1,((i+S(.1,.9))/n)**.8), root = along(line,t).slice(0,3), way = unit(sub(along(line,Math.min(1,t+.1)),along(line,Math.min(.9,t)-.1)));
      const flat = unit([-way[2],0,way[0]+1e-6]), up = unit(cross(way,flat)), a = first+i*2.4, out = add(scale(flat,Math.cos(a)),up,Math.sin(a));
      const dir = unit(add(add(scale(way,lerp(.75,1.5,t)),out,.8),UP,-.3)), length = size*S(.75,1.2)*lerp(1,.8,t), wide = length*.06*how.blade;
      const across = unit(cross(dir,add(out,UP,.6))), n0 = unit(cross(across,dir)), n1 = unit(add(n0[1]<0 ? scale(n0,-1) : n0,UP,.6)), light = clamp(.66+.16*out[1]+S(-.16,.16)), turn = rand(), leafy = spot(TREE_REGION.MASS,S(.1,.9),S(.15,.5));
      const corner = (d,side,l)=>{ const q = add(add(root,dir,length*d),across,side*wide); return mesh.vertex(q,n1,leafy,[clamp(light+l),open(q),turn,scorched],[whole(q[1]),.3,phase,.2+.4*d]); };
      if (i%every===0) mesh.index.push(corner(0,-1,-.12),corner(0,1,-.12),corner(1,0,.2));
    }
  })));

  // ---- fruit, and what is at the foot
  if (how.fruit) for (const {at,turn,size,kind,phase} of plan.fruit) for (const a of [turn,turn+Math.PI/2]) {
    const side = [Math.cos(a),0,Math.sin(a)];
    card(TREE_REGION.FRUIT+kind,t=>({p:[at[0],at[1]-t*size*2,at[2]], n:unit([-Math.sin(a)*.5,.8,Math.cos(a)*.5]), side, wide:size*.95, light:1, local:.5}),{rows:1,cols:1,kind:FRUIT,phase});
  }
  // The cards of a plant lean out to all sides, so that none is seen from its edge. Shade below the crown is only half as deep for them.
  if (how.herbs) for (const {at,turn,size,piece,phase} of plan.herbs) for (let q=0;q<how.herbs;q++) {
    const a = turn+q*TAU/how.herbs, side = [Math.cos(a),0,Math.sin(a)], lean = [-Math.sin(a)*.8,0,Math.cos(a)*.8];
    card(TREE_REGION.HERB+piece,t=>({p:add([at[0],at[1]+(1-t)*size-.1*size,at[2]],lean,(1-t)*size), n:unit(add(UP,[at[0],0,at[2]],.3)), side, wide:size*1.3, light:lerp(.62,.1,t), local:.35*(1-t)}),{rows:1,cols:1,kind:HERB,turn:.5,phase});
  }
  if (how.herbs) for (const {at,turn,size,piece,phase} of plan.tufts) for (let q=0;q<how.herbs;q++) {
    const a = turn+q*TAU/how.herbs, side = [Math.cos(a),0,Math.sin(a)], lean = [-Math.sin(a)*.5,0,Math.cos(a)*.5];
    card(TREE_REGION.TUFT+piece,t=>({p:add([at[0],at[1]+(1-t)*size-.03,at[2]],lean,(1-t)*size), n:unit(add(UP,[at[0],0,at[2]],.3)), side, wide:size*1.15, light:lerp(.66,.12,t), local:.3*(1-t)}),{rows:1,cols:1,kind:HERB,turn:.5,phase});
  }
  // A stone is a low lump of uneven planes, sunk into the ground. Its corners are not shared, so that every plane keeps its own light.
  if (how.stones) for (const {at,turn,size,seed} of plan.stones) {
    const own = mulberry32(seed), R = (a,b)=>lerp(a,b,own()), n = how.stones, squash = R(.62,.85), high = size*R(.72,1), c = Math.cos(turn), s = Math.sin(turn), slant = R(-.22,.22);
    const place = (x,y,z)=>[at[0]+(c*x-s*z*squash)*size,at[1]+y*high*(1+slant*x),at[2]+(s*x+c*z*squash)*size];
    const ring = (wide,y,rough)=>Array.from({length:n},(_,k)=>{ const a = (k+R(-.3,.3))/n*TAU, r = wide*R(1-rough,1+rough); return place(Math.cos(a)*r,y+R(-.1,.1)*wide,Math.sin(a)*r); });
    const rows = [[ring(1,-.3,.1),1],[ring(1.02,.34,.14),.58],[ring(.6,.86,.2),.16]].filter((_,i)=>n>5 || i!==1), top = place(R(-.15,.15),1,R(-.15,.15)), middle = [at[0],at[1]+high*.2,at[2]];
    const plane = (...list)=>{
      const [p,q,r] = list.map(v=>v[0]); let flat = unit(cross(sub(q,p),sub(r,p))); if (dot(flat,sub(p,middle))<0) flat = scale(flat,-1);
      for (const [p,u,v] of list) { const o = lerp(.42,.56,open(p)); mesh.index.push(mesh.vertex(p,unit(add(flat,unit(sub(p,middle)),.45)),spot(TREE_REGION.STONE,u,v),[o,o,o,FRUIT],[0,0,0,0])); }
    };
    const u = k=>1-Math.abs(1-2*k/n);
    for (let i=1;i<rows.length;i++) for (let k=0;k<n;k++) {
      const [low,v] = rows[i-1], [up,w] = rows[i], l = (k+1)%n;
      plane([low[k],u(k),v],[low[l],u(k+1),v],[up[l],u(k+1),w]); plane([low[k],u(k),v],[up[l],u(k+1),w],[up[k],u(k),w]);
    }
    const [last,v] = rows.at(-1);
    for (let k=0;k<n;k++) plane([last[k],u(k),v],[last[(k+1)%n],u(k+1),v],[top,.5,.03]);
  }
  return {...mesh.pack(), triangles:mesh.index.length/3};
}
