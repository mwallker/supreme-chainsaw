// What open water is painted with: a tile of waves and foam, one of gravel, one of falling strands, and a map of how deep each river is and
// where it runs. The tiles are baked when water is first shown, and kept.
import * as THREE from 'three';
import { mulberry32, vnoise } from '../../rng.js';
import { depthAt } from './water-depth.js';

const TAU = Math.PI*2, clamp = THREE.MathUtils.clamp, smoothstep = THREE.MathUtils.smoothstep;
const tiles = new Map();
const kept = (key,make) => { if (!tiles.has(key)) tiles.set(key,make()); return tiles.get(key); };

function tile(data, wide, high, colorSpace = THREE.NoColorSpace) {
  const map = new THREE.DataTexture(data,wide,high);
  Object.assign(map,{wrapS:THREE.RepeatWrapping, wrapT:THREE.RepeatWrapping, magFilter:THREE.LinearFilter, minFilter:THREE.LinearMipmapLinearFilter, generateMipmaps:true, anisotropy:8, colorSpace});
  map.needsUpdate = true;
  return map;
}

/** Smooth noise from -1 to 1 that repeats after `u` cells one way and `v` the other. */
function grid(random, u, v) {
  const cells = Float32Array.from({length:u*v},()=>random()*2-1);
  return (x,y) => {
    x *= u; y *= v;
    const i = Math.floor(x), j = Math.floor(y), a = ((i%u)+u)%u, b = ((j%v)+v)%v, c = (a+1)%u, d = (b+1)%v;
    let s = x-i, t = y-j;
    s = s*s*s*(s*(s*6-15)+10); t = t*t*t*(t*(t*6-15)+10);
    return (cells[b*u+a]*(1-s)+cells[b*u+c]*s)*(1-t)+(cells[d*u+a]*(1-s)+cells[d*u+c]*s)*t;
  };
}

/**
 * Waves as wind and current make them: many plain ones of every bearing on top of each other, the short ones flatter, with crests that are
 * narrower than the troughs. Red and green are the slope, blue is the height, and alpha is foam: the walls between bubbles of two sizes.
 */
export const waveTile = coarse => kept(`waves${coarse}`,()=>{
  const size = coarse ? 256 : 512, random = mulberry32(4711), high = new Float32Array(size*size);
  for (let n=0;n<76;n++) {
    const long = 2.5+34*(n/76)**1.7, turn = random()*TAU, kx = Math.round(Math.cos(turn)*long), kz = Math.round(Math.sin(turn)*long), k = Math.hypot(kx,kz);
    if (!k) continue;
    const strength = k**-1.55*(.6+.8*random()), phase = random()*TAU, sx = new Float32Array(size), cx = new Float32Array(size);
    for (let i=0;i<size;i++) { sx[i] = Math.sin(kx*i/size*TAU+phase); cx[i] = Math.cos(kx*i/size*TAU+phase); }
    for (let j=0;j<size;j++) {
      const s = Math.sin(kz*j/size*TAU)*strength, c = Math.cos(kz*j/size*TAU)*strength;
      for (let i=0,at=j*size;i<size;i++,at++) high[at] += sx[i]*c+cx[i]*s;
    }
  }
  let spread = 0;
  for (const h of high) spread += h*h;
  spread = Math.sqrt(spread/high.length);
  for (let i=0;i<high.length;i++) { const h = high[i]/spread; high[i] = h+.16*h*h; }

  // The nearest and the next centre of a bubble, on a tile that repeats.
  const bubbles = [9,21].map(n=>{ const spots = Float32Array.from({length:n*n*2},()=>random()); return (x,y)=>{
    x *= n; y *= n;
    const i = Math.floor(x), j = Math.floor(y);
    let one = 9, two = 9;
    for (let b=j-1;b<=j+1;b++) for (let a=i-1;a<=i+1;a++) {
      const k = 2*(((b+n)%n)*n+(a+n)%n), d = Math.hypot(a+spots[k]-x,b+spots[k+1]-y);
      if (d<one) { two = one; one = d; } else if (d<two) two = d;
    }
    return two-one;
  }; });
  const bend = [grid(random,7,7),grid(random,7,7)], tear = grid(random,5,5), crumb = grid(random,46,46);
  const data = new Uint8Array(size*size*4), byte = v => clamp(Math.round(127.5+127.5*v),0,255);
  for (let j=0;j<size;j++) for (let i=0;i<size;i++) {
    const at = j*size+i, x = i/size, y = j/size, slope = size/512*4.6;
    data[at*4] = byte((high[j*size+(i+1)%size]-high[j*size+(i+size-1)%size])*slope);
    data[at*4+1] = byte((high[((j+1)%size)*size+i]-high[((j+size-1)%size)*size+i])*slope);
    data[at*4+2] = byte(high[at]*.36);
    const u = x+.035*bend[0](x,y), v = y+.035*bend[1](x,y), wide = bubbles[0]((u+1)%1,(v+1)%1), small = bubbles[1]((u+1)%1,(v+1)%1);
    const wall = Math.max(1-wide/.30,.72*(1-small/.42));
    data[at*4+3] = clamp(Math.round(255*(.60*Math.max(0,wall)+.27*(.5+.5*tear(x,y))+.13*(.5+.5*crumb(x,y)))),0,255);
  }
  return tile(data,size,size);
});

/** Gravel of a river bed, seen from above: round stones of many sizes, sorted so that the small ones lie between the large ones. */
export const gravelTile = coarse => kept(`gravel${coarse}`,()=>{
  const size = coarse ? 512 : 1024, random = mulberry32(90210), canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d',{willReadFrequently:true}), unit = size/1024;
  ctx.fillStyle = '#3a352d';
  ctx.fillRect(0,0,size,size);
  const kinds = [[122,112,98],[98,96,94],[146,134,112],[112,92,76],[84,88,86],[158,152,140],[126,104,80]];
  const lie = [], fits = (x,y,w)=>lie.every(s=>{ const dx = Math.abs(s[0]-x), dy = Math.abs(s[1]-y); return Math.hypot(Math.min(dx,size-dx),Math.min(dy,size-dy))>(s[2]+w)*.86; });
  function stone(x,y,w) {
    const [red,green,blue] = kinds[Math.floor(random()*kinds.length)], bright = .72+.5*random(), turn = random()*TAU, flat = .62+.34*random(), sides = 7+Math.floor(random()*4);
    const rim = Array.from({length:sides},(_,i)=>{ const a = (i+.35*random())/sides*TAU, far = .86+.2*random(); return [Math.cos(a)*far,Math.sin(a)*far*flat]; });
    const tone = f => `rgb(${[red,green,blue].map(c=>clamp(Math.round(c*bright*f),0,255))})`;
    const outline = grow => {
      ctx.beginPath();
      rim.forEach((p,i)=>{ const q = rim[(i+1)%sides], mx = (p[0]+q[0])/2*w*grow, my = (p[1]+q[1])/2*w*grow; if (!i) { const o = rim[sides-1]; ctx.moveTo((o[0]+p[0])/2*w*grow,(o[1]+p[1])/2*w*grow); } ctx.quadraticCurveTo(p[0]*w*grow,p[1]*w*grow,mx,my); });
      ctx.closePath();
    };
    const cos = Math.cos(turn), sin = Math.sin(turn), lit = [(-.55*cos-.6*sin)*w,(.55*sin-.6*cos)*w]; // towards the upper left, in the turned frame
    for (const px of [x,x<size/2 ? x+size : x-size]) for (const py of [y,y<size/2 ? y+size : y-size]) {
      if (px<-w*1.4 || px>size+w*1.4 || py<-w*1.4 || py>size+w*1.4) continue;
      ctx.setTransform(cos,sin,-sin,cos,px+w*.10,py+w*.13);
      ctx.fillStyle = 'rgba(12,10,8,.62)'; outline(1.12); ctx.fill();
      ctx.setTransform(cos,sin,-sin,cos,px,py);
      const shade = ctx.createLinearGradient(lit[0],lit[1],-lit[0],-lit[1]);
      shade.addColorStop(0,tone(1.34)); shade.addColorStop(.42,tone(1)); shade.addColorStop(1,tone(.52));
      ctx.fillStyle = shade; outline(1); ctx.fill();
      ctx.fillStyle = tone(1.42); ctx.globalAlpha = .18;
      ctx.beginPath(); ctx.ellipse(lit[0]*.38,lit[1]*.38,w*.42,w*.24*flat+w*.06,0,0,TAU); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
  for (let n=0;n<2600;n++) stone(random()*size,random()*size,(3+5*random())*unit); // the grit below
  for (const [count,least,most] of [[26,52,84],[130,28,50],[900,13,27]]) for (let n=0,tries=0;n<count && tries<count*14;tries++) {
    const x = random()*size, y = random()*size, w = (least+(most-least)*random()**1.6)*unit;
    if (!fits(x,y,w)) continue;
    lie.push([x,y,w]); stone(x,y,w); n++;
  }
  ctx.setTransform(1,0,0,1,0,0);
  return tile(new Uint8Array(ctx.getImageData(0,0,size,size).data.buffer),size,size,THREE.SRGBColorSpace);
});

/**
 * Water that falls: long strands that split and join, drawn out downwards. Red is how much water there is, green its finer part, and blue the
 * slope of the strands from side to side.
 */
export const strandTile = coarse => kept(`strands${coarse}`,()=>{
  const wide = coarse ? 256 : 512, high = wide*2, random = mulberry32(1812), data = new Uint8Array(wide*high*4), thick = new Float32Array(wide*high);
  const sway = grid(random,5,3), curl = grid(random,13,9), octaves = [[7,3,.34],[15,6,.27],[31,13,.2],[63,34,.12],[127,90,.07]].map(([u,v,part])=>[grid(random,u,v),part]);
  for (let j=0;j<high;j++) for (let i=0;i<wide;i++) {
    const y = j/high, x = i/wide+.045*sway(i/wide,y)+.012*curl(i/wide,y);
    let sum = 0, fine = 0;
    octaves.forEach(([noise,part],k)=>{ const n = noise(x,y), ridge = k<3 ? 1-1.7*Math.abs(n) : .5+.5*n; sum += part*ridge; if (k>1) fine += part*2.4*ridge; });
    thick[j*wide+i] = sum;
    data[(j*wide+i)*4+1] = clamp(Math.round(255*fine),0,255);
  }
  const sorted = thick.slice().sort(), low = sorted[Math.floor(sorted.length*.02)], top = sorted[Math.floor(sorted.length*.985)];
  for (let j=0;j<high;j++) for (let i=0;i<wide;i++) {
    const at = j*wide+i, side = thick[j*wide+(i+1)%wide]-thick[j*wide+(i+wide-1)%wide];
    data[at*4] = clamp(Math.round(255*(thick[at]-low)/(top-low)),0,255);
    data[at*4+2] = clamp(Math.round(127.5+127.5*side*wide/512*4),0,255);
    data[at*4+3] = 255;
  }
  return tile(data,wide,high);
});

/**
 * Finds the way to the bank and the current of everything that is wet on a map, cell by cell. It has a current where it can leave the map at two
 * places or where a fall feeds it. `solids` tells what stands in it, `landing` is {x, z, half} of a fall, and `streamAt(x,z)` the current of a
 * stream on a hill. `wet` is without the cells of that stream, which are in `own`.
 */
function survey(spanX, spanZ, wetAt, solids, landing, streamAt) {
  const fine = Math.min(6,640/Math.max(spanX,spanZ)), W = Math.ceil(spanX*fine), H = Math.ceil(spanZ*fine), step = spanX/W, stepZ = spanZ/H;
  const wet = new Uint8Array(W*H), far = new Float32Array(W*H);
  for (let j=0;j<H;j++) for (let i=0;i<W;i++) wet[j*W+i] = +wetAt((i+.5)*step,(j+.5)*stepZ);
  for (const {x,z,w} of solids) for (let j=Math.max(0,Math.floor((z-w)/stepZ));j<Math.min(H,(z+w)/stepZ);j++) for (let i=Math.max(0,Math.floor((x-w)/step));i<Math.min(W,(x+w)/step);i++)
    if (Math.hypot((i+.5)*step-x,(j+.5)*stepZ-z)<w*.8) wet[j*W+i] = 0;
  // The way to the bank, in two passes. Water that leaves the map has no bank there.
  for (let k=0;k<far.length;k++) far[k] = wet[k] ? 99 : 0;
  const reach = (k,i,j,di,dj) => { if (i+di>=0 && i+di<W && j+dj>=0 && j+dj<H) far[k] = Math.min(far[k],far[k+dj*W+di]+(di && dj ? 1.414 : 1)*step); };
  for (let j=0;j<H;j++) for (let i=0;i<W;i++) for (const [di,dj] of [[-1,0],[0,-1],[-1,-1],[1,-1]]) reach(j*W+i,i,j,di,dj);
  for (let j=H-1;j>=0;j--) for (let i=W-1;i>=0;i--) for (const [di,dj] of [[1,0],[0,1],[1,1],[-1,1]]) reach(j*W+i,i,j,di,dj);

  const speedX = new Float32Array(W*H), speedZ = new Float32Array(W*H), foam = new Float32Array(W*H);
  const cells = [], gates = [], owned = new Map();
  // A stream on a hill has its own current. It is no part of the water below, even if that comes close to it on the map.
  for (let j=0;j<H;j++) for (let i=0;i<W;i++) {
    const k = j*W+i, own = wet[k] && streamAt((i+.5)*step,(j+.5)*stepZ);
    if (own) { owned.set(k,own); speedX[k] = own.vx; speedZ[k] = own.vz; foam[k] = .03+.34*Math.exp(-own.lip/.55); wet[k] = 0; }
  }
  for (let j=0;j<H;j++) for (let i=0;i<W;i++) if (wet[j*W+i]) (i<1 || j<1 || i>=W-1 || j>=H-1 ? gates : cells).push(j*W+i);
  const source = landing ? cells.filter(k=>Math.hypot((k%W+.5)*step-landing.x,(Math.floor(k/W)+.5)*stepZ-landing.z)<landing.half+.25) : [];
  if (gates.length) {
    // Still water between banks has a potential whose slope is the current: it finds its own way round bends and stones.
    const press = new Float32Array(W*H), held = new Uint8Array(W*H);
    for (const k of gates) { press[k] = -(k%W)*step; held[k] = 1; }
    if (source.length) { const top = Math.max(...gates.map(k=>press[k]))+2.5; for (const k of source) { press[k] = top; held[k] = 1; } }
    const mean = gates.reduce((sum,k)=>sum+press[k],0)/gates.length;
    for (const k of cells) if (!held[k]) press[k] = mean-((k%W)-W/2)*step*.5;
    const loose = cells.filter(k=>!held[k]);
    for (let round=0;round<260;round++) for (let n=0;n<loose.length;n++) {
      const k = loose[round%2 ? loose.length-1-n : n];
      let sum = 0, count = 0;
      for (const o of [k-1,k+1,k-W,k+W]) if (wet[o]) { sum += press[o]; count++; }
      if (count) press[k] += 1.75*(sum/count-press[k]);
    }
    const along = (k,a,b,d) => wet[a] && wet[b] ? (press[a]-press[b])/(2*d) : wet[a] ? (press[a]-press[k])/d : wet[b] ? (press[k]-press[b])/d : 0;
    const speeds = [];
    for (const k of cells) { speedX[k] = along(k,k-1,k+1,step); speedZ[k] = along(k,k-W,k+W,stepZ); speeds.push(Math.hypot(speedX[k],speedZ[k])); }
    speeds.sort((a,b)=>a-b);
    const usual = speeds[Math.floor(speeds.length*.5)] || 1;
    for (const k of cells) {
      const v = Math.hypot(speedX[k],speedZ[k])/usual, slow = v ? .24*Math.min(3,v**.6)/v/usual : 0; // m/s, evened out
      speedX[k] *= slow; speedZ[k] *= slow;
      foam[k] = .34*smoothstep(v,1.8,4)*smoothstep(far[k],0,.35);
    }
  }
  if (source.length) { // foam of the fall, thinning out with the way it has gone. Nothing of it can be seen beyond 12 m
    const way = new Float32Array(W*H).fill(99);
    let edge = source;
    for (const k of source) way[k] = 0;
    while (edge.length) {
      const next = [];
      for (const k of edge) { const i = k%W, j = Math.floor(k/W); for (const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1]]) { const a = i+di, b = j+dj, o = b*W+a; if (a>=0 && a<W && b>=0 && b<H && wet[o] && way[k]<12 && way[o]>way[k]+step+1e-3) { way[o] = way[k]+step; next.push(o); } } }
      edge = next;
    }
    for (const k of cells) foam[k] = Math.max(foam[k],.54*Math.exp(-way[k]/2.1));
  }
  return {W, H, step, stepZ, wet, far, speedX, speedZ, foam, cells, own:owned};
}

/**
 * The course of all open water of a map. Red is how deep it looks, up to DEEPEST metres: the beds of the map are flat, so it follows the way to
 * the nearest bank. Green and blue are the current, as parts of FASTEST in m/s, and alpha is the foam that it carries.
 */
export const DEEPEST = 1.28, FASTEST = .8;
export function channelMap(spanX, spanZ, wetAt, solids, landing, streamAt = () => null) {
  const {W,H,far,speedX,speedZ,foam} = survey(spanX,spanZ,wetAt,solids,landing,streamAt), data = new Uint8Array(W*H*4);
  for (let k=0;k<W*H;k++) {
    data[k*4] = Math.round(255*clamp(depthAt(far[k])/DEEPEST,0,1));
    data[k*4+1] = clamp(Math.round(128+127*speedX[k]/FASTEST),0,255);
    data[k*4+2] = clamp(Math.round(128+127*speedZ[k]/FASTEST),0,255);
    data[k*4+3] = Math.round(255*clamp(foam[k],0,1));
  }
  const map = new THREE.DataTexture(data,W,H);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

/**
 * The course of lava, for a paint that flows with it. Red and green are metres along the current and across it: whatever is painted in these
 * bends with the bed, parts round stones and joins again behind them, and moves on when something is added to the first one, without ever being
 * drawn out. Blue is 1 where there is a current and 0 in a lake, and alpha the way to the bank in metres.
 */
export function courseMap(spanX, spanZ, wetAt, solids, landing, streamAt = () => null) {
  const {W,H,step,stepZ,wet,far,speedX,speedZ,cells,own} = survey(spanX,spanZ,wetAt,solids,landing,streamAt);
  const along = new Float32Array(W*H), across = new Float32Array(W*H), flows = new Float32Array(W*H), known = new Uint8Array(W*H), ways = [[1,0],[-1,0],[0,1],[0,-1]];
  const inside = new Uint8Array(W*H), pockets = [], end = Math.max(0,...[...own.values()].map(o=>o.s))*.72;
  for (const k of cells) inside[k] = 1;
  const calm = k => { const x = (k%W+.5)*step, z = (Math.floor(k/W)+.5)*stepZ; along[k] = x+1.5*vnoise(x*.27,z*.27,5); across[k] = z+1.5*vnoise(x*.27+9,z*.27,6); known[k] = 1; };
  for (const first of cells) {
    if (known[first]) continue;
    // One body, from one of its cells outwards. Where it flows, a metre of the map is about a metre of the course: less than that in a calm corner.
    const body = [first], dirX = new Map(), dirZ = new Map();
    known[first] = 1;
    for (let n=0;n<body.length;n++) for (const [di,dj] of ways) { const o = body[n]+dj*W+di; if (inside[o] && !known[o]) { known[o] = 1; body.push(o); } }
    const pace = k => Math.hypot(speedX[k],speedZ[k])/.24, flowing = body.reduce((sum,k)=>sum+Math.min(1,pace(k)),0)/body.length>.4;
    if (!flowing) {
      if (body.length*step*stepZ<2) { pockets.push(...body); for (const k of body) known[k] = 2; } else body.forEach(calm);
      continue;
    }
    for (const k of body) { const v = pace(k), full = v>1e-3 ? clamp(v,.6,1.5)/v/.24 : 0; dirX.set(k,speedX[k]*full); dirZ.set(k,speedZ[k]*full); flows[k] = 1; }
    // Two heights whose slopes are the current and the way across it, as well as that can be done.
    for (const [field,slopeX,slopeZ] of [[along,k=>dirX.get(k),k=>dirZ.get(k)],[across,k=>-dirZ.get(k),k=>dirX.get(k)]]) {
      const gx = Float32Array.from(body,slopeX), gz = Float32Array.from(body,slopeZ), at = new Int32Array(W*H).fill(-1);
      body.forEach((k,n)=>{ at[k] = n; });
      const rise = (n,o,di,dj) => di ? di*step*(gx[n]+gx[o])/2 : dj*stepZ*(gz[n]+gz[o])/2;
      body.forEach((k,n)=>{ if (!n) { field[k] = 0; return; } for (const [di,dj] of ways) { const o = at[k-dj*W-di]; if (o>=0 && o<n) { field[k] = field[body[o]]+rise(n,o,di,dj); return; } } });
      const order = body.map((_,n)=>n).sort((a,b)=>body[a]-body[b]);
      for (let round=0;round<60;round++) for (let i=0;i<order.length;i++) {
        const n = order[round%2 ? order.length-1-i : i], k = body[n];
        let sum = 0, count = 0;
        for (const [di,dj] of ways) { const o = at[k-dj*W-di]; if (o>=0) { sum += field[body[o]]+rise(n,o,di,dj); count++; } }
        if (count) field[k] += 1.7*(sum/count-field[k]);
      }
    }
    // Below a fall it goes on from where the stream has ended.
    const foot = landing && Math.floor(landing.z/stepZ)*W+Math.floor(landing.x/step);
    if (landing && own.size && dirX.has(foot)) { const a = end-along[foot], c = across[foot]; for (const k of body) { along[k] += a; across[k] -= c; } }
  }
  for (const [k,{s,side}] of own) { along[k] = s*.72; across[k] = side; flows[k] = known[k] = 1; }
  // Go on under the banks, for whatever is read between two cells. A pocket at the bank belongs to what is beside it: with a course of its own the
  // paint would be crushed in between.
  const most = 1.5*Math.max(step,stepZ), onwards = (field,o,p) => field[o]+clamp(field[o]-field[p],-most,most);
  function spread(rounds) {
    for (let round=0;round<rounds;round++) {
      const next = [];
      for (let j=0;j<H;j++) for (let i=0;i<W;i++) {
        const k = j*W+i;
        if (known[k]) continue;
        let a = 0, c = 0, f = 0, count = 0;
        for (const [di,dj] of ways) {
          const i1 = i+di, j1 = j+dj, o = j1*W+i1, i2 = i1+di, j2 = j1+dj, p = j2*W+i2;
          if (i1<0 || j1<0 || i1>=W || j1>=H || !known[o]) continue;
          const beyond = i2>=0 && j2>=0 && i2<W && j2<H && known[p] && flows[p]===flows[o];
          a += beyond ? onwards(along,o,p) : along[o]; c += beyond ? onwards(across,o,p) : across[o]; f += flows[o]; count++;
        }
        if (count) next.push([k,a/count,c/count,Math.round(f/count)]);
      }
      for (const [k,a,c,f] of next) { along[k] = a; across[k] = c; flows[k] = f; known[k] = 1; }
    }
  }
  for (const k of pockets) known[k] = 0;
  spread(4);
  for (const k of pockets) if (!known[k]) calm(k); // a pool that lies alone
  spread(3);
  const data = new Float32Array(W*H*4);
  for (let k=0;k<W*H;k++) data.set([along[k],across[k],flows[k],wet[k] || own.has(k) ? far[k] : 0],k*4);
  const map = new THREE.DataTexture(data,W,H,THREE.RGBAFormat,THREE.FloatType);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}
