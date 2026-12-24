// Wood and iron, painted after a plank that the owner sent: long splits that flow with the grain, a lit lip below each and shade
// above it, and flat strokes of a broad brush between them. Lengths are sheet units, like everywhere in textures.js.
import { clamp, lerp, mix, noise, step } from './brush.js';

/**
 * The colours of the wood: its deepest shade, the splits of beams, the gaps between boards, five tones from shade to light, and the chipped edge. Shade is a little
 * violet and light golden. They are paler than in the picture, because the warm sun of the game makes them darker and redder.
 */
export const oak = {gap:[52,37,32], split:[76,51,40], seam:[84,56,43], dark:[88,64,58], base:[142,100,76], pale:[232,180,122],
  tones:[[90,64,58],[118,82,68],[146,102,77],[173,123,86],[204,152,102]]};
const lighter = (c,k) => c.map(v=>v*k);

/**
 * The face of one piece of wood, `long` by `wide`, on a small canvas of its own. Returns the colour at a point: `a` along the
 * grain and `b` across it, from the middle. `warmth` 0 keeps it grey, 1 allows golden pieces.
 *
 * Long splits follow the grain and part the face into ridges. Below a split the next ridge starts with a lit lip, above it the
 * wood falls into shade. Flat strokes of a broad brush lie between them. `knot` is where along the piece a knot sits, 0 to 1,
 * and the grain flows round it. `apart` is how far the splits are from each other.
 */
function grain(rand,long,wide,{light=1,cracks=.95,warmth=1,knot=null,split=oak.split,apart=32}={}) {
  const L = Math.ceil(long), W = Math.ceil(wide), d = new Float32Array(L*W*3), seed = Math.floor(rand()*900), R = (a,b)=>a+(b-a)*rand(), sign = ()=>rand()<.5 ? 1 : -1;
  // Every piece has a cast and a place on the scale of tones of its own.
  const cast = mix([.97,1,1.02],[1.05,1,.93],rand()*warmth), key = R(-.35,.35);
  const tone = v=>{ const i = clamp(v,0,3.999), k = Math.floor(i); return mix(oak.tones[k],oak.tones[k+1],i-k).map((c,m)=>c*cast[m]*light); };
  const eye = knot!==null ? {x:knot*L, y:R(.38,.62)*W, r:Math.min(16,W*.18)} : null;
  // The grain: which line of it runs through a point. Lines wander together, and part before a knot.
  const wander = Array.from({length:Math.ceil(L/130)+2},()=>R(-.5,.5)*Math.min(22,W*.26));
  const line = (q,j)=>{
    const u = q/130, k = Math.floor(u), f = u-k;
    let y = j-lerp(wander[k],wander[k+1],f*f*(3-2*f));
    if (eye) { const x = (q-eye.x)*.6, h = j-eye.y, far = x*x+h*h, a = eye.r*eye.r; y -= h*Math.min(1,a/Math.max(far,1))*(1-step(far,a*5,a*12)); }
    return y;
  };
  /** A line of corners along the grain, for borders that a knife or a brush could have left. */
  const jagged = (gap,low,high)=>{ const at = Array.from({length:Math.ceil(L/gap)+2},()=>R(low,high)); return q=>{ const u = q/gap, k = Math.floor(u); return lerp(at[k],at[k+1],u-k); }; };
  const splits = [];
  for (let g=-24+R(0,16);g<W+30;g+=R(.75,1.5)*apart) {
    // Each opens towards one end and closes to a point at the other. Many stay a mere line.
    const spans = [];
    for (let x=-R(0,160);x<L;) { const l = R(110,300); spans.push({x,l,much:rand()<.38*cracks ? R(.6,1) : R(.1,.3),turn:rand()<.5}); x += l+R(30,160); }
    splits.push({g,spans,bend:jagged(30,-2,2),lip:jagged(19,1.2,5.5),dusk:jagged(23,1.5,6)});
  }
  const open = ({spans},q)=>{ for (const s of spans) { let t = (q-s.x)/s.l; if (t>0 && t<1) { if (s.turn) t = 1-t; return s.much*Math.min(1,t/.12)*(1-t)**.7; } } return 0; };
  const v = new Float32Array(L*W), gap = new Float32Array(L*W);
  for (let q=0;q<L;q++) {
    const now = splits.map(s=>({g:s.g+s.bend(q),s:open(s,q),lip:s.lip(q),dusk:s.dusk(q)}));
    for (let j=0;j<W;j++) {
      const i = j*L+q, y = line(q,j);
      let k = 0; while (k<now.length-2 && now[k+1].g<=y) k++;
      const a = now[k], b = now[k+1], under = y-a.g, over = b.g-y, wa = .3+a.s*2.9, wb = b.s*1.1;
      let w = 2.05+key+(noise(q/200,j/(W*1.1),seed+1)-.5)*1.5;
      w += Math.min(1,a.s*2.2)*(.95*(1-step(under-wa,a.lip*(.4+a.s)-.6,a.lip*(.4+a.s)+.6))+.35*(1-step(under,2,15)));
      w -= Math.min(1,b.s*2.2)*(.8*(1-step(over-wb,b.dusk*(.4+b.s)-.7,b.dusk*(.4+b.s)+.7))+.4*(1-step(over,2,14)));
      v[i] = w;
      // A line narrower than a unit gets paler, not thinner, or it would break up into dashes.
      const dark = (s,off)=>{ const half = s*2.1; return clamp(half+1-Math.abs(off))*Math.min(1,half*1.6)*step(s,.06,.4)*.95; };
      gap[i] = Math.max(dark(a.s,under-a.s*.9),dark(b.s,over+b.s*.9));
    }
  }
  // Strokes of a flat brush: they follow the grain, with straight sides and ends that are cut off aslant and a little ragged.
  for (let k=Math.ceil(L*W/1150);k>0;k--) {
    const x = R(-.02,1.02)*L, y = R(0,1)*W, half = R(5,12)*Math.min(1.25,W/90+.25), l = R(20,48)*(half/6.5), by = R(.28,.58)*sign(), slant = R(.4,1.6)*sign(), n = rand()*900, g0 = line(clamp(x,0,L-1),y), tail = rand()<.4 ? R(.3,.6) : 0;
    for (let q=Math.max(0,Math.ceil(x-l-20));q<Math.min(L,x+l+20);q++) for (let j=Math.max(0,Math.floor(y-half-26));j<Math.min(W,y+half+26);j++) {
      const g = line(q,j)-g0; if (Math.abs(g)>half+1.5) continue;
      const u = q-x-slant*g+(noise(g/4.5,q>x ? 2 : 7,n)-.5)*13, side = half*(1-.35*step(Math.abs(u)/l,.4,1))-Math.abs(g)+(noise(q/14,g>0 ? 3 : 9,n)-.5)*2;
      const a = clamp(side/1.3+.5)*clamp((l-Math.abs(u))/1.8+.5);
      if (a) v[j*L+q] += by*a*(1-tail*step(u/l,-.6,1));
    }
  }
  for (let j=0,i=0;j<W;j++) for (let q=0;q<L;q++,i++) {
    const hue = noise(q/110,j/(W*.7),seed+4);
    let w = v[i], c;
    if (eye) {
      // The knot: a dark ring, a pale one, and a reddish heart with a crack in it.
      const x = (q-eye.x)*.62+(noise(q/9,j/9,seed+7)-.5)*3, h = j-eye.y+(noise(q/9,j/9,seed+8)-.5)*3, f = Math.hypot(x,h)/eye.r, lit = -h/eye.r;
      if (f<1.12) { gap[i] *= step(f,1,1.12); const rim = 1-step(Math.abs(f-.95),.05,.13), heart = 1-step(f,.56,.66); w = lerp(w,lerp(2.1+lit*1.1,.95-lit*.8,heart)-rim*1.1,1-step(f,1.02,1.12)); if (f<.4) gap[i] = .55*(1-step(Math.abs(x-h*.5+(noise(j/5,2,seed)-.5)*5),.5,1.5)); }
    }
    // A touch of violet in the shade, of rust here and there.
    c = mix(mix(tone(w),[112,78,74],.22*(1-step(w,.9,1.9))),[158,92,62],.3*step(hue,.58,.8));
    c = mix(c,split,gap[i]);
    d[i*3] = c[0]; d[i*3+1] = c[1]; d[i*3+2] = c[2];
  }
  return (a,b)=>{ const i = (clamp(Math.floor(b+W/2),0,W-1)*L+clamp(Math.floor(a+L/2),0,L-1))*3; return [d[i],d[i+1],d[i+2]]; };
}

/** A whole piece of the sheet as one hewn beam, with the grain along x. */
export function hewnWood(p,rand,knot=null) {
  const look = grain(rand,p.w,p.h,{knot});
  return p.fill((x,y)=>look(x-p.w/2,y-p.h/2));
}

/**
 * A board with its edges, upright or lying `flat`. Splinters have come off the edges: the outline has notches with a long
 * slope and a short one, and the wood that the notch lays open is pale on the long slope and dark on the short one. A thin
 * line of light runs along the edges towards the light. `worn` scales the notches. `rise` is how far the board stands out.
 */
export function sawnBoard(p,rand,cx,cy,w,h,{flat=false,light=1,worn=1,rise=5,...options}={}) {
  const long = flat ? w : h, wide = flat ? h : w, look = grain(rand,long,wide,{light:light*(.88+.24*rand()),cracks:.5,split:oak.seam,apart:34,...options}), seed = Math.floor(rand()*900);
  const scale = worn*Math.min(1,wide/42), edges = [0,1].map(()=>splinters(rand,long,scale));
  // Where a point lies: along the board, and from its nearer long edge.
  const place = (x,y) => { const a = flat ? x : y, b = flat ? y : x; return [edges[b<0 ? 0 : 1](a),wide/2-Math.abs(b),b<0]; };
  const bite = (x,y) => { const [{cut},away] = place(x,y); return cut && away<cut*2+12 ? cut : 0; };
  return p.block(cx,cy,w,h,{round:3,wob:1.6,grain:44,seed,soft:.6,rise,bevel:2,bite},(x,y,depth)=>{
    const [{cut,gentle},,near] = place(x,y), rub = noise((flat ? x : y)/23,near ? 1 : 5,seed+5);
    let c = flat ? look(x,y) : look(y,x);
    if (cut>.6) { const open = 1-step(depth,cut*.75-.8,cut*.75+.8); c = mix(c,gentle ? mix(lighter(c,1.2),lighter(oak.pale,light),.25) : lighter(c,.62),open*.85); }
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

// ---- wrought iron, with cold shadows so that the shader does not take them for gaps in the wood: dark, cold, with a narrow light along its upper edge
const iron = {deep:[36,32,33], base:[72,68,71], light:[116,110,111], shine:[196,184,174]};
const forged = (x,y,up,seed)=>{ const v = noise(x/17,y/9,seed); return mix(mix(iron.base,v>.5 ? iron.light : iron.deep,Math.abs(v-.5)*1.1),iron.shine,up); };
export const ironwork = {
  /** The round head of a bolt with its shadow below. */
  bolt(p,x,y,r) {
    p.block(x+.8,y+1.6,r*2+2,r*2+2,{round:r+1,wob:0},()=>[...iron.deep,.75]);
    return p.block(x,y,r*2,r*2,{round:r,wob:.3,seed:5,soft:.8,rise:20,bevel:r},(a,b)=>mix(mix(iron.base,iron.deep,clamp((a+b)/r*.6)),iron.shine,.85*(1-step(Math.hypot(a+r*.35,b+r*.4),r*.2,r*.55))));
  },
  /** A hinge strap from the left edge, tapering to a point, at the height `t` of the piece. */
  strap(p,rand,t) {
    const y0 = p.h*t, long = p.w*.68, seed = Math.floor(rand()*900), half = x=>x>long ? -1 : x>long-15 ? 8.5*Math.sqrt(1-((x-long+7.5)/7.5)**2) : 12.5-5.5*x/long;
    for (const [dy,c] of [[4.5,()=>[...iron.deep,.45]],[0,(x,y,h)=>[...forged(x,y,.75*(1-step(y+h,1,3.2))*step(noise(x/24,1,seed),.25,.5),seed),1]]]) p.fillOver((x,y)=>{
      const h = half(x), b = y-y0-dy, a = clamp(h-Math.abs(b)+.5); return a>0 ? [c(x,b,h),a*(c(x,b,h)[3])] : [iron.deep,0]; });
    for (const x of [16,long*.45,long-8]) this.bolt(p,x,y0,3.6);
    return p;
  },
  /** A ring that hangs from a plate, `r` from its middle to the middle of the iron. */
  ring(p,x0,y0,r) {
    const part = (dx,dy,shade)=>p.fillOver((x,y)=>{ const u = x-x0-dx, v = y-y0-dy, l = Math.hypot(u,v), a = clamp(4.2-Math.abs(l-r)+.5);
      return [shade ? iron.deep : mix(forged(u,v,0,7),iron.shine,.8*step(-(u*.5+v)/l*(l-r)/3,.1,.7)),a*(shade ? .42 : 1)]; });
    part(2,5,true); p.block(x0+1,y0-r+2,19,19,{round:7,wob:.5},()=>[...iron.deep,.6]);
    p.block(x0,y0-r,17,17,{round:6,wob:.5,seed:4,rise:18,bevel:4},(x,y,depth)=>forged(x,y,.6*(1-step(depth,.5,2.5))*(y<0 ? 1 : 0),9));
    part(0,0,false);
    return this.bolt(p,x0,y0-r,3.4);
  },
  /** A hoop round a barrel at the height `t`, `h` wide. It joins itself sideways. */
  hoop(p,t,h) {
    const y0 = p.h*t;
    return p.fillOver((x,y)=>{
      const b = y-y0, v = noise(x/p.w*24,2,111,24), in_ = clamp(h/2-Math.abs(b)+.5);
      if (b>h/2) return [iron.deep,.45*(1-step(b,h/2,h/2+7))];
      const c = mix(mix([86,83,88],[128,122,124],step(v,.4,.6)),iron.deep,.55*step(b,h*.2,h*.5));
      return [mix(c,iron.shine,.8*(1-step(b+h/2,1.5,4))*step(noise(x/p.w*18,5,112,18),.2,.45)),in_];
    });
  },
};
