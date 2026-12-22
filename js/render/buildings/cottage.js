import * as THREE from 'three';
import { mulberry32, vnoise } from '../../rng.js';
import { WALL } from './plan.js';
import { Batch, add, beam, card, cross, lathe, lerp, plank, scale, stone, sub, tone, unit, wisp } from './kit.js';
import { furnishings, yardGoods, lantern } from './props.js';

const EAVES = {shingle:.36, thatch:.46}, VERGE = .32; // how far the roof hangs over the walls
const UP = [0,1,0];
const smooth = THREE.MathUtils.smoothstep;

/**
 * Turn a plan into meshes. `ground(x,z)` gives the land height in the same local space, whose
 * origin is on the floor. Returns the group and a `view()` that opens the house to look inside.
 */
export function buildCottage(plan,materials,ground=()=>-.1) {
  const {main,wing,eave,pitch,sides,wear,chimney,annex} = plan;
  const rand = mulberry32(plan.seed*31+7), noise = (plan.seed%997)*3.1;
  const R = (a,b) => a+(b-a)*rand();
  const thatch = plan.roof==='thatch', reach = main.x1+VERGE;
  // Old ridges settle in the middle. Everything above head height follows the same curve.
  const sag = .05+.1*wear;
  // Nothing in the frame is quite plumb either: it leans and bulges by a few centimetres above knee height.
  const warp = p => {
    const free = .11*smooth(p[1],.25,1.6);
    return [p[0]+free*(vnoise(p[2]*.75+noise,p[1]*.8,61)-.5),
      p[1]+sag*((p[0]/reach)**2-.62)*smooth(p[1],1.36,1.8)+free*.7*(vnoise(p[0]*.8+noise,p[2]*.8,62)-.5),
      p[2]+free*(vnoise(p[0]*.75+noise,p[1]*.8,63)-.5)];
  };
  // Contact shade and moss at the foot, a softer shade under the eaves.
  const shade = p => {
    const h = p[1]-ground(p[0],p[2]);
    const foot = lerp(.5,1,smooth(h,-.05,.62)), damp = (1-smooth(h,.05,.75))*wear*.4*vnoise(p[0]*2.1+noise,p[2]*2.1+h*2,31);
    return [foot*(1-.3*damp),foot*(1-.06*damp),foot*(1-.5*damp)];
  };
  const wallShade = (p,n) => {
    const s = shade(p), under = lerp(.7,1,smooth(eave-p[1],-.05,.55));
    return tinted(scale(s,p[1]<eave+.05 ? under : .92),vnoise(p[0]*.8+p[2]*.7+noise,p[1]*.9,77));
  };
  // Large shapes carry the light: stains and sun drift from warm to cool across many pieces at once.
  const tinted = (c,t) => { t = smooth(t,.2,.8); return [c[0]*lerp(.84,1.09,t),c[1]*lerp(.86,1.05,t),c[2]*lerp(.96,1,t)]; };
  const roofShade = p => tinted([1,1,1],vnoise(p[0]*.62+noise,(p[2]*1.3-p[1])*.62,53));

  const parts = new Map();
  function part(name,shader=shade) {
    if (!parts.has(name)) parts.set(name,{batches:{},shader});
    const {batches,shader:tint} = parts.get(name);
    return new Proxy(batches,{get:(o,id)=>o[id] ||= new Batch(name==='door' ? null : warp,id==='glow' ? null : tint)});
  }
  let hinge, lamp;
  const base = part('base'), roof = part('roof',roofShade);
  const sidePart = s => part('side'+sides.indexOf(s),wallShade);

  // ---- tints. Textures carry the colour; these vary it from piece to piece.
  const rock = () => { const k = R(.9,1.09); return rand()<.2 ? [.93*k,.93*k,1.03*k] : [1.03*k,k,.95*k]; };
  const timber = (k=1) => { const v = k*R(.78,.96); return [v,v*R(.97,1.02),v*R(.97,1.08)]; };
  // Violet-brown boards that keep to one family, with warm wood where their lower edges are rubbed.
  const shingle = () => {
    const k = R(.8,1);
    return rand()<.08 ? [.88*k,.87*k,.92*k] : [.67*k,.73*k,.98*k*R(.94,1.08)];
  };
  const rubbed = tint => { const k = tint[0]*R(1.5,2); return [k,k*.93,k*.86]; };
  // Straw fades in broad patches rather than from bundle to bundle.
  const straw = p => {
    const old = vnoise(p[0]*1.1+noise,(p[2]+p[1])*1.3,19), k = R(.9,1.08)*lerp(1.16,.74,old*(.55+.6*wear));
    return [k*1.04,k*lerp(1,.93,old),k*lerp(.9,.98,old)];
  };

  const outer = (s,u,y,d=0) => [s.a[0]+s.dir[0]*u+s.out[0]*(WALL/2+d),y,s.a[1]+s.dir[1]*u+s.out[1]*(WALL/2+d)];
  const out3 = s => [s.out[0],0,s.out[1]], dir3 = s => [s.dir[0],0,s.dir[1]];
  const yawOf = s => Math.atan2(-s.dir[1],s.dir[0]);
  const convex = i => { const p = sides[(i+sides.length-1)%sides.length], s = sides[i]; return p.dir[0]*s.out[0]+p.dir[1]*s.out[1]>0; };
  const topOf = (s,u) => s.gable ? eave+Math.max(0,Math.min(u,s.len-u))*pitch+.03 : eave+.04;
  const low = p => ground(p[0],p[2])-.12;

  // ---- walls
  let perimeter = 0;
  sides.forEach((s,i)=>{
    const {stoneWall,stone:stones,wood} = sidePart(s);
    const startOut = convex(i) ? WALL/2 : -WALL/2, endOut = convex((i+1)%sides.length) ? WALL/2 : -WALL/2;
    const cuts = new Set([0,s.len,s.len/2]);
    const n = Math.ceil(s.len/.3);
    for (let k=1;k<n;k++) cuts.add(s.len*k/n);
    const levels = new Set([0,.12,.28,eave]);
    for (let y=.55;y<(s.gable ? eave+s.gable : eave)+.3;y+=.28) levels.add(y);
    for (const o of s.openings) { cuts.add(o.at-o.w/2); cuts.add(o.at+o.w/2); levels.add(o.y0); levels.add(o.y1); }
    const us = [...cuts].sort((a,b)=>a-b), ys = [-1,...[...levels].sort((a,b)=>a-b)];
    const open = (u,y) => s.openings.some(o=>Math.abs(u-o.at)<o.w/2 && y>o.y0 && y<o.y1);
    const face = (sign,extra0,extra1,tint) => {
      const place = (u,row) => {
        const y = Math.min(ys[row],topOf(s,u));
        const x = u<=0 ? -extra0 : u>=s.len ? s.len+extra1 : u;
        const bulge = sign>0 ? (vnoise(u*1.4+noise+i*9,y*1.4,5)-.5)*.055*(x===u ? 1 : 0) : 0;
        const p = [s.a[0]+s.dir[0]*x+s.out[0]*(sign*WALL/2+bulge),y,s.a[1]+s.dir[1]*x+s.out[1]*(sign*WALL/2+bulge)];
        if (row===0) p[1] = sign>0 ? low(p) : 0;
        return p;
      };
      for (let j=0;j<ys.length-1;j++) for (let k=0;k<us.length-1;k++) {
        if (ys[j]>=Math.max(topOf(s,us[k]),topOf(s,us[k+1]))) continue;
        if (open((us[k]+us[k+1])/2,(ys[j]+ys[j+1])/2)) continue;
        const p = [place(us[k],j),place(us[k+1],j),place(us[k+1],j+1),place(us[k],j+1)];
        const uv = p.map((q,m)=>[sign*(perimeter+(m===1 || m===2 ? us[k+1] : us[k]))/2,q[1]/2+.13*i]);
        stoneWall.quad(p,scale(out3(s),sign),uv,tint);
      }
    };
    face(1,startOut,endOut,[1,1,1]);
    face(-1,-startOut,-endOut,[1.16,1.09,1]);
    // Wall heads and ends, seen when the house is opened up.
    const across = (u,y,sign) => {
      const x = u<=0 ? -sign*startOut : u>=s.len ? s.len+sign*endOut : u; // mitred at the corners, like the faces
      return [s.a[0]+s.dir[0]*x+s.out[0]*sign*WALL/2,y,s.a[1]+s.dir[1]*x+s.out[1]*sign*WALL/2];
    };
    for (let k=0;k<us.length-1;k++) {
      const [u,v] = [us[k],us[k+1]], [y,z] = [topOf(s,u),topOf(s,v)];
      stoneWall.quad([across(u,y,1),across(v,z,1),across(v,z,-1),across(u,y,-1)],UP,[[u/2,0],[v/2,0],[v/2,.15],[u/2,.15]],[1.1,1.05,.98]);
    }
    for (const [u,sign,turn] of [[0,-1,startOut],[s.len,1,endOut]]) {
      const y = topOf(s,u), n = unit(add(scale(dir3(s),sign*WALL),out3(s),-2*turn));
      stoneWall.quad([across(u,-.12,1),across(u,-.12,-1),across(u,y,-1),across(u,y,1)],n,[[0,0],[.15,0],[.15,y/2],[0,y/2]],[1,1,1]);
    }
    for (const o of s.openings) {
      const [l,r] = [o.at-o.w/2,o.at+o.w/2];
      const jamb = (a,b,nrm) => stoneWall.quad([across(...a,1),across(...a,-1),across(...b,-1),across(...b,1)],nrm,[[0,0],[.15,0],[.15,.4],[0,.4]],[.8,.76,.7]);
      jamb([l,o.y0],[l,o.y1],dir3(s)); jamb([r,o.y0],[r,o.y1],scale(dir3(s),-1));
      jamb([l,o.y0],[r,o.y0],UP); jamb([l,o.y1],[r,o.y1],[0,-1,0]);
    }

    // A foot course of heavier stones, then a few that stand proud of the wall.
    const yaw = yawOf(s), doorway = s.openings.find(o=>o.kind==='door');
    for (let u=-startOut*.3;u<s.len-.1;) {
      const w = R(.24,.46);
      if (!doorway || Math.abs(u+w/2-doorway.at)>doorway.w/2+w/2+.1) {
        const h = R(.17,.3), p = outer(s,u+w/2,0,R(0,.035));
        stone(stones,[p[0],low(p)+.1+h/2,p[2]],yaw+R(-.05,.05),w*.97,h,.18,{rand,tint:rock()});
      }
      u += w;
    }
    const clear = (u,y,w,h) => s.openings.every(o=>Math.abs(u-o.at)>(o.w+w)/2+.16 || y+h/2<o.y0-.16 || y-h/2>o.y1+.18);
    for (let k=0;k<s.len*.6;k++) {
      const w = R(.32,.52), h = R(.2,.3), u = R(.3,Math.max(.31,s.len-.3)), y = R(.42,eave-.2);
      if (clear(u,y,w,h)) stone(stones,outer(s,u,y,-.05),yaw,w,h,.13,{rand,tint:rock(),bevel:.03});
    }

    // Quoins turn the corner with alternating long and short faces.
    if (convex(i)) {
      const q = part('corner'+i,wallShade).stone, prev = sides[(i+sides.length-1)%sides.length];
      let y = low(outer(s,-WALL/2,0)), odd = rand()<.5;
      const foot = [s.a[0]+(s.out[0]+prev.out[0])*WALL/2,s.a[1]+(s.out[1]+prev.out[1])*WALL/2];
      while (y<eave-.1) {
        const h = Math.min(R(.2,.31),eave+.02-y), long = R(.38,.52), short = R(.2,.27), lead = odd ? s : prev;
        const [w,d] = [long,short], back = odd ? [s.dir,scale2(prev.dir,-1)] : [scale2(prev.dir,-1),s.dir];
        const c = [foot[0]+back[0][0]*(w/2-.018)+back[1][0]*(d/2-.018),y+h/2,foot[1]+back[0][1]*(w/2-.018)+back[1][1]*(d/2-.018)];
        stone(q,c,yawOf(lead),w,h*.98,d,{rand,tint:rock(),bevel:.04});
        y += h; odd = !odd;
      }
    }

    for (const o of s.openings) (o.kind==='door' ? doorway3d : window3d)(s,o,sidePart(s));
    if (s.gable) gable(s,{wood,stone:stones});

    // What is left of the wall when it is cut away.
    const stub = part('stub'+i).stone;
    for (let u=0;u<s.len-.05;) {
      const w = Math.min(R(.26,.44),s.len-u);
      if (!doorway || Math.abs(u+w/2-doorway.at)>doorway.w/2+w/2) {
        const c = [s.a[0]+s.dir[0]*(u+w/2),.02,s.a[1]+s.dir[1]*(u+w/2)];
        stone(stub,c,yaw,w*.98,R(.26,.34),WALL,{rand,tint:rock(),bevel:.045});
      }
      u += w;
    }
    perimeter += s.len;
  });
  function scale2(v,k) { return [v[0]*k,v[1]*k]; }

  function pane(glow,s,o,u0,u1,y0,y1,d) {
    // Pale and hot low in the middle, orange towards the frame, laid on in a few strokes.
    const n = 3, m = 4, c = (u,y) => {
      const k = Math.max(0,1-.8*Math.hypot((u-o.at)/o.w*1.35,(y-lerp(o.y0,o.y1,.38))/(o.y1-o.y0)*1.1)+.22*(vnoise(u*9+noise,y*4,3)-.5));
      return [lerp(.6,1.42,k),lerp(.12,.7,k*k),lerp(.01,.15,k**3)];
    };
    for (let i=0;i<n;i++) for (let j=0;j<m;j++) {
      const at = [[i,j],[i+1,j],[i+1,j+1],[i,j+1]].map(([a,b])=>[lerp(u0,u1,a/n),lerp(y0,y1,b/m)]);
      glow.quad(at.map(([u,y])=>outer(s,u,y,d)),out3(s),[[0,0],[1,0],[1,1],[0,1]],at.map(([u,y])=>c(u,y)));
    }
  }
  function window3d(s,o,{wood,stone:stones,glow}) {
    const attic = o.kind==='attic', [l,r] = [o.at-o.w/2,o.at+o.w/2], N = out3(s), D = dir3(s), t = attic ? .07 : .085;
    const bar = (a,b,w,h,d,up=N,extra) => beam(wood,outer(s,...a,d),outer(s,...b,d),up,w,h,{rand,tint:timber(.92),bevel:.018,...extra});
    for (const inner of [false,true]) { // the same frame serves both faces of the wall
      const d = inner ? -WALL-.01 : .02;
      bar([l-.01,o.y0-.02],[l-.01,o.y1+.03],t,.1,d); bar([r+.01,o.y0-.02],[r+.01,o.y1+.03],t,.1,d);
      bar([l-.15-R(0,.05),o.y1+.05],[r+.15+R(0,.05),o.y1+.05],attic ? .09 : .14,inner ? .09 : .15,d,N,{wobble:.022,bevel:.024,edge:1.45,rough:.12});
      if (inner || attic) bar([l-.1,o.y0-.035],[r+.1,o.y0-.035],.08,.12,d);
    }
    if (!attic) stone(stones,outer(s,o.at,o.y0-.06,.03),yawOf(s),o.w+.3,.11,.24,{rand,tint:rock()});
    const depth = -.09, mid = (o.y0+o.y1)/2, lit = {get tint() { const k = R(.85,1.05); return [1.3*k,.92*k,.6*k]; }}; // glazing bars catch the glow
    bar([o.at,o.y0],[o.at,o.y1],.035,.04,depth+.015,N,lit); bar([l,mid],[r,mid],.035,.04,depth+.015,N,lit);
    if (!attic) { bar([l+.03,o.y0],[l+.03,o.y1],.05,.05,depth+.01,N,lit); bar([r-.03,o.y0],[r-.03,o.y1],.05,.05,depth+.01,N,lit); }
    for (const [u0,u1] of [[l,o.at],[o.at,r]]) for (const [y0,y1] of [[o.y0,mid],[mid,o.y1]]) pane(glow,s,o,u0,u1,y0,y1,depth);
    // Worn shutters, folded back where the wall leaves room.
    if (!attic && o.at-o.w>.45 && o.at+o.w<s.len-.45 && ((plan.seed*7+sides.indexOf(s)*3)%10)<4) for (const side of [-1,1]) {
      const c = o.at+side*(o.w/2+.2), sway = R(-.02,.02);
      for (let k=0;k<3;k++) bar([c+(k-1)*.1+sway,o.y0-.01],[c+(k-1)*.1,o.y1+.01],.095,.035,.055,N,{tint:scale(timber(.95),1)});
      for (const y of [o.y0+.13,o.y1-.13]) bar([c-.14,y],[c+.14,y],.06,.03,.085,N);
    }
  }
  function doorway3d(s,o,{wood,stone:stones,plain}) {
    const N = out3(s), [l,r] = [o.at-o.w/2,o.at+o.w/2];
    for (const u of [l,r]) for (const d of [.03,-WALL-.02]) beam(wood,outer(s,u,-.08,d),outer(s,u,o.y1+.04,d),N,.145,.145,{rand,tint:timber(.86),wobble:.018,bevel:.024,edge:1.45,rough:.1});
    beam(wood,outer(s,l-.22,o.y1+.09,.03),outer(s,r+.22,o.y1+.07,.03),N,.21,.22,{rand,tint:timber(1),wobble:.025,bevel:.032,edge:1.45,rough:.12});
    beam(wood,outer(s,l-.15,o.y1+.08,-WALL-.01),outer(s,r+.15,o.y1+.08,-WALL-.01),N,.16,.12,{rand,tint:timber(.95)});
    // Stones that frame the opening.
    for (const [u,sign] of [[l,-1],[r,1]]) for (let y=low(outer(s,u,0))+.02,odd=rand()<.5;y<o.y1-.05;odd=!odd) {
      const h = Math.min(R(.24,.36),o.y1+.02-y), w = odd ? R(.32,.42) : R(.22,.28);
      stone(stones,outer(s,u+sign*(w/2+.04),y+h/2,-.055),yawOf(s),w,h*.98,.16,{rand,tint:rock()});
      y += h;
    }
    // Broad step, then a few flags leading off into the grass.
    const flag = (u,d,w,dd,h,top) => { const p = outer(s,u,0,d); stone(base.stone,[p[0],top-h/2,p[2]],yawOf(s)+R(-.05,.05),w,h,dd,{rand,tint:scale(rock(),1.04),bevel:.04}); };
    for (let u=l-.05;u<r;) { const w = Math.min(R(.4,.62),r+.08-u); flag(u+w/2,.2,w*.98,.46,.24,-.005); u += w; }
    for (let u=l-.2;u<r+.1;) { const w = Math.min(R(.36,.56),r+.24-u); flag(u+w/2,.58,w*.98,R(.34,.42),.2,ground(...flatOf(outer(s,u,0,.55)))+.055); u += w; }
    for (let k=0;k<7;k++) { const d = .95+k*.21+R(-.05,.05), u = o.at+(k%2 ? 1 : -1)*R(.08,.42); flag(u,d,R(.24,.42),R(.2,.32),.12,ground(...flatOf(outer(s,u,0,d)))+.022); }
    lamp = lantern({wood,plain,glow:sidePart(s).glow},outer(s,r+.27,1.32,.02),N,rand);
    if (plan.canopy) canopy(s,o);
    // The leaf hangs on its own pivot so it can swing.
    const leaf = part('door',p=>scale([1,1,1],lerp(.6,1,smooth(p[1],0,.5))));
    const w = (o.w-.13)/5;
    for (let k=0;k<5;k++) beam(leaf.wood,[w*(k+.5),.015,0],[w*(k+.5),o.y1-.01,0],[0,0,1],w*.97,.055,{rand,tint:timber(.76),bevel:.013,edge:1.35,rough:.12});
    for (const y of [.3,1.1]) {
      beam(leaf.wood,[.04,y,-.045],[w*5-.04,y,-.045],[0,0,1],.12,.04,{rand,tint:timber(.7)});
      beam(leaf.plain,[0,y,.035],[w*4.1,y,.035],[0,0,1],.055,.014,{rand,tint:tone(0x3b3a3c),bevel:.005});
    }
    lathe(leaf.plain,[w*4.45,.66,.045],[[.012,0],[.034,.012],[.034,.03],[.012,.042]],{sides:8,tint:tone(0x5f5a52)});
    hinge = {at:outer(s,l+.065,0,-.1), yaw:yawOf(s)};
  }
  function flatOf(p) { return [p[0],p[2]]; }

  function gable(s,{wood,stone:stones}) {
    const N = out3(s), attic = s.openings.find(o=>o.kind==='attic');
    beam(wood,outer(s,-.1,eave,.05),outer(s,s.len+.1,eave,.05),N,.18,.18,{rand,tint:timber(1),wobble:.025,bevel:.03,edge:1.45,rough:.1});
    if (plan.boarded || (s.name==='wing' && thatch)) {
      for (let u=.14;u<s.len-.1;u+=.185) {
        const top = Math.min(topOf(s,u),topOf(s,u+.05))-.03, foot = eave+.06;
        const spans = attic && Math.abs(u-attic.at)<attic.w/2+.1 ? [[foot,attic.y0-.06],[attic.y1+.06,top]] : [[foot,top]];
        for (const [y0,y1] of spans) if (y1-y0>.07) beam(wood,outer(s,u,y0,.03),outer(s,u,y1,.03),N,.18,.05,{rand,tint:timber(.86),bevel:.014,edge:1.3});
      }
    } else for (let k=0;k<s.len*.7;k++) {
      const u = R(.35,s.len-.35), y = R(eave+.2,Math.max(eave+.21,topOf(s,u)-.2)), w = R(.2,.34), h = R(.12,.19);
      if (topOf(s,u-w/2)<y+h/2+.06 || topOf(s,u+w/2)<y+h/2+.06) continue;
      if (attic && Math.abs(u-attic.at)<(attic.w+w)/2+.15 && y>attic.y0-.25 && y<attic.y1+.25) continue;
      stone(stones,outer(s,u,y,-.05),yawOf(s),w,h,.13,{rand,tint:rock(),bevel:.03});
    }
    if (!attic || s.name!=='wing') return;
    const collar = attic.y1+.16, inset = (collar-eave)/pitch;
    if (s.len-inset*2>.5) beam(wood,outer(s,inset+.02,collar,.05),outer(s,s.len-inset-.02,collar,.05),N,.12,.13,{rand,tint:timber(.9)});
  }

  // ---- roofs
  /**
   * Cover one slope. `ridge` starts the top edge, U runs along it and D runs downhill for `run` metres.
   * `skip` drops pieces that another roof already covers.
   */
  function slope(ridge,U,D,length,run,skip=()=>false,{verges=[true,true],rafters=true}={}) {
    let N = unit(cross(U,D)); if (N[1]<0) N = scale(N,-1);
    const at = (u,t,n=0) => add(add(add(ridge,U,u),D,t),N,n);
    // Closed underside, so no light leaks between the pieces.
    beam(roof.wood,at(.04,run/2-.02,0),at(length-.04,run/2-.02,0),N,run-.05,.05,{rand,tint:[.34,.31,.32],steps:8,bevel:.01,ragged:0});
    if (thatch) {
      const step = .4, count = Math.ceil((run-.05)/step);
      for (let j=0;j<count;j++) {
        const t = run-j*step;
        // The laying line wanders, so the courses never rule straight lines across the roof.
        const wander = u => (vnoise(u*1.15+noise+j*7.7,j*3.1,41)-.5)*(j ? .3 : .12);
        for (let u=-R(0,.2);u<length;) {
          const w = R(.3,.52), a = Math.max(0,u), b = Math.min(length,u+w); u += w;
          if (b-a<.06) continue;
          const c = (a+b)/2, foot = Math.min(run+.03,t+wander(c)), head = Math.max(.02,foot-step*1.8);
          if (skip(at(c,Math.max(0,foot-step*.6),.08))) continue;
          const tint = straw(at(c,foot));
          // A dark body gives the course its depth. Loose handfuls on top hide its edges.
          beam(roof.thatch,at(c,head,.04),at(c,foot-.05,.11),N,(b-a)*1.12,.11,{rand,tint:scale(tint,.6),bevel:.03,tile:1.1,smooth:.6,edge:1,end:.6});
          const locks = Math.max(2,Math.round((b-a)/.1));
          for (let k=0;k<locks;k++) {
            const x = a+(b-a)*(k+.5)/locks+R(-.05,.05), lean = R(-.07,.07);
            const end = foot+(rand()<.2 ? R(.08,.17) : R(-.06,.07)), long = step*R(1.1,1.5);
            const from = at(x-lean,Math.max(.01,end-long),.1), to = at(x+lean,end,R(.15,.185));
            wisp(roof.thatch,from,to,U,N,R(.16,.29),R(.02,.034),scale(tint,R(.92,1.08)),1.1);
          }
          // Loose stalks cross the flaps and break the edge of the course.
          for (let k=0;k<2;k++) {
            const x = R(a,b), end = foot+R(-.12,.12), from = at(x,Math.max(.01,end-R(.24,.42)),.17), to = at(x+R(-.08,.08),end,R(.18,.21));
            wisp(roof.thatch,from,to,U,N,R(.022,.05),.012,scale(tint,R(1,1.28)),1.1);
          }
        }
      }
    } else {
      const step = .42, count = Math.ceil((run-.1)/step);
      for (let j=0;j<count;j++) {
        const t = run-j*step;
        for (let u=-R(0,.16);u<length;) {
          const w = R(.25,.5), a = Math.max(0,u), b = Math.min(length,u+w); u += w;
          if (b-a<.07) continue;
          const c = (a+b)/2, slip = rand()<wear*.14 ? R(.04,.12) : 0, foot = t+R(-.02,.035)+slip, tint = shingle();
          if (skip(at(c,Math.max(0,foot-step*.5),.05))) continue;
          if (rand()<wear*.035) continue; // a gap shows the boards beneath
          const skew = R(-1,1)*(.006+.03*wear*rand());
          const thick = (j ? .085 : .12)*R(.85,1.15); // the eaves carry the heaviest boards
          plank(roof.wood,at(c-skew,Math.max(.01,foot-step*1.45),.04),at(c+skew,foot,.15+R(0,.022)),N,(b-a)-R(.004,.02),thick,
            {rand,tint,lip:rubbed(tint),tile:1.1,cols:b-a>.3 ? 4 : 3,ragged:.026,bevel:.014,split:.2+.25*wear});
        }
      }
    }
    verges.forEach((on,k)=>{
      if (!on) return;
      const u = k ? length+.005 : -.005;
      // Short lengths, each lapped over the one below it.
      for (let t=-.07,lap=0;t<run;lap++) {
        const l = Math.min(R(.42,.78),run+.04-t), to = run+.04-t-l<.2 ? run+.04 : t+l, tint = timber(1.02);
        const side = (k ? 1 : -1)*(lap%2 ? .012 : 0);
        beam(roof.wood,at(u+side,t-.03,-.012),at(u+side+R(-.012,.012),to,-.012+R(-.008,.02)),N,.075,.21,
          {rand,tint,lip:rubbed(tint),bevel:.013,edge:1.5,smooth:.08,rough:.14,taper:R(.94,1.04)});
        t = to;
      }
    });
    if (rafters) for (let u=.35;u<length-.2;u+=.56) {
      if (!skip(at(u,run-.1,0))) beam(roof.wood,at(u,run-.5,-.07),at(u,run+.05,-.07),N,.085,.1,{rand,tint:timber(.8)});
    }
  }
  function ridgeCap(a,b,D1,D2,sideways) {
    const along = sub(b,a), length = Math.hypot(...along), U = unit(along);
    const p = (u,y) => add(add(a,U,u),UP,y);
    if (thatch) {
      // A thick roll along the top, tied down at intervals and frayed at its ends.
      const roll = [.78,.74,.72];
      beam(roof.thatch,p(-.06,.24),p(length+.06,.24),UP,.32,.24,{rand,tint:roll,bevel:.085,tile:1.1,smooth:.8,steps:9,wobble:.045,end:.7,edge:1.05,ragged:.2});
      const across = [-U[2],0,U[0]], ties = [];
      for (let u=R(.2,.4);u<length-.1;u+=R(.5,.72)) {
        ties.push(u);
        const skew = R(-.025,.025), cord = timber(.6);
        const loop = k => { const a = k/9*4.4-2.2; return add(add(p(u+skew*Math.sin(a),.24),across,Math.sin(a)*.182),UP,Math.cos(a)*.142); };
        for (let k=0;k<9;k++) beam(roof.wood,loop(k),loop(k+1),U,.022,.042,{rand,tint:cord,bevel:.007,smooth:.8,edge:1.1});
      }
      // Bundles of straw lie along the roll. The cords pinch them, and they swell and overlap in between.
      const lay = (from,to,turn,r0,r1,w) => {
        const spot = (u,r) => add(add(p(u,.24),across,Math.sin(turn)*.155*r),UP,Math.cos(turn)*.115*r);
        const n = unit(add(scale(across,Math.sin(turn)),UP,Math.cos(turn)));
        wisp(roof.thatch,spot(from,r0),spot(to,r1),unit(cross(n,U)),n,w,.024,scale(straw(p(from,0)),R(.86,1.1)),1.1);
      };
      const stops = [-.06,...ties,length+.06];
      for (let k=0;k<stops.length-1;k++) for (let half=0;half<2;half++) for (let turn=-1.75;turn<1.8;turn+=R(.3,.5)) {
        const from = lerp(stops[k],stops[k+1],half*.42)-.02, to = lerp(stops[k],stops[k+1],half ? 1 : .6)+R(-.06,.05);
        lay(from,to,turn+R(-.08,.08),1,half ? 1.08 : 1.22,R(.09,.16));
      }
      for (const [u,way] of [[-.06,-1],[length+.06,1]]) for (let k=0;k<20;k++)
        lay(u-way*.12,u+way*R(.07,.2),k/20*6.28+R(-.1,.1),k%2 ? 1 : .8,k%2 ? R(.55,.85) : R(.1,.45),R(.08,.14)); // drawn in, so the end is closed
      for (const D of [D1,D2]) {
        const N = unit(add(scale(UP,1),D,-D[1]*1)); // away from the slope
        for (let layer=0;layer<2;layer++) for (let u=.02;u<length;u+=R(.07,.12)) {
          const from = add(p(u,.17-layer*.015),D,.0), long = R(.34,.5)-layer*.16, tip = add(add(add(from,D,long),N,.02+.02*layer),U,R(-.05,.05));
          wisp(roof.thatch,from,tip,U,N,R(.14,.24),R(.02,.036),scale(straw(from),R(.9,1.08)),1.1);
        }
      }
    } else {
      // Heavy caps hewn from one piece, laid end to end and none of them level.
      const end = length+(sideways ? .03 : .1);
      for (let u=-.1;u<end-.01;) {
        const l = Math.min(R(.34,.62),end-u), to = end-u-l<.16 ? end : u+l, tint = scale(shingle(),1.14);
        beam(roof.wood,p(u-.025,.095+R(-.012,.012)),p(to,.095+R(-.008,.022)),UP,.36,.2,
          {rand,tint,lip:rubbed(tint),bevel:.07,edge:1.12,smooth:.12,ragged:.55,rough:.1,taper:R(.94,1.08),tile:1.1});
        u = to;
      }
    }
  }
  const lift = thatch ? .06 : .07, over = EAVES[plan.roof], angle = Math.atan(pitch), cos = Math.cos(angle), sin = Math.sin(angle);
  const midZ = 0, halfDepth = (main.z1-main.z0)/2, ridgeY = eave+halfDepth*pitch+lift;
  const mainY = z => ridgeY-Math.abs(z)*pitch;
  const wingX = wing && (wing.x0+wing.x1)/2, half = wing && (wing.x1-wing.x0)/2, wingRidge = wing && eave+half*pitch+lift;
  const wingY = x => wingRidge-Math.abs(x-wingX)*pitch;
  const mainRun = (halfDepth+over)/cos, length = main.x1-main.x0+VERGE*2;
  const inWing = p => !!wing && p[2]>0 && Math.abs(p[0]-wingX)<half+over && p[1]<wingY(p[0])+.02 && p[2]<wing.z1+VERGE;
  slope([main.x0-VERGE,ridgeY,midZ],[1,0,0],[0,-sin,cos],length,mainRun,inWing);
  slope([main.x0-VERGE,ridgeY,midZ],[1,0,0],[0,-sin,-cos],length,mainRun);
  ridgeCap([main.x0-VERGE,ridgeY,midZ],[main.x1+VERGE,ridgeY,midZ],[0,-sin,cos],[0,-sin,-cos]);
  if (wing) {
    const back = (ridgeY-wingRidge)/pitch, deep = wing.z1+VERGE-back, run = (half+over)/cos;
    const inMain = p => p[1]<mainY(p[2])+.02;
    for (const side of [-1,1]) slope([wingX,wingRidge,back],[0,0,1],[side*cos,-sin,0],deep,run,inMain,{verges:[false,true]});
    ridgeCap([wingX,wingRidge,back-.02],[wingX,wingRidge,wing.z1+VERGE],[cos,-sin,0],[-cos,-sin,0],true);
  }

  if (annex) {
    const s = annex.side, wall = (s>0 ? main.x1 : main.x0)+s*WALL/2, D = unit([s*annex.out,annex.low-annex.high,0]);
    const run = Math.hypot(annex.out,annex.high-annex.low)+.26, z0 = annex.z0-.18, deep = annex.z1-annex.z0+.36;
    slope([wall-s*.02,annex.high+.06,z0],[0,0,1],D,deep,run,undefined,{rafters:false});
    const x = wall+s*(annex.out-.08), posts = 3;
    const plate = annex.low+.02;
    beam(roof.wood,[x,plate,annex.z0-.12],[x,plate,annex.z1+.12],UP,.13,.14,{rand,tint:timber(),wobble:.025,bevel:.026,edge:1.4,rough:.1});
    for (let k=0;k<posts;k++) {
      const z = lerp(annex.z0+.02,annex.z1-.02,k/(posts-1)), foot = ground(x,z), lean = R(-.03,.03);
      beam(base.wood,[x+lean,foot-.1,z],[x,plate-.05,z],[0,0,1],.14,.14,{rand,tint:timber(),wobble:.025,bevel:.028,edge:1.4,rough:.1});
      stone(base.stone,[x+lean,foot+.02,z],R(0,3),.26,.16,.26,{rand,tint:rock(),bevel:.05});
      for (const dz of [-1,1]) if (k+dz>=0 && k+dz<posts)
        beam(roof.wood,[x,plate-.4,z+dz*.04],[x,plate-.06,z+dz*.34],[s,0,0],.065,.075,{rand,tint:timber(.95)});
      beam(roof.wood,[x,plate+.03,z],[wall,annex.high-.02,z],UP,.08,.09,{rand,tint:timber(.8)});
    }
  }
  function canopy(s,o) {
    const N = out3(s), at = (u,y,d) => outer(s,u,y,d), l = o.at-o.w/2-.22, r = o.at+o.w/2+.22, y = o.y1+.42;
    const D = unit(add(scale(N,.62),UP,-.36));
    for (const u of [l+.08,r-.08]) {
      beam(roof.wood,at(u,y-.34,.03),at(u,y-.3,.6),UP,.08,.08,{rand,tint:timber()});
      beam(roof.wood,at(u,y-.68,.03),at(u,y-.32,.46),UP,.07,.07,{rand,tint:timber()});
    }
    slope(at(l,y,.0),dir3(s),D,r-l,.78,undefined,{rafters:false});
  }

  // ---- chimney
  const course = (batch,x,z,w,d,y,h,tint=1) => {
    const t = .17, m = R(.38,.62);
    const put = (dx,dz,sw,sd) => stone(batch,[x+dx+R(-.008,.008),y+h/2,z+dz+R(-.008,.008)],R(-.03,.03),sw*1.01,h*1.005,sd*1.01,{rand,tint:scale(rock(),tint),bevel:.024,rough:.09});
    if (rand()<.5) {
      for (const k of [-1,1]) { put(-w/2+w*m/2,k*(d-t)/2,w*m,t); put(w/2-w*(1-m)/2,k*(d-t)/2,w*(1-m),t); put(k*(w-t)/2,0,t,d-t*2); }
    } else {
      for (const k of [-1,1]) { put(k*(w-t)/2,-d/2+d*m/2,t,d*m); put(k*(w-t)/2,d/2-d*(1-m)/2,t,d*(1-m)); put(0,k*(d-t)/2,w-t*2,t); }
    }
  };
  function chimneyStack() {
    const {x,z,w,d,outside,hand,top} = chimney;
    if (outside) {
      const lower = sidePart(sides.find(s=>s.name===(hand>0 ? 'right' : 'left'))).stone;
      const foot = Math.min(ground(x,z-d/2),ground(x,z+d/2),ground(x+hand*w/2,z))-.1;
      for (let y=foot;y<eave-.02;) {
        const h = Math.min(R(.22,.34),eave-y), k = 1-smooth(y,.95,1.5);
        course(lower,x+hand*.05*k,z,w+.12*k,d+.38*k,y,h);
        y += h;
      }
    }
    for (let y=eave;y<top-.02;) { const h = Math.min(R(.2,.31),top-y); course(roof.stone,x,z,w,d,y,h,lerp(1,.82,smooth(y,top-.6,top))); y += h; }
    course(roof.stone,x,z,w+.13,d+.13,top,.18,.98);
        const c = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>[x+a*w*.4,top+.11,z+b*d*.4]);
    roof.plain.quad(c,UP,[[0,0],[1,0],[1,1],[0,1]],[.012,.01,.009]);
    return [x,top+.3,z];
  }
  const flue = chimneyStack();

  // ---- inside
  const floor = (x0,x1,z0,z1) => {
    for (let z=z0;z<z1-.02;) {
      const w = Math.min(R(.2,.3),z1-z);
      for (let x=x0;x<x1-.02;) {
        const l = Math.min(R(1.1,2.3),x1-x);
        beam(base.wood,[x+.004,-.03,z+w/2],[x+l-.004,-.03,z+w/2],UP,w*.975,.06,{rand,tint:scale(timber(1.02),1.05),bevel:.009,edge:.72,steps:2});
        x += l;
      }
      z += w;
    }
  };
  floor(main.x0,main.x1,main.z0,main.z1);
  if (wing) floor(wing.x0,wing.x1,main.z1,wing.z1+WALL/2);
  const hearths = furnishings(plan,base,{rand,timber,rock});
  yardGoods(plan,base,{rand,timber,rock,ground});

  // ---- ivy
  function ivy() {
    if (plan.ivy<=0) return;
    const pick = () => { const k = Math.floor(rand()*6), x = k%3/3, y = k<3 ? .5 : 0; return [x+.01,y+.01,x+.323,y+.49]; };
    const leaf = (batch,p,n,size,k) => {
      const spin = R(-.7,.7), lean = unit([n[0]+R(-.45,.45),n[1]+R(-.35,.35),n[2]+R(-.45,.45)]);
      const side = unit(cross(Math.abs(lean[1])>.95 ? [0,0,1] : UP,lean)), up = cross(lean,side);
      const X = add(scale(side,Math.cos(spin)*size),up,Math.sin(spin)*size), Y = add(scale(up,Math.cos(spin)*size*1.25),side,-Math.sin(spin)*size*1.25);
      const v = k*R(.8,1.2), g = R(.88,1.08);
      card(batch,p,X,Y,unit([n[0],n[1]+.55,n[2]]),pick(),[v*R(.92,1.16),v*g,v*.9]);
    };
    // Each patch climbs from one foot of the wall. It starts beside a corner and avoids the openings.
    const spots = [], boulders = plan.props.filter(p=>p.kind==='boulder');
    sides.forEach((s,i)=>{
      const weight = {front:1, wing:.55, 'wing-left':.7, 'wing-right':.7, left:.6, right:.6, back:.4}[s.name];
      for (const u of [s.len*.06,s.len*.94]) if (rand()<weight*(.35+.75*plan.ivy)) spots.push([s,u]);
    });
    if (!spots.length) spots.push([sides[1],sides[1].len*.05]);
    for (const [s,from] of spots) {
      const wall = sidePart(s).ivy, stems = 3+Math.round(6*plan.ivy), tall = lerp(.9,s.gable ? 2.2 : 3.4,plan.ivy)*R(.7,1.15);
      for (let j=0;j<stems;j++) {
        let u = from+R(-.35,.35), heading = R(-.35,.35);
        const end = tall*R(.45,1);
        for (let h=0;h<end;h+=.12) {
          heading += R(-.16,.16); heading *= .95; u += heading*.12;
          const fade = 1-h/end, near = rand(), size = lerp(.12,.2,rand())*(.72+.35*fade), k = lerp(.55,1.12,near)*(.75+.25*smooth(h,0,.6)); // shade behind, light in front
          if (u<-.1 || u>s.len+.1) heading *= -1;
          const spread = (rand()-.5)*.34*(.4+fade), v = u+spread;
          const turn = eave-over*pitch-.05; // where the wall gives way to the eaves
          if (!s.gable && h>turn+.12) {
            const run = h-turn, d = over+.06-run*cos;
            const p = outer(s,v,eave-over*pitch+run*sin+lift+(thatch ? .27 : .16)+near*.07,d-WALL/2);
            if (inWing(add(p,[0,1,0],-.1))) continue;
            leaf(roof.ivy,p,unit([s.out[0]*sin,cos,s.out[1]*sin]),size*1.1,k);
          } else {
            const y = low(outer(s,v,0))+.12+h;
            if (s.gable && y>topOf(s,v)-.25) break;
            if (s.openings.some(o=>Math.abs(v-o.at)<o.w/2+.13 && y>o.y0-.14 && y<o.y1+.16)) continue;
            const p = outer(s,v,y,.06+near*.12);
            if (boulders.some(b=>Math.hypot(p[0]-b.x,p[2]-b.z)<.42*b.scale && y<low(p)+.6*b.scale)) continue;
            leaf(wall,p,out3(s),size,k);
          }
        }
      }
    }
  }
  ivy();

  // ---- meshes
  const group = new THREE.Group(), pieces = new Map(), geometries = [];
  for (const [name,{batches}] of parts) {
    const node = new THREE.Group();
    node.name = name;
    for (const [id,batch] of Object.entries(batches)) {
      if (!batch.index.length) continue;
      const mesh = batch.mesh(materials[id]);
      if (id==='glow') mesh.castShadow = mesh.receiveShadow = false;
      geometries.push(mesh.geometry);
      node.add(mesh);
    }
    group.add(node);
    pieces.set(name,node);
  }
  const leaf = pieces.get('door');
  leaf.position.set(...hinge.at);
  leaf.rotation.y = hinge.yaw;

  return {
    group, flue, hearths,
    lamp,
    /** Points just outside the lit windows, for their glow on the ground. */
    windows:sides.flatMap(s=>s.openings.filter(o=>o.kind==='window').map(o=>outer(s,o.at,1,.55))),
    triangles:geometries.reduce((n,g)=>n+g.index.count/3,0),
    /** `cut` opens the roof and the walls that face the camera at local (cx,cz). Returns true on a change. */
    view(cut,cx=0,cz=0) {
      let changed = false;
      const show = (name,on) => { const p = pieces.get(name); if (p && p.visible!==on) { p.visible = on; changed = true; } };
      const l = Math.hypot(cx,cz) || 1;
      const standing = sides.map(s=>!cut || (s.out[0]*cx+s.out[1]*cz)/l<.12);
      show('roof',!cut);
      sides.forEach((s,i)=>{
        show('side'+i,standing[i]);
        show('stub'+i,!standing[i]);
        show('corner'+i,standing[i] && standing[(i+sides.length-1)%sides.length]);
        if (s.openings.some(o=>o.kind==='door')) show('door',standing[i]);
      });
      return changed;
    },
    swing(open) { leaf.rotation.y = hinge.yaw+open*1.75; },
    dispose() { group.removeFromParent(); for (const g of geometries) g.dispose(); },
  };
}
