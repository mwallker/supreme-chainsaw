import * as THREE from 'three';
import { mulberry32 } from '../../rng.js';
import { SHEET, TALL, PAD, layout } from './atlas.js';
import { COURSE, END, TOP, strip } from './shingles.js';
import { paintStraw, WIDE } from './straw.js';

// Paints the shared sheet in code from a fixed seed. Nothing here is a material pattern: every shingle, stone,
// board is painted whole, with its own light, shade and worn edge, and one face shows one piece.
// A piece can also come from an image: see `artwork`.
// Pixels are mixed first and then gathered into flat dabs by `gather`, which is what makes it look brushed.

const lerp = (a,b,t) => a+(b-a)*t;
const clamp = (v,a=0,b=1) => v<a ? a : v>b ? b : v;
const step = (v,a,b) => { const t = clamp((v-a)/(b-a)); return t*t*(3-2*t); };
const mix = (a,b,t) => [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];

const table = (()=>{ const r = mulberry32(4711), t = new Float32Array(65536); for (let i=0;i<65536;i++) t[i] = r(); return t; })();
/** Smooth noise, 0 to 1. `wrap` repeats it after that many whole steps in x. */
function noise(x,y,seed=0,wrap=0) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x-xi, fy = y-yi, u = fx*fx*(3-2*fx), v = fy*fy*(3-2*fy);
  const x0 = wrap ? ((xi%wrap)+wrap)%wrap : xi, x1 = wrap ? (x0+1)%wrap : xi+1, y1 = yi+1, s = Math.floor(seed*977);
  // The lattice hash is written out four times because this is the busiest line of the painter.
  const r0 = yi*179+s, r1 = y1*179+s;
  const a = table[(x0*73+r0+((x0*yi)&255)*31)&65535], b = table[(x1*73+r0+((x1*yi)&255)*31)&65535];
  const c = table[(x0*73+r1+((x0*y1)&255)*31)&65535], d = table[(x1*73+r1+((x1*y1)&255)*31)&65535];
  return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v;
}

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
   */
  block(cx,cy,w,h,{round=10,wob=4,grain=26,turn=0,seed=1,soft=1.4,rise=0,bevel=12},color) {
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
      const depth = round-Math.hypot(Math.max(ax,0),Math.max(ay,0))-Math.min(Math.max(ax,ay),0);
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
  smooth(radius) {
    const r = Math.max(1,Math.round(radius*this.k)), {pw,ph,wraps} = this, n = r*2+1;
    let from = this.z;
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
// The stones of one wall, all warm: rose beige, sand, taupe and brown.
const rockTones = [[202,170,146],[208,174,143],[186,159,146],[196,164,141],[172,145,130],[204,172,152]], rockLight = [226,192,158], rockShade = [118,94,88];
const plum = [122,98,94], slate = [104,96,106], warmWood = [152,112,82], tan = [206,156,108], hollow = [52,39,36], woodGap = [62,48,43], woodShade = [84,66,64];

/** Light and shade shift the hue as well: shade goes to violet and light goes to cream. */
const shaded = (base,v,light,dark) => v>0 ? mix(base,light,Math.min(1,v)) : mix(base,dark,Math.min(1,-v));
/** How much a point near the outline faces the light at the upper left: -1 to 1. */
const facing = (x,y,w,h) => {
  const a = clamp(x/w*2,-1,1), b = clamp(y/h*2,-1,1);
  const b2 = b*b, a2 = a*a;
  return -.85*b*Math.abs(b)*b2*b2-.6*a*Math.abs(a)*a2*a2;
};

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
 * others are split into two small ones. Every stone is a crooked, hewn block, lit from the upper left.
 */
function rubble(canvas,rand,{rows,wide,gap=1.5,tall=.12,split=.16,overhang=0}) {
  const W = canvas.w, share = Array.from({length:rows},()=>.78+.44*rand()), sum = share.reduce((a,b)=>a+b,0), lines = [0];
  for (const s of share) lines.push(lines.at(-1)+(canvas.h+overhang)*s/sum);
  const waves = Math.round(W/160), high = (canvas.h+overhang)/rows;
  const line = (i,x)=>lines[i]+(i && i<rows ? high*.17*(noise(x/W*waves,i*7.3,201,waves)-.5)*2 : 0);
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
        const a = ring[k-1], b = ring[k], w = b.x-a.x, two = i<rows-1 && w<wide*1.15 && next.length<Math.ceil(W/900) && rand()<tall;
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
 * Carve one stone inside four corners, given clockwise from the upper left. This writes its relief and its own colour;
 * `relight` adds light and shade afterwards. The sides are nearly straight and the corners worn round. The face is
 * hewn into a few soft planes with bumps and pores, pieces have broken off along the edge and some stones are cracked.
 */
function hewnStone(canvas,rand,corners,gap,base) {
  const {k,pw,ph,d,wraps} = canvas, R = (a,b)=>a+(b-a)*rand(), cx = corners.reduce((s,p)=>s+p[0],0)/4, cy = corners.reduce((s,p)=>s+p[1],0)/4;
  const x0 = Math.min(...corners.map(p=>p[0])), x1 = Math.max(...corners.map(p=>p[0])), y0 = Math.min(...corners.map(p=>p[1])), y1 = Math.max(...corners.map(p=>p[1])), size = Math.min(x1-x0,y1-y0);
  const local = corners.map(p=>[p[0]-cx,p[1]-cy]), flat = local.map((p,i)=>{ const q = local[(i+1)%4], l = Math.hypot(q[0]-p[0],q[1]-p[1]) || 1; return [(q[1]-p[1])/l,-(q[0]-p[0])/l]; });
  const sides = [], side = (n,p,back,turn)=>{ const c = Math.cos(turn), s = Math.sin(turn), m = [n[0]*c-n[1]*s,n[1]*c+n[0]*s]; sides.push([...m,m[0]*p[0]+m[1]*p[1]-back]); };
  local.forEach((p,i)=>{
    const q = local[(i+1)%4], t = R(.25,.75), bend = [lerp(p[0],q[0],t),lerp(p[1],q[1],t)], back = gap*R(.35,.65), u = flat[(i+3)%4], l = Math.hypot(u[0]+flat[i][0],u[1]+flat[i][1]) || 1;
    side(flat[i],bend,back,-R(.01,.07)); side(flat[i],bend,back,R(.01,.07));
    side([(u[0]+flat[i][0])/l,(u[1]+flat[i][1])/l],p,gap*.6+size*(rand()<.3 ? R(.09,.16) : R(.03,.075)),R(-.35,.35));
  });
  const round = R(4,7.5), wide = R(9,15), rise = R(10,15), seed = Math.floor(rand()*900);
  const planes = Array.from({length:4},(_,i)=>{ const a = i*Math.PI/2+R(-.6,.6), m = R(.1,.26); return [Math.cos(a)*m,Math.sin(a)*m,R(.5,size*.07)]; });
  // Broken places: a hollow that starts just outside the edge, wide and shallow or small and deep.
  const breaks = Array.from({length:Math.floor(R(1.2,4.6))},()=>{
    const i = Math.floor(rand()*4), p = local[i], q = local[(i+1)%4], t = rand()<.55 ? R(-.03,.08) : R(.15,.85), big = rand()<.5, out = big ? R(14,34) : R(8,18);
    return [lerp(p[0],q[0],t)+flat[i][0]*out,lerp(p[1],q[1],t)+flat[i][1]*out,out+(big ? R(3,7) : R(1.5,4)),big ? R(.45,.7) : R(.7,1.1),R(.85,1.2)];
  });
  // A crack runs inwards from one side, bends a few times and may fork.
  const cracks = [], crack = (x,y,turn,long,w)=>{
    for (let n=0,steps=3+Math.floor(rand()*3);n<steps;n++) {
      const l = long/steps*R(.7,1.3), a = turn+R(-.75,.75), to = [x+Math.cos(a)*l,y+Math.sin(a)*l], thin = w*(1-.7/steps);
      cracks.push([x,y,...to,w,thin]);
      if (n===1 && rand()<.45) crack(...to,turn+(rand()<.5 ? -1 : 1)*R(.6,1.1),long*.35,thin*.7);
      [x,y] = to; w = thin;
    }
  };
  if (rand()<.25) { const i = Math.floor(rand()*4), t = R(.2,.8), p = local[i], q = local[(i+1)%4]; crack(lerp(p[0],q[0],t),lerp(p[1],q[1],t),Math.atan2(-flat[i][1],-flat[i][0])+R(-.4,.4),size*R(.45,1),R(1.4,2.3)); }
  const second = rockTones[Math.floor(rand()*rockTones.length)], pores = R(.5,.95), z = canvas.z ||= new Float32Array(pw*ph);
  for (let j=Math.max(0,Math.floor((y0-4)*k));j<Math.min(ph,(y1+4)*k);j++) for (let q=Math.floor((x0-4)*k);q<(x1+4)*k;q++) {
    if (!wraps && (q<0 || q>=pw)) continue;
    const x = (q+.5)/k-cx, y = (j+.5)/k-cy, ox = x+(noise(x/27,y/27,seed)-.5)*5, oy = y+(noise(x/27,y/27,seed+2)-.5)*5;
    let near = 1e9, sum = 0;
    for (const s of sides) near = Math.min(near,s[2]-s[0]*ox-s[1]*oy);
    if (near<-3) continue;
    if (near<40) { for (const s of sides) sum += Math.exp((near-s[2]+s[0]*ox+s[1]*oy)/round); near -= round*(Math.log(sum)-.69); } // two cuts share a side
    let depth = near, fresh = 0;
    const t = clamp(near/wide), broad = noise(x/24,y/22,seed+5)-.5, bump = noise(x/10,y/9,seed+6)-.5, grain = noise(x/4,y/3.7,seed+7)-.5;
    let plane = 0;
    for (const p of planes) plane += Math.exp((p[0]*x+p[1]*y-p[2])/1.3);
    const drop = 1.3*Math.log(1+plane); // the planes fall away towards the sides, but never down to the joints
    let h = rise*(1-(1-t)**2)+t*(-6.5*(1-Math.exp(-drop/6.5))+broad*3.2+bump*.8+grain*.28);
    // Pores sit in groups.
    h -= t*1.3*step(noise((x+y*.6)/7,(y-x*.6)/7,seed+8),.74,.92)*step(noise(x/38,y/38,seed+9),pores-.1,pores+.12);
    for (const b of breaks) {
      const l = Math.hypot((x-b[0])*b[4],(y-b[1])/b[4])+(noise(x/11,y/11,seed+11)-.5)*7-b[2], floor = l*b[3];
      if (floor<h) { fresh = Math.max(fresh,clamp((h-floor)/3)); h = floor; depth = Math.min(depth,l); }
    }
    const cover = clamp(depth*k*.7+.5);
    if (cover<=0) continue;
    let gash = 0;
    for (const [ax,ay,bx,by,wa,wb] of cracks) {
      const ux = bx-ax, uy = by-ay, u = clamp(((x-ax)*ux+(y-ay)*uy)/(ux*ux+uy*uy)), w = lerp(wa,wb,u), l = Math.hypot(x-ax-ux*u+bump*3,y-ay-uy*u+broad*3);
      if (l<w+1) gash = Math.max(gash,1-step(l,w*.35,w+.8));
    }
    h -= gash*4;
    // One tone that drifts softly into a second one. Broken places show paler stone, cracks and pores hold dirt.
    let c = mix(base,second,.5*step(noise(x/size*1.6+3,y/size*1.6,seed+12)+bump*.12,.4,.7));
    c = shaded(c,bump*.22+grain*.2+broad*.16+fresh*.16,rockLight,rockShade);
    if (gash) c = mix(c,[84,64,56],gash*.72);
    const o = j*pw+((q%pw)+pw)%pw, i = o*3;
    z[o] += (Math.max(h,0)-z[o])*cover;
    for (let m=0;m<3;m++) d[i+m] += (c[m]-d[i+m])*cover;
  }
}
/** Light the relief from the upper left. Edges turned to the light go cream, those turned away go to warm shade. */
function relight(p,strength=1) {
  const {pw,ph,wraps,k,d} = p, fine = p.z, soft = p.smooth(2.5);
  const slope = (z,q,j,l)=>{
    const a = wraps ? (q-l+pw)%pw : Math.max(0,q-l), b = wraps ? (q+l)%pw : Math.min(pw-1,q+l), u = Math.max(0,j-l)*pw, v = Math.min(ph-1,j+l)*pw;
    return ((z[j*pw+b]-z[j*pw+a])*.5+(z[v+q]-z[u+q])*.85)/(2*l)*k;
  };
  for (let j=0,i=0;j<ph;j++) for (let q=0;q<pw;q++,i+=3) {
    const s = slope(fine,q,j,1)*.45+slope(soft,q,j,2)*.75, on = step(fine[i/3],1,5), v = 2.2*s/(1+1.6*Math.abs(s))*strength*on;
    const to = v>0 ? [255,230,196] : [98,76,72], a = Math.min(.85,v>0 ? v : -v*.8);
    for (let m=0;m<3;m++) d[i+m] += (to[m]-d[i+m])*a;
  }
  return p;
}
/** The ground between the stones: one quiet tone of old mortar, set back behind them. */
function mortar(p) {
  const cols = Math.round(p.w/80);
  return p.fill((x,y)=>[...shaded([100,79,68],(noise(x/p.w*cols,y/80,41,cols)-.5)*.5,stoneLight,stoneShade),0]);
}
/** A breath of moss in the joints, thickest near the foot. It stays off the stones. */
function overgrow(p,amount) {
  const cols = Math.round(p.w/80);
  for (let j=0,i=0;j<p.ph;j++) for (let q=0;q<p.pw;q++,i+=3) {
    const y = (j+.5)/p.k, m = noise((q+.5)/p.k/p.w*cols,y/70,31,cols), a = amount*(1-step(p.z[i/3],.4,2))*step(m,.5-.15*step(y/p.h,.35,1),.85);
    for (let c=0;c<3;c++) p.d[i+c] += (moss[c]*.95-p.d[i+c])*a;
  }
  return p;
}

const paintings = {
  wall(p,rand) {
    return overgrow(relight(rubble(mortar(p),rand,{rows:6,wide:138,overhang:14})),.35);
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
  foot(p,rand) { return overgrow(relight(rubble(mortar(p),rand,{rows:2,wide:150,tall:0,split:0})),.4); },
  blocks(p,rand) { return this.stain(masonry(p.fill((x,y)=>mix(joint,stoneShade,noise(x/30,y/30,3)*.5)),rand,0,p.h,2,105,{gap:4,round:12,wob:4,offset:-20*rand()}),.35); },
  stone(p,rand) { return p.fill(()=>[112,94,78]).block(p.w/2,p.h/2,p.w-4,p.h-4,{round:26,wob:5,seed:rand()*900|0,rise:12,bevel:14},rockPiece(rand,p.w,p.h)); },
  rock(p) {
    return p.fill((x,y)=>{
      const a = noise(x/70,y/60,41), b = noise((x+y)/26,(y-x)/80,42);
      return shaded([150,134,126],(step(a,.35,.6)-.55)*.6+(b-.5)*.3,stoneLight,stoneShade);
    });
  },
  plaster(p) {
    const n = 4;
    return p.fill((x,y)=>{
      const a = noise(x/p.w*n,y/70,51,n), b = noise(x/p.w*n*2+y/60,y/26,52,0);
      return shaded([196,170,140],(a-.5)*.7+(b-.5)*.22-.3*step(y/p.h,.8,1),[224,200,168],[134,112,102]);
    });
  },
  // Limewash on clay: broad strokes of the trowel, rain marks at the foot and a few places where it has come off.
  daub(p) {
    const n = 4;
    return p.fill((x,y)=>{
      const u = x/p.w, v = y/p.h*680; // the piece is squeezed, so measure its height like its width
      const broad = noise(u*n,v/150,61,n), stroke = noise(u*n*3+v/210,v/38,62,0), fine = noise(u*n*8,v/16,63,n*8), join = step(Math.min(u,1-u),0,.06);
      let c = shaded([226,192,146],(broad-.5)*.75+(stroke-.5)*.42*join+(fine-.5)*.12-.42*step(v+(broad-.5)*160,520,680)-.3*(1-step(v,0,110)),[250,224,178],[160,120,92]);
      const worn = noise(u*n*1.5,v/105,64,n*1.5)+(noise(u*n*6,v/26,65,n*6)-.5)*.22;
      c = mix(c,[250,226,184],.5*step(worn,.77,.81)); // the broken edge catches the light
      return mix(c,shaded([176,134,94],(fine-.5)*.9+(stroke-.5)*.4,tan,[128,92,68]),.75*step(worn,.81,.85));
    });
  },
  shingle(p,rand) {
    const w = p.w, h = p.h;
    p.fill(()=>woodGap);
    return p.block(w/2,h/2-8,w-6,h+12,{round:15,wob:3.2,seed:rand()*900|0},woodPiece(rand,w,h,{front:1,cover:.55,crack:.4}));
  },
  // Two views of the solid boards in shingles.js. `paint(n,s,t)` reads the artwork of a shingle.
  course(p,rand,i,paint,kind='course') {
    const list = strip(kind,i), m = p.w; // sheet units to a metre
    return p.fill((px,py)=>{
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
      return [c[0],c[1],c[2],z*m];
    });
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
      if (kind==='course' && h<.085) z = .1; // the course below
      return [c[0],c[1],c[2],z*m];
    });
  },
  eave(p,rand,i,paint) { return this.course(p,rand,i,paint,'eave'); },
  eaveEnd(p,rand,i,paint) { return this.courseEnd(p,rand,i,paint,'eave'); },
  timber(p,rand) {
    // Painted lying down: x runs along the grain.
    const base = mix(mix([164,122,88],[142,108,86],rand()),plum,.2*rand()), look = woodPiece(rand,p.h,p.w,{base,crack:.45,rimlight:.95});
    const nick = Array.from({length:3},()=>rand()*p.w);
    return p.fill(()=>woodShade).block(p.w/2,p.h/2,p.w+20,p.h+3,{round:6,wob:3,grain:44,seed:rand()*900|0},(x,y,depth,gx,gy)=>{
      const c = look(y,x,depth,gy,gx);
      const lit = 1-step(y+p.h/2,3,9+6*noise(gx/40,1,7)), broken = step(noise(gx/46,2,9),.3,.5);
      const cut = nick.some(n=>Math.abs(gx+p.w/2-n-gy*.3)<2.2 && gy<-p.h*.1);
      return cut ? mix(c,woodGap,.6) : mix(c,tan,lit*broken*.7);
    });
  },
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
  boards(p,rand,n,options) {
    p.fill(()=>woodGap);
    const w = p.w/n;
    for (let i=0;i<n;i++) p.block(w*(i+.5),p.h/2,w-3.5,p.h+20,{round:4,wob:2,grain:50,seed:rand()*900|0,rise:7,bevel:7},
      woodPiece(rand,w,p.h,{base:mix(mix([138,106,86],plum,rand()*.7),slate,.3*rand()),crack:.6,rimlight:.6,...options}));
    return p;
  },
  planks(p,rand) { return this.boards(p,rand,8); },
  floor(p,rand) {
    // Boards run along x; each row is broken by one joint.
    p.fill(()=>woodGap);
    const rows = 8, h = p.h/rows;
    for (let i=0;i<rows;i++) { const from = rand()*p.w;
      for (const [a,l] of [[0,.45+.15*rand()]].flatMap(([a,l])=>[[a,l],[l,1-l]])) {
        const w = l*p.w, look = woodPiece(rand,h,w,{base:mix([158,122,92],plum,.35*rand()),crack:.4,rimlight:.35});
        p.block((from+(a+l/2)*p.w)%p.w,h*(i+.5),w-3,h-2.5,{round:4,wob:1.6,seed:rand()*900|0,rise:6,bevel:6},(x,y,depth,gx,gy)=>look(y,x,depth,gy,gx));
      } }
    return p;
  },
  door(p,rand) {
    this.boards(p,rand,5,{});
    for (const y of [.2,.76]) p.block(p.w/2-8,p.h*y,p.w-24,30,{round:5,wob:2,seed:rand()*900|0,rise:14,bevel:3},(x,y,depth,gx,gy)=>{
      const lit = step(-y,3,12), v = noise(gx/24,gy/12,61);
      return mix(mix([70,64,68],[98,88,88],v*.6),[150,132,120],lit*.45*step(v,.35,.6));
    });
    return p;
  },
  edge(p) { return p.fill((x,y)=>shaded([158,116,84],(noise(x/9,y/60,71)-.5)*.9-.5*step(y/p.h,.45,1)+.3*(1-step(y/p.h,0,.3)),tan,woodShade)); },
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
    this.boards(p,rand,10,{crack:.2});
    for (const [y,h] of [[.14,20],[.36,18],[.68,18],[.9,20]]) for (let j=0,i=0;j<p.ph;j++) for (let q=0;q<p.pw;q++,i+=3) {
      const d = Math.abs((j+.5)/p.k-y*p.h), v = noise((q+.5)/p.k/p.w*12,y*9,111,12);
      if (d<h/2) { const c = mix([92,86,88],[160,146,136],(j+.5)/p.k<y*p.h-h*.1 ? .25+.5*v : .1*v); for (let m=0;m<3;m++) p.d[i+m] = c[m]; }
      else if ((j+.5)/p.k>y*p.h && d<h/2+5) for (let m=0;m<3;m++) p.d[i+m] = lerp(p.d[i+m],woodGap[m],.5);
    }
    return p;
  },
  lid(p,rand) { return this.boards(p,rand,4,{crack:.2}); },
  crate(p,rand) {
    this.boards(p,rand,4,{crack:.4});
    const bar = (x,y,w,h,upright)=>{ const look = woodPiece(rand,24,p.w,{base:[158,118,86],rimlight:1,crack:0});
      p.block(x+2,y+4,w,h,{round:3,wob:2,seed:3},()=>[...woodGap,.6]);
      p.block(x,y,w,h,{round:4,wob:2,seed:rand()*900|0,rise:16,bevel:4},(a,b,depth,gx,gy)=>upright ? look(a,b,depth,gx,gy) : look(b,a,depth,gy,gx)); };
    bar(p.w/2,14,p.w,25); bar(p.w/2,p.h-14,p.w,25); bar(14,p.h/2,25,p.h,true); bar(p.w-14,p.h/2,25,p.h,true);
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
  // Four small panes behind their bars: hot and pale low in the middle.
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
const joins = new Set(['wall','foot','planks','floor','plaster','daub','barrel']);
/** Reach and strength of the shade in the joints, and the last row with a height of its own. */
const hollows = {wall:[11,.6,1.2], foot:[11,.65,1.2], blocks:[16,1,4], stone:[15,.9,4], planks:[12,1.3], floor:[12,1.2], door:[14,1.2], barrel:[12,1.2], lid:[10,1.2], crate:[16,1.2],
  course:[26,1.5], courseEnd:[22,1,2,40], eave:[26,1.5], eaveEnd:[20,1.2], rope:[8,1]};
const dabs = {course:1, courseEnd:1, eave:1, eaveEnd:1, white:0, pane:3, stone:4, blocks:3.5, wall:1, foot:1, rope:1, log:1, rock:5, plaster:5, daub:2};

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
function place(data,size,from,stride,pw,ph,px,py,wraps) {
  const pad = Math.floor(PAD*size/SHEET);
  for (let j=-pad;j<ph+pad;j++) for (let q=-pad;q<pw+pad;q++) {
    const a = (clamp(j,0,ph-1)*pw+(wraps ? (q+pw)%pw : clamp(q,0,pw-1)))*stride, to = ((py+j)*size+px+q)*4;
    data[to] = from[a]; data[to+1] = from[a+1]; data[to+2] = from[a+2];
  }
}

const kindOf = id => id.replace(/\d+$/,''), ofShingles = kind => /^(course|eave)/.test(kind);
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
    place(data,size,art.d,3,art.pw,art.ph,Math.round(x*k),Math.round(y*k),art.wraps);
  }
}
/** Paint every piece and set it on the sheet. */
export function paintSheet(size=SHEET) {
  const data = new Uint8Array(size*Math.round(size*TALL/SHEET)*4).fill(255);
  paintPieces(data,size,kind=>!ofShingles(kind) && ![...artLoaded].some(art=>art.id===kind));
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
const wornVertex = 'attribute vec4 rim;\nvarying vec4 vRim;\nvarying vec3 vSpot;\n';
const wornNoise = `varying vec4 vRim;
varying vec3 vSpot;
float wornHash(vec3 p) { p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float wornNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
  return mix(mix(mix(wornHash(i),wornHash(i+vec3(1,0,0)),f.x),mix(wornHash(i+vec3(0,1,0)),wornHash(i+vec3(1,1,0)),f.x),f.y),
    mix(mix(wornHash(i+vec3(0,0,1)),wornHash(i+vec3(1,0,1)),f.x),mix(wornHash(i+vec3(0,1,1)),wornHash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
`;
const wornFragment = `
{
  float d = min(min(vRim.x,vRim.y),min(vRim.z,vRim.w));
  if (d < .09) {
    float broad = wornNoise(vSpot*7.), fine = wornNoise(vSpot*38.), pixel = max(fwidth(d),.0008);
    float width = .003+.026*broad*broad+.012*(fine-.35);
    float band = clamp((width-d)/pixel+.5,0.,1.)*clamp(width/pixel*1.4,0.,1.)*smoothstep(.16,.42,broad);
    float glow = exp(-d*42.)*.3;
    vec3 pale = diffuseColor.rgb*1.3+vec3(.13,.085,.05);
    diffuseColor.rgb = mix(diffuseColor.rgb,pale,max(band*.8,glow));
  }
}
`;

function texture(data,size,anisotropy) {
  const map = new THREE.DataTexture(data,size,data.length/4/size); // the first row is v = 0, as in atlas.js
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = anisotropy;
  map.needsUpdate = true;
  return map;
}

/** The four materials shared by every building in one renderer. */
export function buildingMaterials(reduced,anisotropy=8) {
  const size = reduced ? SHEET/2 : SHEET, leafSize = reduced ? 256 : 512;
  const late = loaded.filter(art=>!artLoaded.has(art)), data = paintSheet(size), map = texture(data,size,anisotropy), leaves = texture(paintIvy(leafSize),leafSize,anisotropy);
  const thatch = texture(paintStraw(reduced ? WIDE/2 : WIDE),reduced ? WIDE/2 : WIDE,anisotropy);
  thatch.wrapS = THREE.RepeatWrapping;
  const materials = {
    solid:new THREE.MeshLambertMaterial({vertexColors:true, map}),
    leaf:new THREE.MeshLambertMaterial({vertexColors:true, map:leaves, side:THREE.DoubleSide, alphaTest:.45}),
    straw:new THREE.MeshLambertMaterial({vertexColors:true, map:thatch, side:THREE.DoubleSide, alphaTest:.5}),
    glow:new THREE.MeshBasicMaterial({vertexColors:true, map, side:THREE.DoubleSide}), // window panes, coals and lamps
  };
  // Shade on a painted building stays open and violet instead of falling to black.
  const open = 'reflectedLight.indirectDiffuse *= vec3(1.42,1.36,1.5);';
  for (const m of [materials.solid,materials.leaf,materials.straw]) m.onBeforeCompile = shader=>{
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>','#include <lights_fragment_end>\n'+open);
    if (m===materials.solid) {
      shader.vertexShader = wornVertex+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvRim = rim;\nvSpot = position;');
      shader.fragmentShader = wornNoise+shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>'+wornFragment);
    }
    // Leaves and straw are lit by the normal they are given, whichever side is seen.
    if (m!==materials.solid) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  materials.leaf.customProgramCacheKey = materials.straw.customProgramCacheKey = ()=>'building-leaf';
  materials.solid.customProgramCacheKey = ()=>'building-solid';
  let disposed = false;
  for (const art of late) art.ready.then(ok=>{ if (ok && !disposed) { setArtwork(data,size,art); if (art.id==='shingle') paintPieces(data,size,ofShingles); map.needsUpdate = true; } });
  return {materials, dispose() { disposed = true; map.dispose(); leaves.dispose(); thatch.dispose(); for (const m of Object.values(materials)) m.dispose(); }};
}
