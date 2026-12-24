import * as THREE from 'three';
import { mulberry32 } from '../../rng.js';
import { SHEET, TALL, PAD, layout, GLAZED, STACK, COURSES } from './atlas.js';
import { GLASS } from './plan.js';
import { COURSE, END, FLAT, TOP, strip } from './shingles.js';
import { paintStraw, WIDE } from './straw.js';
import { clamp, lerp, mix, noise, step } from './brush.js';
import { paintIron } from './iron.js';
import { hewnWood, ironwork, oak, roundedEdge, sawnBoard } from './wood.js';

// Paints the shared sheet in code from a fixed seed. Nothing here is a material pattern: every shingle, stone,
// board is painted whole, with its own light, shade and worn edge, and one face shows one piece.
// A piece can also come from an image: see `artwork`.
// Pixels are mixed first and then gathered into flat dabs by `gather`, which is what makes it look brushed.

/** A small painting. Coordinates are sheet units; `k` is pixels per unit. */
class Canvas {
  constructor(w,h,k,wraps=false) {
    Object.assign(this,{w,h,k,wraps,pw:Math.round(w*k),ph:Math.round(h*k)});
    this.d = new Float32Array(this.pw*this.ph*3);
    this.z = null; // relief in sheet units, for pieces with raised parts
  }
  /** `color` returns [r,g,b] and may add the height of the point. */
  fill(color) {
    for (let j=0,i=0;j<this.ph;j++) for (let q=0;q<this.pw;q++,i+=3) {
      const c = color((q+.5)/this.k,(j+.5)/this.k);
      if (c.length>3) (this.z ||= new Float32Array(this.pw*this.ph))[i/3] = c[3];
      this.d[i] = c[0]; this.d[i+1] = c[1]; this.d[i+2] = c[2];
    }
    return this;
  }
  /**
   * One piece: a rounded block w by h around (cx,cy) whose outline wanders by `wob` units. `color` gets the
   * position in the piece from its middle, and the depth inside the outline. It returns [r,g,b,alpha].
   * `rise` is how far the block stands out, with an edge rounded over `bevel` units.
   * `bite(x,y)` moves the outline inwards at a point, for notches.
   */
  block(cx,cy,w,h,{round=10,wob=4,grain=26,turn=0,seed=1,soft=1.4,rise=0,bevel=12,bite},color) {
    const {k,pw,ph,d} = this, reach = Math.hypot(w,h)/2*(turn ? 1 : 0)+(turn ? 0 : Math.max(w,h)/2)+wob*2+3, co = Math.cos(turn), si = Math.sin(turn);
    const ry = turn ? reach : h/2+wob*2+3, rx = turn ? reach : w/2+wob*2+3;
    for (let j=Math.max(0,Math.floor((cy-ry)*k));j<Math.min(ph,(cy+ry)*k);j++) for (let q=Math.floor((cx-rx)*k);q<(cx+rx)*k;q++) {
      if (!this.wraps && (q<0 || q>=pw)) continue;
      const gx = (q+.5)/k-cx, gy = (j+.5)/k-cy, x = gx*co+gy*si, y = gy*co-gx*si;
      // The outline only wanders near the edge, so points well inside or outside skip the noise.
      const near = Math.min(w/2-Math.abs(x),h/2-Math.abs(y));
      if (near<-wob*1.5-soft) continue;
      let ox = x, oy = y;
      if (near<30+wob*2) {
        const fade = Math.min(1,(30+wob*2-near)/20)*wob;
        ox += ((noise(gx/grain,gy/grain,seed)-.5)*2+(noise(gx/grain*3.1,gy/grain*3.1,seed+5)-.5)*.8)*fade;
        oy += ((noise(gx/grain,gy/grain,seed+9)-.5)*2+(noise(gx/grain*3.1,gy/grain*3.1,seed+7)-.5)*.8)*fade;
      }
      const ax = Math.abs(ox)-w/2+round, ay = Math.abs(oy)-h/2+round;
      const depth = round-Math.hypot(Math.max(ax,0),Math.max(ay,0))-Math.min(Math.max(ax,ay),0)-(bite ? bite(x,y) : 0);
      if (depth<-soft) continue;
      const c = color(x,y,depth,gx,gy), a = (c[3]??1)*clamp((depth+soft)/(soft*2)), i = (j*pw+((q%pw)+pw)%pw)*3;
      if (rise) { const o = i/3, z = this.z ||= new Float32Array(pw*ph), t = 1-clamp(depth/bevel); z[o] += (rise*(1-t*t)-z[o])*clamp((depth+soft)/(soft*2)); }
      d[i] += (c[0]-d[i])*a; d[i+1] += (c[1]-d[i+1])*a; d[i+2] += (c[2]-d[i+2])*a;
    }
    return this;
  }
  /** Gather the pixels into flat dabs: each takes the calmest of the four patches it belongs to. */
  gather(radius) {
    const r = Math.max(1,Math.round(radius*this.k)), {pw,ph,d,wraps} = this, W = pw+r*2+1, H = ph+r*2+1;
    const sums = [0,1,2,3].map(()=>new Float64Array(W*H)); // r, g, b and squared lightness
    const from = (q,j)=>((clamp(j,0,ph-1))*pw+(wraps ? (q+pw)%pw : clamp(q,0,pw-1)))*3;
    for (let j=1;j<H;j++) {
      const row = [0,0,0,0];
      for (let q=1;q<W;q++) {
        const i = from(q-1-r,j-1-r), a = d[i], b = d[i+1], c = d[i+2], l = a*.3+b*.55+c*.15, o = j*W+q;
        row[0] += a; row[1] += b; row[2] += c; row[3] += l*l;
        for (let m=0;m<4;m++) sums[m][o] = sums[m][o-W]+row[m];
      }
    }
    const [A,B,C,L] = sums, n = (r+1)**2, out = new Float32Array(d.length);
    for (let j=0;j<ph;j++) for (let q=0;q<pw;q++) {
      let wa = 0, wb = 0, wc = 0, ws = 0;
      for (let m=0;m<4;m++) {
        const x0 = q+(m&1 ? r : 0), y0 = j+(m&2 ? r : 0), o00 = y0*W+x0, o01 = o00+r+1, o10 = o00+(r+1)*W, o11 = o10+r+1;
        const a = (A[o11]-A[o10]-A[o01]+A[o00])/n, b = (B[o11]-B[o10]-B[o01]+B[o00])/n, c = (C[o11]-C[o10]-C[o01]+C[o00])/n;
        const mean = a*.3+b*.55+c*.15, vary = Math.max(0,(L[o11]-L[o10]-L[o01]+L[o00])/n-mean*mean), w = 1/(1+vary*vary*.6);
        wa += a*w; wb += b*w; wc += c*w; ws += w;
      }
      const i = (j*pw+q)*3;
      out[i] = wa/ws; out[i+1] = wb/ws; out[i+2] = wc/ws;
    }
    this.d = out;
    return this;
  }
  /** The relief, averaged over a square of `radius` units. */
  smooth(radius,from=this.z) {
    const r = Math.max(1,Math.round(radius*this.k)), {pw,ph,wraps} = this, n = r*2+1;
    for (const [lines,length,step,next,round] of [[ph,pw,1,pw,wraps],[pw,ph,pw,1,false]]) {
      const to = new Float32Array(from.length), index = i=>round ? (i+length)%length : clamp(i,0,length-1);
      for (let l=0;l<lines;l++) {
        let sum = 0;
        for (let i=-r;i<=r;i++) sum += from[l*next+index(i)*step];
        for (let i=0;i<length;i++) { to[l*next+i*step] = sum/n; sum += from[l*next+index(i+r+1)*step]-from[l*next+index(i-r)*step]; }
      }
      from = to;
    }
    return from;
  }
  /**
   * Ambient occlusion: how much of the sky each point of the relief sees, looking `reach` units in eight
   * directions. Hidden points fall towards a dark brown, never to black. `soften` rounds the relief first.
   * `last` stops the rows whose own height is not real.
   */
  occlude(reach,strength,soften=0,last=this.h) {
    const {pw,ph,d,wraps} = this, fine = soften ? this.smooth(soften) : this.z, k = this.k/2, w = pw>>1, h = ph>>1;
    // The shade is soft, so half the resolution is enough and four times as fast.
    const z = new Float32Array(w*h), shade = new Float32Array(w*h), rows = Math.min(h,Math.floor(last*k)), looks = [];
    for (let j=0;j<h;j++) for (let q=0;q<w;q++) { const i = (j*pw+q)*2; z[j*w+q] = (fine[i]+fine[i+1]+fine[i+pw]+fine[i+pw+1])/4; }
    for (let a=0;a<8;a++) for (const t of [.15,.35,.65,1]) {
      const l = Math.max(1,reach*k*t), q = Math.round(Math.cos(a*Math.PI/4+.2)*l), j = Math.round(Math.sin(a*Math.PI/4+.2)*l);
      looks.push([q,j,k/Math.hypot(q,j)]);
    }
    const right = looks.map(l=>l[0]), down = looks.map(l=>l[1]), per = Float64Array.from(looks,l=>l[2]);
    for (let j=0;j<h;j++) for (let q=0;q<w;q++) {
      if (j>=rows) { shade[j*w+q] = shade[(j-1)*w+q]; continue; }
      const own = z[j*w+q];
      let hidden = 0, steep = 0;
      for (let m=0;m<32;m++) {
        let jj = j+down[m], qq = q+right[m];
        if (jj<0) jj = 0; else if (jj>=h) jj = h-1;
        if (qq<0) qq = wraps ? qq+w : 0; else if (qq>=w) qq = wraps ? qq-w : w-1;
        const rise = (z[jj*w+qq]-own)*per[m];
        if (rise>steep) steep = rise;
        if ((m&3)===3) { hidden += steep/Math.sqrt(1+steep*steep); steep = 0; }
      }
      shade[j*w+q] = Math.min(1,hidden/8*strength)*.85;
    }
    for (let j=0;j<ph;j++) {
      const y = clamp((j-.5)/2,0,h-1), y0 = Math.floor(y), y1 = Math.min(h-1,y0+1), v = y-y0;
      for (let q=0;q<pw;q++) {
        const x = clamp((q-.5)/2,0,w-1), x0 = Math.floor(x), x1 = Math.min(w-1,x0+1), u = x-x0, i = (j*pw+q)*3;
        const s = lerp(lerp(shade[y0*w+x0],shade[y0*w+x1],u),lerp(shade[y1*w+x0],shade[y1*w+x1],u),v);
        d[i] += (hollow[0]-d[i])*s; d[i+1] += (hollow[1]-d[i+1])*s; d[i+2] += (hollow[2]-d[i+2])*s;
      }
    }
    return this;
  }
}

// ---- palette, taken from the reference sheets
const stoneBase = [168,143,122], stoneLight = [222,192,158], stoneShade = [112,98,102], joint = [104,84,70], moss = [128,122,66];
// The stones of one wall: all pale and warm, and close to each other.
const rockTones = [[222,183,147],[213,173,141],[226,189,151],[206,170,143],[220,180,146],[210,173,144]], rockGap = [48,35,29];
const plum = [122,98,94], slate = [104,96,106], warmWood = [152,112,82], tan = [206,156,108], hollow = [52,39,36], woodGap = [62,48,43], woodShade = [84,66,64];

/** Light and shade shift the hue as well: shade goes to violet and light goes to cream. */
const shaded = (base,v,light,dark) => v>0 ? mix(base,light,Math.min(1,v)) : mix(base,dark,Math.min(1,-v));
/** How much a point near the outline faces the light at the upper left: -1 to 1. */
const facing = (x,y,w,h) => {
  const a = clamp(x/w*2,-1,1), b = clamp(y/h*2,-1,1);
  const b2 = b*b, a2 = a*a;
  return -.85*b*Math.abs(b)*b2*b2-.6*a*Math.abs(a)*a2*a2;
};

/** A colour made lighter by `k`, without a shift of hue where it gets too bright for the sheet. */
const lighten = (c,k) => { const top = Math.min(k,250/Math.max(...c)); return c.map(v=>v*top); };

/** The colour of one roof board: each is a little lighter or darker, warmer or colder. The factors are for linear light, as on a corner. */
const boardTone = ({tone:v,warm},c,k=1) => [v*(1+warm)*k,v*k,v*(1-warm)*k].map((f,i)=>Math.min(250,c[i]*f**(1/2.2)));

/** The look of one stone. */
function rockPiece(rand,w,h,{base=stoneBase,edge=1,quiet=1}={}) {
  const seed = Math.floor(rand()*900), warm = rand();
  const own = mix(mix(base,[186,156,126],warm*.5),stoneShade,rand()<.25 ? .28 : .1*rand());
  // Two broad planes meet along a wandering line.
  const turn = .5+rand()*1.1, c = Math.cos(turn), s = Math.sin(turn), at = (rand()-.35)*h*.6, size = Math.min(w,h);
  return (x,y,depth,gx,gy)=>{
    const wander = noise(gx/size*2.4,gy/size*2.4,seed)-.5, touch = noise((gx*c+gy*s)/9,(gy*c-gx*s)/46,seed+3)-.5;
    let v = .1-.34*step(x*c*.5+y*s+wander*size*.55,at-5,at+7)*quiet;
    v += wander*.3+touch*.2;
    const rim = 1-step(depth,1,size*.09+5*noise(gx/17,gy/17,seed+11)), f = facing(x,y,w,h);
    if (f>0) v += rim*f*edge*.85*step(noise(gx/30,gy/30,seed+21),.25,.55); else v += rim*f*.65;
    return shaded(own,v,stoneLight,stoneShade);
  };
}
/** The same stone with a chipped edge: a lip of uneven width, pale above and dark below. */
function hewnPiece(rand,w,h) {
  const look = rockPiece(rand,w,h,{edge:.5}), seed = Math.floor(rand()*900), value = 1.03+.16*rand();
  return (x,y,depth,gx,gy)=>{
    const c = look(x,y,depth,gx,gy), f = facing(x,y,w,h), broad = noise(gx/26,gy/26,seed), lip = (2+11*broad*broad+2*(noise(gx/9,gy/9,seed+3)-.5))*(f>0 ? 1.5 : 1), on = 1-step(depth,lip-1,lip+1);
    const lit = value*lerp(1,f>0 ? 1.3 : .82,on*Math.min(1,Math.abs(f)*2.2));
    return lighten(c,lit);
  };
}
/** The look of one board with its grain along y. `front` is how strongly its lower end is worn. */
function woodPiece(rand,w,h,{front=0,base,cover=0,crack=.5,rimlight=.5}={}) {
  const seed = Math.floor(rand()*900), own = base || mix(mix(plum,slate,rand()*.8),warmWood,.05+.25*rand());
  const split = rand()<crack ? (rand()-.5)*w*.6 : null, long = h*(.2+.3*rand()), patch = rand()<.45, rust = rand()<.5;
  return (x,y,depth,gx,gy)=>{
    const sway = (noise(gy/90,1,seed)-.5)*16, across = gx+sway;
    // Two or three broad strokes along the grain and a little bristle in them.
    let v = (noise(across/(w*.3),gy/(h*.75),seed+1)-.5)*.62+(noise(across/6,gy/90,seed+2)-.5)*.2;
    let c = own;
    if (patch) c = mix(c,rust ? [150,96,70] : [92,96,112],.5*step(noise(gx/(w*.35),gy/(h*.3),seed+4),.6,.78));
    const t = y/h+.5; // 0 at the upper end
    if (cover) v -= cover*(1-step(t,.08,.42));
    if (front) c = mix(c,warmWood,front*.55*step(t+(noise(across/20,3,seed+6)-.5)*.3,.5,1));
    const rim = 1-step(depth,.5,4+5*noise(gx/19,gy/19,seed+7)), low = step(t,.55,1)*front, f = facing(x,y,w,h);
    v += rim*(f>0 ? f*rimlight : f*.5*(1-low));
    c = shaded(c,v,[178,146,124],woodShade);
    // The lower edge is rubbed down to pale wood, in broken touches.
    if (low) c = mix(c,tan,low*(1-step(depth,1,6+7*noise(gx/13,2,seed+8)))*step(noise(gx/16,gy/12,seed+9),.22,.5)*.95);
    if (split!==null) {
      const d = Math.abs(across-sway-split+(noise(gy/34,5,seed)-.5)*4), end = front ? step(y,h/2-long,h/2) : 1-step(Math.abs(y),long*.6,long);
      c = mix(c,woodGap,(1-step(d,.6*end,1+1.7*end))*step(end,.05,.3)*.85);
    }
    return c;
  };
}

/** Lay stones in courses between two heights. Later calls may cover earlier stones. */
function masonry(canvas,rand,y0,y1,rows,wide,{gap=5,round=13,wob=4.5,offset}={}) {
  const share = Array.from({length:rows},()=>.8+.4*rand()), sum = share.reduce((a,b)=>a+b,0);
  let y = y0;
  for (const part of share) {
    const h = (y1-y0)*part/sum, widths = [];
    for (let total=0;total<canvas.w-wide*.3;) { const w = wide*(.7+.65*rand()); widths.push(w); total += w; }
    const k = canvas.w/widths.reduce((a,b)=>a+b,0);
    let x = canvas.wraps ? rand()*canvas.w : offset || 0;
    for (const raw of widths) {
      const w = raw*k-gap, hh = h-gap+(rand()-.5)*h*.1, look = rockPiece(rand,w,hh);
      canvas.block((x+raw*k/2)%canvas.w,y+h/2+(rand()-.5)*4,w,hh,{round:round*(.7+.6*rand()),wob,seed:Math.floor(rand()*900),turn:(rand()-.5)*.05,rise:15,bevel:15},look);
      x += raw*k;
    }
    y += h;
  }
  return canvas;
}

/**
 * Fieldstone in rough courses. The lines between the courses wander, a few stones reach through two of them and
 * others are split into two small ones.
 */
function rubble(canvas,rand,{rows,wide,gap=5,tall=.12,split=.22,overhang=0,flat=[]}) {
  const W = canvas.w, share = Array.from({length:rows},()=>.86+.28*rand()), sum = share.reduce((a,b)=>a+b,0), lines = [0];
  for (const s of share) lines.push(lines.at(-1)+(canvas.h+overhang)*s/sum);
  const waves = Math.round(W/160), high = (canvas.h+overhang)/rows, level = [0,...flat,rows], spread = [];
  // Level lines keep to an even division; those between them are spread to fit.
  for (let n=1;n<level.length;n++) {
    const a = level[n-1], b = level[n], from = lines[a], k = (b-a)*high/(lines[b]-from);
    for (let i=a;i<b;i++) spread[i] = a*high+(lines[i]-from)*k;
  }
  lines.splice(0,rows,...spread);
  const line = (i,x)=>lines[i]+(i && i<rows && !flat.includes(i) ? high*.17*(noise(x/W*waves,i*7.3,201,waves)-.5)*2 : 0);
  // A joint is a line that leans a little. `x` is where it crosses the middle of its course.
  const joint = (x,i)=>({x, lean:(rand()-.5)*.2, y:(lines[i]+lines[i+1])/2}), shift = (j,by)=>({...j,x:j.x+by}), at = (j,y)=>j.x+j.lean*(y-j.y);
  const stones = [];
  let kept = [], above = []; // spans that a stone of the last course already fills, and the joints of that course
  for (let i=0;i<rows;i++) {
    const free = [], next = [], joints = [];
    if (kept.length) kept.forEach(([,b],k)=>{ const [a] = kept[(k+1)%kept.length]; free.push([b,k+1<kept.length ? a : shift(a,W)]); });
    else { const a = joint(rand()*W,i); free.push([a,shift(a,W)]); }
    for (const [from,to] of free) {
      const length = to.x-from.x, n = Math.max(1,Math.round(length/wide+(rand()-.5)*.6));
      // Of a few tries keep the one whose joints stand furthest from those above.
      let best, most = -1;
      for (let t=0;t<12;t++) {
        const parts = Array.from({length:n},()=>.5+1.05*rand()), all = parts.reduce((a,b)=>a+b,0), cuts = [];
        parts.slice(0,-1).reduce((x,p)=>{ cuts.push(x+p/all*length); return cuts.at(-1); },from.x);
        const clear = Math.min(60,...cuts.flatMap(x=>above.map(a=>{ const d = Math.abs(x-a)%W; return Math.min(d,W-d); })));
        if (clear>most) { most = clear; best = cuts; }
      }
      const ring = [from,...best.map(x=>joint(x,i)),to];
      joints.push(...ring.map(j=>j.x));
      for (let k=1;k<ring.length;k++) {
        const a = ring[k-1], b = ring[k], w = b.x-a.x, two = i<rows-1 && !flat.includes(i+1) && w<wide*1.15 && next.length<Math.ceil(W/900) && rand()<tall;
        if (two) next.push([a,b]);
        if (!two && w<wide && rand()<split) { const cut = .38+.24*rand(), tilt = (rand()-.5)*high*.12; stones.push({a,b,top:x=>line(i,x),foot:x=>lerp(line(i,x),line(i+1,x),cut)+tilt},{a,b,top:x=>lerp(line(i,x),line(i+1,x),cut)+tilt,foot:x=>line(i+1,x)}); }
        else stones.push({a,b,top:x=>line(i,x),foot:x=>line(i+1+(two ? 1 : 0),x)});
      }
    }
    kept = next.map(([a,b])=>a.x<W ? [a,b] : [shift(a,-W),shift(b,-W)]).sort((p,q)=>p[0].x-q[0].x); above = joints;
  }
  let last = -1;
  for (const {a,b,top,foot} of stones) {
    const corners = [[a,top],[b,top],[b,foot],[a,foot]].map(([j,edge])=>{ const x = at(j,edge(j.x)); return [x,edge(x)]; });
    let kind = Math.floor(rand()*rockTones.length); if (kind===last) kind = (kind+1)%rockTones.length;
    last = kind;
    hewnStone(canvas,rand,corners,gap,rockTones[kind]);
  }
  return canvas;
}
/**
 * Paint one stone inside four corners, given clockwise from the upper left. Its face is the chimney's stone. Around it
 * runs a worn edge, thin in most places and wider here and there.
 */
function hewnStone(canvas,rand,corners,gap,base) {
  const {k,pw,ph,d,wraps} = canvas, R = (a,b)=>a+(b-a)*rand(), cx = corners.reduce((s,p)=>s+p[0],0)/4, cy = corners.reduce((s,p)=>s+p[1],0)/4;
  const x0 = Math.min(...corners.map(p=>p[0])), x1 = Math.max(...corners.map(p=>p[0])), y0 = Math.min(...corners.map(p=>p[1])), y1 = Math.max(...corners.map(p=>p[1])), size = Math.min(x1-x0,y1-y0), tall = y1-y0;
  const local = corners.map(p=>[p[0]-cx,p[1]-cy]), sides = [];
  // Eight sides: the four of the block and a cut across every corner. Each has knots like the front of a board.
  const side = (p,q,back,cut)=>{
    const l = Math.hypot(q[0]-p[0],q[1]-p[1]) || 1, n = [(q[1]-p[1])/l,-(q[0]-p[0])/l], m = cut ? 1 : Math.max(2,Math.round(l/R(26,38)));
    const knots = Array.from({length:m+1},(_,j)=>({x:l*(j>0 && j<m ? (j+(rand()-.5)*.7)/m : j/m), wide:cut ? R(5,12) : j>0 && j<m ? (rand()<.42 ? R(7,12) : R(2.5,4.5)) : R(4,8)}));
    sides.push({n,p,l,back:n[0]*p[0]+n[1]*p[1]-back,knots,up:-n[0]*.5-n[1]*.87});
  };
  const cuts = local.map(()=>Math.min(.32*size,rand()<.3 ? size*R(.15,.22) : size*R(.07,.13)));
  local.forEach((p,i)=>{
    const q = local[(i+1)%4], o = local[(i+3)%4], to = (a,b,far)=>{ const l = Math.hypot(b[0]-a[0],b[1]-a[1]) || 1; return [a[0]+(b[0]-a[0])/l*far,a[1]+(b[1]-a[1])/l*far]; };
    side(p,q,gap*R(.2,1)); side(to(p,o,cuts[i]*R(.7,1.3)),to(p,q,cuts[i]*R(.7,1.3)),0,true);
  });
  const seed = Math.floor(rand()*900), z = canvas.z ||= new Float32Array(pw*ph), value = R(1.03,1.2), look = rockPiece(rand,x1-x0,y1-y0,{base:mix(stoneBase,base,.3),edge:.5});
  const crack = rand()<.08 && size>75 ? {x:R(-.3,.3)*(x1-x0),long:tall*R(.2,.4),lean:R(-.7,.7)} : null;
  const pits = Array.from({length:Math.floor(rand()*1.35)},()=>[R(-.32,.32)*(x1-x0),R(-.3,.3)*tall,R(3,6),R(1.5,2.6)]);
  for (let j=Math.max(0,Math.floor((y0-4)*k));j<Math.min(ph,(y1+4)*k);j++) for (let q=Math.floor((x0-4)*k);q<(x1+4)*k;q++) {
    if (!wraps && (q<0 || q>=pw)) continue;
    const x = (q+.5)/k-cx, y = (j+.5)/k-cy, wa = noise(x/24,y/24,seed)-.5, wb = noise(x/24,y/24,seed+2)-.5, fine = noise(x/7,y/7,seed+1)-.5;
    const ox = x+wa*4+fine*.9, oy = y+wb*4+fine*.9;
    let near = 1e9, s;
    for (const e of sides) { const f = e.back-e.n[0]*ox-e.n[1]*oy; if (f<near) { near = f; s = e; } }
    const cover = clamp(near*k*.8+.5);
    if (cover<=0) continue;
    // The worn edge.
    const t = clamp((oy-s.p[1])*s.n[0]-(ox-s.p[0])*s.n[1],0,s.l), kn = s.knots;
    let a = 1;
    while (a<kn.length-1 && t>kn[a].x) a++;
    const lip = lerp(kn[a-1].wide,kn[a].wide,clamp((t-kn[a-1].x)/(kn[a].x-kn[a-1].x)))*(.78+.44*noise(x/12,y/12,seed+5));
    // The face is the chimney's stone. Round it runs a lip, pale where it faces the light and darker below.
    let c = look(x,y,near,x+cx,y+cy);
    for (const [px,py,r,w] of pits) { const f = Math.hypot((x-px)/r,(y-py+(x-px)*.4)/w)+fine*.5; if (f<1) c = mix(c,stoneShade,.6*(1-step(f,.7,1))); }
    if (crack) { const f = y+tall/2, w = 3*(1-f/crack.long), g = Math.abs(x-crack.x-f*crack.lean+wa*10); if (f<crack.long && g<w+1.2) c = g<w ? mix(c,rockGap,.6) : mix(c,stoneLight,.3); }
    const worn = (1-step(near,lip-1,lip+1))*Math.min(1,Math.abs(s.up)*1.6), lit = value*lerp(1,s.up>0 ? 1.3 : .82,worn);
    c = lighten(c,lit);
    const o = j*pw+((q%pw)+pw)%pw, i = o*3, r = clamp(near/11);
    z[o] += (11*(1-(1-r)**2)-z[o])*cover;
    for (let m=0;m<3;m++) d[i+m] += (c[m]-d[i+m])*cover;
  }
}
/** The ground between the stones: mortar nearly level with them in most places, washed out to dark slots in others. */
function mortar(p) {
  const cols = Math.round(p.w/62);
  return p.fill((x,y)=>{
    const full = step(noise(x/p.w*cols,y/58,41,cols),.36,.6), fine = noise(x/p.w*cols*4,y/16,42,cols*4)-.5;
    return [...mix([92,69,55],[138,108,86],clamp(full+fine*.4)),full*2];
  });
}
/** A breath of moss in the joints, thickest near the foot. It stays off the stones. */
function overgrow(p,amount) {
  const cols = Math.round(p.w/80);
  for (let j=0,i=0;j<p.ph;j++) for (let q=0;q<p.pw;q++,i+=3) {
    const y = (j+.5)/p.k, m = noise((q+.5)/p.k/p.w*cols,y/70,31,cols), a = amount*(1-step(p.z[i/3],2,5))*step(m,.5-.15*step(y/p.h,.35,1),.85);
    for (let c=0;c<3;c++) p.d[i+c] += (moss[c]*.95-p.d[i+c])*a;
  }
  return p;
}

/** The relief for the normal map: the stones with shallow dents. Finer marks make the stone look scaly. */
function dented(p,deep) {
  const cols = Math.round(p.w/62);
  const top = p.z.reduce((a,b)=>Math.max(a,b),0);
  p.height = p.smooth(1.5).map(z=>Math.min(1,z/top*1.06)); // steep steps would show as a saw edge
  p.relief = p.z.map((z,o)=>z+step(z,4,8)*(noise((o%p.pw)/p.pw*cols,Math.floor(o/p.pw)/p.k/38,71,cols)-.5)*deep);
  return p;
}

// ---- plaster. 300 units are a metre here. All three steps carry on across the sides of the canvas.
const METRE = 300, COAT = 9; // units to a metre, and the thickness of the coat in units
/** Broad, slightly bent strokes of a trowel, laid over each other. Each is a flat plane of its own tone and tilt. */
function limewash(p,rand,{light,base,dark}) {
  const {k,pw,ph,d} = p, cols = Math.round(p.w/300), R = (a,b)=>a+(b-a)*rand();
  p.fill((x,y)=>[...shaded(base,(noise(x/p.w*cols,y/200,51,cols)-.5)*.5,light,dark),COAT]);
  for (let n=Math.round(p.w*p.h/3400);n>0;n--) {
    const cx = rand()*p.w, cy = rand()*p.h, long = R(120,250), wide = R(38,74), turn = R(-.55,.4), bend = R(-.16,.16), tilt = R(-.9,.9), seed = Math.floor(rand()*900);
    const tone = R(-.3,.42)+(noise(cx/p.w*cols,cy/200,52,cols)-.5)*.5, own = shaded(base,tone,light,dark), co = Math.cos(turn), si = Math.sin(turn), reach = long/2+wide/2;
    for (let j=Math.max(0,Math.floor((cy-reach)*k));j<Math.min(ph,(cy+reach)*k);j++) for (let q=Math.floor((cx-reach)*k);q<(cx+reach)*k;q++) {
      const gx = (q+.5)/k-cx, gy = (j+.5)/k-cy, x = gx*co+gy*si, u = Math.abs(x)/long*2, y = gy*co-gx*si-bend*x*x/long*2;
      if (u>=1 || Math.abs(y)>wide*.7) continue;
      const v = Math.abs(y)/wide*2+(noise(x/34,y/60,seed)-.5)*.28, a = (1-step(u+(noise(y/7,x/90,seed+6)-.5)*.35,.62,.95))*(1-step(v,.88,.92))*.66; // the sides are crisp, the ends run out
      if (a<=0) continue;
      const o = j*pw+((q%pw)+pw)%pw, i = o*3, hair = 1+(noise(x/80,y/3.2,seed+4)-.5)*.045;
      for (let m=0;m<3;m++) d[i+m] += (own[m]*hair-d[i+m])*a;
      p.z[o] += (COAT+tilt*y/wide*2-p.z[o])*a;
    }
  }
  return p;
}
/** Places where the coat has come off, as [x, y, half width, half height] in metres. `under(x,y,i)` paints what lies below, with its height. */
function flaked(p,rand,places,under) {
  const {k,pw,ph,d,z} = p;
  for (const [mx,my,rw,rh] of places) {
    const seed = Math.floor(rand()*900), cx = mx*METRE, cy = my*METRE, w = rw*METRE, h = rh*METRE;
    for (let j=Math.max(0,Math.floor((cy-h*1.6)*k));j<Math.min(ph,(cy+h*1.6)*k);j++) for (let q=Math.floor((cx-w*1.6)*k);q<(cx+w*1.6)*k;q++) {
      const x = (q+.5)/k, y = (j+.5)/k, dx = (x-cx)/w, dy = (y-cy)/h, l = Math.hypot(dx,dy) || 1;
      // Distance to the broken edge in units, positive inside. The outline has big bays and small teeth.
      const edge = .92+(noise(x/h,y/h*1.3,seed)-.5)*1.15+(noise(x/10,y/10,seed+2)-.5)*.3, near = (edge-l)*Math.min(w,h);
      if (near<-7) continue;
      const o = j*pw+((q%pw)+pw)%pw, i = o*3, inside = clamp(near*k+.5), up = -dy/l*.8-dx/l*.35; // up: the edge lies above, or to the left
      const c = under(x,y,o), shade = .5*(1-step(near,0,up>0 ? 9 : 2.5)), rim = (1-step(-near,1.5,5))*(up>0 ? .25 : .75);
      for (let m=0;m<3;m++) {
        const coat = lerp(d[i+m],[252,234,204][m],rim*(1-inside));
        d[i+m] = lerp(coat,lerp(c[m],hollow[m],shade),inside);
      }
      z[o] = lerp(z[o],c[3],inside);
    }
  }
  return p;
}
/** Hair cracks from [x, y] in metres, `long` metres down, or up if it is negative. */
function cracked(p,rand,lines) {
  const {k,pw,ph,d,z} = p;
  const draw = (x,y,way,left,wide)=>{
    let turn = 0;
    const all = left;
    while (left>0) {
      turn = clamp(turn+(rand()-.5)*1.1,-1.1,1.1);
      const step = 5+9*rand();
      for (let t=0;t<step;t+=.4/k) {
        const px = x+Math.sin(turn)*t, py = y+Math.cos(turn)*t*way, w = wide*(.35+.65*left/all);
        for (let j=Math.floor((py-w-1)*k);j<=(py+w+1.5)*k;j++) for (let q=Math.floor((px-w-1)*k);q<=(px+w+1)*k;q++) {
          if (j<0 || j>=ph) continue;
          const o = j*pw+((q%pw)+pw)%pw, i = o*3, l = Math.hypot((q+.5)/k-px,(j+.5)/k-py), a = .16*clamp((w-l)*k+.5);
          if (z[o]<COAT*.6) continue; // not over a place without plaster
          for (let m=0;m<3;m++) d[i+m] += ([122,84,64][m]-d[i+m])*a;
        }
      }
      x += Math.sin(turn)*step; y += Math.cos(turn)*step*way; left -= step;
      if (all===left+step || rand()>.09 || wide<.8) continue;
      draw(x,y,way,left*.5,wide*.7);
    }
  };
  for (const [x,y,long] of lines) draw(x*METRE,y*METRE,Math.sign(long),Math.abs(long)*METRE,1.15);
  return p;
}
/** Keep the relief of the plaster for the normal map, without steps that would show as a saw edge. */
const smoothed = p => { p.relief = p.smooth(1.5); return p; };

const paintings = {
  wall(p,rand) {
    overgrow(rubble(mortar(p),rand,{rows:COURSES.rows,wide:128,tall:.03,split:.12,overhang:COURSES.overhang,flat:COURSES.flat}),.35);
    dented(p,5);
    // Shade below the eaves and near the ground. The house does not shade these panels: see `even` in cottage.js.
    return p.fillOver((x,y)=>[[58,42,40],.42*(1-step(y,0,125))+.3*step(y,p.h-190,p.h)]);
  },
  stain(p,amount) {
    const cols = Math.round(p.w/40);
    for (let j=0,i=0;j<p.ph;j++) for (let q=0;q<p.pw;q++,i+=3) {
      const x = (q+.5)/p.k, y = (j+.5)/p.k, m = noise(x/p.w*cols,y/46,31,cols), near = .3+.7*step(y/p.h,.45,1);
      const a = amount*near*step(m+(noise(x/p.w*cols*3,y/12,33,cols*3)-.5)*.3,.66,.84);
      for (let c=0;c<3;c++) p.d[i+c] += (moss[c]*(.8+.4*m)-p.d[i+c])*a;
    }
    return p;
  },
  foot(p,rand) { return overgrow(rubble(mortar(p),rand,{rows:2,wide:150,tall:0,split:0}),.4); },
  // Four courses of big hewn stones round the chimney. Every stone turns a corner; the next course goes the other way.
  stack(p,rand) {
    const m = p.w/(STACK.round+STACK.margin*2), n = STACK.courses, high = p.h/n;
    p.fill((x,y)=>mix([102,77,61],[138,108,86],noise(x/30,y/30,3)*.6+noise(x/9,y/9,4)*.4));
    for (let i=0;i<n;i++) {
      const joints = STACK.corners.map(c=>c+(i%2 ? -1 : 1)*(.19+.06*rand())) /* clear of the mitres of the cap */, y = (i+.5)*high;
      joints.forEach((a,k)=>{
        const b = k<3 ? joints[k+1] : joints[0]+STACK.round, w = (b-a)*m-6, h = high-6, look = hewnPiece(rand,w,h);
        const shape = {round:7+5*rand(),wob:2,seed:Math.floor(rand()*900),turn:(rand()-.5)*.012,rise:9,bevel:11}, x = ((a+b)/2+STACK.margin)*m;
        for (const turn of [-1,0,1]) { const at = x+turn*STACK.round*m; if (at+w/2>0 && at-w/2<p.w) p.block(at,y,w,h,shape,look); }
      });
    }
    return dented(p,4);
  },
  blocks(p,rand) { return this.stain(masonry(p.fill((x,y)=>mix(joint,stoneShade,noise(x/30,y/30,3)*.5)),rand,0,p.h,2,105,{gap:4,round:12,wob:4,offset:-20*rand()}),.35); },
  stone(p,rand) { return p.fill(()=>[112,94,78]).block(p.w/2,p.h/2,p.w-4,p.h-4,{round:26,wob:5,seed:rand()*900|0,rise:12,bevel:14},rockPiece(rand,p.w,p.h)); },
  rock(p) {
    return p.fill((x,y)=>{
      const a = noise(x/70,y/60,41), b = noise((x+y)/26,(y-x)/80,42);
      return shaded([150,134,126],(step(a,.35,.6)-.55)*.6+(b-.5)*.3,stoneLight,stoneShade);
    });
  },
  // The inside of the stone wall. In two places, clear of the windows, the plaster has come off the stones.
  plaster(p,rand) {
    const under = rubble(mortar(new Canvas(p.w,p.h,p.k,true)),rand,{rows:6,wide:105,tall:0,split:.15});
    limewash(p,rand,{light:[238,218,190],base:[216,190,160],dark:[172,142,120]});
    flaked(p,rand,[[2.02,.42,.17,.12],[2.96,1.4,.13,.085]],(x,y,i)=>{ const q = i*3, c = lighten([under.d[q],under.d[q+1],under.d[q+2]],1.02); return [c[0],c[1],c[2],under.z[i]*.45]; });
    cracked(p,rand,[[2.08,.52,.42],[.94,.02,.42],[3.96,.03,.5]]);
    return smoothed(p).fillOver((x,y)=>[[96,68,58],.26*(1-step(y,0,120))+.34*step(y+(noise(x/p.w*12,y/60,55,12)-.5)*70,p.h-150,p.h)]);
  },
  // Plaster on laths between the timbers of the upper storey.
  daub(p,rand) {
    limewash(p,rand,{light:[250,228,194],base:[232,200,164],dark:[188,150,122]});
    flaked(p,rand,[[1.3,1.47,.15,.085],[3.66,.27,.1,.07]],(x,y)=>{
      const row = Math.floor(y/19), d = Math.abs(y/19-row-.5)+(noise(x/40,row*3,57)-.5)*.12, v = noise(x/70,y/5,58)-.5+(noise(row*7,2,59)-.5)*.6;
      return d>.41 ? [96,68,50,0] : [...shaded([190,142,100],v,[222,176,128],[136,96,70]),3.5*(1-(d/.41)**3)];
    });
    cracked(p,rand,[[1.36,1.4,-.35],[2.3,.02,.42],[.3,1.66,-.36]]);
    return smoothed(p).fillOver((x,y)=>[[120,82,64],.2*(1-step(y,0,90))+.3*step(y+(noise(x/p.w*12,y/60,56,12)-.5)*70,p.h-120,p.h)]);
  },
  shingle(p,rand) {
    const w = p.w, h = p.h;
    p.fill(()=>woodGap);
    return p.block(w/2,h/2-8,w-6,h+12,{round:15,wob:3.2,seed:rand()*900|0},woodPiece(rand,w,h,{front:1,cover:.55,crack:.4}));
  },
  // Two views of the solid boards in shingles.js. `paint(n,s,t)` reads the artwork of a shingle.
  course(p,rand,i,paint,kind='course') {
    const list = strip(kind,i), m = p.w, flat = kind==='course'; // `m` is sheet units to a metre
    if (flat) p.relief = new Float32Array(p.pw*p.ph);
    let o = 0;
    p.fill((px,py)=>{
      const x = px/m, y = lerp(TOP.to,TOP.from,py/p.h), b = list.find(b=>x<b.b) || list.at(-1);
      const fine = noise(px/9,py/40,b.seed), wave = noise(px/30,py/34,b.seed+3);
      const side = Math.min(x-b.a,b.b-x)-.004-.007*wave, up = (y-b.line(x))*COURSE, {wide,deep,facet} = b.chip(x);
      // The break is not a clean cut: it frays into the grain.
      const reach = wide*(.7+.6*noise(px/7,b.seed,b.seed+5)), cut = clamp(1-up/reach);
      let z = b.height(y)-deep*cut-.014*(1-clamp(side/.016))**2+.0025*fine;
      const s = lerp(.06,.94,(x-b.a)/(b.b-b.a)), t = lerp(.885,b.start,clamp((y-b.foot)/(1.42-b.foot)));
      let c = paint(b.art,b.flip ? 1-s : s,t);
      c = mix(c,shaded(c,.22,tan,tan),(1-step(up,reach,reach+.02+.05*fine))*.8);
      const broken = clamp((reach-up)*m/2+.5); // a clean edge one unit wide
      if (broken>0) c = mix(c,shaded(tan,(noise(px/5,py/16,b.seed+7)-.5)*.5+[.1,-.12,.16,-.04][facet%4],[236,196,146],[140,100,74]),broken);
      else if (side<.008) c = mix(c,tan,.35*step(noise(px/20,py/22,b.seed+9),.4,.6));
      if (side<0) { z -= .06; c = woodGap; }
      const f = b.crack, open = f ? .0075*(1-up/f.long) : 0;
      if (open>0 && Math.abs(x-f.x+(noise(py/18,3,b.seed)-.5)*.012)<open) { z -= .04; c = woodGap; }
      // The course above lies on the last part. Its edge is uneven, so the shade under it starts early and stays.
      if (y>.7) c = mix(c,hollow,.75*step(y,.7,1.03));
      if (flat) {
        // One plane carries all the boards, so each brings its own tone, and past its end lies the course below.
        const past = clamp(-up*m/2+.5);
        c = mix(boardTone(b,c),hollow,past*.8); z = lerp(z,FLAT.height(1+y),past);
        p.relief[o++] = (z-FLAT.height(y)+b.tilt*(x-(b.a+b.b)/2)*(1-past))*m;
      }
      return [c[0],c[1],c[2],z*m];
    });
    if (flat) p.relief = p.smooth(1,p.relief);
    return p;
  },
  courseEnd(p,rand,i,paint,kind='course') {
    const list = strip(kind,i), m = p.w;
    return p.fill((px,py)=>{
      const x = px/m, h = lerp(END.to,END.from,py/p.h), b = list.find(b=>x<b.b) || list.at(-1);
      const side = Math.min(x-b.a,b.b-x)-.004-.006*noise(px/30,py/20,b.seed+3), {deep,facet} = b.chip(x), down = b.z-h;
      const reach = deep*(.7+.6*noise(px/7,b.seed,b.seed+5)), cut = clamp(1-down/reach), grain = noise(px/6,py/50,b.seed+11);
      let z = -b.line(x)*COURSE-deep*cut-.014*(1-clamp(side/.016))**2;
      let c = shaded([150,112,84],(grain-.5)*.8+(noise(px/40,py/30,b.seed+13)-.5)*.5,tan,woodShade);
      c = mix(c,shaded(tan,[.18,-.08,.24,.02][facet%4]+(grain-.5)*.4,[236,196,146],[140,100,74]),clamp((reach-down)*m/2+.5));
      const f = b.crack;
      if (side<0 || f && Math.abs(x-f.x)<.0075) { z -= .06; c = woodGap; }
      if (kind==='course') {
        c = mix(boardTone(b,c,1.15),hollow,.55*step((b.line(x)-FLAT.front)*COURSE,.008,.04)); // a short board ends in the shade
        if (h<.085) z = .1; // the course below
      }
      return [c[0],c[1],c[2],z*m];
    });
  },
  eave(p,rand,i,paint) { return this.course(p,rand,i,paint,'eave'); },
  eaveEnd(p,rand,i,paint) { return this.courseEnd(p,rand,i,paint,'eave'); },
  // Beams lying down, with the grain along x, for faces up to TIMBER wide; `balk` is for the broad posts. The edges are not
  // painted, because a narrow beam shows only a part of the height: the shader wears them, see `wornFragment`.
  // One painting of `timber` and one of `balk` have a knot. A beam shows only a part of its painting, so few of them show it.
  timber(p,rand,i) { return hewnWood(p,rand,i===4 ? .84 : undefined); },
  balk(p,rand,i) { return hewnWood(p,rand,i ? .3 : undefined); },
  // The outside of a log without its bark: long hewn planes, cracks along the grain and a few knots.
  log(p,rand) {
    const seed = rand()*900|0, knots = Array.from({length:3},()=>[rand()*p.w,p.h*(.25+.5*rand()),4+4*rand()]);
    return p.fill((x,y)=>{
      let bend = 0, knot = 9;
      for (const [a,b,r] of knots) { const d = Math.hypot((x-a)/2.6,y-b)/r; knot = Math.min(knot,d); bend += (y<b ? -1 : 1)*r*.8*Math.exp(-d*d*.35); }
      const g = y-bend+(noise(x/130,y/50,seed)-.5)*22, plane = noise(x/150,g/24,seed+1), fine = noise(x/60,g/5,seed+2), crack = noise(x/90,g/4.5,seed+3);
      let v = (step(plane,.3,.44)+step(plane,.56,.68)-1)*.42+(fine-.5)*.7;
      let c = shaded([152,103,66],v,[218,162,108],[84,54,40]);
      c = mix(c,[58,38,30],step(crack,.72,.9)*.75);
      c = mix(c,[92,60,42],.8*(1-step(knot,.6,1.3)));
      return c;
    });
  },
  /** Upright boards of uneven width. `n` boards fill the piece; `every` splits it into equal parts that end on a gap. */
  boards(p,rand,n,{every=1,...options}={}) {
    p.fill(()=>oak.seam);
    for (let part=0;part<every;part++) {
      const share = Array.from({length:n/every},()=>.72+.56*rand()), sum = share.reduce((a,b)=>a+b,0);
      let x = p.w*part/every;
      for (const s of share) { const w = p.w/every*s/sum; sawnBoard(p,rand,x+w/2,p.h/2,w-2.2,p.h+24,options); x += w; }
    }
    return p;
  },
  planks(p,rand) { return this.boards(p,rand,8,{every:2, warmth:.4, light:.94}); }, // greyer than the beams, which stand out from it
  floor(p,rand) {
    // Boards run along x; each row is broken by one joint.
    p.fill(()=>oak.seam);
    const rows = 8, h = p.h/rows;
    for (let i=0;i<rows;i++) { const from = rand()*p.w;
      for (const [a,l] of [[0,.45+.15*rand()]].flatMap(([a,l])=>[[a,l],[l,1-l]])) sawnBoard(p,rand,(from+(a+l/2)*p.w)%p.w,h*(i+.5),l*p.w-3,h-2.5,{flat:true, light:1.06, worn:.5}); }
    return p;
  },
  door(p,rand) {
    return this.boards(p,rand,5,{cracks:.5}); // its iron is a layer of its own, see iron.js
  },
  edge(p) { return p.fill((x,y)=>shaded([134,97,68],(noise(x/9,y/60,71)-.5)*.9-.5*step(y/p.h,.45,1)+.3*(1-step(y/p.h,0,.3)),oak.pale,oak.dark)); },
  logend(p) {
    return p.fill(()=>woodGap).block(p.w/2,p.h/2,p.w-4,p.h-4,{round:40,wob:3,seed:8},(x,y,depth)=>{
      const r = Math.hypot(x*1.05,y)+3*noise(x/14,y/14,81), ring = noise(r/4.5,1,82);
      return depth<6 ? [92,72,62] : shaded([190,146,104],(ring-.5)*.7-.4*step(y,0,40),[222,184,134],[128,92,72]);
    });
  },
  // A twisted rope, lying along x.
  rope(p) {
    const turns = 11;
    return p.fill((x,y)=>{
      const v = y/p.h-.5, t = (x/p.w*turns+v*.9+20)%1, s = Math.abs(t-.5)*2, fine = noise(x/p.w*88,y/9,151,88)-.5;
      const c = shaded([146,102,66],.5-1.1*s*s-1.1*v*v+fine*.5,[206,158,106],[70,46,36]);
      return [...mix(c,[52,34,28],step(s,.82,1)*.8),(1-s*s)*7];
    });
  },
  barrel(p,rand) {
    this.boards(p,rand,10,{cracks:.35, light:1.05, worn:.6});
    ironwork.hoop(p,.23,24); ironwork.hoop(p,.77,24);
    return p;
  },
  lid(p,rand) { return this.boards(p,rand,4,{cracks:.3, worn:.6}); },
  crate(p,rand) {
    this.boards(p,rand,4,{cracks:.3, light:.92});
    const m = 14, bar = (x,y,w,h,flat)=>{ p.block(x+2,y+3,w+2,h+2,{round:3,wob:1,seed:3},()=>[...oak.gap,.7]); sawnBoard(p,rand,x,y,w,h,{flat, light:1.08, rise:16, cracks:.2}); };
    bar(m,p.h/2,25,p.h,false); bar(p.w-m,p.h/2,25,p.h,false); bar(p.w/2,m,p.w,26,true); bar(p.w/2,p.h-m,p.w,26,true);
    for (const x of [m,p.w-m]) for (const y of [m,p.h-m]) ironwork.bolt(p,x,y,4.6);
    return p;
  },
  cloth(p) { return p.fill((x,y)=>shaded([206,196,184],(noise(x/34,y/50,121)-.5)*.7+(noise(x/12,y/60,122)-.5)*.2,[240,232,220],[150,134,138])); },
  rug(p) {
    const bands = [[120,62,52],[186,156,112],[132,74,60],[98,94,78],[132,74,60],[186,156,112],[120,62,52]];
    return p.fill((x,y)=>{
      const t = clamp((x+(noise(x/12,y/12,131)-.5)*5)/p.w,0,.999)*7, c = bands[Math.floor(t)];
      return shaded(c,(noise(x/40,y/9,132)-.5)*.5,[214,178,132],[70,46,46]);
    });
  },
  // The glass of a window, seen whole: clear, or leaded in diamonds, squares or rounds. The first four are lit from inside,
  // hot and pale low in the middle; the others are dark and hold a little of the sky. Each small pane sits a little askew.
  glass(p,rand,n) {
    const kind = n%GLASS, lit = n<GLASS, seed = 150+n*7, LEAD = kind===3 ? .006 : .009, fine = GLAZED[0]/p.w/p.k*.7;
    return p.fill((px,py)=>{
      const x = (px/p.w-.5)*GLAZED[0]+(noise(px/22,py/22,seed)-.5)*.007, y = (py/p.h-.5)*GLAZED[1]+(noise(px/22,py/22,seed+1)-.5)*.007;
      let i, j, u, v, edge; // which pane, the place in it from -1 to 1, and how far the lead is
      if (kind===1) { const a = x/.17+y/.22, b = x/.17-y/.22; i = Math.floor(a); j = Math.floor(b); const s = a-i-.5, t = b-j-.5; u = s+t; v = s-t; edge = (.5-Math.max(Math.abs(s),Math.abs(t)))*.134; }
      else if (kind===2) { i = Math.floor(x/.125); j = Math.floor(y/.15+.5); u = (x/.125-i-.5)*2; v = (y/.15+.5-j-.5)*2; edge = Math.min((1-Math.abs(u))*.0625,(1-Math.abs(v))*.075); }
      else if (kind===3) {
        let best = 9;
        for (let q=Math.floor(y/.13);q<=Math.floor(y/.13)+1;q++) { const odd = (q&1)/2, m = Math.round(x/.15-odd), dx = x-(m+odd)*.15, dy = y-q*.13, l = Math.hypot(dx,dy); if (l<best) { best = l; i = m; j = q; u = dx/.07; v = dy/.07; } }
        edge = Math.abs(.07-best); if (best>.07) { i += 40; u = v = 0; }
      } else { i = x<0 ? 0 : 1; j = y<0 ? 0 : 1; u = (Math.abs(x)-.2)/.2*(x<0 ? -1 : 1); v = (Math.abs(y)-.19)/.19*(y<0 ? -1 : 1); edge = 1; }
      const own = noise(i,j,seed+2)-.5, lean = noise(i,j,seed+3)-.5, ring = kind===3 ? Math.hypot(u,v) : 0;
      const lead = 1-clamp((edge-LEAD)/fine+.5);
      if (lit) {
        const r = Math.hypot(x*1.25,y-.07)/.42+(noise(px/26,py/30,seed+4)-.5)*.28+own*(kind ? .34 : .12)+(u*lean-v*.12)*.22;
        let c = mix(mix([255,228,140],[250,168,62],step(r,.12,.62)),[202,100,38],step(r,.55,1.25));
        if (kind===3) c = mix(c,[255,238,170],.5*(1-step(ring,.1,.26))+.22*step(ring,.62,.74)*(1-step(ring,.82,.94)));
        return mix(c,[88,46,30],lead);
      }
      const sky = step(x*.9-y*.75+own*(kind ? .34 : .1)+(u*lean-v*.25)*.16+(noise(px/40,py/34,seed+4)-.5)*.3,-.12,.4);
      let c = mix(mix([72,75,86],[112,123,136],step(sky,.05,.6)),[180,182,181],step(sky,.62,1)*.8);
      if (kind===3) c = mix(c,[164,170,176],.45*(1-step(ring,.08,.24))+.28*step(ring,.6,.72)*(1-step(ring,.8,.92))*(v<0 ? 1 : .3));
      return mix(c,[54,46,48],lead);
    });
  },
  // Lamps, candles and coals.
  pane(p) {
    return p.fill((x,y)=>{
      const u = x/p.w-.5+(noise(x/18,y/18,141)-.5)*.12, v = y/p.h-.6+(noise(x/15,y/22,142)-.5)*.16, r = Math.hypot(u*1.3,v);
      const c = mix([255,226,132],[250,162,56],step(r,.1,.36));
      return mix(c,[196,96,36],step(r,.34,.7));
    });
  },
  white(p) { return p.fill(()=>[236,236,236]); },
};
Canvas.prototype.fillOver = function(color) {
  for (let j=0,i=0;j<this.ph;j++) for (let q=0;q<this.pw;q++,i+=3) {
    const [c,a] = color((q+.5)/this.k,(j+.5)/this.k);
    for (let m=0;m<3;m++) this.d[i+m] += (c[m]-this.d[i+m])*a;
  }
  return this;
};
// Wood is marked by its alpha, for the shader: beams, which have bevels in place of worn edges, and boards, whose gaps it
// sharpens. The sheet is opaque everywhere.
const grained = {timber:0, balk:0, floor:128, planks:128, door:128, barrel:128, lid:128, crate:128};
const joins = new Set(['wall','foot','planks','floor','plaster','daub','barrel']);
/** Reach and strength of the shade in the joints, and the last row with a height of its own. */
const hollows = {wall:[11,.6,1], foot:[11,.6,1], blocks:[16,1,4], stack:[11,.6,1], stone:[15,.9,4], planks:[5,.2], floor:[5,.2], door:[5,.2], barrel:[5,.2], lid:[5,.2], crate:[9,.6],
  plaster:[10,.45,1], daub:[10,.45,1], course:[26,1.5], courseEnd:[22,1,2,40], eave:[26,1.5], eaveEnd:[20,1.2], rope:[8,1]};
const dabs = {course:1, courseEnd:1, eave:1, eaveEnd:1, white:0, pane:3, glass:.8, stone:4, blocks:3.5, stack:2.5, wall:1, foot:1, rope:1, log:1, timber:0, balk:0, planks:0, floor:0, door:0, barrel:0, lid:0, crate:0, rock:5, plaster:1, daub:1};

/**
 * Pieces that come from an image instead, as a grid of equal cells made with tools/cut-pieces.py. They replace
 * the painted ones once loaded. If an image is missing, the painted pieces stay. `calm` (0 to 1) takes out colour
 * and `gain` weighs red, green and blue, because the warm sun of the game strengthens both.
 */
const artwork = {shingle:{file:'roof-shingles.webp', cols:4, rows:3, calm:0, gain:[.79,.78,.79]}};
const artLoaded = new Set();
const loaded = typeof Image==='undefined' ? [] : Object.entries(artwork).map(([id,{file,...art}])=>{
  const image = new Image();
  image.src = new URL('../../../img/textures/'+file,import.meta.url).href;
  const entry = {id,...art,image};
  entry.ready = image.decode().then(()=>{ artLoaded.add(entry); return true; },()=>{ console.warn('Building artwork not found: '+file); return false; });
  return entry;
});
function setArtwork(data,size,{id,cols,rows,calm,gain,image}) {
  const k = size/SHEET, cw = image.naturalWidth/cols, ch = image.naturalHeight/rows;
  for (let i=0;i<cols*rows;i++) {
    const {x,y,w,h} = layout[id+i], pw = Math.round(w*k), ph = Math.round(h*k), canvas = document.createElement('canvas');
    canvas.width = pw; canvas.height = ph;
    const ctx = canvas.getContext('2d',{willReadFrequently:true});
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image,i%cols*cw,Math.floor(i/cols)*ch,cw,ch,0,0,pw,ph);
    const d = ctx.getImageData(0,0,pw,ph).data;
    for (let q=0;q<d.length;q+=4) {
      const grey = d[q]*.3+d[q+1]*.59+d[q+2]*.11;
      for (let m=0;m<3;m++) d[q+m] = lerp(d[q+m],grey,calm)*gain[m];
    }
    place(data,size,d,4,pw,ph,Math.round(x*k),Math.round(y*k),false);
  }
}
/** Copy a finished piece to the sheet with a margin, so distant views do not mix neighbours. */
function place(data,size,from,stride,pw,ph,px,py,wraps,alpha=255) {
  const pad = Math.floor(PAD*size/SHEET);
  for (let j=-pad;j<ph+pad;j++) for (let q=-pad;q<pw+pad;q++) {
    const a = (clamp(j,0,ph-1)*pw+(wraps ? (q+pw)%pw : clamp(q,0,pw-1)))*stride, to = ((py+j)*size+px+q)*4;
    data[to] = from[a]; data[to+1] = from[a+1]; data[to+2] = from[a+2]; data[to+3] = alpha;
  }
}

const kindOf = id => id.replace(/\d+$/,''), ofShingles = kind => /^(course|eave)/.test(kind);
const reliefs = new Map(); // pieces with a relief of their own, for the normal map
/**
 * A normal map for the `kinds` of pieces with a relief. It covers only the part of the sheet that holds them, to save
 * memory, and is laid over the sheet by its offset; outside of it the shader keeps the plain normal, see
 * buildingMaterials. The stone has a map of its own; boards and plaster share one.
 */
function normalTexture(size,anisotropy,kinds) {
  const k = size/SHEET, chosen = [...reliefs].filter(([id])=>kinds.includes(kindOf(id))), all = chosen.map(([id])=>layout[id]), edge = (f,g)=>Math.round(f(...all.map(g))*k);
  const x0 = edge(Math.min,r=>r.x)-PAD, y0 = edge(Math.min,r=>r.y)-PAD, W = edge(Math.max,r=>r.x+r.w)+PAD-x0, H = edge(Math.max,r=>r.y+r.h)+PAD-y0;
  const data = new Uint8Array(W*H*4);
  for (let i=0;i<data.length;i+=4) { data[i] = data[i+1] = 128; data[i+2] = data[i+3] = 255; } // alpha is the height
  for (const [id,{relief:z,height,pw,ph,wraps}] of chosen) {
    const left = Math.round(layout[id].x*k)-x0, top = Math.round(layout[id].y*k)-y0, s = pw/layout[id].w/2;
    const get = (q,j)=>z[clamp(j,0,ph-1)*pw+(wraps ? (q+pw)%pw : clamp(q,0,pw-1))];
    // The margin repeats the edge of the piece, as on the sheet itself, so that mipmaps do not bleed.
    for (let j=-PAD;j<ph+PAD;j++) for (let q=-PAD;q<pw+PAD;q++) {
      const a = wraps ? (q+pw)%pw : clamp(q,0,pw-1), b = clamp(j,0,ph-1);
      let u = (get(a-1,b)-get(a+1,b))*s, v = (get(a,b-1)-get(a,b+1))*s;
      const over = Math.max(1,Math.hypot(u,v)/.58); u /= over; v /= over;
      const l = 127.5/Math.hypot(u,v,1), i = ((j+top)*W+q+left)*4;
      if (j+top<0 || j+top>=H || q+left<0 || q+left>=W) continue;
      data[i] = 127.5+u*l; data[i+1] = 127.5+v*l; data[i+2] = 127.5+l; data[i+3] = height ? 255*clamp(height[b*pw+a]) : 255;
    }
  }
  const map = texture(data,W,anisotropy), tall = TALL*k;
  map.colorSpace = THREE.NoColorSpace;
  map.repeat.set(size/W,tall/H); map.offset.set(-x0/W,-y0/H);
  return map;
}
function paintPieces(data,size,wanted) {
  const k = size/SHEET;
  const shingle = (n,s,t)=>{ // from the sheet itself, so that the boards follow the artwork
    const r = layout['shingle'+n], i = (Math.floor((r.y+t*r.h)*k)*size+Math.floor((r.x+s*r.w)*k))*4;
    return [data[i],data[i+1],data[i+2]];
  };
  for (const [id,{x,y,w,h}] of Object.entries(layout)) {
    const kind = kindOf(id);
    if (!wanted(kind)) continue;
    const rand = mulberry32([...id].reduce((n,c)=>n*31+c.charCodeAt(0)|0,17)>>>0), art = new Canvas(w,h,k,joins.has(kind));
    paintings[kind](art,rand,+id.slice(kind.length),shingle);
    if (dabs[kind]!==0) art.gather(dabs[kind] ?? 3);
    if (art.z && hollows[kind]) art.occlude(...hollows[kind]);
    if (art.relief) reliefs.set(id,{relief:art.relief, height:art.height, pw:art.pw, ph:art.ph, wraps:art.wraps});
    place(data,size,art.d,3,art.pw,art.ph,Math.round(x*k),Math.round(y*k),art.wraps,grained[kind] ?? 255);
  }
}
/** Paint every piece and set it on the sheet. `only` can choose the kinds, for a quick look at a few. */
export function paintSheet(size=SHEET,only=()=>true) {
  const data = new Uint8Array(size*Math.round(size*TALL/SHEET)*4).fill(255);
  paintPieces(data,size,kind=>only(kind) && !ofShingles(kind) && ![...artLoaded].some(art=>art.id===kind));
  for (const art of artLoaded) setArtwork(data,size,art);
  paintPieces(data,size,ofShingles);
  return data;
}

/** Four hanging sprays of ivy on a clear ground. Leaves behind are dark and merge; those in front catch light. */
function paintIvy(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d'), rand = mulberry32(99), cell = size/2;
  const css = c=>`rgb(${c.map(Math.round).join()})`;
  const leaf = (x,y,r,turn,c)=>{
    ctx.save(); ctx.translate(x,y); ctx.rotate(turn);
    const points = [];
    // Five lobes; the notches between them are shallow.
    for (const [a,l,n] of [[0,1,.55],[1.05,.86,.5],[2.05,.62,.42],[-2.05,.62,.42],[-1.05,.86,.5]]) {
      const q = l*(.9+.2*rand());
      points.push([a-.3,n],[a-.12,q*.86],[a,q],[a+.14,q*.84]);
    }
    points.sort((p,q)=>p[0]-q[0]);
    const path = half=>{ ctx.beginPath(); points.forEach(([a,l],i)=>{ if (half && a<-.05) return; const p = [Math.sin(a)*l*r,-Math.cos(a)*l*r]; i ? ctx.lineTo(...p) : ctx.moveTo(...p); }); if (half) ctx.lineTo(0,r*.35); ctx.closePath(); ctx.fill(); };
    ctx.fillStyle = css(c); path();
    ctx.fillStyle = css(mix(c,[78,82,44],.3)); path(true);
    ctx.restore();
  };
  const front = [[176,160,70],[158,146,62],[190,166,78],[146,138,64]];
  for (let k=0;k<4;k++) {
    const cx = (k%2+.5)*cell, cy = (Math.floor(k/2)+.5)*cell, n = 34;
    for (let i=0;i<n;i++) {
      const t = i/n, a = i*2.4+rand(), d = rand()**.8*(1-t*.25)*cell*.36, r = cell*(.1+.035*rand())*(.85+.3*t);
      const c = t<.35 ? mix([66,70,40],[86,88,46],rand()) : mix([104,104,52],front[Math.floor(rand()*4)],step(t,.35,.75));
      leaf(cx+Math.cos(a)*d,cy+Math.sin(a)*d*1.05,r,Math.PI+(rand()-.5)*1.7,c);
    }
  }
  // Carry leaf colour under the clear parts, so the edges do not darken at a distance.
  const image = ctx.getImageData(0,0,size,size), d = image.data;
  for (let i=0;i<d.length;i+=4) if (d[i+3]<250) { const a = d[i+3]/255; d[i] = lerp(92,d[i],a); d[i+1] = lerp(94,d[i+1],a); d[i+2] = lerp(48,d[i+2],a); }
  const out = new Uint8Array(d.buffer.slice(0));
  return out;
}

// Worn edges. Every fragment knows its distance to the nearest hard edges of its face (`rim`, see hardEdges in kit.js).
// A narrow band along them is rubbed down to a paler tone of the same material. Its width wanders and it breaks off
// in places, and a soft glow of the same colour leads into it. Thinner than a pixel, the band fades instead of flickering.
const wornVertex = 'attribute vec4 rim, soft;\nvarying vec4 vRim, vSoft;\nvarying vec3 vSpot, vSun;\n';
const wornNoise = `varying vec4 vRim, vSoft;
varying vec3 vSpot, vSun;
vec3 edgeTone(vec3 n) { return mix(vec3(.86,.74,.7),vec3(1.9,1.78,1.46),smoothstep(-.04,.04,dot(n,vSun))); }
float wornHash(vec3 p) { p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float wornNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
  return mix(mix(mix(wornHash(i),wornHash(i+vec3(1,0,0)),f.x),mix(wornHash(i+vec3(0,1,0)),wornHash(i+vec3(1,1,0)),f.x),f.y),
    mix(mix(wornHash(i+vec3(0,0,1)),wornHash(i+vec3(1,0,1)),f.x),mix(wornHash(i+vec3(0,1,1)),wornHash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
`;
const wornFragment = `
float beam = clamp(1.-diffuseColor.a*4.,0.,1.);
if (diffuseColor.a > .27 && diffuseColor.a < .8) {
  vec2 at = vMapUv*vec2(${SHEET}.,${TALL}.);
  float thin = max(fwidth(at.x),fwidth(at.y)), wood = smoothstep(.12,.26,(diffuseColor.r-diffuseColor.b)/max(diffuseColor.r,.01));
  // Close by, the gaps between boards get a clean border again, which the sheet is too coarse for.
  float l = dot(diffuseColor.rgb,vec3(.3,.6,.1)), close = wood*(1.-smoothstep(.35,.8,thin));
  vec3 clean = mix(vec3(.1,.044,.027),diffuseColor.rgb*max(1.,.09/max(l,.01)),smoothstep(.046,.06,l));
  diffuseColor.rgb = mix(diffuseColor.rgb,clean,close);
}
{
  float d = min(min(vRim.x,vRim.y),min(vRim.z,vRim.w));
  if (d < .09) {
    float broad = wornNoise(vSpot*7.), fine = wornNoise(vSpot*38.), pixel = max(fwidth(d),.0008);
    float width = .003+.026*broad*broad+.012*(fine-.35);
    float band = clamp((width-d)/pixel+.5,0.,1.)*clamp(width/pixel*1.4,0.,1.)*smoothstep(.16,.42,broad);
    float glow = exp(-d*42.)*.3;
    vec3 pale = diffuseColor.rgb*1.3+vec3(.13,.085,.05);
    // Beams have real bevels instead, see bar() in kit.js, and carvedNormal gives their edges a colour.
    diffuseColor.rgb = mix(diffuseColor.rgb,pale,max(band*.8,glow)*smoothstep(.3,.8,raised)*(vSoft==vec4(0.) ? 1.-beam : 0.));
  }
  diffuseColor.a = 1.;
}
`;

// Carved stone. The pieces with a relief are looked at along the line of sight, so that the joints lie behind the stones and
// the near stone hides a part of them. The surface itself stays flat. Far away, where a joint is a pixel wide, this fades out, and
// with reduced effects only the normal map is left.
const DEEP = .034, carvedPieces = ['wall','stack']; // depth of a joint in metres; `wall` joins itself sideways and `stack` upwards
const rectOf = id => { const {x,y,w,h} = layout[id]; return `vec4(${[x/SHEET,y/TALL,w/SHEET,h/TALL].map(v=>v.toFixed(7)).join()})`; };
const carvedHead = 'uniform vec4 reliefPlace, boardPlace;\nuniform sampler2D boardRelief, roundEdge;\n';
const carvedMap = deepest => `
vec2 carvedAt = vMapUv, acrossX = dFdx(vMapUv), acrossY = dFdy(vMapUv);
bool carved = false;
float raised = 1.; // 1 on a stone, 0 at the bottom of a joint
{
  const vec2 sheet = vec2(${SHEET}.,${TALL}.);
  vec4 rects[2] = vec4[2](${carvedPieces.map(rectOf).join()});
  vec3 look = isOrthographic ? vec3(0.,0.,1.) : normalize(vViewPosition);
  mat3 frame = getTangentFrame(-vViewPosition,normalize(vNormal),vMapUv);
  vec3 eye = vec3(dot(frame[0],look),dot(frame[1],look),dot(frame[2],look));
  float coarse = max(length(acrossX*sheet),length(acrossY*sheet)), deep = ${deepest.toFixed(4)}*400.*(1.-smoothstep(2.,5.,coarse));
  for (int i=0;i<2;i++) {
    vec4 r = rects[i];
    vec2 at = (vMapUv-r.xy)/r.zw;
    if (any(lessThan(at,vec2(0.))) || any(greaterThan(at,vec2(1.)))) continue;
    carved = true;
    if (deep<.5) break;
    vec2 way = -eye.xy/max(eye.z,.35)*deep/(sheet*r.zw), here = at, last = at;
    float level = 1., before = 0., under = 0.;
    for (int n=0;n<=20;n++) {
      here = at+way*(1.-level);
      here = i==0 ? vec2(fract(here.x),clamp(here.y,0.,1.)) : vec2(clamp(here.x,0.,1.),fract(here.y));
      under = textureGrad(normalMap,(r.xy+here*r.zw)*reliefPlace.xy+reliefPlace.zw,acrossX*reliefPlace.xy,acrossY*reliefPlace.xy).a-level;
      if (under>=0.) break;
      before = under; level -= 1./20.;
    }
    // Between the last two steps, where the line of sight meets the stone.
    level = max(0.,level+(under>0. ? under/(under-before+1e-4)/20. : 0.));
    here = at+way*(1.-level);
    here = i==0 ? vec2(fract(here.x),clamp(here.y,0.,1.)) : vec2(clamp(here.x,0.,1.),fract(here.y));
    carvedAt = r.xy+here*r.zw;
    raised = level;
    break;
  }
  diffuseColor *= textureGrad(map,carvedAt,acrossX,acrossY);
}
`;
// Roof boards and plaster have only the normal map. Around them it is even, and there the normal stays as it is.
const carvedNormal = `
vec2 onBoards = vMapUv*boardPlace.xy+boardPlace.zw;
vec3 bent = textureGrad(boardRelief,onBoards,acrossX*boardPlace.xy,acrossY*boardPlace.xy).xyz*2.-1.;
bool boarded = !carved && all(greaterThan(onBoards,vec2(0.))) && all(lessThan(onBoards,vec2(1.))) && length(bent.xy)>.012;
vec3 plain = normal;
bool rounded = false;
{
  // The edges of beams are flat in the mesh. A normal map turns the surface over towards each of them, half of the way to the
  // side that lies beyond, so both sides meet in one normal. The rim distances tell where the edges are.
  vec4 reach = abs(vSoft)*.1, rimX = dFdx(vRim), rimY = dFdy(vRim);
  vec3 pointX = dFdx(-vViewPosition), pointY = dFdy(-vViewPosition), a = cross(pointY,plain), b = cross(plain,pointX);
  vec2 at = vMapUv*vec2(${SHEET}.,${TALL}.), atX = acrossX*vec2(${SHEET}.,${TALL}.), atY = acrossY*vec2(${SHEET}.,${TALL}.);
  reach.xy = min(reach.xy,vRim.x+vRim.y); reach.zw = min(reach.zw,vRim.z+vRim.w);
  vec3 sum = plain, tone = vec3(1.);
  float most = 0.;
  // Like the edges of the stones, those of beams are pale where they face the light, up or to the left of the front, and
  // darker where they do not. A bevel has that colour all over, and it runs a little over the sides next to it.
  if (abs(vSoft.x)>.8) { tone = edgeTone(plain); most = 1.; }
  for (int k=0;k<4;k++) {
    if (reach[k]<.002 || vRim[k]>=reach[k]) continue;
    vec4 cut = textureGrad(roundEdge,vec2((at.x+at.y)/256.,vRim[k]/reach[k]),vec2((atX.x+atX.y)/256.,rimX[k]/reach[k]),vec2((atY.x+atY.y)/256.,rimY[k]/reach[k]));
    vec3 lean = cut.xyz*2.-1., towards = -(a*rimX[k]+b*rimY[k])*sign(dot(pointX,a));
    if (dot(towards,towards)<1e-20) continue;
    towards = normalize(towards);
    float share = clamp(lean.x/lean.z,0.,.97);
    sum += share/(1.-share)*(vSoft[k]<0. ? plain*.924+towards*.383 : (plain+towards)*.707)+cross(plain,towards)*lean.y/lean.z;
    rounded = true;
    float lip = .012*cut.a, on = (1.-smoothstep(lip,lip+max(.007,length(vec2(rimX[k],rimY[k]))),vRim[k]))*(vSoft[k]<0. ? 1. : .55);
    if (on>most) { most = on; tone = edgeTone((plain+towards)*.707); }
  }
  if (rounded) normal = normalize(sum);
  diffuseColor.rgb *= mix(vec3(1.),tone,most);
}
if (carved || boarded || rounded) {
  if (rounded) ;
  else if (boarded) normal = normalize(getTangentFrame(-vViewPosition,plain,vMapUv*vec2(${SHEET}.,${TALL}.))*bent);
  else normal = normalize(tbn*(textureGrad(normalMap,carvedAt*reliefPlace.xy+reliefPlace.zw,acrossX*reliefPlace.xy,acrossY*reliefPlace.xy).xyz*2.-1.));
  #if NUM_DIR_LIGHTS > 0
    // Slopes that face the sun shine in full, but those that turn away stay soft, or every joint would be edged in black.
    float fall = dot(plain,directionalLights[0].direction)-dot(normal,directionalLights[0].direction);
    normal = normalize(mix(normal,plain,.6*smoothstep(0.,.25,fall)));
  #endif
}
`;

// Where two parts of a house meet, see joints.js. The shade is a warm brown, and the brushwork below breaks up its outline.
const jointHead = 'uniform sampler2D joints;\nuniform float opened;\nvarying vec2 vJoint;\n';
const jointShade = wood => `
{
  vec2 both = texture2D(joints,vJoint).rg;
  float seen = mix(both.r,both.g,opened), light = dot(diffuseColor.rgb,vec3(.3,.6,.1));
  float least = .27, most = .98;${wood ? `
  // Wood is darker than stone, so the same shade shows less on it. It gets more.
  float brown = smoothstep(.3,.55,(diffuseColor.r-diffuseColor.b)/max(diffuseColor.r,.01)); least += .12*brown; most += .05*brown;` : ''}
  diffuseColor.rgb *= mix(vec3(.27,.20,.19),vec3(1.),smoothstep(least,most,seen+(light-.3)*seen*(1.-seen)));
}
`;

function texture(data,size,anisotropy,high=data.length/4/size) {
  const map = new THREE.DataTexture(data,size,high); // the first row is v = 0, as in atlas.js
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = anisotropy;
  map.needsUpdate = true;
  return map;
}

function edgeTexture() {
  const {data,width,height} = roundedEdge(mulberry32(23)), map = texture(data,width,8,height);
  map.colorSpace = THREE.NoColorSpace; map.wrapS = THREE.RepeatWrapping;
  return map;
}

/** The materials shared by every building in one renderer. */
export function buildingMaterials(reduced,anisotropy=8) {
  const size = reduced ? SHEET/2 : SHEET, leafSize = reduced ? 256 : 512;
  const late = loaded.filter(art=>!artLoaded.has(art)), data = paintSheet(size), map = texture(data,size,anisotropy), leaves = texture(paintIvy(leafSize),leafSize,anisotropy);
  const thatch = texture(paintStraw(reduced ? WIDE/2 : WIDE),reduced ? WIDE/2 : WIDE,anisotropy);
  thatch.wrapS = THREE.RepeatWrapping;
  const forged = paintIron(reduced ? .5 : 1), ironwork = texture(forged.data,forged.width,anisotropy);
  const relief = normalTexture(size,anisotropy,carvedPieces), boards = normalTexture(size,anisotropy,['course','plaster','daub']);
  const rounding = edgeTexture(), placeOf = map=>({value:new THREE.Vector4(map.repeat.x,map.repeat.y,map.offset.x,map.offset.y)});
  const materials = {
    solid:new THREE.MeshLambertMaterial({vertexColors:true, map, normalMap:relief}),
    leaf:new THREE.MeshLambertMaterial({vertexColors:true, map:leaves, side:THREE.DoubleSide, alphaTest:.45}),
    straw:new THREE.MeshLambertMaterial({vertexColors:true, map:thatch, side:THREE.DoubleSide, alphaTest:.5}),
    // Iron that lies on a door. Its soft shadow is part of the painting, so it is blended and leaves no depth.
    iron:new THREE.MeshLambertMaterial({vertexColors:true, map:ironwork, transparent:true, depthWrite:false, alphaTest:.02, polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-2}),
    glow:new THREE.MeshBasicMaterial({vertexColors:true, map, side:THREE.DoubleSide}), // window panes, coals and lamps
    day:new THREE.MeshBasicMaterial({vertexColors:true, map}), // windows seen from inside; whoever draws the house sets its colour by the hour
  };
  const bare = new THREE.DataTexture(new Uint8Array([255,255]),1,1,THREE.RGFormat); // for whatever has no map of its joints
  bare.needsUpdate = true;
  // Shade on a painted building stays open and violet instead of falling to black.
  const open = 'reflectedLight.indirectDiffuse *= vec3(1.42,1.36,1.5);';
  for (const m of [materials.solid,materials.leaf,materials.straw,materials.iron]) m.onBeforeCompile = function(shader) {
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>','#include <lights_fragment_end>\n'+open);
    if (m===materials.solid) {
      shader.vertexShader = wornVertex+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvRim = rim;\nvSoft = soft;\nvSun = normalMatrix*vec3(-.45,.9,.3);\nvSpot = position;');
      shader.fragmentShader = wornNoise+shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>'+wornFragment)
        .replace('#include <map_fragment>',carvedMap(reduced ? 0 : DEEP)).replace('#include <normal_fragment_maps>',carvedNormal);
      shader.fragmentShader = carvedHead+shader.fragmentShader;
      Object.assign(shader.uniforms,{reliefPlace:placeOf(relief), boardPlace:placeOf(boards), boardRelief:{value:boards}, roundEdge:{value:rounding}});
    }
    if (m!==materials.leaf && m!==materials.iron) {
      shader.vertexShader = 'attribute vec2 jointSpot;\nvarying vec2 vJoint;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvJoint = jointSpot;');
      shader.fragmentShader = jointHead+shader.fragmentShader.replace('#include <normal_fragment_begin>',jointShade(m===materials.solid)+'#include <normal_fragment_begin>');
      shader.uniforms.joints = {value:this.joints || bare};
      shader.uniforms.opened = this.opened || {value:0};
    }
    // Leaves and straw are lit by the normal they are given, whichever side is seen.
    if (m!==materials.solid) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  materials.leaf.customProgramCacheKey = ()=>'building-leaf';
  materials.iron.customProgramCacheKey = ()=>'building-iron';
  materials.straw.customProgramCacheKey = ()=>'building-straw';
  materials.solid.customProgramCacheKey = ()=>'building-solid'+(reduced ? '-reduced' : '');
  // Each house has a map of its own joints, so it gets a copy of the material that shares everything else.
  const jointed = (kind,joints,opened) => {
    const from = materials[kind], own = from.clone();
    own.onBeforeCompile = from.onBeforeCompile; own.customProgramCacheKey = from.customProgramCacheKey;
    return Object.assign(own,{joints, opened});
  };
  let disposed = false;
  for (const art of late) art.ready.then(ok=>{ if (ok && !disposed) { setArtwork(data,size,art); if (art.id==='shingle') paintPieces(data,size,ofShingles); map.needsUpdate = true; } });
  return {materials:{...materials, jointed}, dispose() { disposed = true; map.dispose(); bare.dispose(); relief.dispose(); boards.dispose(); rounding.dispose(); leaves.dispose(); thatch.dispose(); ironwork.dispose(); for (const m of Object.values(materials)) m.dispose(); }};
}
