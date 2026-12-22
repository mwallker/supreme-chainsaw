import * as THREE from 'three';
import { mulberry32 } from '../../rng.js';
import { SHEET, PAD, layout } from './atlas.js';

// Paints the shared sheet in code from a fixed seed. Nothing here is a material pattern: every shingle, stone,
// board and bundle of straw is painted whole, with its own light, shade and worn edge, and one face shows one piece.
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
  }
  fill(color) {
    for (let j=0,i=0;j<this.ph;j++) for (let q=0;q<this.pw;q++,i+=3) {
      const c = color((q+.5)/this.k,(j+.5)/this.k);
      this.d[i] = c[0]; this.d[i+1] = c[1]; this.d[i+2] = c[2];
    }
    return this;
  }
  /**
   * One piece: a rounded block w by h around (cx,cy) whose outline wanders by `wob` units. `color` gets the
   * position in the piece from its middle, and the depth inside the outline. It returns [r,g,b,alpha].
   */
  block(cx,cy,w,h,{round=10,wob=4,grain=26,turn=0,seed=1,soft=1.4},color) {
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
}

// ---- palette, taken from the reference sheets
const stoneBase = [168,143,122], stoneLight = [222,192,158], stoneShade = [112,98,102], joint = [104,84,70], moss = [128,122,66];
const plum = [122,98,94], slate = [104,96,106], warmWood = [152,112,82], tan = [206,156,108], woodGap = [62,48,43], woodShade = [84,66,64];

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
function masonry(canvas,rand,y0,y1,rows,wide,{gap=5,round=13,wob=4.5,lost=0,offset}={}) {
  const share = Array.from({length:rows},()=>.8+.4*rand()), sum = share.reduce((a,b)=>a+b,0);
  let y = y0;
  for (const part of share) {
    const h = (y1-y0)*part/sum, widths = [];
    for (let total=0;total<canvas.w-wide*.3;) { const w = wide*(.7+.65*rand()); widths.push(w); total += w; }
    const k = canvas.w/widths.reduce((a,b)=>a+b,0);
    let x = canvas.wraps ? rand()*canvas.w : offset || 0;
    for (const raw of widths) {
      const w = raw*k-gap, hh = h-gap+(rand()-.5)*h*.1, look = rockPiece(rand,w,hh), fade = Math.floor(rand()*900);
      canvas.block((x+raw*k/2)%canvas.w,y+h/2+(rand()-.5)*4,w,hh,{round:round*(.7+.6*rand()),wob,seed:fade,turn:(rand()-.5)*.05},(px,py,depth,gx,gy)=>{
        const c = look(px,py,depth,gx,gy);
        // Render still covers part of the wall, so some outlines are lost.
        return lost ? [...c,1-lost*step(noise(gx/60,gy/50,fade+2),.55,.72)] : c;
      });
      x += raw*k;
    }
    y += h;
  }
  return canvas;
}

const paintings = {
  wall(p,rand) {
    const cols = Math.round(p.w/80);
    p.fill((x,y)=>{
      const broad = noise(x/p.w*cols,y/80,1,cols), fine = noise(x/p.w*cols*4,y/22,2,cols*4);
      return mix(mix([158,134,112],[192,162,130],broad),stoneShade,.32*(1-broad)+.1*fine);
    });
    masonry(p,rand,2,p.h+14,6,150,{gap:7,round:26,wob:7,lost:.85});
    // Joints: thin, soft and broken, darker to the lower right of a stone. Moss gathers at the foot.
    return this.stain(p,.5);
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
  foot(p,rand) { return this.stain(masonry(p.fill(()=>joint),rand,0,p.h,2,130,{gap:6,round:20,wob:5}),.6); },
  blocks(p,rand) { return this.stain(masonry(p.fill((x,y)=>mix(joint,stoneShade,noise(x/30,y/30,3)*.5)),rand,0,p.h,2,105,{gap:4,round:12,wob:4,offset:-20*rand()}),.35); },
  stone(p,rand) { return p.fill(()=>[112,94,78]).block(p.w/2,p.h/2,p.w-4,p.h-4,{round:26,wob:5,seed:rand()*900|0},rockPiece(rand,p.w,p.h)); },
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
  shingle(p,rand) {
    const w = p.w, h = p.h;
    p.fill(()=>woodGap);
    return p.block(w/2,h/2-8,w-6,h+12,{round:15,wob:3.2,seed:rand()*900|0},woodPiece(rand,w,h,{front:1,cover:.55,crack:.4}));
  },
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
  boards(p,rand,n,options) {
    p.fill(()=>woodGap);
    const w = p.w/n;
    for (let i=0;i<n;i++) p.block(w*(i+.5),p.h/2,w-3.5,p.h+20,{round:4,wob:2,grain:50,seed:rand()*900|0},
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
        p.block((from+(a+l/2)*p.w)%p.w,h*(i+.5),w-3,h-2.5,{round:4,wob:1.6,seed:rand()*900|0},(x,y,depth,gx,gy)=>look(y,x,depth,gy,gx));
      } }
    return p;
  },
  door(p,rand) {
    this.boards(p,rand,5,{});
    for (const y of [.2,.76]) p.block(p.w/2-8,p.h*y,p.w-24,30,{round:5,wob:2,seed:rand()*900|0},(x,y,depth,gx,gy)=>{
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
  // A combed bundle: broad overlapping touches of straw, dark where the next course covers them.
  thatch(p,rand) {
    const tones = [[196,142,80],[182,128,74],[206,154,90],[170,118,72],[164,134,78],[178,112,72]];
    const seed = rand()*900|0;
    p.fill((x,y)=>mix([150,102,62],[182,130,76],noise(x/40,y/120,seed)));
    for (let i=0;i<26;i++) {
      const t = i/26, y = lerp(-10,p.h*.93,t)+(rand()-.5)*26, x = rand()*p.w, w = 40+44*rand(), h = 90+70*rand();
      const c = tones[Math.floor(rand()*(rand()<.75 ? 4 : 6))], own = rand()*900|0, lit = .25+.5*rand();
      p.block(x,y,w,h,{round:w*.46,wob:7,grain:30,turn:(rand()-.5)*.34,seed:own},(px,py,depth,gx,gy)=>{
        const s = py/h+.5, v = (noise(px/7,gy/90,own+1)-.5)*.35+(noise(px/22,gy/70,own+2)-.5)*.4;
        const tip = step(s,.72,1)*(1-step(depth,1,9))*step(noise(gx/14,gy/14,own+3),.35,.6);
        return [...shaded(c,v+tip*lit-.25*(1-step(depth,0,5))*(px>0 ? 1 : 0),[238,192,122],[116,76,52]),step(s,.02,.4)*.95];
      });
    }
    return p.fillOver((x,y)=>[[96,64,48],.62*(1-step(y/p.h+(noise(x/30,1,seed)-.5)*.12,.1,.42))]);
  },
  thatchEnds(p) { return p.fill((x,y)=>shaded([162,110,64],(noise(x/7,y/50,91)-.5)*1.1-.7*step(y/p.h,.3,1)+.15,[222,170,102],[92,60,44])); },
  thatchRoll(p,rand) {
    // Straw lies along the roll (x); two cords pinch it.
    p.fill((x,y)=>mix([128,88,58],[158,112,68],noise(x/90,y/20,101)));
    for (let i=0;i<34;i++) {
      const own = rand()*900|0, c = mix([176,124,74],[150,104,66],rand()), w = 110+90*rand(), h = 24+22*rand();
      p.block(rand()*p.w,rand()*p.h,w,h,{round:h*.45,wob:5,turn:(rand()-.5)*.2,seed:own},(x,y)=>
        [...shaded(c,(noise(x/80,y/6,own)-.5)*.6+.25*step(-y,h*.1,h*.5),[226,176,108],[104,70,50]),.9]);
    }
    for (const x of [.27]) p.block(p.w*x,p.h/2,20,p.h+30,{round:4,wob:3,seed:5},(px,py)=>mix([74,56,48],[128,98,74],step(-px,0,8)*step(noise(px/9,(py+px)/9,103),.4,.6)));
    return p;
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
      p.block(x,y,w,h,{round:4,wob:2,seed:rand()*900|0},(a,b,depth,gx,gy)=>upright ? look(a,b,depth,gx,gy) : look(b,a,depth,gy,gx)); };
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
const joins = new Set(['wall','foot','planks','floor','plaster','thatchRoll','barrel']);
const dabs = {white:0, pane:3, stone:4, blocks:3.5, wall:4.5, foot:4, thatch:4, thatchRoll:3.5, rock:5, plaster:5};

/**
 * Pieces that come from an image instead, as a grid of equal cells made with tools/cut-pieces.py. They replace
 * the painted ones once loaded. If an image is missing, the painted pieces stay. `calm` (0 to 1) takes out colour
 * and `gain` weighs red, green and blue, because the warm sun of the game strengthens both.
 */
const artwork = {shingle:{file:'roof-shingles.webp', cols:4, rows:3, calm:.16, gain:[.88,.95,.97]}};
const loaded = typeof Image==='undefined' ? [] : Object.entries(artwork).map(([id,{file,...art}])=>{
  const image = new Image();
  image.src = new URL('../../../img/textures/'+file,import.meta.url).href;
  return {id,...art,image,ready:image.decode().then(()=>true,()=>{ console.warn('Building artwork not found: '+file); return false; })};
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

/** Paint every piece and set it on the sheet. */
export function paintSheet(size=SHEET) {
  const k = size/SHEET, data = new Uint8Array(size*size*4).fill(255);
  for (const [id,{x,y,w,h}] of Object.entries(layout)) {
    const kind = id.replace(/\d+$/,''), rand = mulberry32([...id].reduce((n,c)=>n*31+c.charCodeAt(0)|0,17)>>>0);
    const art = new Canvas(w,h,k,joins.has(kind));
    paintings[kind](art,rand);
    if (dabs[kind]!==0) art.gather(dabs[kind] ?? 3);
    place(data,size,art.d,3,art.pw,art.ph,Math.round(x*k),Math.round(y*k),art.wraps);
  }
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

function texture(data,size,anisotropy) {
  const map = new THREE.DataTexture(data,size,size); // the first row is v = 0, as in atlas.js
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = anisotropy;
  map.needsUpdate = true;
  return map;
}

/** The three materials shared by every building in one renderer. */
export function buildingMaterials(reduced,anisotropy=8) {
  const size = reduced ? SHEET/2 : SHEET, leafSize = reduced ? 256 : 512;
  const data = paintSheet(size), map = texture(data,size,anisotropy), leaves = texture(paintIvy(leafSize),leafSize,anisotropy);
  const materials = {
    solid:new THREE.MeshLambertMaterial({vertexColors:true, map}),
    leaf:new THREE.MeshLambertMaterial({vertexColors:true, map:leaves, side:THREE.DoubleSide, alphaTest:.45}),
    glow:new THREE.MeshBasicMaterial({vertexColors:true, map, side:THREE.DoubleSide}), // window panes, coals and lamps
  };
  // Shade on a painted building stays open and violet instead of falling to black.
  const open = 'reflectedLight.indirectDiffuse *= vec3(1.42,1.36,1.5);';
  for (const m of [materials.solid,materials.leaf]) m.onBeforeCompile = shader=>{
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>','#include <lights_fragment_end>\n'+open);
    // Leaves are lit by the normal they are given, whichever side is seen.
    if (m===materials.leaf) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  materials.leaf.customProgramCacheKey = ()=>'building-leaf';
  materials.solid.customProgramCacheKey = ()=>'building-solid';
  let disposed = false;
  for (const art of loaded) art.ready.then(ok=>{ if (ok && !disposed) { setArtwork(data,size,art); map.needsUpdate = true; } });
  return {materials, dispose() { disposed = true; map.dispose(); leaves.dispose(); for (const m of Object.values(materials)) m.dispose(); }};
}
