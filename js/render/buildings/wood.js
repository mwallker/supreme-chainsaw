// Wood and iron, painted after docs/buildings/reference-stone-cottage.jpg and in the manner of the stone in textures.js:
// planes of light and shade, strokes along the grain with slanting ends and soft borders, and edges that splinters have come
// off. Lengths are sheet units, like everywhere in textures.js.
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
  const lit = (x,y) => 2.1+key+(noise(x/190,y/(W*.9),seed+1)-.5)*3.2;
  /**
   * One stroke along the grain: a long patch whose ends are cut off aslant and run to a point, as a flat brush leaves them.
   * `soft` is how many units its border takes to melt into the paint below. `ends` is how long the points are.
   */
  const stroke = (x,y,length,width,c,alpha=1,soft=3,ends=width*R(.9,2))=>{
    length = Math.max(length,width*3.4);
    const n = rand()*900, here = flow(x), tilt = R(-.03,.03), slant = R(-1.3,1.3), lean = R(-.5,.5), half = width/2, reach = length/2+half*1.3;
    for (let q=Math.max(0,Math.ceil(x-reach));q<Math.min(L,x+reach);q++) {
      const mid = y+flow(q)-here+tilt*(q-x), wave = (noise(q/26,3,n)-.5)*Math.min(5,width*.3);
      for (let j=Math.max(0,Math.floor(mid-half-soft-3));j<=Math.min(W-1,mid+half+soft+3);j++) {
        const v = j+.5-mid+wave, u = q-x-slant*v, tip = (length/2-Math.abs(u))/ends*half;
        const a0 = clamp(Math.min(half-Math.abs(v),tip-Math.abs(v-lean*half*(u>0 ? 1 : -1))*.8)/soft+.5);
        if (!a0) continue;
        const a = a0*a0*(3-2*a0)*alpha, m = (j*L+q)*3;
        d[m] += (c[0]-d[m])*a; d[m+1] += (c[1]-d[m+1])*a; d[m+2] += (c[2]-d[m+2])*a;
      }
    }
  };
  for (let j=0,i=0;j<W;j++) for (let q=0;q<L;q++,i+=3) { const c = tone(lit(q,j)); d[i] = c[0]; d[i+1] = c[1]; d[i+2] = c[2]; }
  /** Cover `share` of the piece with strokes. `off` moves their tone away from the light at that place. */
  const layer = (share,[l0,l1],[w0,w1],off,alpha,soft)=>{
    const n = L*W*share/((l0+l1)/2*(w0+w1)/2*.75);
    for (let k=0;k<n;k++) { const x = R(-.05,1.05)*L, y = R(0,1)*W; stroke(x,y,R(l0,l1),R(w0,w1),tone(lit(x,y)+off()),alpha(),soft); }
  };
  const broad = W<70 ? W*1.3 : Math.min(W,95); // a narrow board takes two or three strokes side by side
  layer(1.8,[90,230],[broad*.2,broad*.42],()=>R(-.75,.75),()=>R(.6,.9),2.2);
  layer(.5,[50,140],[broad*.12,broad*.26],()=>rand()<.5 ? -.6 : .75,()=>R(.5,.8),1.7);
  layer(.05,[50,130],[2.5,4.5],()=>-1.3,()=>R(.4,.65),1.3);
  // A crack opens at an end of the piece and closes to a point; the lower lip catches the light.
  for (let k=Math.floor(cracks*L/330+rand());k>0;k--) {
    const l = R(60,150), w = R(3.4,5.2), y = R(.22,.78)*W, x = rand()<.6 ? (rand()<.5 ? 0 : L) : R(.2,.8)*L;
    stroke(x,y+w*.7,l*.9,w,tone(3.6),.55,1.6,l*.42); stroke(x,y,l,w,oak.gap,.85,1.2,l*.48);
  }
  return (a,b)=>{ const i = (clamp(Math.floor(b+W/2),0,W-1)*L+clamp(Math.floor(a+L/2),0,L-1))*3; return [d[i],d[i+1],d[i+2]]; };
}

/** A whole piece of the sheet as one hewn beam, with the grain along x. */
export function hewnWood(p,rand) {
  const look = grain(rand,p.w,p.h,{cracks:.55});
  return p.fill((x,y)=>look(x-p.w/2,y-p.h/2));
}

/**
 * A board with its edges, upright or lying `flat`. Splinters have come off the edges: the outline has notches with a long
 * slope and a short one, and the wood that the notch lays open is pale on the long slope and dark on the short one. A thin
 * line of light runs along the edges towards the light. `worn` scales the notches. `rise` is how far the board stands out.
 */
export function sawnBoard(p,rand,cx,cy,w,h,{flat=false,light=1,worn=1,rise=5,...options}={}) {
  const long = flat ? w : h, wide = flat ? h : w, look = grain(rand,long,wide,{light:light*(.88+.24*rand()),...options}), seed = Math.floor(rand()*900);
  const scale = worn*Math.min(1,wide/42), edges = [0,1].map(()=>splinters(rand,long,scale));
  // Where a point lies: along the board, and from its nearer long edge.
  const place = (x,y) => { const a = flat ? x : y, b = flat ? y : x; return [edges[b<0 ? 0 : 1](a),wide/2-Math.abs(b),b<0]; };
  const bite = (x,y) => { const [{cut},away] = place(x,y); return cut && away<cut*2+12 ? cut : 0; };
  return p.block(cx,cy,w,h,{round:3,wob:1.6,grain:44,seed,soft:.6,rise,bevel:2,bite},(x,y,depth)=>{
    const [{cut,gentle},,near] = place(x,y), rub = noise((flat ? x : y)/23,near ? 1 : 5,seed+5);
    let c = flat ? look(x,y) : look(y,x);
    if (cut>.6) { const open = 1-step(depth,cut*.75-.8,cut*.75+.8); c = mix(c,gentle ? mix(lighter(c,1.2),lighter(oak.pale,light),.25) : lighter(c,.62),open*.85); }
    const upright = w/2-Math.abs(x)<h/2-Math.abs(y), lit = upright ? x<0 : y<0, line = .8+1.7*rub;
    return lit ? mix(c,lighter(oak.pale,light),.7*step(rub,.38,.62)*(1-step(depth,line,line+.8))) : mix(c,lighter(c,.66),.8*(1-step(depth,1.2,2.2)));
  });
}
/** Notches along one edge of a board: at `a`, how deep the edge is cut there and whether that is the gentle slope. */
function splinters(rand,long,scale) {
  const list = [];
  for (let a=-long/2+rand()*170;a<long/2;a+=100+190*rand()) list.push({a, d:(2.5+5*rand())*scale, back:4+5*rand(), on:20+40*rand(), turn:rand()<.5 ? 1 : -1});
  const none = {cut:0,gentle:false};
  return a => { for (const s of list) { const t = (a-s.a)*s.turn; if (t>-s.back && t<s.on) return {cut:s.d*(t<0 ? 1+t/s.back : 1-t/s.on), gentle:t>=0}; } return none; };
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
    for (const [dy,c] of [[4.5,()=>[...oak.gap,.45]],[0,(x,y,h)=>[...forged(x,y,.75*(1-step(y+h,1,3.2))*step(noise(x/24,1,seed),.25,.5),seed),1]]]) p.fillOver((x,y)=>{
      const h = half(x), b = y-y0-dy, a = clamp(h-Math.abs(b)+.5); return a>0 ? [c(x,b,h),a*(c(x,b,h)[3])] : [oak.gap,0]; });
    for (const x of [16,long*.45,long-8]) this.bolt(p,x,y0,3.6);
    return p;
  },
  /** A ring that hangs from a plate, `r` from its middle to the middle of the iron. */
  ring(p,x0,y0,r) {
    const part = (dx,dy,shade)=>p.fillOver((x,y)=>{ const u = x-x0-dx, v = y-y0-dy, l = Math.hypot(u,v), a = clamp(4.2-Math.abs(l-r)+.5);
      return [shade ? oak.gap : mix(forged(u,v,0,7),iron.shine,.8*step(-(u*.5+v)/l*(l-r)/3,.1,.7)),a*(shade ? .42 : 1)]; });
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
      if (b>h/2) return [oak.gap,.45*(1-step(b,h/2,h/2+7))];
      const c = mix(mix([86,83,88],[128,122,124],step(v,.4,.6)),iron.deep,.55*step(b,h*.2,h*.5));
      return [mix(c,iron.shine,.8*(1-step(b+h/2,1.5,4))*step(noise(x/p.w*18,5,112,18),.2,.45)),in_];
    });
  },
};
