// Builds a plan of plan.js from the kit of the houses: every board shows its own piece of their painted beams, with the grain as large as it is there.
import * as THREE from 'three';
import { GOODS_PART, HANDLES, HOOPS, HOUSE_PART, REGION, ROLE, TOP, TRIM } from '../enums.js';
import { mulberry32 } from '../../rng.js';
import { at, isCask, isWood, LONG, TIMBER } from '../buildings/atlas.js';
import { oak } from '../buildings/wood.js';
import { stains } from '../../blueprints/woods.js';
import { Assembly, Element, UP, add, cross, dot, lerp, scale, sub, unit } from '../buildings/kit.js';
import { pack } from '../buildings/joints.js';
import { girth } from './plan.js';

const TAU = Math.PI*2, PLAIN = [at(REGION.WHITE,.5,.5)], linear = c => c.map(v=>(v/255)**2.2);
const times = (a,b) => a.map((v,i)=>v*b[i]);
/** The gaps between boards: dark brown and not black. */
const SEAM = scale(linear(oak.seam),.5), DEEP = scale(linear(oak.seam),.28);
/** Paint over the wood of a barrel, to tell what is in it. The grain shows through, so it is what the colour of the wood is multiplied by. */
const PAINT = {water:[.30,1.35,4.2], oil:[.16,.18,.26], poison:[.55,2.35,.85], powder:[1.75,.36,.48]};
/** The liquid in an open barrel, and its lighter rim. */
const LIQUID = {water:[[.030,.085,.105],[.10,.20,.22]], oil:[[.010,.008,.007],[.035,.026,.022]], poison:[[.045,.115,.018],[.15,.30,.05]], powder:[[.03,.03,.032],[.05,.05,.052]]};
const BRASS = [3.5,2.05,.72], STEEL = [2.1,2.05,2.05];

// The iron is that of the hoops on the painted barrel of the houses: `s` metres along it and `t` across, 0 to 1. The light runs along its upper edge.
const HOOP = {at:.23, high:24/200, long:1.1};
const ironUV = (s,t) => at(REGION.BARREL,s/HOOP.long,HOOP.at+(t-.5)*HOOP.high*.92);
const [,IRON_TOP] = ironUV(0,0), [,IRON_LOW] = ironUV(0,1), [IRON_FROM] = ironUV(0,0), [IRON_TO] = ironUV(HOOP.long,0);
/** All iron shows that hoop, and no corner of the staves does. */
const wooden = (u,v) => isWood(u,v) || isCask(u,v) && !(u>IRON_FROM-1e-5 && u<IRON_TO+1e-5 && v>IRON_TOP-1e-5 && v<IRON_LOW+1e-5);
const ironTint = (rust,tone=1) => [lerp(1.0,1.75,rust)*tone,lerp(.95,1.0,rust)*tone,lerp(.86,.55,rust)*tone];
/** Where a piece of `long` metres can begin without crossing the end of the painting. */
const startOf = (s,long) => { const from = ((s%HOOP.long)+HOOP.long)%HOOP.long; return Math.min(from,Math.max(0,HOOP.long-long)); };
const grainUV = ({beam,along,across}) => (l,w) => at(REGION.TIMBER+beam,(along+l)/LONG,(across+w)/TIMBER);

/** A flat board with corners `p` in ring order. `edges` are its worn ones as [a point, the way along, reach]: the first two and the last two lie opposite each other. */
function board(shape,p,n,uv,tint,edges,normals) {
  shape.soften(shape.position.length/3,p.map(q=>edges.map(e=>{ if (!e) return false; const [o,way,reach] = e; return {foot:add(o,way,dot(sub(q,o),way)), reach}; })));
  shape.face(p,n,uv,tint,normals);
}
/**
 * A flat band of iron through `points`, `w` wide and lying `lift` above them. `out` is the way it faces, or `round` for one that bends in the plane across x.
 * With `rims` its two edges are drawn as well.
 */
function band(shape,{points,out,round,w,lift=.004},tint,rims,s=0) {
  const ways = points.slice(1).map((p,i)=>unit(sub(p,points[i]))), outs = ways.map(way=>round ? cross([1,0,0],way) : out);
  const line = points.map((p,i)=>{ const a = outs[Math.max(0,i-1)], b = outs[Math.min(outs.length-1,i)], n = unit(add(a,b)); return add(p,n,lift/Math.max(.5,dot(n,a))); });
  ways.forEach((way,i)=>{
    const long = Math.hypot(...sub(line[i+1],line[i])), side = scale(cross(outs[i],way),w/2), from = startOf(s,long), [a,b] = [line[i],line[i+1]]; s += long;
    shape.face([sub(a,side),sub(b,side),add(b,side),add(a,side)],outs[i],[ironUV(from,1),ironUV(from+long,1),ironUV(from+long,0),ironUV(from,0)],tint,Array(4).fill(outs[i]));
    if (rims) for (const m of [-1,1]) { const n = scale(unit(side),m), p = [a,b].map(q=>add(q,side,m)); shape.face([p[0],p[1],sub(p[1],scale(outs[i],lift*1.6)),sub(p[0],scale(outs[i],lift*1.6))],n,[ironUV(from,.1),ironUV(from+long,.1),ironUV(from+long,.35),ironUV(from,.35)],scale(tint,.85),Array(4).fill(n)); }
  });
}
/** The head of a nail: four small faces. */
function stud(shape,o,out,r,tint) {
  const X = unit(cross(Math.abs(out[1])>.9 ? [1,0,0] : UP,out)), Y = cross(out,X), tip = add(o,out,r*.6), ring = [0,1,2,3].map(k=>add(add(o,X,Math.cos((k+.5)*TAU/4)*r),Y,Math.sin((k+.5)*TAU/4)*r));
  for (let k=0;k<4;k++) { const p = [ring[k],ring[(k+1)%4],tip], n = unit(cross(sub(p[1],p[0]),sub(p[2],p[0]))); shape.face(p,n,[ironUV(.1,.7),ironUV(.13,.7),ironUV(.12,.35)],tint,[n,n,n]); }
}

// ------------------------------------------------------------ barrels
const BELT = [.36,.64]; // between them the staves are painted
/** A lid looking down inside a barrel. Nobody sees it: it closes the shadow, which would else leave a bright line on the ground along the foot, below the belly. */
const shutter = (s,plan) => { for (const t of [.16,.5]) { const r = girth(plan,t)*.93, p = Array.from({length:8},(_,k)=>[Math.cos(k/8*TAU)*r,plan.high*t,-Math.sin(k/8*TAU)*r]); s.face(p,[0,-1,0],p.map(()=>PLAIN[0]),DEEP); } };
function barrel(e,plan,level) {
  shutter(e.solid,plan);
  const {high,staves,thick,mark,hoops,lid,bung,fuse,look} = plan, s = e.solid, stain = stains[plan.wood]?.by, paint = mark && (stain ? PAINT[mark].map((v,i)=>v/stain[i]) : PAINT[mark]), open = look.top===TOP.OPEN;
  const ring = (a,r,y) => [Math.cos(a)*r,y,Math.sin(a)*r], out = a => [Math.cos(a),0,Math.sin(a)];
  if (level===2) {
    const rows = [0,...BELT,1], sides = 8, r = rows.map(t=>girth(plan,t));
    for (let i=0;i<3;i++) for (let k=0;k<sides;k++) {
      const a = k/sides*TAU, b = (k+1)/sides*TAU, p = [[a,i],[b,i],[b,i+1],[a,i+1]], tint = paint && i===1 ? paint : staves[k].tint;
      s.face(p.map(([q,j])=>ring(q,r[j],rows[j]*high)),out((a+b)/2),p.map(([q,j])=>at(REGION.BARREL,q/TAU,1-rows[j])),tint,p.map(([q])=>out(q)));
    }
    const y = open ? plan.level ?? .3 : 1-lid.deep/high*.6, flat = Array.from({length:sides},(_,k)=>ring(k/sides*TAU,open ? r[3]-.012 : r[3]-.006,open ? high-.012 : y*high));
    s.face(flat,UP,flat.map(([x,,z])=>open ? PLAIN[0] : at(REGION.LID,.5+x*1.6,.5+z*1.6)),open ? plan.level===null ? DEEP : LIQUID[mark][0] : scale(staves[0].tint,.85));
    return;
  }
  const fine = level===0, rows = fine ? [0,.19,...BELT,.81,1] : [0,...BELT,1], shrink = fine ? .0022 : 0, radius = rows.map(t=>girth(plan,t));
  // How far a stave leans in at each row, for its shade.
  const slope = rows.map((_,j)=>{ const i = Math.max(1,Math.min(rows.length-1,j)), k = j && j<rows.length-1 ? j+1 : i, m = k===i ? i-1 : j-1; return -(radius[k]-radius[m])/((rows[k]-rows[m])*high); });
  const topOf = (q,right) => high*(q.to-(q.to<1 ? .05*q.slant*(right ? 1 : -1) : 0))+q.rise;
  staves.forEach((q,i)=>{
    const next = staves[(i+1)%staves.length], mid = q.a+q.w/2, n = out(mid), uv = grainUV(q.grain);
    const corner = (j,right,o=q) => { const a = right ? o.a+o.w-shrink/radius[j] : o.a+shrink/radius[j], last = j===rows.length-1; return ring(a,radius[j]+o.out*Math.min(1,.4+rows[j]),last ? topOf(o,right) : rows[j]*high); };
    for (let j=1;j<rows.length;j++) {
      const [a,b,c,d] = [corner(j-1,false),corner(j-1,true),corner(j,true),corner(j,false)], wide = Math.hypot(...sub(b,a)), wider = Math.hypot(...sub(c,d)), reach = Math.min(.035,wide*.3);
      const left = [a,unit(sub(d,a)),reach], right = [b,unit(sub(c,b)),reach], end = j===rows.length-1 && [d,unit(sub(c,d)),.02], lean = [j-1,j-1,j,j].map(k=>unit(add(n,UP,slope[k])));
      const low = rows[j-1]*high, up = rows[j]*high, tint = paint && rows[j-1]===BELT[0] ? times(q.tint,scale(paint,q.paint)) : q.tint;
      board(s,[a,b,c,d],n,[uv(low,0),uv(low,wide),uv(up,wider),uv(up,0)],tint,[left,right,end,false],lean);
      if (fine) { // the gap to the next one
        // From edge to edge: any deeper, and one could look past it into the barrel.
        const m = out(q.a+q.w), p = [b,corner(j-1,false,next),corner(j,false,next),c];
        s.face(p,m,Array(4).fill(PLAIN[0]),paint && rows[j-1]===BELT[0] ? scale(SEAM,.7) : SEAM,Array(4).fill(m));
      }
    }
    // The end of the stave, and its inner side down to the lid, the liquid or the floor.
    const J = rows.length-1, [c,d] = [corner(J,true),corner(J,false)], inner = v=>{ const l = Math.hypot(v[0],v[2]), k = (l-thick)/l; return [v[0]*k,v[1],v[2]*k]; }, [ci,di] = [c,d].map((v,k)=>{ const [x,y,z] = inner(v), r = Math.hypot(x,z), a = k ? q.a : q.a+q.w; return ring(a,r,y); });
    if (fine) s.face([c,ci,corner(J,false,next)],UP,Array(3).fill(PLAIN[0]),SEAM,Array(3).fill(UP)); // the gap goes over the rim
    s.face([d,c,ci,di],UP,[at(REGION.EDGE,.1+i*.05,.05),at(REGION.EDGE,.2+i*.05,.05),at(REGION.EDGE,.2+i*.05,.4),at(REGION.EDGE,.1+i*.05,.4)],scale(q.tint,1.12));
    const foot = !open ? high-lid.deep-.006 : plan.level!==null ? plan.level*high-.004 : .03, r = girth(plan,foot/high)-thick, deep = open ? plan.level===null ? .16 : .45 : .6;
    const wide = [di,ci].map((v,i)=>ring((i ? q.a+q.w : q.a)+(i ? .012 : -.012),Math.hypot(v[0],v[2]),v[1])), p = [...wide,ring(q.a+q.w+.02,r,foot),ring(q.a-.02,r,foot)], t = open ? .8 : .85;
    s.face(p,scale(n,-1),[uv(high,0),uv(high,q.w*r),uv(foot,q.w*r),uv(foot,0)],[t,t,deep,deep].map(v=>scale(q.tint,v)));
  });
  // ---- what closes it, or what is in it
  const disc = (y,r,sides=12) => Array.from({length:sides},(_,k)=>ring(k/sides*TAU,r,y));
  if (open) {
    const y = plan.level===null ? .03 : plan.level*high, r = girth(plan,y/high)-thick+.004;
    if (plan.level===null) { const p = disc(y,r+.005); s.face(p,UP,p.map(([x,,z])=>at(REGION.LID,.5+x*1.6,.5+z*1.6)),[.2,.17,.15]); }
    else { // darker in the middle, where one looks further down
      const [body,rim] = LIQUID[mark], sides = 12, a = disc(y,r,sides), b = disc(y,r*.72,sides);
      for (let k=0;k<sides;k++) { const j = (k+1)%sides; s.face([a[k],a[j],b[j],b[k]],UP,Array(4).fill(PLAIN[0]),[rim,rim,body,body]); }
      s.face(b,UP,b.map(()=>PLAIN[0]),body);
    }
  } else {
    const y = high-lid.deep, r = girth(plan,y/high)-thick+.005, C = Math.cos(lid.turn), S = Math.sin(lid.turn), on = (u,v,h)=>[u*C-v*S,h,u*S+v*C];
    if (fine) { const p = disc(y-.012,r,8); s.face(p,UP,p.map(()=>PLAIN[0]),DEEP); }
    let x = -r;
    lid.boards.forEach((q,i)=>{
      const x0 = x+(fine && i ? .0018 : 0), x1 = Math.min(r,x+q.share*r*2)-(fine && i<lid.boards.length-1 ? .0018 : 0), n = fine ? 3 : 2, uv = grainUV(q.grain), h = y-q.sink; x += q.share*r*2;
      const us = Array.from({length:n+1},(_,k)=>lerp(x0,x1,k/n)), up = us.map(u=>[u,Math.sqrt(Math.max(0,r*r-u*u))]), pts = [...up,...up.map(([u,v])=>[u,-v]).reverse()].filter(([u,v],k,all)=>{ const [a,b] = all[(k+1)%all.length]; return Math.hypot(a-u,b-v)>1e-4; });
      const way = on(0,1,0), reach = Math.min(.03,(x1-x0)*.3);
      board(s,pts.map(([u,v])=>on(u,v,h)),UP,pts.map(([u,v])=>uv(r+v,u-x0)),scale(q.tint,.88),[i ? [on(x0,0,h),way,reach] : false,i<lid.boards.length-1 ? [on(x1,0,h),way,reach] : false,false,false]);
    });
    if (lid.batten) s.bar(on(-r*.86,.02,y+.006),on(r*.86,-.02,y+.006),UP,.055,.014,{rand:mulberry32(plan.seed+5),sides:[1,2,3],tint:scale(lid.boards[0].tint,.95)});
    if (fuse) { const rand = mulberry32(plan.seed+9), way = [[.05,-.01,.03],[.055,.05,.028],[.085,.095,.045],[.135,.10,.05]].map(([u,h,v])=>on(u,v,y+h));
      for (let i=1;i<way.length;i++) s.bar(way[i-1],way[i],[.3,.2,.9],.013,.013,{rand,region:REGION.CLOTH,sides:[0,1,2,3],ends:i===3 ? REGION.WHITE : null,tint:i===3 ? [.35,.3,.28] : [1.15,1.05,.9],bow:0,slack:0}); }
  }
  // ---- hoops: they bend where the staves meet, so they lie close to them
  for (const h of hoops) {
    const y = a => h.at*high+h.tilt*Math.cos(a-h.lean), wide = look.hoops===HOOPS.WITHY ? h.high*.72 : h.high, lift = .0075;
    let along = h.turn;
    staves.forEach((q,i)=>{
      const b = q.a+q.w, long = q.w*plan.belly, up = [y(q.a)+wide/2,y(b)+wide/2], low = [up[0]-wide,up[1]-wide], R = v => girth(plan,v/high)+lift, ends = [out(q.a),out(b)], from = startOf(along,long); along += long;
      if (look.hoops===HOOPS.ROPE) {
        const coils = hoops.length<3 ? 2 : 1, size = wide/coils, du = Math.max(1,Math.min(11,Math.round(long/size*56/440*11)))/11;
        for (let c=0;c<coils;c++) for (const m of fine ? [0,1] : [0]) { // each coil has an upper and a lower half
          const [t0,t1] = fine ? [m/2,(m+1)/2] : [0,1], v = [t0,t1].map(t=>[0,1].map(k=>low[k]+size*(coils-1-c+1-t))), bulge = t=>fine && t===.5 ? .012 : fine ? -.012 : .008;
          const p = [ring(q.a,R(v[1][0])-lift+bulge(t1)+.004,v[1][0]),ring(b,R(v[1][1])-lift+bulge(t1)+.004,v[1][1]),ring(b,R(v[0][1])-lift+bulge(t0)+.004,v[0][1]),ring(q.a,R(v[0][0])-lift+bulge(t0)+.004,v[0][0])];
          const lean = k=>t=>unit(add(ends[k],UP,(.5-t)*1.6)); s.face(p,out(q.a+q.w/2),[at(REGION.ROPE,0,t1),at(REGION.ROPE,du,t1),at(REGION.ROPE,du,t0),at(REGION.ROPE,0,t0)],[1.12,1.05,.95],[lean(0)(t1),lean(1)(t1),lean(1)(t0),lean(0)(t0)]);
        }
        return;
      }
      const iron = look.hoops===HOOPS.IRON, tint = iron ? ironTint(h.rust,h.tone) : [1.28*h.tone,1.16*h.tone,.98*h.tone], uv = iron ? (l,t)=>ironUV(from+l,t) : (l,t)=>at(REGION.TIMBER+(plan.seed+Math.round(h.at*9))%6,((q.a-staves[0].a)*plan.belly+l)/LONG*.98,.3+t*wide/TIMBER);
      const p = [ring(q.a,R(low[0]),low[0]),ring(b,R(low[1]),low[1]),ring(b,R(up[1]),up[1]),ring(q.a,R(up[0]),up[0])];
      s.face(p,out(q.a+q.w/2),[uv(0,1),uv(long,1),uv(long,0),uv(0,0)],tint,[ends[0],ends[1],ends[1],ends[0]]);
      if (fine) { const back = v=>{ const l = Math.hypot(v[0],v[2]), k = (l-lift-.004)/l; return [v[0]*k,v[1],v[2]*k]; }; s.face([p[3],p[2],back(p[2]),back(p[3])],UP,[uv(0,.02),uv(long,.02),uv(long,.2),uv(0,.2)],scale(tint,1.1)); }
      if (fine && iron && !i) for (const t of [-.2,.2]) { const v = lerp(low[0],up[0],.5+t); stud(s,ring(q.a+.03,R(v)-.0005,v),out(q.a+.03),.0075,scale(tint,1.2)); }
    });
  }
  if (bung && fine) { const q = staves[bung.stave], a = q.a+q.w/2, r = girth(plan,bung.at), y = bung.at*high, n = out(a), X = [-n[2],0,n[0]];
    const rim = l=>Array.from({length:6},(_,k)=>add(add(ring(a,r+l,y),X,-Math.cos(k/6*TAU)*.019),UP,Math.sin(k/6*TAU)*.019)), [low,up] = [rim(-.004),rim(.008)], wood = [1.2,1.12,1];
    s.face(up,n,up.map((_,k)=>at(REGION.EDGE,.4+Math.cos(k/6*TAU)*.03,.3+Math.sin(k/6*TAU)*.2)),wood);
    for (let k=0;k<6;k++) { const j = (k+1)%6, side = unit(sub(scale(add(up[k],up[j]),.5),ring(a,r+.008,y))); s.face([low[k],low[j],up[j],up[k]],side,Array(4).fill(at(REGION.EDGE,.4,.3)),scale(wood,.6)); } }
}

// ------------------------------------------------------------ crates and chests
const INTO = [[0,0,-1],[-1,0,0],[0,0,1],[1,0,0]];
/** The dark inside of a box: `core` stands behind the boards of a shut one, `well` is what one looks into. */
function inside(s,plan,rand) {
  const {core,well} = plan;
  if (core) { const [x,z] = core.half; s.box(-x,x,core.low,core.high,-z,z,Array(4).fill(REGION.WHITE).concat(REGION.WHITE,null),SEAM); }
  if (!well) return;
  const [x,z] = well.half, {low,high} = well, n = 3, shade = y => lerp(.26,.72,((y-low)/(high-low))**1.5);
  INTO.forEach((into,k)=>{
    const half = k%2 ? z : x, o = k%2 ? x : z, side = [-into[2],0,into[0]], p = (u,y)=>add(add(scale(into,-o),side,u),UP,y);
    for (let i=0;i<n;i++) { const y0 = lerp(low,high,i/n), y1 = lerp(low,high,(i+1)/n), uv = grainUV({beam:Math.floor(rand()*6),along:rand(),across:rand()*.05}), t = .9+.2*rand();
      board(s,[p(-half,y0),p(half,y0),p(half,y1),p(-half,y1)],into,[uv(0,0),uv(half*2,0),uv(half*2,y1-y0),uv(0,y1-y0)],[y0,y0,y1,y1].map(y=>scale([t,t,t],shade(y))),[[p(0,y0),side,.02],[p(0,y1),side,.02],false,false]); }
  });
  for (let i=0;i<3;i++) { const a = lerp(-z,z,i/3), b = lerp(-z,z,(i+1)/3), uv = grainUV({beam:Math.floor(rand()*6),along:rand(),across:rand()*.05}); s.face([[-x,low,a],[x,low,a],[x,low,b],[-x,low,b]],UP,[uv(0,0),uv(x*2,0),uv(x*2,b-a),uv(0,b-a)],[.24,.22,.21]); }
}
function carpentry(e,plan,level,parts) {
  const fine = level===0, wear = .004+.009*plan.wear;
  for (const {a,b,up,w,h,tint,seed,sides,hide,ends,part,role,slack=.05+.07*plan.wear} of plan.bars) if (parts.includes(part))
    e.solid.bar(a,b,up,w,h,{rand:mulberry32(seed),tint,sides,hide,ends:ends ? REGION.EDGE : null,bow:0,slack,worn:fine && role!==ROLE.FLOOR && role!==ROLE.FOOT && !(role===ROLE.BOARD && hide.length>1) ? Math.min(wear,h*.4) : 0});
}
const NAIL = [.62,.58,.56];
function crate(e,plan,level) {
  const s = e.solid;
  if (level===2) { const h = plan.side/2, t = plan.bars[0].tint; s.box(-h,h,0,plan.top-.012,-h,h,[REGION.CRATE,REGION.CRATE,REGION.CRATE,REGION.CRATE,null,null],t); s.box(-h,h,0,plan.top-.012,-h,h,[null,null,null,null,plan.look.top===TOP.OPEN ? REGION.WHITE : REGION.CRATE,null],plan.look.top===TOP.OPEN ? DEEP : t); return; }
  inside(s,plan,mulberry32(plan.seed+17));
  carpentry(e,plan,level,[GOODS_PART.BODY,GOODS_PART.LID,ROLE.FLOOR]);
  for (const strap of plan.straps) band(s,strap,ironTint(.25),level===0,strap.points[0][0]);
  if (level===0) for (const {at:o,out} of plan.studs) stud(s,o,out,.0075,NAIL);
}

/** One end of a round lid: level boards, cut along its curve, over a dark ground that shows in the gaps. When the lid is open, its inner side as well. */
function roundEnd(s,{lid,open},boards,m,fine) {
  const line = lid.ends.arc.map(([y,z])=>[y-.006,z*.985]), y0 = line[0][0]-.004, y1 = Math.max(...line.map(p=>p[0])), x = m*(lid.w-.014), gap = fine ? .0014 : 0;
  // Where the curve is at the height y: as far to the front as to the back.
  const widthAt = y => { for (let i=1;line[i][0]>line[i-1][0];i++) if (y<=line[i][0]) return lerp(line[i-1][1],line[i][1],Math.max(0,(y-line[i-1][0])/(line[i][0]-line[i-1][0]))); return 0; };
  if (fine) s.face(line.map(([y,z])=>[x-m*.004,y,z]),[m,0,0],line.map(()=>PLAIN[0]),SEAM);
  if (fine && open) s.face(line.map(([y,z])=>[m*(lid.w-.019),y,z]),[-m,0,0],line.map(()=>PLAIN[0]),DEEP);
  let from = y0;
  boards.forEach(({share,tint,grain,sink},i)=>{
    const low = from+(i ? gap : 0), to = from+share*(y1-y0), high = i<boards.length-1 ? to-gap : y1, uv = grainUV(grain), at = x-m*(fine ? sink : 0); from = to;
    const half = [[low,widthAt(low)],...line.filter(([y,z])=>z>1e-4 && y>low+.002 && y<high-.002),[high,widthAt(high)]].filter(([,z],k)=>!k || z>1e-4), top = i===boards.length-1 ? [[y1,0]] : [];
    const ring = [...half,...top,...half.map(([y,z])=>[y,-z]).reverse()], reach = Math.min(.016,(high-low)*.3), edges = [[at,low,0],[at,high,0]].map((o,k)=>(k ? !top.length : i>0) && [o,[0,0,1],reach]);
    board(s,ring.map(([y,z])=>[at,y,z]),[m,0,0],ring.map(([y,z])=>uv(z+lid.d,y-low)),tint,[...edges,false,false]);
    if (open) s.face(ring.map(([y,z])=>[m*(lid.w-.021),y-(y<low+1e-6 && !i ? .008 : 0),z]),[-m,0,0],ring.map(([y,z])=>uv(z+lid.d,y-low)),scale(tint,.6));
  });
}
function chest(e,plan,level) {
  const {lid,long,deep,foot,high,handles,rust} = plan, s = e.solid, fine = level===0, iron = ironTint(rust), over = plan.open ? new Element() : e;
  if (level===2) {
    const x = long/2, z = deep/2, t = plan.bars[0].tint, top = foot+high, wood = grainUV({beam:3,along:.2,across:.01}), quad = (shape,p,n,long,wide,c)=>shape.face(p,n,[wood(0,0),wood(long,0),wood(long,wide),wood(0,wide)],c);
    for (const [q,w,d] of [[0,x,z],[1,z,x],[2,x,z],[3,z,x]]) { const n = scale(INTO[q],-1), way = [n[2],0,-n[0]], p = (u,y)=>add(add(scale(n,d),way,u),UP,y); quad(s,[p(-w,0),p(w,0),p(w,top),p(-w,top)],n,w*2,.18,t); }
    if (plan.open) s.face([[-x,top-.01,z],[x,top-.01,z],[x,top-.01,-z],[-x,top-.01,-z]],UP,Array(4).fill(PLAIN[0]),DEEP);
    const up = top+lid.rim, line = lid.ends ? [[top,z],[up,z],[up+lid.dome*.71,z*.71],[up+lid.dome,0],[up+lid.dome*.71,-z*.71],[up,-z],[top,-z]] : [[top,z],[up+lid.dome,z],[up+lid.dome,-z],[top,-z]];
    for (let i=1;i<line.length;i++) { const [y0,z0] = line[i-1], [y1,z1] = line[i], n = unit([0,z0-z1,y1-y0]); quad(over.solid,[[-x,y0,z0],[x,y0,z0],[x,y1,z1],[-x,y1,z1]],n,x*2,.1,scale(t,1.05)); }
    for (const m of [-1,1]) over.solid.face(line.map(([y,q])=>[m*x,y,q]),[m,0,0],line.map(([y,q])=>wood(q+z,y-top)),t);
    if (plan.open) over.solid.face([[-x,top,z],[x,top,z],[x,top,-z],[-x,top,-z]],[0,-1,0],Array(4).fill(PLAIN[0]),SEAM);
    for (const strap of plan.straps) if (strap.role===ROLE.BAND && strap.part===GOODS_PART.BODY) band(s,{...strap,lift:.006},iron,false);
    return hung(plan,e,over);
  }
  inside(s,plan,mulberry32(plan.seed+17));
  carpentry(e,plan,level,[GOODS_PART.BODY]); carpentry(over,plan,level,[GOODS_PART.LID]);
  if (plan.open && !lid.ends) { // the dark between the boards of a flat lid, or one could look through it
    const y = foot+high+.004+lid.rim, x = lid.w-.02, z = lid.d-.02; for (const m of [-1,1]) over.solid.face([[-x,y,z],[x,y,z],[x,y,-z],[-x,y,-z]],[0,m,0],Array(4).fill(PLAIN[0]),DEEP);
  }
  lid.ends?.sides.forEach((boards,k)=>roundEnd(over.solid,plan,boards,k ? 1 : -1,fine));
  for (const strap of plan.straps) band(strap.part===GOODS_PART.LID ? over.solid : s,strap,strap.part===GOODS_PART.LID && plan.look.trim===TRIM.TIMBER ? scale(iron,.95) : iron,fine,Math.abs(strap.points[0][0])*3);
  if (fine) for (const {at:o,out,part} of plan.studs) stud(part===GOODS_PART.LID ? over.solid : s,o,out,.009,scale(iron,1.25));
  fasten(s,over.solid,plan,fine);
  if (handles && fine) for (const m of [-1,1]) {
    const x = m*(long/2+.006), y1 = foot+high*.68, bow = [[-.062,y1],[-.04,y1-.045],[.04,y1-.045],[.062,y1]].map(([q,v],i)=>[x+m*(i%3 ? .018 : .002),v,q]), rand = mulberry32(plan.seed+m);
    for (let i=1;i<4;i++) s.bar(bow[i-1],bow[i],[m,0,0],handles===HANDLES.ROPE ? .02 : .012,handles===HANDLES.ROPE ? .02 : .012,{rand,region:handles===HANDLES.ROPE ? REGION.ROPE : REGION.WHITE,tint:handles===HANDLES.ROPE ? [1.1,1.02,.9] : [.13,.125,.125],ends:null,bow:0,slack:0,sides:[1,2,3]});
    for (const q of [-.062,.062]) stud(s,[x-m*.004,y1,q],[m,0,0],.014,iron);
  }
  hung(plan,e,over);
}
/** The outlines of a lock, right halves from the top down, in metres from where the lid meets the box. */
const SHIELD = [[.036,-.006],[.041,-.014],[.036,-.052],[.020,-.074],[0,-.084]], HASP = [[.017,.030],[.017,-.012],[.021,-.022],[.013,-.036]], BODY = [[.018,-.040],[.028,-.049],[.029,-.074],[.019,-.088]];
const whole = half => [...half,...half.filter(([u])=>u).reverse().map(([u,v])=>[-u,v])];
/** A forged plate with the outline `half` on both sides, between z0 and z1. Its edge is bevelled, and lighter above than below; without a `bevel` it is only a face. */
function forged(s,half,z0,z1,tint,bevel=.004) {
  const low = whole(half), us = low.map(p=>p[0]), vs = low.map(p=>p[1]), mid = (Math.max(...vs)+Math.min(...vs))/2, tall = (Math.max(...vs)-Math.min(...vs))/2, wide = Math.max(...us);
  const up = low.map(([u,v])=>[u*(1-bevel/wide),mid+(v-mid)*(1-bevel/tall)]), uv = ([u,v])=>ironUV(.3+u,.5-(v-mid)/tall*.38);
  s.face(up.map(([u,v])=>[u,v,z1]),[0,0,1],up.map(uv),tint,up.map(()=>[0,0,1]));
  if (bevel) low.forEach((p,i)=>{ const j = (i+1)%low.length, q = low[j], l = Math.hypot(q[0]-p[0],q[1]-p[1]), side = [-(q[1]-p[1])/l,(q[0]-p[0])/l], n = unit([side[0]*((p[0]+q[0])*side[0]+(p[1]+q[1]-2*mid)*side[1]<0 ? -1 : 1),side[1]*((p[0]+q[0])*side[0]+(p[1]+q[1]-2*mid)*side[1]<0 ? -1 : 1),.7]);
    s.face([[...p,z0],[...q,z0],[...up[j],z1],[...up[i],z1]],n,[uv(p),uv(q),uv(up[j]),uv(up[i])],scale(tint,.95+.4*n[1]),Array(4).fill(n)); });
}
/** A keyhole: a round hole over a slot that widens. */
function keyhole(s,y,z,k) {
  const hole = p=>s.face(p.map(([u,v])=>[u*k,y+v*k,z]),[0,0,1],p.map(()=>PLAIN[0]),[.012,.009,.007]);
  hole(Array.from({length:8},(_,i)=>[Math.cos(i/8*TAU)*.0065,Math.sin(i/8*TAU)*.0065])); hole([[-.0025,-.003],[-.0055,-.019],[.0055,-.019],[.0025,-.003]]);
}
/** A chest shuts with a hasp that comes down from its lid over a plate with a keyhole. While it is locked, a padlock hangs on the hasp. */
function fasten(box,lid,{lock},fine) {
  const [,y,z] = lock.at, move = half=>half.map(([u,v])=>[u,y+v]), plate = (s,half,z0,z1,tint,bevel)=>forged(s,move(half),z+z0,z+z1,tint,fine ? bevel : 0);
  plate(box,SHIELD,0,.008,BRASS,.005);
  plate(lid,HASP,.008,.016,scale(BRASS,1.12),.003);
  if (fine) { for (const u of [-.029,.029]) stud(box,[u,y-.019,z+.0075],[0,0,1],.006,scale(BRASS,.75)); stud(lid,[0,y+.021,z+.0155],[0,0,1],.006,scale(BRASS,.75)); }
  if (!lock.locked) { if (fine) keyhole(box,y-.053,z+.0085,1); return; }
  plate(box,BODY,.014,.036,STEEL,.006);
  if (!fine) return;
  keyhole(box,y-.061,z+.0365,.95);
  const rand = mulberry32(7), bow = Array.from({length:6},(_,i)=>{ const a = i/5*Math.PI; return [Math.cos(a)*.0155,y-.034+Math.sin(a)*.021,z+.025]; }); bow.unshift([.0155,y-.046,z+.025]); bow.push([-.0155,y-.046,z+.025]);
  for (let i=1;i<bow.length;i++) box.bar(bow[i-1],bow[i],[0,0,1],.008,.008,{rand,region:REGION.WHITE,tint:[.17,.165,.17],ends:null,bow:0,slack:0,sides:[1,2,3]});
}
/** An open lid is an element of its own, which is turned about its hinge. */
function hung({open,lid},e,over) {
  if (!open) return;
  const c = Math.cos(lid.turn), s = Math.sin(lid.turn), Y = [0,c,-s], Z = [0,s,c], [,y,z] = lid.hinge;
  e.lid = {element:over, o:[0,y-Y[1]*y-Z[1]*z,z-Y[2]*y-Z[2]*z], Y, Z};
}

const builders = {barrel,crate,chest,strongbox:chest};
/** How many levels of detail there are: in full, plain, and for a few pixels. */
export const LEVELS = 3;
/** Adds a plan to an element of the kit, such as one for the yard of a house. An open chest has its lid in `e.lid`. */
export function carve(e,plan,level = 0) { builders[plan.kind](e,plan,level); return e; }

/** Below their hoops and boards things stand in their own shade. */
const shade = ([,y]) => { const v = Math.max(0,Math.min(1,(y+.02)/.17)), k = .66+.34*v*v*(3-2*v); return [k,k*(.99+.01*v),k*(.98+.02*v)]; };
const APART = 4, GROUND = 1.5; // m
/**
 * What joints.js needs to bake the ambient occlusion of a thing: where its boards, hoops and lid meet, and where it stands on the ground. The levels of detail
 * lie in one place, so for this they stand beside each other, each on its own piece of ground.
 */
function occlusion({position,kin},level,lists) {
  const zeros = n=>new Uint8Array(n), flat = lists.flat(), base = n=>Array(n).fill(HOUSE_PART.BASE);
  const ground = lists.flatMap((_,i)=>[[-1,-1],[-1,1],[1,1],[1,-1]].flatMap(([x,z])=>[i*APART+x*GROUND,0,z*GROUND])), quads = lists.flatMap((_,i)=>[0,1,2,0,2,3].map(k=>i*4+k));
  return pack([{position:position.map((v,i)=>i%3 ? v : v+level[i/3]*APART), index:flat, kin, part:base(flat.length/3)}, {position:ground, index:quads, kin:zeros(lists.length*4), part:base(quads.length/3), mute:true}]);
}
/**
 * A plan as one mesh in the `material` of the houses. All levels of detail lie one behind the other in its index; `levels` has the part of each as
 * [first, count], and the attribute `level` says which one a corner belongs to. `occlusion()` is what to bake for its shade. The shape for a shell of ice is `coarse`, see vfx/status/bodies.js.
 */
export function goodsMesh(plan,material) {
  const all = new Assembly({shade,stain:stains[plan.wood]?.by,wooden}), levels = [], own = [];
  for (let level=0;level<LEVELS;level++) {
    const e = carve(new Element(),plan,level);
    all.place('level'+level,e,[0,0,0]);
    if (e.lid) all.place('level'+level,e.lid.element,e.lid.o,[1,0,0],e.lid.Y,e.lid.Z);
    while (own.length<all.shapes.solid.position.length/3) own.push(level);
  }
  all.finish({solid:material});
  const mesh = all.meshes.solid, {geometry} = mesh;
  let from = 0;
  for (const {lists} of all.parts.values()) { levels.push([from,lists.solid.length]); from += lists.solid.length; }
  const coarse = new THREE.BufferGeometry();
  for (const id of ['position','normal']) coarse.setAttribute(id,geometry.attributes[id]);
  coarse.setIndex(all.parts.get('level'+(LEVELS-1)).lists.solid);
  geometry.setAttribute('level',new THREE.Uint8BufferAttribute(own,1));
  geometry.userData.coarse = coarse;
  geometry.setDrawRange(...levels[0]);
  return {mesh, levels, occlusion:()=>occlusion({position:all.shapes.solid.position,kin:all.kin},own,[...all.parts.values()].map(p=>p.lists.solid))};
}
