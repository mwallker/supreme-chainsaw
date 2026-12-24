// The wood of floor, barrels and crates. The owner did not like it as it was, so there are several looks to choose from.
// The house itself is painted by the same `sawnBoard`, with the options of its own in textures.js.
import { clamp, step } from './brush.js';
import { ironwork, oak, sawnBoard } from './wood.js';

/**
 * `now` is the first version. `calm`: the wood of the house in long, quiet boards. `sketch`: greyed wood as in the building
 * sheet and the stone cottage. `hewn`: rough boards with deep splits and strong edges.
 * `zoom` brings the grain to the size it has on the beams: the floor has half as many units to a metre, the barrel two thirds.
 */
const looks = {
  now:{floor:{rows:8, light:1.06, worn:.5}, barrel:{staves:10, cracks:.35, light:1.05, worn:.6}, lid:{cracks:.3, worn:.6}, crate:{cracks:.3, light:.92}, frame:{light:1.08, cracks:.2}},
  calm:{floor:{rows:9, long:true, nails:true, light:1.02, worn:.4, zoom:.55, calm:.45, range:.12, spread:.55, cracks:.35, rim:.55},
    barrel:{staves:10, zoom:.7, calm:.45, range:.14, spread:.6, cracks:.3, light:1.02, worn:.5, rim:.75}, hoop:{h:19, tone:[.8,.8,.82]},
    lid:{zoom:.7, calm:.45, range:.1, spread:.5, cracks:.2, worn:.4, rim:.7, light:.98},
    crate:{zoom:.85, calm:.45, range:.1, spread:.4, cracks:.2, light:.8, rim:.6}, frame:{wide:25, zoom:.85, calm:.35, range:.08, spread:.35, light:1.06, cracks:.2, rim:.9}},
  sketch:{floor:{rows:7, long:true, nails:true, light:1.1, worn:.6, zoom:.6, calm:.55, range:.12, spread:.6, cracks:.4, rim:.6, cool:.62},
    barrel:{staves:11, zoom:.75, calm:.5, range:.16, spread:.7, cracks:.3, light:1.02, worn:.6, rim:.85, cool:.6}, hoop:{h:17, tone:[1.22,1.17,1.1]},
    lid:{zoom:.75, calm:.5, range:.1, spread:.4, cracks:.2, worn:.4, rim:.6, cool:.6, light:.92},
    crate:{zoom:.9, calm:.5, range:.12, spread:.5, cracks:.25, light:.84, rim:.7, cool:.6}, frame:{wide:31, zoom:.9, calm:.4, range:.08, spread:.35, light:1.12, cracks:.25, rim:1, cool:.55, bolts:2}},
  hewn:{floor:{rows:8, long:true, uneven:true, light:.98, worn:1.2, zoom:.55, range:.22, spread:.8, cracks:1, apart:26, split:oak.split, rim:.8},
    barrel:{staves:9, zoom:.75, range:.2, spread:.8, cracks:.9, apart:26, split:oak.split, light:1, worn:1, rim:1}, hoop:{h:26, tone:[.72,.72,.74]},
    lid:{zoom:.75, range:.15, spread:.7, cracks:.6, split:oak.split, worn:.8, light:.98},
    crate:{zoom:.9, range:.2, spread:.6, cracks:.8, split:oak.split, light:.86, rim:.9}, frame:{wide:28, zoom:.9, range:.12, spread:.4, light:1.05, cracks:.7, split:oak.split, rim:1.1, brace:true}},
};
/** The look in use. */
export const chosen = 'now';
const look = looks[chosen];
/** The lid of a barrel lies in the shade of its rim. The same painting covers the table, so the shade is not painted. */
export const lidShade = chosen==='now' ? [.9,.88,.86] : [.7,.64,.64];
/** What the ends of a bed are made of: a brace belongs to crates only. */
export const bedEnd = look.frame.brace ? 'lid' : 'crate';

/** Shares of a whole that differ by up to `by` of their size. */
const shares = (rand,n,by) => { const list = Array.from({length:n},()=>1+by*(rand()*2-1)), sum = list.reduce((a,b)=>a+b); return list.map(v=>v/sum); };
const nail = (p,x,y) => p.block(x,y,3.4,3.4,{round:1.7,wob:0,soft:.7},()=>[62,46,42,.85]);

export const goods = {
  /** Two metres of floor. Boards run along x. A row has two short boards, or one `long` one whose ends meet. */
  floor(p,rand) {
    const {rows,long,nails,uneven,...options} = look.floor;
    p.fill(()=>oak.seam);
    if (!long) { const h = p.h/rows;
      for (let i=0;i<rows;i++) { const from = rand()*p.w;
        for (const [a,l] of [[0,.45+.15*rand()]].flatMap(([a,l])=>[[a,l],[l,1-l]])) sawnBoard(p,rand,(from+(a+l/2)*p.w)%p.w,h*(i+.5),l*p.w-3,h-2.5,{flat:true,...options}); }
      return p;
    }
    let y = 0, last = 0;
    for (const share of shares(rand,rows,uneven ? .3 : .12)) {
      const h = share*p.h, from = (last+.28+.44*rand())%1; last = from; // the joints of neighbours keep apart
      sawnBoard(p,rand,(from*p.w+p.w/2)%p.w,y+h/2,p.w-2,h-1.8,{flat:true,...options});
      if (nails) for (const d of [-7,7]) for (const t of [.28,.72]) nail(p,(from*p.w+d+p.w)%p.w,y+h*t);
      y += h;
    }
    return p;
  },
  barrel(p,rand) {
    const {staves,...options} = look.barrel, hoop = look.hoop;
    this.upright(p,rand,staves,options);
    if (!hoop) { ironwork.hoop(p,.23,24); ironwork.hoop(p,.77,24); return p; }
    // It stands on the ground and bulges, so the foot is darker and the middle catches the light.
    p.fillOver((x,y)=>[[70,46,44],.42*step(y/p.h,.8,1)+.16*(1-step(y/p.h,0,.16))]);
    for (const t of [.23,.77]) ironwork.hoop(p,t,hoop.h,hoop.tone);
    return p;
  },
  lid(p,rand) {
    this.upright(p,rand,4,look.lid);
    return p;
  },
  crate(p,rand) {
    const {wide=25,bolts=1,brace,...options} = look.frame, m = look===looks.now ? 14 : wide/2+1;
    this.upright(p,rand,4,look.crate);
    const bar = (x,y,w,h,flat)=>{ p.block(x+2,y+3,w+2,h+2,{round:3,wob:1,seed:3},()=>[...oak.gap,.7]); sawnBoard(p,rand,x,y,w,h,{flat, rise:16, ...options}); };
    if (look===looks.now) { bar(m,p.h/2,25,p.h,false); bar(p.w-m,p.h/2,25,p.h,false); bar(p.w/2,m,p.w,26,true); bar(p.w/2,p.h-m,p.w,26,true); }
    else {
      // The frame stands out, so the boards behind it are darker, most of all below its upper bar.
      const inner = (x,y)=>Math.min(x-wide,p.w-wide-x,(y-wide)*.6,p.h-wide-y);
      p.fillOver((x,y)=>[[52,36,36],.62*(1-step(inner(x,y),0,13))]);
      if (brace) { const l = Math.hypot(p.w-wide*2,p.h-wide*2)+26, turn = -Math.PI/4; this.slanted(p,rand,p.w/2,p.h/2,l,wide-3,turn,options); }
      bar(p.w/2,m,p.w,wide,true); bar(p.w/2,p.h-m,p.w,wide,true); bar(m,p.h/2,wide,p.h,false); bar(p.w-m,p.h/2,wide,p.h,false);
    }
    const spots = bolts===2 ? [[m,m-5],[m,m+wide*.95]] : [[m,m]];
    for (const [a,b] of spots) for (const x of [a,p.w-a]) for (const y of [b,p.h-b]) ironwork.bolt(p,x,y,4.6);
    return p;
  },
  /** Upright boards of uneven width beside each other. */
  upright(p,rand,n,options) {
    p.fill(()=>oak.seam);
    const share = Array.from({length:n},()=>.72+.56*rand()), sum = share.reduce((a,b)=>a+b,0);
    let x = 0;
    for (const s of share) { const w = p.w*s/sum; sawnBoard(p,rand,x+w/2,p.h/2,w-2.2,p.h+24,options); x += w; }
    return p;
  },
  /** One board laid at an angle: it is painted flat on a canvas of its own and turned. */
  slanted(p,rand,cx,cy,l,h,turn,options) {
    const own = new p.constructor(Math.ceil(l),Math.ceil(h+8),p.k);
    own.fill(()=>[0,0,0]); sawnBoard(own,rand,own.w/2,own.h/2,own.w-2,h,{flat:true,...options});
    const co = Math.cos(turn), si = Math.sin(turn);
    p.block(cx+2,cy+3,l,h+3,{round:3,wob:0,turn},()=>[...oak.gap,.6]);
    p.block(cx,cy,l,h-1,{round:3,wob:0,turn,rise:10,bevel:2},(x,y)=>{ const q = clamp(Math.floor((x+own.w/2)*own.k),0,own.pw-1), j = clamp(Math.floor((y+own.h/2)*own.k),0,own.ph-1), i = (j*own.pw+q)*3; return [own.d[i],own.d[i+1],own.d[i+2]]; });
  },
};
