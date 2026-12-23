import { mulberry32 } from '../../rng.js';

// Thatch. Every course is one long, thick band of combed straw that hangs over the course below. The bands are painted
// here on a sheet of their own with a clear ground, so the pointed ends are cut out by the texture and cost no
// triangles. elements.js bends a band over a few faces: it swells above its lower edge and turns down at the eaves.
//
// x runs along the course in metres. y goes up the slope and counts courses. z is the height above the slope.
export const STRAW = .62;             // metres of slope in one course
export const LENGTH = 4, BANDS = 4;   // metres of a band before it repeats, and the number of different ones
export const TOP = 1.14, TIP = -.29;  // the part of y that a band covers; its ends hang over the course below
export const DEEP = (TOP-TIP)*STRAW;  // the same in metres
export const LOOSE = BANDS;            // one more band, whose straws are ragged at both ends, for tufts that lie on a course
const ALL = BANDS+1;
export const WIDE = 2048, HIGH = 2080; // the sheet; a band is HIGH/ALL pixels high

const lerp = (a,b,t) => a+(b-a)*t, clamp = (v,a=0,b=1) => Math.max(a,Math.min(b,v));
const step = (v,a,b) => { const t = clamp((v-a)/(b-a)); return t*t*(3-2*t); };
const mix = (a,b,t) => a.map((v,i)=>v+(b[i]-v)*t);

/** Texture coordinates in band `b`: `x` in metres along it and `d` in metres down from its upper edge. */
export const comb = (b,x,d) => [x/LENGTH,(b+lerp(.004,.996,clamp(d/DEEP)))/ALL];
/** How far a band swells at a point along it, in metres. It repeats with the painting. */
const swells = Array.from({length:BANDS},(_,b)=>{ const r = mulberry32(310+b); return Array.from({length:LENGTH*2},()=>(r()-.5)*.055); });
export const swell = (b,x) => swells[b][Math.round(x*2)%(LENGTH*2)];
/** How far its lower edge reaches down beyond the usual line there, in courses. */
const waves = Array.from({length:BANDS},(_,b)=>{ const r = mulberry32(730+b); let at = 0; return Array.from({length:LENGTH*2},()=>at = at*.2+(r()-.45)*.24); });
export const wave = (b,x) => waves[b][Math.round(x*2)%(LENGTH*2)];

// Colours from the owner's picture of the roof, from the shade under a course to the ends in the sun.
const shade = [116,76,46], brown = [164,110,62], ochre = [186,130,72], gold = [212,155,84], pale = [240,190,108];
const tones = [[0,pale],[.09,gold],[.24,ochre],[.6,brown]];
const toneAt = q => { let i = 1; while (i<tones.length-1 && q>tones[i][0]) i++; const [a,p] = tones[i-1], [b,c] = tones[i]; return mix(p,c,clamp((q-a)/(b-a))); };

/** Paint the bands with a brush, one straw at a time. Needs a browser. `size` is the width in pixels. */
export function paintStraw(size=WIDE) {
  const k = size/LENGTH, high = Math.round(size*HIGH/WIDE), band = high/ALL, canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = high;
  const ctx = canvas.getContext('2d',{willReadFrequently:true}), css = c=>`rgb(${c.map(v=>Math.round(clamp(v,0,255))).join()})`;
  for (let b=0;b<ALL;b++) {
    const rand = mulberry32(5100+b*37), S = (a,c)=>lerp(a,c,rand());
    ctx.save();
    ctx.beginPath(); ctx.rect(0,b*band,size,band); ctx.clip();
    ctx.translate(0,b*band); ctx.scale(k,band/DEEP);
    // The straw is combed into tufts. Each comes to a ragged point of its own, and some catch more light.
    const tufts = [];
    for (let x=0;x<LENGTH-.09;) { const w = S(.12,.34); tufts.push({x:x+w/2, w, low:S(.012,.08), lean:S(-.16,.16), lit:rand()}); x += w; }
    const tuftAt = x=>{ x = (x+LENGTH)%LENGTH; return tufts.reduce((p,t)=>Math.abs(t.x-x)/t.w<Math.abs(p.x-x)/p.w ? t : p); };
    const edge = (x,t)=>{ const off = Math.abs(((x-t.x+LENGTH*1.5)%LENGTH)-LENGTH/2)/t.w; return DEEP-t.low-.085*Math.min(1,off*2)**1.6; };
    /** One straw: slender, a little bent and pointed, darker along one side. Those across the seam are drawn twice. */
    const straw = (x,tip,long,wide,lean,c,root)=>{
      const x1 = x+lean*long, bend = S(-.25,.25)*wide*2, y0 = tip-long;
      const paint = ctx.createLinearGradient(0,y0,0,tip), dark = mix(c,shade,.34);
      paint.addColorStop(0,css(root)); paint.addColorStop(.75,css(c));
      for (const o of [0,x<.35 ? LENGTH : x>LENGTH-.35 ? -LENGTH : null]) {
        if (o===null) continue;
        const l = x+o, m = (x+x1)/2+o+bend, r = x1+o;
        ctx.fillStyle = paint;
        ctx.beginPath(); ctx.moveTo(l-wide*.35,y0); ctx.quadraticCurveTo(m-wide*.95,y0+long*.6,r,tip); ctx.quadraticCurveTo(m+wide*.95,y0+long*.6,l+wide*.35,y0); ctx.fill();
        ctx.fillStyle = css(dark); ctx.globalAlpha = .5;
        ctx.beginPath(); ctx.moveTo(m+wide*.28,y0+long*.35); ctx.quadraticCurveTo(m+wide*.3,y0+long*.7,r,tip); ctx.quadraticCurveTo(m+wide*.85,y0+long*.65,m+wide*.28,y0+long*.35); ctx.fill();
        ctx.globalAlpha = 1;
      }
    };
    if (b!==LOOSE) { ctx.fillStyle = css(brown); ctx.fillRect(0,0,LENGTH,DEEP*.75); }
    // Dark straw behind, seen between the tufts.
    for (let i=0;i<360;i++) { const x = rand()*LENGTH, t = tuftAt(x); straw(x,edge(x,t)+S(-.05,.03),S(.24,.36),S(.016,.026),S(-.12,.12),mix(shade,brown,rand()*.6),shade); }
    // From the lower edge upwards; each row covers the roots of the one below it. The ends in the sun come in heaps.
    for (let row=0;row<(b===LOOSE ? 7 : 19);row++) {
      const n = row<3 ? 170 : 150, patch = rand()*9;
      for (let i=0;i<n;i++) {
        const x = (i+rand())/n*LENGTH, t = tuftAt(x), up = row*.043+S(0,.055), off = ((x-t.x+LENGTH*1.5)%LENGTH)-LENGTH/2;
        const tip = edge(x,t)-up, lean = t.lean*(.4+.6*step(.4-up,0,.4))-off*.5+S(-.09,.09);
        let c = toneAt(up+.1-.17*t.lit);
        c = mix(c,rand()<.5 ? shade : gold,rand()**2*(row<3 ? .35 : .5));
        if (up>.1) c = mix(c,shade,.45*step(Math.sin(x/LENGTH*Math.PI*6+b*2+up*9)+Math.sin(x/LENGTH*Math.PI*14+b+patch*.1),.5,1.7)); // broad patches in shade
        straw(x,tip,S(.17,.3),S(.013,.024),lean,c,mix(c,up<.2 ? ochre : brown,.7));
      }
    }
    // Heaps in the body of the course: a little shade, and a tuft over it whose ends catch the sun.
    if (b!==LOOSE) for (let i=0;i<13;i++) {
      const x = rand()*LENGTH, w = S(.07,.15), tip = DEEP-S(.27,.46), lean = S(-.25,.25), lit = rand();
      for (const [n,down,c] of [[14,.03,shade],[26,0,null]]) for (let q=0;q<n;q++) {
        const off = S(-1,1);
        straw(x+off*w,tip+down-.07*off*off-S(0,.05),S(.13,.22),S(.013,.022),lean-off*.18,c ? mix(c,brown,.35) : mix(ochre,rand()<.35*lit ? pale : gold,rand()*(.4+.6*lit)),brown);
      }
    }
    // A few straws lie loose on top.
    for (let i=0;i<30;i++) { const x = rand()*LENGTH, t = tuftAt(x); straw(x,edge(x,t)-S(0,.4),S(.12,.2),S(.01,.016),S(-.3,.3),mix(gold,pale,rand()),ochre); }
    if (b===LOOSE) { ctx.restore(); continue; }
    // Shade under the course above, whose ends lie about here.
    const dim = ctx.createLinearGradient(0,.17,0,.41), a = v=>`rgba(${shade.join()},${v})`;
    dim.addColorStop(0,a(.75)); dim.addColorStop(.45,a(.4)); dim.addColorStop(1,a(0));
    ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = dim; ctx.fillRect(0,0,LENGTH,.42);
    ctx.restore();
  }
  // Carry the colour of straw under the clear parts, so the ends do not darken at a distance.
  const d = ctx.getImageData(0,0,size,high).data;
  for (let i=0;i<d.length;i+=4) if (d[i+3]<250) { const a = d[i+3]/255; for (let m=0;m<3;m++) d[i+m] = lerp(ochre[m],d[i+m],a); }
  return new Uint8Array(d.buffer.slice(0));
}
