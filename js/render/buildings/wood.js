// Wood and iron, painted after docs/buildings/reference-stone-cottage.jpg the way a painter would: a few flat tones, broad
// angular strokes along the grain, whole areas of light and shade, and only then a crack or a chipped edge. No fibres.
// Lengths are sheet units, like everywhere in textures.js.
import { clamp, mix, noise, step } from './brush.js';

/**
 * The colours of the wood: its gaps and cracks, five tones from shade to light, and the chipped edge. Shade is a little
 * violet and light golden. They are paler than in the picture, because the warm sun of the game makes them darker and redder.
 */
export const oak = {gap:[44,32,30], dark:[88,68,62], base:[136,102,77], pale:[222,178,128],
  tones:[[92,71,63],[113,87,71],[136,104,80],[160,122,89],[186,143,101]]};
const lighter = (c,k) => c.map(v=>v*k);

/**
 * The face of one piece of wood, `long` by `wide`, on a small canvas of its own. Returns the colour at a point: `a` along the
 * grain and `b` across it, from the middle. `warmth` 0 keeps it grey, 1 allows golden pieces.
 */
function grain(rand,long,wide,{light=1,cracks=.5,warmth=1}={}) {
  const L = Math.ceil(long), W = Math.ceil(wide), d = new Float32Array(L*W*3), seed = Math.floor(rand()*900), R = (a,b)=>a+(b-a)*rand();
  // Every piece has a cast and a place on the scale of tones of its own.
  const cast = mix([.99,1,1],[1.06,1,.9],rand()*warmth), key = R(-.45,.45);
  const tone = v=>{ const i = clamp(v,0,3.999), k = Math.floor(i); return mix(oak.tones[k],oak.tones[k+1],i-k).map((c,m)=>c*cast[m]*light); };
  const flow = x => (noise(x/210,1,seed)-.5)*W*.14; // the strokes wander a little across the piece
  /** Light and shade over the piece, in tones. The strokes take their colour from here, so they gather to large areas. */
  const lit = (x,y) => 2.1+key+(noise(x/170,y/(W*.8),seed+1)-.5)*4;
  // Whole tones only, or the areas would melt into each other.
  const flat = v => Math.round(v*1.5)/1.5;
  /** One stroke of a flat brush: straight cuts in its outline, one end pointed, the other slanted and torn by the bristles. */
  const stroke = (x,y,length,width,c,alpha=1,blunt=.45)=>{
    const n = Math.max(3,Math.round(length/38)), turn = rand()<.5, side = ()=>Array.from({length:n+1},(_,i)=>{ const t = i/n; return (t<.02 ? blunt : 1-Math.max(0,t-.45)/.55)*R(.66,1.12); });
    const up = side(), down = side(), here = flow(x), tilt = R(-.02,.02), tip = R(-.5,.5)*width, slant = R(-1.2,1.2), torn = blunt ? Math.min(width*.8,length*.12) : 0;
    for (let q=Math.max(0,Math.ceil(x-length/2));q<Math.min(L,x+length/2);q++) {
      let t = (q-x)/length+.5; if (turn) t = 1-t;
      const from = t*length;
      const i = Math.min(n-1,Math.floor(t*n)), f = t*n-i, mid = y+flow(q)-here+tilt*(q-x)+tip*Math.max(0,t-.45);
      const lo = mid-width/2*(up[i]+(up[i+1]-up[i])*f), hi = mid+width/2*(down[i]+(down[i+1]-down[i])*f);
      for (let j=Math.max(0,Math.floor(lo));j<=Math.min(W-1,hi);j++) {
        const bristle = torn && from<torn*3 ? clamp(from-torn*(.6+1.5*noise(j/3.2,2,n*7+here))-slant*(j-mid)+.5) : 1;
        const a = clamp(Math.min(j+1,hi)-Math.max(j,lo))*alpha*bristle, m = (j*L+q)*3;
        d[m] += (c[0]-d[m])*a; d[m+1] += (c[1]-d[m+1])*a; d[m+2] += (c[2]-d[m+2])*a;
      }
    }
  };
  for (let j=0,i=0;j<W;j++) for (let q=0;q<L;q++,i+=3) { const c = tone(flat(lit(q,j))); d[i] = c[0]; d[i+1] = c[1]; d[i+2] = c[2]; }
  /** Cover `share` of the piece with strokes. `off` moves their tone away from the light at that place. */
  const layer = (share,[l0,l1],[w0,w1],off,alpha)=>{
    const n = L*W*share/((l0+l1)/2*(w0+w1)/2*.65);
    for (let k=0;k<n;k++) { const x = R(-.05,1.05)*L, y = R(0,1)*W; stroke(x,y,R(l0,l1),R(w0,w1),tone(flat(lit(x,y))+off()),alpha()); }
  };
  const broad = W<70 ? W*1.3 : Math.min(W,95); // a narrow board takes two or three strokes side by side
  layer(2.1,[120,300],[broad*.2,broad*.42],()=>R(-.35,.35),()=>R(.8,1));
  layer(.22,[60,170],[broad*.09,broad*.18],()=>rand()<.5 ? -.75 : .7,()=>R(.55,.85));
  layer(.035,[50,120],[2.5,4.5],()=>rand()<.6 ? -1.5 : 1.3,()=>R(.6,.9));
  // Cracks are wedges. Most open from an end of the piece; the lower lip catches the light.
  for (let k=Math.floor(cracks*L/300+rand());k>0;k--) {
    const end = rand()<.6, l = R(60,170), w = R(2.6,4.4), y = R(.2,.8)*W, x = end ? (rand()<.5 ? l*.2 : L-l*.2) : R(.2,.8)*L;
    stroke(x,y+w*.7,l*.9,w,tone(3.4),.6,.05); stroke(x,y,l,w,oak.gap,.92,.05);
  }
  return (a,b)=>{ const i = (clamp(Math.floor(b+W/2),0,W-1)*L+clamp(Math.floor(a+L/2),0,L-1))*3; return [d[i],d[i+1],d[i+2]]; };
}

/** A whole piece of the sheet as one hewn beam, with the grain along x. */
export function hewnWood(p,rand) {
  const look = grain(rand,p.w,p.h,{cracks:.55});
  return p.fill((x,y)=>look(x-p.w/2,y-p.h/2));
}

/**
 * A board with its edges, upright or lying `flat`. The edges towards the light are chipped in places, the others are dark.
 * `worn` says how much of the edge is chipped.
 */
export function sawnBoard(p,rand,cx,cy,w,h,{flat=false,light=1,worn=1,rise=7,...options}={}) {
  const long = flat ? w : h, wide = flat ? h : w, look = grain(rand,long,wide,{light:light*(.86+.28*rand()),...options}), seed = Math.floor(rand()*900);
  const chips = straightCuts(rand,long,34), pale = lighter(oak.pale,light);
  return p.block(cx,cy,w,h,{round:3,wob:1.2,grain:70,seed,soft:.8,rise,bevel:5},(x,y,depth)=>{
    const [a,b] = flat ? [x,y] : [y,x], side = b/wide*2, end = Math.abs(a)>long/2-8, c = look(a,b);
    // The lit edge is one flat stroke of light that swells and thins out in straight cuts, as if chipped with a knife.
    const reach = chips(a+(side<0 ? 0 : 57))*5.5*worn;
    if (side<0 || end) return mix(c,mix(c,pale,.8),1-step(depth,reach-.5,reach+.5));
    return mix(c,oak.dark,(1-step(depth,2.4,3.8))*.7);
  });
}
/** A width along a line that changes in straight cuts about `every` units long, 0 to 1. A third of the line has none. */
function straightCuts(rand,long,every) {
  const n = Math.ceil(long/every)+6, v = Array.from({length:n},()=>Math.max(0,rand()*1.45-.45)), at = Array.from({length:n},(_,i)=>i+(rand()-.5)*.7);
  return a => { const t = clamp((a+long/2)/every+1,0,n-2); let i = Math.floor(t); if (t<at[i] && i) i--; else if (t>at[i+1] && i<n-2) i++; return v[i]+(v[i+1]-v[i])*clamp((t-at[i])/(at[i+1]-at[i])); };
}

// ---- wrought iron: dark, cold, with a narrow light along its upper edge
const iron = {deep:[36,32,33], base:[72,68,71], light:[116,110,111], shine:[196,184,174]};
const forged = (x,y,up,seed)=>{ const v = noise(x/17,y/9,seed); return mix(mix(iron.base,v>.5 ? iron.light : iron.deep,Math.abs(v-.5)*1.1),iron.shine,up); };
export const ironwork = {
  /** The round head of a bolt with its shadow below. */
  bolt(p,x,y,r) {
    p.block(x+.8,y+1.6,r*2+2,r*2+2,{round:r+1,wob:0},()=>[...oak.gap,.75]);
    return p.block(x,y,r*2,r*2,{round:r,wob:.3,seed:5,soft:.8,rise:20,bevel:r},(a,b)=>mix(mix(iron.base,iron.deep,clamp((a+b)/r*.6)),iron.shine,.85*(1-step(Math.hypot(a+r*.35,b+r*.4),r*.2,r*.55))));
  },
  /** A hinge strap from the left edge, tapering to a point, at the height `t` of the piece. */
  strap(p,rand,t) {
    const y0 = p.h*t, long = p.w*.68, seed = Math.floor(rand()*900), half = x=>x>long ? -1 : x>long-15 ? 8.5*Math.sqrt(1-((x-long+7.5)/7.5)**2) : 12.5-5.5*x/long;
    for (const [dy,c] of [[4.5,()=>[...oak.gap,.62]],[0,(x,y,h)=>[...forged(x,y,.75*(1-step(y+h,1,3.2))*step(noise(x/24,1,seed),.25,.5),seed),1]]]) p.fillOver((x,y)=>{
      const h = half(x), b = y-y0-dy, a = clamp(h-Math.abs(b)+.5); return a>0 ? [c(x,b,h),a*(c(x,b,h)[3])] : [oak.gap,0]; });
    for (const x of [16,long*.45,long-8]) this.bolt(p,x,y0,3.6);
    return p;
  },
  /** A ring that hangs from a plate, `r` from its middle to the middle of the iron. */
  ring(p,x0,y0,r) {
    const part = (dx,dy,shade)=>p.fillOver((x,y)=>{ const u = x-x0-dx, v = y-y0-dy, l = Math.hypot(u,v), a = clamp(4.2-Math.abs(l-r)+.5);
      return [shade ? oak.gap : mix(forged(u,v,0,7),iron.shine,.8*step(-(u*.5+v)/l*(l-r)/3,.1,.7)),a*(shade ? .6 : 1)]; });
    part(2,5,true); p.block(x0+1,y0-r+2,19,19,{round:7,wob:.5},()=>[...oak.gap,.6]);
    p.block(x0,y0-r,17,17,{round:6,wob:.5,seed:4,rise:18,bevel:4},(x,y,depth)=>forged(x,y,.6*(1-step(depth,.5,2.5))*(y<0 ? 1 : 0),9));
    part(0,0,false);
    return this.bolt(p,x0,y0-r,3.4);
  },
  /** A hoop round a barrel at the height `t`, `h` wide. It joins itself sideways. */
  hoop(p,t,h) {
    const y0 = p.h*t;
    return p.fillOver((x,y)=>{
      const b = y-y0, v = noise(x/p.w*24,2,111,24), in_ = clamp(h/2-Math.abs(b)+.5);
      if (b>h/2) return [oak.gap,.75*(1-step(b,h/2,h/2+7))];
      const c = mix(mix([86,83,88],[128,122,124],step(v,.4,.6)),iron.deep,.55*step(b,h*.2,h*.5));
      return [mix(c,iron.shine,.8*(1-step(b+h/2,1.5,4))*step(noise(x/p.w*18,5,112,18),.2,.45)),in_];
    });
  },
};
