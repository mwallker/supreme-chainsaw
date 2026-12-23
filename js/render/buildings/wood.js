// Wood and iron, painted after docs/buildings/reference-stone-cottage.jpg and in the manner of the stone in textures.js:
// calm areas of light and shade, and edges that are only a little worn. Lengths are sheet units, like everywhere in textures.js.
import { clamp, lerp, mix, noise, step } from './brush.js';

/**
 * The colours of the wood: its gaps and cracks, five tones from shade to light, and the chipped edge. Shade is a little
 * violet and light golden. They are paler than in the picture, because the warm sun of the game makes them darker and redder.
 */
export const oak = {gap:[52,37,32], dark:[88,68,62], base:[136,102,77], pale:[222,178,128],
  tones:[[92,71,63],[113,87,71],[136,104,80],[160,122,89],[186,143,101]]};
/**
 * How the wood is painted. The owner is choosing between four ways; the others go once they have chosen. The page can ask
 * for one with `wood=roof` in its address.
 */
const STYLES = ['plain','roof','stone','crate'], asked = typeof location==='undefined' ? null : new URLSearchParams(location.search).get('wood');
const STYLE = STYLES.includes(asked) ? asked : STYLES[0];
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
  const stroke = (x,y,length,width,c,alpha=1,soft=3,ends=width*R(.9,1.7))=>{
        const n = rand()*900, here = flow(x), tilt = R(-.03,.03), slant = R(.3,1.1)*(rand()<.5 ? 1 : -1), lean = R(-.5,.5), half = width/2, reach = length/2+half*1.3;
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
  const fill = v=>{ for (let j=0,i=0;j<W;j++) for (let q=0;q<L;q++,i+=3) { const c = v(q,j); d[i] = c[0]; d[i+1] = c[1]; d[i+2] = c[2]; } };
  const crack = (n,l0,l1)=>{ for (let k=Math.floor(cracks*L/n+rand()*.8);k>0;k--) { const l = R(l0,l1), w = R(3.4,5), y = R(.22,.78)*W, x = rand()<.7 ? (rand()<.5 ? 0 : L) : R(.2,.8)*L; stroke(x,y+w*.7,l*.9,w,tone(3.6),.5,1.6,l*.42); stroke(x,y,l,w,oak.gap,.85,1.2,l*.48); } };
  const broad = Math.min(W,95);
  if (STYLE==='roof') {
    // As the shingles: a few long planes along the grain with crisp wandering borders, close to each other in tone.
    const planes = Array.from({length:Math.ceil(L*W*1.5/(broad*.42*broad*3.2))},()=>{
      const w = broad*R(.3,.6), l = Math.min(L*1.2,broad*R(2.2,4.6)), x = R(-.1,1.1)*L, n = Math.max(3,Math.round(l/45)), side = ()=>Array.from({length:n+1},(_,i)=>i%n ? R(.45,1)*Math.min(1,Math.min(i,n-i)/(n*.3)) : 0);
      return {x:x-l/2,l,n,y:R(.05,.95)*W,w,up:side(),down:side(),lean:R(-.12,.12),v:R(.35,.75)*(rand()<.55 ? 1 : -1),soft:rand()<.5};
    });
    fill((q,j)=>{
      let v = 2.05+key+(noise(q/260,j/(W*1.3),seed+1)-.5)*1.5+(noise(q/80,j/4.5,seed+2)-.5)*.3;
      for (const p of planes) {
        const u = (q-p.x)/p.l*p.n; if (u<=0 || u>=p.n) continue;
        const i = Math.floor(u), f = u-i, y = j-p.y-p.lean*(q-p.x-p.l/2), top = lerp(p.up[i],p.up[i+1],f)*p.w/2, foot = lerp(p.down[i],p.down[i+1],f)*p.w/2;
        const near = clamp((y+top)/1.4+.5), far = clamp((foot-y)/(p.soft ? 12 : 1.4)+.5);
        v += p.v*near*far;
      }
      const hue = noise(q/110,j/(W*.6),seed+4);
      return mix(mix(tone(v),[150,92,66],.35*step(hue,.62,.82)),[112,110,118],.3*(1-step(hue,.14,.34)));
    });
    crack(800,50,110);
  } else if (STYLE==='stone') {
    // As the stone: the piece is hewn with an axe, in broad flat faces that meet along soft slanting lines.
    const faces = []; for (let x=-60;x<L+80;) { faces.push({x,s:R(.35,1.1)*(rand()<.5 ? 1 : -1),v:R(-.62,.62)}); x += broad*R(.9,2); }
    fill((q,j)=>{
      const wander = noise(q/50,j/30,seed)-.5, touch = noise(q/50,j/8,seed+3)-.5;
      let v = faces[0].v;
      for (let i=1;i<faces.length;i++) v = lerp(v,faces[i].v,step(q-faces[i].x-faces[i].s*(j-W/2)+wander*26,-3,4));
      return tone(2.15+key+v*1.35+wander*.7+touch*.5-.35*step(j/W,.55,1));
    });
    crack(700,50,120);
  } else if (STYLE==='plain') {
    // One calm colour that gets darker towards an end, and a few long soft lines of the grain.
    const dir = rand()<.5 ? 1 : -1;
    fill((q,j)=>tone(2.2+key*1.3+(q/L-.5)*dir*.9+(noise(q/300,j/(W*1.2),seed+1)-.5)*1.1));
    for (let k=Math.round(L*W/9000+1);k>0;k--) { const l = R(120,340), y = R(.1,.9)*W, x = R(0,1)*L, w = R(2.6,5); stroke(x,y,l,w,tone(1),.5,2.2,l*.45); stroke(x,y+w*.9,l*.8,w*.8,tone(3.1),.3,2.2,l*.4); }
    crack(900,50,110);
  } else {
  for (let j=0,i=0;j<W;j++) for (let q=0;q<L;q++,i+=3) { const c = tone(lit(q,j)); d[i] = c[0]; d[i+1] = c[1]; d[i+2] = c[2]; }
  /** Cover `share` of the piece with patches `w0` to `w1` wide and three to five times as long. `off` moves their tone. */
  const layer = (share,w0,w1,off,alpha,soft)=>{
    const n = L*W*share/((w0+w1)**2/4*2.8);
    for (let k=0;k<n;k++) { const x = R(-.05,1.05)*L, y = R(0,1)*W, w = R(w0,w1); stroke(x,y,w*R(2.4,4.4),w,tone(lit(x,y)+off()),alpha(),soft); }
  };
  layer(2.6,broad*.3,broad*.55,()=>R(-.95,.95),()=>R(.6,.9),2.4);
  layer(.3,broad*.22,broad*.34,()=>rand()<.5 ? -.7 : .9,()=>R(.5,.75),2);
  // Two or three long splits in the grain, only a little darker than the wood around them.
  for (let k=Math.round(L*W/16000+R(.2,1.2));k>0;k--) { const x = R(0,1)*L, y = R(.12,.88)*W, l = R(110,260); stroke(x,y,l,R(2.2,3.4),tone(lit(x,y)-1.5),.6,1.8,l*.45); }
  // A crack opens at an end of the piece and closes to a point; the lower lip catches the light.
  for (let k=Math.floor(cracks*L/600+rand()*.8);k>0;k--) {
    const l = R(60,150), w = R(3.4,5.2), y = R(.22,.78)*W, x = rand()<.6 ? (rand()<.5 ? 0 : L) : R(.2,.8)*L;
    stroke(x,y+w*.7,l*.9,w,tone(3.6),.55,1.6,l*.42); stroke(x,y,l,w,oak.gap,.85,1.2,l*.48);
  }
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
    if (STYLE==='roof') { // rubbed pale in ragged touches, on both edges
      const along = flat ? x : y, bare = 3.4*step(noise(along/50,near ? 2 : 6,seed+6),.55,.85)*(.5+.7*noise(along/5,depth/9,seed+7))+1.1*step(rub,.35,.55);
      return mix(c,lighter([206,164,118],light),.6*(1-step(depth,bare-.5,bare+.5)));
    }
    if (STYLE==='stone') { const lip = (1.6+3*rub*rub)*Math.min(1,wide/42), on = 1-step(depth,lip-1,lip+1); return lighter(c,lerp(1,(w/2-Math.abs(x)<h/2-Math.abs(y) ? x<0 : y<0) ? 1.24 : .8,on)); }
    const upright = w/2-Math.abs(x)<h/2-Math.abs(y), lit = upright ? x<0 : y<0, line = .8+1.7*rub;
    return lit ? mix(c,lighter(oak.pale,light),.45*step(rub,.35,.65)*(1-step(depth,line,line+.8))) : mix(c,lighter(c,.66),.8*(1-step(depth,1.2,2.2)));
  });
}
/** Notches along one edge of a board: at `a`, how deep the edge is cut there and whether that is the gentle slope. */
function splinters(rand,long,scale) {
  const list = [];
  for (let a=-long/2+rand()*700;a<long/2;a+=400+400*rand()) list.push({a, d:(2+1.8*rand())*scale, back:8+8*rand(), on:25+35*rand(), turn:rand()<.5 ? 1 : -1});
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
