import { mulberry32 } from '../../rng.js';
import { dabs, finish } from './gem-face.js';

// The surface of dripstone, carved and painted like the faces of crystals in gem-face.js. No DOM and no THREE, so a test can read it.

const TURN = Math.PI*2;

/**
 * Water ran down here for ages: ribs side by side, each of drops that hang over the one below, with dark grooves between them. The sheet goes once around a
 * stone and repeats both ways without a seam. Four bytes for each texel, as in `rockFace`. The first row is the lowest.
 */
export function dripFace({size = 1024, seed = 23, ribs = 11} = {}) {
  const N = size, unit = N/1024, random = mulberry32(seed), between = (a,b) => a+(b-a)*random(), h = new Float32Array(N*N).fill(-13*unit), tone = new Float32Array(N*N);
  // Thick ribs first, then thin ones that ran over them.
  for (let n=0;n<ribs+5;n++) {
    const thin = n>=ribs, x0 = thin ? random()*N : (n+between(-.28,.28))/ribs*N, wide = N/ribs*(thin ? between(.35,.7) : between(.95,1.5)), top = (thin ? between(2,12) : between(-10,8))*unit, shade = between(-.55,.55);
    const waves = [1,2,3].map(k=>({k,much:between(.02,.07)*N/ribs/Math.sqrt(k)*2,at:random()*TURN}));
    // Where a drop ends: a lip that hangs over what is below it.
    const lips = [];
    for (let y=random()*90*unit;y<N-50*unit;y+=between(420,1100)*unit) lips.push({y,out:between(3,11)*unit,own:between(-.3,.3)});
    for (let j=0;j<N;j++) {
      let mid = x0;
      for (const w of waves) mid += w.much*Math.sin(j/N*TURN*w.k+w.at);
      const reach = Math.ceil(wide*.62);
      for (let i=-reach;i<=reach;i++) {
        const x = Math.round(mid)+i, off = (x-mid)/(wide*.6);
        if (Math.abs(off)>=1) continue;
        const y = j-lipBow(off,wide), lip = below(lips,y,N), up = lip.far/(lip.long), swell = lip.out*Math.max(0,1-up)**2.4*Math.min(1,lip.far/(12*unit)); // fullest just over the lip
        const v = top+wide*.25*Math.sqrt(1-off*off)-wide*.21+swell, k = j*N+((x%N)+N)%N;
        if (v>h[k]) { h[k] = v; tone[k] = shade+lip.own*.6+.22*(1-up)-.1; }
      }
    }
  }
  // Rings from years with less water, pits, and cracks across the ribs.
  for (let n=0;n<16;n++) {
    const y0 = random()*N, x0 = random()*N, long = between(60,300)*unit, deep = between(1.2,4)*unit, wave = between(4,16)*unit, at = random()*TURN, thick = between(1.2,2.8)*unit;
    for (let i=0;i<long;i++) {
      const y = y0+wave*Math.sin(i/long*5+at)+3*unit*Math.sin(i/(9*unit)+at), fade = Math.sin(Math.PI*i/long);
      for (let j=-Math.ceil(thick*2);j<=thick*2;j++) { const k = ((Math.round(y+j)%N+N)%N)*N+Math.round(x0+i)%N, much = fade*Math.max(0,1-Math.abs(j)/(thick*2)); h[k] -= deep*much; tone[k] -= .25*much; }
    }
  }
  for (let n=0;n<70;n++) {
    const cx = random()*N, cy = random()*N, r = between(2,7)*unit*(random()<.12 ? 2 : 1), up = random()<.45 ? .6 : -1, rim = Math.ceil(r);
    for (let j=-rim;j<=rim;j++) for (let i=-rim;i<=rim;i++) { const d = Math.hypot(i,j*.8)/r; if (d<1) h[((Math.round(cy+j)%N+N)%N)*N+(Math.round(cx+i)%N+N)%N] += up*.55*r*(1-d*d); }
  }
  // Strokes of a brush run down with the water.
  const paint = dabs(N,random,7600,[9*unit,34*unit],[2*unit,5*unit],()=>Math.PI/2+between(-.3,.3));
  for (let k=0;k<h.length;k++) { h[k] += .55*unit*paint[k]; tone[k] = Math.max(-1,Math.min(1,tone[k]+.26*paint[k])); }
  if (unit!==1) for (let k=0;k<h.length;k++) h[k] /= unit;
  return finish(h,N,tone,{edge:1,hollow:.34,wide:14});
}

/** A drop hangs lowest in the middle. */
const lipBow = (off,wide) => -(1-off*off)*wide*.75;
/** The lip under the height `y` on a rib that repeats after `N`: how far below it is, how far it is to the next one above, and its own numbers. */
function below(lips, y, N) {
  const at = ((y%N)+N)%N;
  let n = lips.length-1;
  while (n>=0 && lips[n].y>at) n--;
  const lip = lips[(n+lips.length)%lips.length], next = lips[(n+1)%lips.length], far = ((at-lip.y)%N+N)%N, long = ((next.y-lip.y)%N+N)%N || N;
  return {far,long,out:lip.out,own:lip.own};
}
