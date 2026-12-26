import { mulberry32, vnoise } from '../../rng.js';
import { blur } from './rock-face.js';

// The faces of crystals, cut and painted like the rock of the walls in rock-face.js: first a relief, then short strokes of a brush, and the light
// that gets there. No DOM and no THREE, so a test can read it.

const clamp = (v,a = 0,b = 1) => Math.max(a,Math.min(b,v)), ramp = (v,a,b) => { const t = clamp((v-a)/(b-a)); return t*t*(3-2*t); };

/** Where the faces lie on their sheet, from 0 to 1 as [x, y, width, height]: long sides of a crystal, and the triangles of its point. */
export const SIDES = Array.from({length:8},(_,i)=>[i/8,0,1/8,1/2]), TIPS = Array.from({length:8},(_,i)=>[i%4/4,1/2+Math.floor(i/4)/4,1/4,1/4]);

/** Short dabs along `way(k)`, an angle, whose one edge is lighter. `long` and `thick` are ranges in texels. */
export function dabs(N,random,count,long,thick,way,free = null) {
  const mask = N-1, paint = new Float32Array(N*N), between = ([a,b]) => a+(b-a)*random();
  for (let n=0;n<count;n++) {
    const cx = random()*N|0, cy = random()*N|0, turn = way(cy*N+cx), c = Math.cos(turn), s = Math.sin(turn), big = n<count*.3 ? 1 : .6;
    const l = between(long)*big, w = between(thick)*big, up = 2*random()-1, rim = Math.ceil(l);
    for (let j=-rim;j<=rim;j++) for (let i=-rim;i<=rim;i++) {
      const a = Math.abs(i*c+j*s)/l, b = (j*c-i*s)/w, d = a*a*a+b*b;
      if (d>=1) continue;
      const k = ((cy+j)&mask)*N+((cx+i)&mask);
      if (free && free[k]!==free[cy*N+cx]) continue; // a stroke ends with its face
      paint[k] += (up*(1+.25*b)-paint[k])*Math.min(1,2.4*(1-d))*.62;
    }
  }
  return paint;
}

/** From a relief in texels to bytes: how it leans, the light on edges and in hollows, and the tone. */
export function finish(h,N,tone,{edge = 1,hollow = 1,wide = 12} = {}) {
  const mask = N-1, fine = blur(h,N,1,1), near = blur(h,N,Math.max(1,Math.round(N/340))), far = blur(h,N,Math.round(wide*N/1024)), data = new Uint8Array(N*N*4), byte = v => Math.round(clamp(v,0,255));
  for (let j=0;j<N;j++) for (let i=0;i<N;i++) {
    const k = j*N+i, dx = (fine[j*N+((i+1)&mask)]-fine[j*N+((i-1)&mask)])/2, dy = (fine[((j+1)&mask)*N+i]-fine[((j-1)&mask)*N+i])/2, l = Math.hypot(dx,dy,1);
    const close = fine[k]-near[k], out = h[k]-far[k];
    data[k*4] = byte(128-127*dx/l); data[k*4+1] = byte(128-127*dy/l);
    data[k*4+2] = byte(128+(close>0 ? 85*edge : 95*hollow)*close+(out>0 ? 9*edge : 16*hollow)*out);
    data[k*4+3] = byte(128+tone[k]*100);
  }
  return data;
}

/**
 * The sheet of crystal faces. Each has a few flat planes that meet at a slant, edges worn and chipped by hand, and long shards of light and dark
 * inside: sharp on one side and lost on the other, as a painter shows that one looks into the stone. Four bytes for each texel, as in `rockFace`.
 */
export function gemFaces({size = 1024, seed = 11} = {}) {
  const N = size, unit = N/1024, random = mulberry32(seed), between = (a,b) => a+(b-a)*random(), h = new Float32Array(N*N).fill(-6*unit), tone = new Float32Array(N*N), own = new Uint8Array(N*N);
  [...SIDES,...TIPS].forEach(([u,v,w,t],number)=>{
    const tip = number>=SIDES.length, W = w*N, H = t*N, x0 = Math.round(u*N), y0 = Math.round(v*N), slant = Math.hypot(H,W/2);
    /** How far a point is inside of each border: left, right, foot, and the head of a side. */
    const inside = tip ? (x,y) => [(x*H-y*W/2)/slant,((W-x)*H-y*W/2)/slant,y] : (x,y) => [x,W-x,y,H-y];
    const planes = Array.from({length:4},()=>({a:between(-.24,.24),b:between(-.07,.07),x:W*between(.25,.75),y:H*between(.2,.8),c:between(0,2.5)*unit}));
    const chips = [];
    for (let n=0;n<(tip ? 7 : 13);n++) chips.push({side:Math.floor(random()*(tip ? 3 : 2.5)),at:between(.04,.96),long:between(9,34)*unit,reach:between(6,17)*unit,deep:between(2.5,6)*unit});
    const shards = Array.from({length:tip ? 5 : 11},(_,n)=>({x:W*between(.05,.95),y:H*between(-.05,1),turn:between(.06,.42)*(random()<.5 ? 1 : -1),long:between(.16,.46)*H,fade:between(.25,.9)*W,much:between(.45,1.1)*(n%2 ? 1 : -.8),side:random()<.5 ? 1 : -1}));
    const steps = Array.from({length:random()<(tip ? .3 : .6) ? 1 : 0},()=>({y:H*between(.15,.85),lean:between(.5,1.3)*(random()<.5 ? 1 : -1),high:between(.8,1.8)*unit}));
    for (let j=0;j<H;j++) for (let i=0;i<W;i++) {
      const x = i+.5, y = j+.5, k = (y0+j)*N+x0+i, d = inside(x,y), least = Math.min(...d);
      if (least<0) continue;
      own[k] = number+1;
      let v = Infinity;
      for (const p of planes) v = Math.min(v,p.a*(x-p.x)+p.b*(y-p.y)+p.c);
      for (const s of steps) if (y>s.y+s.lean*(x-W/2)) v -= s.high; // where a layer broke off
      // The edge is worn: a narrow bevel whose width changes from cut to cut.
      const rim = (3.5+7*vnoise(x/(26*unit)+number*9,y/(26*unit),seed)**2)*unit;
      if (least<rim) v -= (rim-least)*.75;
      for (const c of chips) {
        const long = c.side===2 ? x : y, whole = c.side===2 ? W : H, off = Math.abs(long-c.at*whole)/c.long;
        if (off<1.6) v = Math.min(v,c.deep*(d[c.side]/c.reach-1)+c.deep*1.1*off+planes[0].c);
      }
      h[k] = v;
      let t = 0;
      for (const s of shards) {
        const dx = x-s.x, dy = y-s.y, a = Math.sin(s.turn), b = Math.cos(s.turn), along = Math.abs(dx*a+dy*b)/s.long, away = (dx*b-dy*a)*s.side;
        if (along<1 && away>-1.2*unit) t += s.much*clamp(1+away/(1.2*unit))*(1-ramp(away,0,s.fade))*(1-ramp(along,.55,1));
      }
      tone[k] = clamp(t,-1,1)*.85+.10*(vnoise(x/(50*unit),y/(120*unit),seed+number)-.5);
    }
  });
  const paint = dabs(N,random,5200,[14*unit,40*unit],[2.6*unit,6.5*unit],()=>Math.PI/2+between(-.22,.22),own);
  for (let k=0;k<h.length;k++) { h[k] += .28*unit*paint[k]; tone[k] += .16*paint[k]; }
  if (unit!==1) for (let k=0;k<h.length;k++) h[k] /= unit;
  return finish(h,N,tone,{edge:1.15,hollow:.8});
}
