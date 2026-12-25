// The small sums that every painter shares: blends, steps and smooth noise.
import { mulberry32 } from '../../rng.js';

export const lerp = (a,b,t) => a+(b-a)*t;
export const clamp = (v,a=0,b=1) => v<a ? a : v>b ? b : v;
export const step = (v,a,b) => { const t = clamp((v-a)/(b-a)); return t*t*(3-2*t); };
/** A canvas to draw on, on the page or in a worker. */
export function easel(width,height) {
  const canvas = typeof document==='undefined' ? new OffscreenCanvas(width,height) : Object.assign(document.createElement('canvas'),{width,height});
  return canvas.getContext('2d',{willReadFrequently:true});
}
export const mix = (a,b,t) => [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];

const table = (()=>{ const r = mulberry32(4711), t = new Float32Array(65536); for (let i=0;i<65536;i++) t[i] = r(); return t; })();
/** Smooth noise, 0 to 1. `wrap` repeats it after that many whole steps in x. */
export function noise(x,y,seed=0,wrap=0) {
  const xi = Math.floor(x)|0, yi = Math.floor(y)|0, fx = x-xi, fy = y-yi, u = fx*fx*(3-2*fx), v = fy*fy*(3-2*fy);
  const x0 = wrap ? ((xi%wrap)+wrap)%wrap : xi, x1 = wrap ? (x0+1)%wrap : xi+1, y1 = yi+1, s = Math.floor(seed*977)|0;
  // The lattice hash is written out four times because this is the busiest line of the painter.
  const r0 = Math.imul(yi,179)+s|0, r1 = r0+179|0;
  const a = table[(Math.imul(x0,73)+r0+(Math.imul(x0,yi)&255)*31)&65535], b = table[(Math.imul(x1,73)+r0+(Math.imul(x1,yi)&255)*31)&65535];
  const c = table[(Math.imul(x0,73)+r1+(Math.imul(x0,y1)&255)*31)&65535], d = table[(Math.imul(x1,73)+r1+(Math.imul(x1,y1)&255)*31)&65535];
  return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v;
}
