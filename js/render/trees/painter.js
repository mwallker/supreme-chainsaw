import { TREE_REGION } from '../enums.js';
import { mulberry32 } from '../../rng.js';
import { clamp, easel, lerp, mix, noise } from '../buildings/brush.js';
import { HIGH, LEAF_LONG, LEAF_TOP, LEAVES, LOOSE, SPRAYS, TWIGS, WIDE, layout } from './atlas.js';
import { CARD, STRIP, boughs } from './bough.js';
import { species } from '../../blueprints/tree-species.js';

// Paints the sheet of a species: sprays of leaves or boughs, bark, fruit, and the herbs, grass and stone at the foot. Runs in a worker, so nothing here may
// import `three`.
//
// Leaves have no colour here. Red is their tone, from shade (0) to light (1), and textures.js looks the colour up for the
// season, so a change of the season paints nothing. Green is a number of each leaf, by which some turn earlier than others,
// and blue is 1 on a leaf and 0 on a twig. Bark and fruit have ordinary colours.

const TAU = Math.PI*2, rgb = hex => [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)), css = c => `rgb(${c.map(v=>Math.round(clamp(v,0,255))).join()})`;
const tone = (t,id,leaf=1) => css([t*255,id*255,leaf*255]);

/**
 * One side of a leaf from its stalk to its tip as [across, along], in shares of its length. Each lobe swells to a point and cuts back to
 * a notch, so that every leaf has a clear outline of its own.
 */
function outline({lobes,end},rand) {
  const side = [], curve = (a,c,b,n)=>{ for (let i=1;i<=n;i++) { const t = i/n, q = 1-t; side.push([q*q*a[0]+2*q*t*c[0]+t*t*b[0],q*q*a[1]+2*q*t*c[1]+t*t*b[1]]); } };
  let from = [.012,0];
  for (const [cx,cy,tx,ty,nx,ny] of lobes) {
    const k = 1+(rand()-.5)*.16, d = (rand()-.5)*.04, notch = [nx*k,ny+d];
    curve(from,[cx*k,cy+d/2],[tx*k,ty+d],5); side.push(notch); from = notch;
  }
  curve(from,end,[0,1],5); side.pop();
  return side;
}

/** A painter of leaves on `ctx`, whose unit is a pixel of the full sheet. */
function leafPainter(ctx,shape,rand) {
  /**
   * One leaf from its stalk at x, y, `long` pixels towards `turn`: 0 is down, and positive is to the right. It is painted almost flat, as on
   * the sheets: its outline and the dark gap under it tell it from the next leaf, not marks inside it. `box` is [left, top, right,
   * bottom], and a leaf that would reach out of it moves in.
   */
  return (x,y,long,turn,t,{shape:own=shape,bend=(rand()-.5)*.24,shade=.5,ribs=true,id=rand(),box}={}) => {
    const left = outline(own,rand), right = outline(own,rand), c = Math.cos(turn), s = Math.sin(turn);
    const put = ([u,v],dy=0) => { const w = u+bend*v*v; return [x+(c*w+s*v)*long,y+(c*v-s*w)*long+dy]; };
    const path = (list,dy) => { ctx.beginPath(); list.forEach((p,i)=>{ const q = put(p,dy); if (i) ctx.lineTo(...q); else ctx.moveTo(...q); }); ctx.closePath(); };
    const mirrored = left.map(([u,v])=>[-u,v]), whole = [[0,0],...mirrored,[0,1],...right.toReversed()];
    if (box) {
      const all = whole.map(p=>put(p)), xs = all.map(p=>p[0]), ys = all.map(p=>p[1]);
      x += Math.max(0,box[0]-Math.min(...xs))-Math.max(0,Math.max(...xs)-box[2]); y += Math.max(0,box[1]-Math.min(...ys))-Math.max(0,Math.max(...ys)-box[3]);
    }
    // Its shade on the leaves below it.
    if (shade) { ctx.save(); ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = tone(.05,.5); for (const [far,k] of [[.13,.35],[.08,.5],[.035,.75]]) { ctx.globalAlpha = shade*k; path(whole,long*far); ctx.fill(); } ctx.restore(); }
    const wash = d=>{ const g = ctx.createLinearGradient(...put([0,.05]),...put([0,1])); g.addColorStop(0,tone(t+d-.06,id)); g.addColorStop(.5,tone(t+d,id)); g.addColorStop(1,tone(t+d+.035,id)); return g; };
    ctx.fillStyle = wash(0); path(whole); ctx.fill();
    // One half lies in the light and one in shade, whichever way the leaf hangs.
    const lit = c>=0 ? -1 : 1;
    ctx.fillStyle = wash(.045); path([[0,0],...(lit<0 ? mirrored : right),[0,1]]); ctx.fill();
    ctx.fillStyle = wash(-.035); path([[0,0],...(lit<0 ? right : mirrored),[0,1]]); ctx.fill();
    if (!ribs) return;
    // Its ribs: one down the middle and one to each lobe, only just to be seen.
    ctx.strokeStyle = tone(t+.13,id); ctx.lineCap = 'round';
    ctx.globalAlpha = .7; ctx.lineWidth = Math.max(1,long*.016); ctx.beginPath(); ctx.moveTo(...put([0,.02])); for (let i=1;i<=6;i++) ctx.lineTo(...put([0,i/6.6])); ctx.stroke();
    ctx.globalAlpha = .38; ctx.lineWidth = Math.max(.8,long*.01);
    for (const [,,tx,ty] of own.lobes) for (const side of [-1,1]) { ctx.beginPath(); ctx.moveTo(...put([0,ty*.62])); ctx.lineTo(...put([side*tx*.8,ty*.96])); ctx.stroke(); }
    ctx.globalAlpha = 1;
  };
}
const twig = (ctx,points,wide) => {
  ctx.strokeStyle = tone(.4,.5,0); ctx.lineCap = ctx.lineJoin = 'round'; ctx.lineWidth = wide;
  ctx.beginPath(); points.forEach((p,i)=>i ? ctx.lineTo(...p) : ctx.moveTo(...p)); ctx.stroke();
};

/**
 * Sprays of many small leaves, for trees that are not near. They hang on side twigs in three layers: those at the back are in shade and those in
 * front in the light. The outer half has gaps, so that single leaves make the edge of the crown. A loose spray has few leaves and shows
 * its twigs.
 */
function paintSprays(ctx,{leaf:shape}) {
  for (let k=0;k<SPRAYS+LOOSE;k++) {
    const {x,y,w,h} = layout[TREE_REGION.SPRAY+k], rand = mulberry32(900+k*41), leaf = leafPainter(ctx,shape,rand), S = (a,b)=>lerp(a,b,rand()), box = [x+2,y+2,x+w-2,y+h-2], loose = k>=SPRAYS;
    ctx.save(); ctx.beginPath(); ctx.rect(x,y,w,h); ctx.clip(); // nothing may reach into the next piece
    const lean = S(-.1,.1), stem = v=>[x+w*(.5+lean*v*v),y+h*v*.78];
    const layers = loose ? [[.5,7,.95]] : [[.25,10,.95],[.41,9,.86],[.56,7,.7]];
    for (const [t,many,far] of layers) {
      twig(ctx,[0,.25,.5,.75,1].map(v=>stem(v*far)),loose ? 5 : 4);
      for (let i=0;i<many;i++) {
        const q = (i+.4+S(-.2,.2))/many*far, side = i%2 ? 1 : -1, from = stem(q), a = side*lerp(1.15,.35,q)+S(-.18,.18), long = w*lerp(.36,.17,q)*S(.8,1.1), end = v=>[from[0]+Math.sin(a)*long*v,from[1]+(Math.cos(a)*v+.12*v*v)*long];
        twig(ctx,[end(0),end(.5),end(1)],3);
        for (const [v,turn] of loose ? [[.5,-.8],[.72,.75],[1,0]] : [[.35,-.9],[.6,.85],[.82,-.6],[1,.1]]) if (rand()<.93) leaf(...end(v),shape.long*S(.82,1.12)*w*(loose ? 1.05 : 1),a+turn+S(-.25,.25),t+S(-.06,.06),{box,ribs:false,shade:.42});
      }
      leaf(...stem(far),shape.long*w,lean+S(-.2,.2),t+.04,{box,ribs:false});
    }
    ctx.restore();
  }
}
/** Single leaves, for trees near by. */
function paintLeaves(ctx,{leaf:shape}) {
  for (let k=0;k<LEAVES;k++) {
    const {x,y,w,h} = layout[TREE_REGION.LEAF+k], rand = mulberry32(1300+k*29);
    ctx.save(); ctx.beginPath(); ctx.rect(x,y,w,h); ctx.clip();
    ctx.strokeStyle = tone(.4,.5,1); ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x+w/2,y); ctx.lineTo(x+w/2,y+h*(LEAF_TOP+.05)); ctx.stroke();
    leafPainter(ctx,shape,rand)(x+w/2,y+h*LEAF_TOP,h*LEAF_LONG,0,.55,{bend:(rand()-.5)*.1,shade:0,id:.5});
    ctx.restore();
  }
}
/**
 * A twig with needles on both sides, from a point towards `turn` (0 is down). The needles point forward, get shorter at the tip and lie in two layers:
 * dark ones below and light ones on top. `needle` is their length in pixels and `t` their tone.
 */
function needled(ctx,x,y,turn,long,needle,t,{S,step,thick,id=.5,wood=true}) {
  const s = Math.sin(turn), c = Math.cos(turn), put = (u,v)=>[x+c*u+s*v,y+c*v-s*u];
  if (wood) twig(ctx,[put(0,0),put(0,long*.94)],Math.max(1.5,needle*.07));
  for (const [low,k] of [[-.27,1],[.1,.9]]) for (let v=S(0,step);v<long;v+=step) for (const side of [-1,1]) {
    const end = clamp((long-v)/needle,.35,1), a = side*lerp(.35,.92,end)+S(-.16,.16), l = needle*k*S(.78,1.12)*lerp(.75,1,end)*clamp(.45+v/needle), w = thick*S(.8,1.2);
    const u1 = Math.sin(a)*l, v1 = v+Math.cos(a)*l, nu = Math.cos(a)*w/2, nv = -Math.sin(a)*w/2, foot = put(0,v), tip = put(u1,v1);
    const g = ctx.createLinearGradient(...foot,...tip); g.addColorStop(0,tone(t+low-.12,id)); g.addColorStop(1,tone(t+low+.14+S(-.05,.05),id));
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(...put(-nu,v-nv)); ctx.lineTo(...put(u1*.6-nu,v+(v1-v)*.6-nv)); ctx.lineTo(...tip); ctx.lineTo(...put(u1*.6+nu,v+(v1-v)*.6+nv)); ctx.lineTo(...put(nu,v+nv)); ctx.fill();
  }
}
/**
 * A twig for a pine near by, that hangs from 0, 0 and is `half` as wide to each side. It carries side shoots of uneven length and angle, and the needles on
 * them are short and thin. Long needles in even rows on the twig itself look like narrow leaves.
 */
function paintTwig(ctx,long,half,S,id) {
  const NEEDLE = 26, bend = S(-1,1), stem = v=>[Math.sin(v/long*5+bend*3)*half*.07,v];
  /** A shoot from `x`, `y` towards `turn`. Its needles share a few tones, so that each tone is one path. */
  const shoot = (x,y,turn,far,t)=>{
    const s = Math.sin(turn), c = Math.cos(turn), curl = S(-.12,.12), put = (u,v)=>{ const q = u+curl*v*v/far; return [x+c*q+s*v,y+c*v-s*q]; };
    for (const [low,k] of [[-.34,1],[.12,.88]]) {
      const tones = [-.12,0,.14].map(d=>({d,path:[]}));
      for (let v=S(0,4);v<far;v+=S(5,9.5)) for (const side of [-1,1]) {
        const end = clamp((far-v)/NEEDLE), a = side*lerp(.1,.68,end)+S(-.2,.2), l = NEEDLE*k*S(.7,1.12)*lerp(.5,1,clamp((far-v)/(NEEDLE*1.6))), w = S(1.4,2.1), nu = Math.cos(a)*w, nv = -Math.sin(a)*w;
        tones[Math.floor(S(0,2.999))].path.push([put(-nu,v-nv),put(Math.sin(a)*l,v+Math.cos(a)*l),put(nu,v+nv)]);
      }
      for (const {d,path} of tones) { ctx.fillStyle = tone(t+low+d,id); ctx.beginPath(); for (const [p,q,r] of path) { ctx.moveTo(...p); ctx.lineTo(...q); ctx.lineTo(...r); ctx.closePath(); } ctx.fill(); }
      if (low<0) twig(ctx,[put(0,0),put(0,far*.5),put(0,far*.92)],2);
    }
  };
  twig(ctx,[0,.2,.4,.6,.8,.96].map(q=>stem(q*long)),4);
  // Those behind are dark and stay short, so that the ones in front stand apart at the rim.
  for (const [t,step,reach] of [[.3,30,.74],[.56,58,1.12]]) for (const side of [-1,1]) for (let v=S(-20,10);v<long-30;v+=step*S(.6,1.4)) {
    const a = S(.38,.74), far = Math.min((half-NEEDLE*.5)/Math.sin(a)*reach*S(.62,1),(long-v)*.85);
    shoot(...stem(v),side*a,far,t+S(-.08,.08));
  }
  for (let v=0;v<long;v+=70) shoot(...stem(v),S(-.08,.08),Math.min(92,long-v),.58);
}
/** Single twigs for pines near by, and then whole boughs of them for the others: the twigs of bough.js, each a small copy of one of those strips. */
function paintBoughs(ctx) {
  for (let k=0;k<TWIGS;k++) {
    const {x,y,w,h} = layout[TREE_REGION.NEEDLES+k], rand = mulberry32(2300+k*31);
    ctx.save(); ctx.beginPath(); ctx.rect(x,y,w,h); ctx.clip();
    ctx.transform(0,1,1,0,x,y+h/2); // from here on it hangs like the others
    paintTwig(ctx,w-14,h/2-3,(a,b)=>lerp(a,b,rand()),rand());
    ctx.restore();
  }
  // Shrunk in steps of a half, because one large step would skip most needles.
  const scale = ctx.canvas.width/WIDE;
  let strips = ctx.canvas, area = [0,512*scale,1024*scale,512*scale];
  for (let i=0;i<2;i++) { const half = easel(area[2]/2,area[3]/2); half.drawImage(strips,...area,0,0,area[2]/2,area[3]/2); strips = half.canvas; area = [0,0,area[2]/2,area[3]/2]; }
  const px = area[2]/1024;
  boughs.forEach(({wide,twigs},k)=>{
    const {x,y,w,h} = layout[TREE_REGION.BOUGH+k], unit = h/CARD.long, rand = mulberry32(1700+k*53), metres = STRIP.wide/wide;
    ctx.save(); ctx.beginPath(); ctx.rect(x,y,w,h); ctx.clip(); ctx.translate(x+w/2,y);
    /** A strip from `d` on the rib, dark at its root like those near by, where the light falls on the tips. */
    const strip = (d,turn,long,dark)=>{
      const part = Math.min(1,long*metres/STRIP.long), piece = layout[TREE_REGION.NEEDLES+Math.floor(rand()*TWIGS)], broad = wide*unit*.6, far = long*unit, one = easel(Math.ceil(far),Math.ceil(broad));
      one.drawImage(strips,(piece.x+piece.w*(1-part))*px,(piece.y-512)*px,piece.w*part*px,piece.h*px,0,0,far,broad);
      one.globalCompositeOperation = 'source-atop';
      const g = one.createLinearGradient(0,0,far,0); g.addColorStop(0,`rgba(0,128,255,${dark})`); g.addColorStop(.7,'rgba(0,128,255,0)'); g.addColorStop(.7,'rgba(255,128,255,0)'); g.addColorStop(1,'rgba(255,128,255,.16)'); one.fillStyle = g; one.fillRect(0,0,far,broad);
      ctx.save(); ctx.translate(0,d*unit); ctx.rotate(Math.PI/2-turn); ctx.drawImage(one.canvas,0,-broad/2); ctx.restore();
    };
    for (const {d,hand,slope,long} of twigs) strip(d,hand*Math.atan(slope),long,.5);
    for (const d of [.06,.37,.69]) strip(d,0,.35,.1);
    ctx.restore();
  });
}
/** Many leaves without a gap, for what lies behind the sprays. It repeats sideways, and its lower edge is ragged. */
function paintMass(ctx,{leaf:shape,evergreen}) {
  const {x,y,w,h} = layout.mass, rand = mulberry32(77), S = (a,b)=>lerp(a,b,rand());
  ctx.save(); ctx.beginPath(); ctx.rect(x,y,w,h); ctx.clip();
  ctx.fillStyle = tone(.3,.5); ctx.fillRect(x,y,w,h*.7);
  if (evergreen) for (let i=0;i<260;i++) {
    // The same draws for each copy, so both ends of the piece fit.
    const px = S(0,w), py = lerp(.72,-.1,i/259)*h, seed = Math.floor(rand()*1e9), turn = S(-.5,.5), t = .4+S(-.1,.16);
    for (const o of [-w,0,w]) { const own = mulberry32(seed); needled(ctx,x+px+o,y+py,turn,58,26,t,{S:(a,b)=>lerp(a,b,own()),step:6,thick:3.6,wood:false}); }
  }
  else for (let row=0;row<12;row++) for (let i=0;i<20;i++) {
    const px = (i+S(-.3,.3)+row%2/2)/20*w, py = lerp(.76,-.1,row/11)*h, long = shape.long*300*S(.85,1.1), turn = S(-.9,.9), t = .46+S(-.14,.12);
    const seed = Math.floor(rand()*1e9);
    for (const o of [-w,0,w]) leafPainter(ctx,shape,mulberry32(seed))(x+px+o,y+py,long,turn,t,{ribs:false});
  }
  ctx.restore();
}
/** A low plant at the foot of a tree: stems that lean out from one root, with leaves in pairs. Those behind are dark. */
function paintHerbs(ctx) {
  const shape = {lobes:[[.3,.02,.27,.4,.27,.4]], end:[.2,.78]};
  for (let k=0;k<2;k++) {
    const {x,y,w,h} = layout[TREE_REGION.HERB+k], rand = mulberry32(3100+k*7), leaf = leafPainter(ctx,shape,rand), S = (a,b)=>lerp(a,b,rand()), box = [x+2,y+2,x+w-2,y+h];
    ctx.save(); ctx.beginPath(); ctx.rect(x,y,w,h); ctx.clip();
    for (const [lean,long,t] of [[-.35,.7,.3],[.42,.72,.34],[-1.05,.6,.4],[1.1,.58,.42],[.05,.64,.52],[-.68,.46,.56],[.74,.46,.6],[0,.3,.66]]) {
      const a = lean+S(-.1,.1), far = long*S(.9,1.08)*h, at = q=>[x+w/2+Math.sin(a*(.55+.45*q))*far*q,y+h-Math.cos(a*(.55+.45*q))*far*q];
      twig(ctx,[at(0),at(.5),at(1)],3);
      for (const q of [.36,.68]) for (const side of [-1,1]) leaf(...at(q),h*S(.2,.27),Math.PI-a-side*S(.75,1.1),t+S(-.05,.05)+(q-.5)*.12,{box});
      leaf(...at(.92),h*S(.25,.31),Math.PI-a,t+.08,{box});
    }
    ctx.restore();
  }
}
/** Tufts of the grass of the meadow, dark and dense at their foot. */
function paintTufts(ctx) {
  for (let k=0;k<2;k++) {
    const {x,y,w,h} = layout[TREE_REGION.TUFT+k], rand = mulberry32(5200+k*19), S = (a,b)=>lerp(a,b,rand());
    for (let i=0,n=26;i<n;i++) {
      const front = i/(n-1), a = S(-1,1), long = h*S(.5,.96)*(1-.35*a*a)*lerp(1,.62,front), fx = x+w*(.5+a*.24+S(-.03,.03)), fy = y+h, half = w*S(.028,.05), id = rand();
      const tx = Math.min(x+w-2,Math.max(x+2,fx+a*w*S(.14,.36)+w*S(-.05,.08))), ty = fy-long, mx = fx+(tx-fx)*.28, my = fy-long*.6, light = lerp(.3,.55,front)+S(-.08,.12);
      const blade = (l,r,d)=>{
        const g = ctx.createLinearGradient(0,fy,0,ty); g.addColorStop(0,tone(.08,id)); g.addColorStop(.45,tone(light+d,id)); g.addColorStop(1,tone(light+d+.28,id));
        ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(fx+l*half,fy); ctx.quadraticCurveTo(mx+l*half,my,tx,ty); ctx.quadraticCurveTo(mx+r*half,my,fx+r*half,fy); ctx.fill();
      };
      blade(-1,1,0); blade(-1,-.1,.1);
    }
  }
}
/** The side of a stone from its lit crown (above) to its foot. It is laid there and back, so its ends need not fit. */
function paintStone(ctx) {
  const {x,y,w,h} = layout.stone, rand = mulberry32(6100), S = (a,b)=>lerp(a,b,rand()), [foot,side,crown,chip] = ['#54402f','#8d7158','#bf9d7c','#dcbd97'].map(rgb);
  const at = v => v<.45 ? mix(crown,side,v/.45) : mix(side,foot,(v-.45)/.55);
  ctx.save(); ctx.beginPath(); ctx.rect(x,y,w,h); ctx.clip();
  for (let i=0;i<64;i++) { ctx.fillStyle = css(at(i/63)); ctx.fillRect(x,y+i/64*h,w,h/64+1); }
  // Broad planes that lean one way, and a few pale chips along the crown.
  for (let i=0;i<34;i++) {
    const v = S(0,1), cx = x+S(0,1)*w, cy = y+v*h, a = S(.1,.26)*w, b = S(.05,.13)*h, c = mix(at(v),rand()<.5 ? crown : foot,S(.08,.3));
    ctx.globalAlpha = .7; drawn(ctx,[[cx-a,cy-b*S(.1,.6)],[cx-a*.2,cy-b],[cx+a*S(.7,1),cy-b*.5],[cx+a*.8,cy+b*.6],[cx+a*S(-.2,.3),cy+b],[cx-a*.8,cy+b*.5]],c);
  }
  for (let i=0;i<5;i++) { const cx = x+S(0,1)*w, cy = y+S(.1,.4)*h, a = S(.08,.2)*w; ctx.globalAlpha = .45; drawn(ctx,[[cx-a,cy],[cx-a*.1,cy-a*.22],[cx+a,cy-a*.3],[cx+a*.1,cy+a*.04]],chip); }
  ctx.restore(); ctx.globalAlpha = 1;
}

// ---- fruit
const drawn = (ctx,points,fill) => { ctx.fillStyle = css(fill); ctx.beginPath(); points.forEach((p,i)=>i ? ctx.lineTo(...p) : ctx.moveTo(...p)); ctx.fill(); };
const fruits = {
  catkin(ctx,x,y,w,h,S) {
    const base = [186,160,44], dark = [122,98,34], pale = [226,206,96];
    for (const [u,top,long] of [[.24,.2,.62],[.52,.12,.84],[.79,.24,.56]]) {
      const cx = x+u*w, r = w*.095;
      ctx.strokeStyle = css([104,96,44]); ctx.lineWidth = 3.4; ctx.beginPath(); ctx.moveTo(x+w*.5,y); ctx.quadraticCurveTo(cx,y+h*top*.4,cx,y+h*(top+.02)); ctx.stroke();
      const n = Math.round(long*h/(r*.82));
      for (let i=0;i<n;i++) for (const side of [-1,1]) {
        const v = i/(n-1), fat = r*(.62+.6*Math.sin(Math.PI*clamp(v*.86+.12))), px = cx+Math.sin(v*2.4)*3+side*fat*.46, py = y+h*(top+long*v*.96)+(side>0 ? r*.4 : 0);
        ctx.fillStyle = css(mix(dark,base,.25)); ctx.beginPath(); ctx.ellipse(px,py+2,fat*.72,fat*.62,0,0,TAU); ctx.fill();
        ctx.fillStyle = css(mix(base,side<0 ? pale : dark,S(.08,.4))); ctx.beginPath(); ctx.ellipse(px,py,fat*.66,fat*.54,side*.5,0,TAU); ctx.fill();
      }
    }
  },
  cone(ctx,x,y,w,h,S) { for (const [u,v,k] of [[.27,.36,1],[.72,.3,.95],[.5,.62,1.1]]) scaled(ctx,x+u*w,y+v*h,w*.2*k,w*.29*k,[x+w*.5,y],[[74,48,32],[118,76,48],[164,112,70]],S,5); },
  pinecone(ctx,x,y,w,h,S) { for (const [u,v,k] of [[.3,.42,1],[.7,.54,1.06]]) scaled(ctx,x+u*w,y+v*h,w*.25*k,w*.47*k,[x+w*.5,y],[[92,54,30],[152,94,50],[206,146,82]],S,7); },
  samara(ctx,x,y,w,h,S) {
    const base = [196,160,92], dark = [140,102,54], pale = [228,200,134];
    ctx.strokeStyle = css(dark); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x+w*.5,y); ctx.lineTo(x+w*.5,y+h*.24); ctx.stroke();
    for (const [a,l,t] of [[-.95,.46,.2],[.95,.46,.1],[-.55,.58,.45],[.6,.58,.3],[-.2,.66,.75],[.24,.64,.6]]) {
      const long = l*h, c = Math.cos(a), s = Math.sin(a), wide = long*.17, p = (u,v)=>[x+w*.5+(c*u*wide+s*v*long*.62),y+h*.22+(c*v*long-s*u*wide)];
      const ring = [[0,0],[-.55,.2],[-1,.55],[-.7,.86],[0,1],[.7,.86],[1,.55],[.55,.2]];
      drawn(ctx,ring.map(([u,v])=>p(u*1.14,v*1.03)),mix(dark,base,.2)); drawn(ctx,ring.map(q=>p(...q)),mix(base,pale,t+S(-.1,.1)));
      drawn(ctx,[[0,0],[.55,.2],[1,.55],[.7,.86],[0,1]].map(q=>p(...q)),mix(base,dark,.22));
      ctx.fillStyle = css(mix(dark,base,.3)); ctx.beginPath(); ctx.ellipse(...p(0,.62),wide*.3,long*.09,-a,0,TAU); ctx.fill();
    }
  },
};
/** A cone: rows of scales over a dark core, from its tip upwards. */
function scaled(ctx,cx,cy,rx,ry,from,[dark,base,pale],S,rows) {
  ctx.strokeStyle = css(mix(dark,base,.3)); ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(...from); ctx.quadraticCurveTo(cx,(from[1]+cy-ry)/2,cx,cy-ry*.8); ctx.stroke();
  ctx.fillStyle = css(dark); ctx.beginPath(); ctx.ellipse(cx,cy,rx,ry,0,0,TAU); ctx.fill();
  for (let r=0;r<rows;r++) {
    const v = 1-2*(r+.5)/rows, wide = rx*Math.sqrt(Math.max(0,1-v*v*.86)), n = 3+(r%2);
    for (let i=0;i<n;i++) {
      const u = (i+.5)/n*2-1, px = cx+u*wide*.92, py = cy+v*ry*.86, sw = wide*1.15/n, sh = ry/rows*1.25, light = clamp(.5-u*.4-v*.12+S(-.12,.12));
      drawn(ctx,[[px-sw,py-sh*.5],[px+sw,py-sh*.5],[px+sw*.8,py+sh*.45],[px,py+sh*.95],[px-sw*.8,py+sh*.45]],light<.5 ? mix(dark,base,light*1.6+.2) : mix(base,pale,light*1.5-.7));
    }
  }
}

// ---- bark
/** What all barks share: strokes that go on at the left where they leave on the right, and at the top where they leave below if it is `endless`. */
function barkPainter(ctx,rand,{x,y,w,h} = layout.bark,endless = false) {
  const rows = endless ? [-h,0,h] : [0], S = (a,b)=>lerp(a,b,rand()), pick = list=>list[Math.floor(rand()*list.length)];
  const shape = (points,fill,alpha=1) => {
    ctx.fillStyle = css(fill); ctx.globalAlpha = alpha;
    ctx.beginPath();
    for (const r of rows) for (const o of [-w,0,w]) points.forEach(([u,v],i)=>i ? ctx.lineTo(x+u+o,v+r) : ctx.moveTo(x+u+o,v+r));
    ctx.fill(); ctx.globalAlpha = 1;
  };
  /** The same with round corners, through the middles of its sides. */
  const round = (points,fill,alpha=1) => {
    const n = points.length, mid = i=>{ const a = points[i%n], b = points[(i+1)%n]; return [(a[0]+b[0])/2,(a[1]+b[1])/2]; };
    ctx.fillStyle = css(fill); ctx.globalAlpha = alpha; ctx.beginPath();
    for (const r of rows) for (const o of [-w,0,w]) { const [u,v] = mid(n-1); ctx.moveTo(x+u+o,v+r); for (let i=0;i<n;i++) { const [c,d] = points[i], [u,v] = mid(i); ctx.quadraticCurveTo(x+c+o,d+r,x+u+o,v+r); } ctx.closePath(); }
    ctx.fill(); ctx.globalAlpha = 1;
  };
  return {S, pick, w, h, shape, round,
    fill(c) { ctx.fillStyle = css(c); ctx.fillRect(x-8,y,w+16,h); }};
}
const barks = {
  birch(b) {
    const [dark,brown,mid,cream,white] = ['#4b3f3a','#85705f','#bfa98d','#ddcbaf','#f3e8d2'].map(rgb), {S} = b;
    b.fill(cream);
    sheets(b,{rows:11,tones:[white,cream,white,mix(cream,mid,.35),mix(cream,mid,.6),mix(white,cream,.5)],line:mix(mid,brown,.2),lines:.28});
    // Dark patches where the bark is torn, with the brown under-bark beside them, and a few short nicks.
    scatter(b,14,(x,y)=>{ const l = S(90,260), h = S(24,66), o = S(-.3,.3)*l; torn(b,x+o,y+h*S(-.2,.4),l*S(.6,.95),h*.8,mix(brown,mid,S(0,.35))); torn(b,x,y,l,h,mix(dark,brown,S(0,.22))); });
    scatter(b,24,(x,y)=>torn(b,x,y,S(20,64),S(5,11),mix(dark,brown,S(.1,.6)),1));
    grain(b,{n:300,long:[18,90],wide:[1,2.2],across:true,colors:[mid,white,brown],alpha:.3});
  },
  alder(b) {
    const [dark,brown,mid,tan,pale] = ['#43352d','#6d5648','#8f7966','#a8917c','#c6b199'].map(rgb), rust = rgb('#ad6d43'), {S} = b;
    b.fill(tan);
    sheets(b,{rows:12,tones:[tan,mix(tan,mid,.7),mix(tan,pale,.6),mix(tan,mid,.4),mix(mid,brown,.2),pale],line:mix(mid,brown,.5),lines:.35});
    // An eye where a branch was: a dark lid, a rusty core and a pale lip.
    scatter(b,8,(x,y)=>{
      const l = S(130,230), h = S(32,52);
      torn(b,x,y+h*.75,l*.8,h*.55,mix(pale,tan,.2),2); torn(b,x,y,l,h,mix(dark,brown,.4));
      b.shape([[x-l*.2,y+h*.1],[x-l*.1,y-h*.16],[x+l*.08,y-h*.2],[x+l*.21,y+h*.06],[x+l*.1,y+h*.42],[x-l*.1,y+h*.4]],mix(rust,brown,S(0,.4))); b.shape([[x-l*.03,y-h*.17],[x+l*.08,y-h*.2],[x+l*.21,y+h*.06],[x+l*.05,y+h*.1]],mix(rust,pale,.3));
    });
    scatter(b,13,(x,y)=>torn(b,x,y,S(90,220),S(14,30),mix(dark,brown,S(.3,.9)),3));
    scatter(b,22,(x,y)=>torn(b,x,y,S(20,60),S(5,9),mix(dark,brown,S(.3,.8)),1));
    grain(b,{n:320,long:[18,90],wide:[1,2.2],across:true,colors:[brown,pale],alpha:.26});
  },
  elm(b) {
    const [dark,brown,rust,grey,tan,pale] = ['#47362e','#6f523e','#96653f','#8a7564','#ab9379','#cbb292'].map(rgb);
    b.fill(mix(brown,dark,.35));
    plates(b,{tones:[brown,mix(brown,rust,.6),grey,mix(grey,tan,.5),tan,pale],accent:rust,dark,wide:[46,104],long:[190,430]});
    furrows(b,{n:34,long:[110,330],wide:[5,11],dark:mix(dark,[24,16,12],.25),pale});
    grain(b,{n:700,long:[24,140],wide:[1,2.4],colors:[dark,pale,brown],alpha:.2});
  },
  pine(b) {
    const [dark,deep,brown,rust,pale] = ['#46291e','#6a412c','#865435','#a16a40','#c39257'].map(rgb);
    b.fill(mix(deep,dark,.3));
    plates(b,{tones:[deep,brown,mix(brown,rust,.4),mix(brown,rust,.75),rust,mix(rust,pale,.75)],accent:mix(brown,[146,82,52],.5),dark,wide:[40,86],long:[130,300]});
    furrows(b,{n:40,long:[80,230],wide:[5,10],dark:mix(dark,[24,12,8],.25),pale});
    grain(b,{n:620,long:[20,110],wide:[1,2.4],colors:[dark,pale,deep],alpha:.2});
  },
};
/** `n` places spread evenly over the bark. */
function scatter({S,w,h},n,put) { const turn = S(0,1); for (let i=0;i<n;i++) put(((turn+i*.618)%1)*w+S(-20,20),(i+S(.15,.85))/n*h); }
/** Fine strokes of a dry brush along the grain, or `across` it. */
function grain({S,shape,pick,w,h},{n,long,wide,across,colors,alpha}) {
  for (let i=0;i<n;i++) {
    const x = S(0,w), y = S(-.05,1)*h, l = S(...long), t = S(...wide), k = S(-.06,.06)*l, c = pick(colors);
    shape(across ? [[x,y],[x+l*.4,y-t/2+k*.4],[x+l,y+k],[x+l*.5,y+t/2+k*.5]] : [[x,y],[x+t/2+k*.4,y+l*.4],[x+k,y+l],[x-t/2+k*.5,y+l*.5]],c,alpha*S(.4,1));
  }
}
/**
 * Bark in long plates that run up the trunk and taper at both ends. The large ones lie below and the small ones on top. Plates near each
 * other have much the same tone, so that they make broad light and dark streaks, as on the sheets. They are soft at their edges, because
 * hard ones look like planes on a round trunk. What is sharp are the `furrows` on top of them.
 */
function plates({S,round,w,h},{tones,accent,dark,wide,long}) {
  const seed = S(0,50), field = (x,y)=>noise(((x%w)+w)%w/w*5,y/h*1.7,seed,5), warm = (x,y)=>noise(((x%w)+w)%w/w*3,y/h*3,seed+20,3);
  for (const [n,k,up] of [[44,1.2,-.1],[52,.9,.02],[30,.62,.08]]) for (let i=0;i<n;i++) {
    const x = ((i*.618+S(-.04,.04))%1)*w, y = (i+S(0,1))/n*h*1.1-h*.05, a = S(...wide)*k/2, l = S(...long)*k, lean = S(-.05,.05)*l;
    const p = (u,v)=>[x+u*a+lean*(v-.5),y+(v-.5)*l], tip = S(-.5,.5), foot = S(-.5,.5), s1 = S(.12,.3), s2 = S(.6,.84), s3 = S(.1,.32), s4 = S(.58,.88), r1 = S(.75,1.05), r2 = S(.7,1.05), l1 = S(.75,1.05), l2 = S(.7,1.05), waist = S(.8,1.1);
    /** The outline of the plate, `m` times as wide and a little longer or shorter with it. */
    const ring = m=>{ const q = (u,v)=>p(u*m,.5+(v-.5)*(.6+.4*m)); return [q(tip,-.06),q(tip,0),q(r1,s1),q(waist,(s1+s2)/2),q(r2,s2),q(foot,1),q(foot,1.06),q(-l2,s4),q(-waist,(s3+s4)/2),q(-l1,s3)]; };
    let c = clamp((field(x,y)-.5)*2+.5+up+S(-.1,.1))*(tones.length-1); c = mix(tones[Math.floor(c)],tones[Math.min(tones.length-1,Math.floor(c)+1)],c%1);
    if (warm(x,y)>.6 && S(0,1)<.7) c = mix(c,accent,S(.35,.65));
    round(ring(1.12).map(([u,v])=>[u+a*.1,v+6]),dark,.2); // a soft shade on the plates below
    for (const [m,o] of [[1.14,.2],[1,.36],[.84,.42]]) round(ring(m),c,o);
    round(ring(.5).map(([u,v])=>[u-a*.22,v]),mix(c,[255,230,192],.16),.5); // it bulges a little towards the light
  }
}
/** Dark cracks that run up the trunk, `n` of them: they wind a little, are pointed at both ends, and some part in two. One edge catches the light. */
function furrows(b,{n,long,wide,dark,pale}) {
  const {S,shape} = b;
  const crack = (x,y,l,t,lean)=>{
    const m = 6, bend = S(-.5,.5), turn = S(0,TAU), line = Array.from({length:m+1},(_,i)=>{ const k = i/m; return [x+lean*l*k+(Math.sin(turn+k*5)*.7+bend*2.4*k*(1-k))*Math.min(t*1.6,l*.03),y+l*k,t*Math.sin(Math.PI*clamp(k*.92+.04))**.8*S(.7,1.15)]; });
    const strip = (from,to)=>[...line.map(([u,v,r])=>[u+r*from,v]),...line.toReversed().map(([u,v,r])=>[u+r*to,v])];
    shape(strip(.35,.95),pale,.4); shape(strip(-.5,.5),dark,.8);
    return line;
  };
  scatter(b,n,(x,y)=>{
    const l = S(...long), t = S(...wide), lean = S(-.09,.09), line = crack(x,y-l/2,l,t,lean);
    if (l>long[1]*.5 && S(0,1)<.6) { const [u,v] = line[Math.floor(S(2,5))]; crack(u,v,l*S(.3,.5),t*.7,lean+(S(0,1)<.5 ? -1 : 1)*S(.08,.16)); }
  });
}
/** Bark in thin sheets that lie round the trunk: broad bands of uneven patches with ragged ends, each much like the next one. */
function sheets({S,shape,round,pick,w,h},{rows,tones,line,lines}) {
  for (let r=-1;r<=rows;r++) {
    const y = r/rows*h, high = h/rows; let x = S(0,w);
    for (const end=x+w;x<end;) {
      const long = S(110,330), y0 = y+S(-.25,.25)*high, y1 = y0+high*S(.9,1.6), n = 5, up = [], low = [], c = pick(tones);
      for (let k=0;k<=n;k++) { const u = x+long*k/n; up.push([u+S(-6,6),y0+S(-5,5)]); low.push([u+S(-6,6),y1+S(-9,9)]); }
      const jag = (u,side)=>[.25,.5,.75].map(t=>[u+side*S(-26,22),lerp(y0,y1,t+S(-.08,.08))]);
      // Softer at its edge, so that it is a stain in the bark and not a plane.
      const patch = [...up,...jag(x+long,1),...low.toReversed(),...jag(x,-1).toReversed()], cx = x+long/2, cy = (y0+y1)/2;
      for (const [k,a] of [[1.08,.22],[1,.34],[.9,.4]]) round(patch.map(([u,v])=>[cx+(u-cx)*k,cy+(v-cy)*k]),c,a);
      if (S(0,1)<lines) { const a = Math.floor(S(0,3)), b = a+2; shape([low[a],[lerp(low[a][0],low[b][0],.5),low[a+1][1]+S(2,4.5)],low[b],[lerp(low[a][0],low[b][0],.5),low[a+1][1]-.5]],line,.7); }
      x += long*S(.6,.95);
    }
  }
}
/** A torn patch across the trunk: `n` strips that lie unevenly over each other, with pointed ends. */
function torn({S,shape},x,y,long,high,color,n=3) {
  for (let i=0;i<n;i++) {
    const v = n>1 ? i/(n-1)-.5 : 0, a = long/2*(n>1 ? S(.5,.95)*(1-Math.abs(v)*.5) : 1), b = high/2*(n>1 ? S(.42,.6) : 1), cx = x+(n>1 ? S(-.2,.2)*long : 0), cy = y+v*high*.62, k = S(-.3,.3)*b;
    shape([[cx-a,cy+S(-.5,.5)*b],[cx-a*S(.55,.8),cy-b*S(.6,1)-k],[cx+a*S(.3,.7),cy-b*S(.7,1.05)+k],[cx+a,cy+S(-.6,.3)*b],[cx+a*S(.55,.85),cy+b*S(.5,1)+k],[cx-a*S(.2,.6),cy+b*S(.75,1.05)-k]],color);
  }
}

/** Only the bark of a species, `w` by `h` pixels, so that it repeats both ways. For wood that is not a tree. */
export function paintBark(ctx,id,w,h) { barks[id](barkPainter(ctx,mulberry32(2024),{x:0,y:0,w,h},true)); }

/** The whole sheet of a species as {data, width}, `wide` pixels wide. */
export function paintSpecies(id,wide=WIDE) {
  const own = species[id], k = wide/WIDE, high = HIGH*k, ctx = easel(wide,high);
  ctx.scale(k,k);
  if (own.evergreen) paintBoughs(ctx); else { paintSprays(ctx,own); paintLeaves(ctx,own); }
  paintMass(ctx,own);
  paintHerbs(ctx); paintTufts(ctx); paintStone(ctx);
  for (let i=0;i<4;i++) { const {x,y,w,h} = layout[TREE_REGION.FRUIT+i], rand = mulberry32(4400+i*13); fruits[own.fruit[i>>1]](ctx,x,y,w,h,(a,b)=>lerp(a,b,rand())); }
  ctx.save(); ctx.beginPath(); ctx.rect(1024,0,512,HIGH); ctx.clip();
  barks[id](barkPainter(ctx,mulberry32(2024)));
  ctx.restore();
  // Carry a middle tone under the clear parts, so that edges do not darken at a distance.
  const d = ctx.getImageData(0,0,wide,high).data;
  for (let y=0,i=0;y<high;y++) for (let x=0;x<wide;x++,i+=4) if (d[i+3]<250) {
    const a = d[i+3]/255, under = x>=1536*k && y>=512*k && !(x>=1728*k && y>=768*k) ? [140,104,60] : [112,128,255];
    for (let m=0;m<3;m++) d[i+m] = lerp(under[m],d[i+m],a);
  }
  return {data:new Uint8Array(d.buffer.slice(0)), width:wide};
}
