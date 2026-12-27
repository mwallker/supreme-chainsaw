import { mulberry32 } from '../../rng.js';

// The surface of broken rock, for cliffs. It is cut like a sculpture and then baked into one small tile that repeats: slabs that lean against
// each other, flakes knocked off them, cracks, and a grain. No DOM and no THREE, so a test can read it.

/** How many metres the tile measures. */
export const SPAN = 4;

/**
 * Four bytes for each texel. Red and green: which way the surface leans, to the right and up, 128 for not at all. Blue: how much light gets there,
 * from a crevice (dark) over a plain face (128) to a worn edge (light). Alpha: the tone of the paint, 128 on average.
 * `block` is how wide and high the slabs are in metres. The first row is the lowest.
 */
export function rockFace({size = 1024, seed = 5, block = [.95,.62]} = {}) {
  const random = mulberry32(seed), N = size, mask = N-1, scale = SPAN/N, h = new Float32Array(N*N).fill(-.2), tone = new Float32Array(N*N);
  const between = (a,b) => a+(b-a)*random();
  /** Calls `each(texel, x, y, outside)` for a polygon around a point: metres from the middle, and how far outside of the edge, up to `margin`. */
  function polygon(cx,cy,rx,ry,turn,sides,margin,each) {
    const nx = new Float64Array(sides), ny = new Float64Array(sides), reach = new Float64Array(sides), c = Math.cos(turn), s = Math.sin(turn);
    for (let i=0;i<sides;i++) {
      const a = (i+between(-.28,.28))/sides*2*Math.PI, x = Math.cos(a)*ry, y = Math.sin(a)*rx, l = Math.hypot(x,y); // normals of an ellipse
      nx[i] = (x*c-y*s)/l; ny[i] = (x*s+y*c)/l; reach[i] = Math.hypot(x*rx,y*ry)/l*between(.78,1.08);
    }
    const far = 1.25*Math.hypot(Math.abs(c)*rx+Math.abs(s)*ry,Math.abs(s)*rx+Math.abs(c)*ry)+margin, y1 = Math.floor((cy+far)/scale);
    for (let j=Math.ceil((cy-far)/scale);j<=y1;j++) {
      const y = j*scale-cy, row = (j&mask)*N;
      let from = -far, to = far;
      for (let k=0;k<sides;k++) {
        const x = (margin+reach[k]-ny[k]*y)/nx[k];
        if (nx[k]>0) to = Math.min(to,x); else from = Math.max(from,x);
      }
      for (let i=Math.ceil((cx+from)/scale);i*scale<cx+to;i++) {
        const x = i*scale-cx;
        let out = -9;
        for (let k=0;k<sides;k++) { const d = nx[k]*x+ny[k]*y-reach[k]; if (d>out) out = d; }
        each(row+(i&mask),x,y,out);
      }
    }
  }

  // Slabs. Each is a low roof of two or three planes with steep sides, and the highest one shows.
  const wide = Math.min(1.7,block[0]*1.15), high = Math.min(1.7,block[1]*1.15), columns = Math.max(2,Math.round(SPAN/wide)), rows = Math.max(2,Math.round(SPAN/high));
  const deep = .11*Math.sqrt(Math.min(wide,high)/.5), slabs = [];
  for (let j=0;j<rows;j++) for (let i=0;i<columns;i++) for (let k=0;k<(random()<.45 ? 2 : 1);k++) slabs.push([(i+between(.1,.9)+.5*(j&1))*SPAN/columns,(j+between(.15,.85))*SPAN/rows,k]);
  for (const [x,y,small] of slabs) {
    const rx = wide*between(.72,1.1)*(small ? .6 : 1), ry = high*between(.75,1.15)*(small ? .6 : 1), top = between(0,deep)*(small ? 1.15 : 1);
    const planes = Array.from({length:3},()=>[between(-.3,.3)/Math.max(.6,rx),between(-.34,.26)/Math.max(.6,ry),between(0,.035)]), shade = between(-1,1);
    polygon(x,y,rx,ry,between(-.16,.16),5+Math.floor(random()*3),.09,(k,px,py,out)=>{
      let v = Infinity;
      for (const [a,b,c] of planes) v = Math.min(v,a*px+b*py+c);
      v += top-2.1*Math.max(0,out)-.35*Math.max(0,out+.05); // the rim is worn before it breaks off
      if (v>h[k]) { h[k] = v; tone[k] = shade; }
    });
  }
  // Flakes knocked off the edges. Each leaves a flat scar that lies across the edge, about as the rock around it does on average.
  const strike = (count,from,to,depth) => {
    const d = Math.max(2,Math.round((from+to)/2/scale)), soft = blur(h,N,d);
    for (let n=0;n<count;n++) {
      let k = 0, best = -9;
      for (let t=0;t<14;t++) { const at = random()*N*N|0, out = h[at]-soft[at]; if (out>best) { best = out; k = at; } }
      if (best<.2*depth) continue; // a flat place: a pit there looks like a hole
      const i = k&mask, j = (k-i)/N, r = between(from,to), shade = between(-.6,.6);
      const a = (soft[j*N+((i+d)&mask)]-soft[j*N+((i-d)&mask)])/(2*d*scale)+between(-.16,.16), b = (soft[((j+d)&mask)*N+i]-soft[((j-d)&mask)*N+i])/(2*d*scale)+between(-.16,.16);
      const floor = h[k]-Math.min(depth,best)*between(.45,.95);
      polygon(i*scale,j*scale,r*between(1,1.9),r,Math.atan2(-a,b)+between(-.3,.3),5,.06,(k,px,py,out)=>{
        const v = floor+a*px+b*py+.75*Math.max(0,out)+.2*Math.max(0,out+.05);
        if (v<h[k]) { h[k] = v; tone[k] = .5*tone[k]+.6*shade; }
      });
    }
  };
  strike(64,.13,.32,.055);
  strike(120,.05,.12,.018);

  // Cracks run on from one bend to the next, and get thin at both ends.
  const cracks = new Float32Array(N*N);
  for (let n=0;n<9;n++) {
    let x = random()*SPAN, y = random()*SPAN, turn = (random()<.5 ? 0 : Math.PI/2)+between(-.5,.5);
    const way = turn, legs = 9+Math.floor(random()*12), thick = between(.003,.0075), far = between(.03,.075);
    for (let leg=0;leg<legs;leg++) {
      turn = way+.45*(turn-way)+between(-.55,.55)*(random()<.25 ? 1.9 : .7);
      const nx = Math.cos(turn)*far, ny = Math.sin(turn)*far, steps = Math.ceil(far/scale);
      for (let s=0;s<steps;s++) {
        const px = x+nx*s/steps, py = y+ny*s/steps, w = thick*Math.sin(Math.PI*(leg+s/steps)/legs), reach = Math.ceil(w/scale+1);
        const ix = Math.round(px/scale), iy = Math.round(py/scale);
        for (let b=-reach;b<=reach;b++) for (let a=-reach;a<=reach;a++) {
          const v = Math.min(1,w/scale)*(1-Math.hypot((ix+a)*scale-px,(iy+b)*scale-py)/(w+scale));
          if (v>0) { const k = ((iy+b)&mask)*N+((ix+a)&mask); if (v>cracks[k]) cracks[k] = v; }
        }
      }
      x += nx; y += ny;
    }
  }
  for (let k=0;k<h.length;k++) h[k] -= .022*cracks[k];

  // The grain: short dabs of a broad brush that follow the lean of the face. They stand out a little, so that they catch the light, and differ in tone.
  const paint = new Float32Array(N*N);
  for (let n=0;n<5200;n++) {
    const cx = random()*N|0, cy = random()*N|0, d = 9, k0 = cy*N+cx;
    const gx = h[cy*N+((cx+d)&mask)]-h[cy*N+((cx-d)&mask)], gy = h[((cy+d)&mask)*N+cx]-h[((cy-d)&mask)*N+cx], steep = Math.hypot(gx,gy)/(2*d*scale);
    // Down the slope on a leaning face, and any way on a flat one.
    const turn = steep>.08 ? Math.atan2(gy,gx)+between(-.45,.45) : between(-.5,.5)+(tone[k0]>0 ? .7 : -.9), c = Math.cos(turn), s = Math.sin(turn);
    const big = n<1500 ? 1 : .55, length = between(.035,.085)*big, thick = between(.010,.022)*big, up = between(-1,1), rim = Math.ceil(length/scale);
    for (let j=-rim;j<=rim;j++) for (let i=-rim;i<=rim;i++) {
      const a = Math.abs(i*c+j*s)*scale/length, b = (j*c-i*s)*scale/thick, d2 = a*a*a+b*b;
      if (d2>=1) continue;
      const k = ((cy+j)&mask)*N+((cx+i)&mask), much = Math.min(1,2.4*(1-d2))*.62;
      paint[k] += (up*(1+.25*b)-paint[k])*much; // one edge of a stroke is lighter
    }
  }
  for (let k=0;k<h.length;k++) h[k] += .0016*paint[k];

  // Light. What lies deeper than its surroundings gets less of the sky, and edges are worn light.
  const fine = blur(h,N,1,1), near = blur(h,N,Math.round(.010/scale)), far = blur(h,N,Math.round(.075/scale)), data = new Uint8Array(N*N*4), byte = v => Math.max(0,Math.min(255,Math.round(v)));
  for (let j=0;j<N;j++) for (let i=0;i<N;i++) {
    const k = j*N+i, dx = (fine[j*N+((i+1)&mask)]-fine[j*N+((i-1)&mask)])/(2*scale), dy = (fine[((j+1)&mask)*N+i]-fine[((j-1)&mask)*N+i])/(2*scale), l = Math.hypot(dx,dy,1);
    const close = fine[k]-near[k], wideOut = h[k]-far[k];
    data[k*4] = byte(128-127*dx/l); data[k*4+1] = byte(128-127*dy/l);
    data[k*4+2] = byte(128+11000*(close<0 ? close*1.1 : close)+1500*Math.min(.02,wideOut)-70*cracks[k]);
    data[k*4+3] = byte(128+46*paint[k]+34*tone[k]);
  }
  return data;
}

/** A box that slides over the tile. Two passes come close to a Gaussian. */
export function blur(from,N,r,passes = 2) {
  let a = Float32Array.from(from), b = new Float32Array(N*N);
  const mask = N-1, w = 1/(2*r+1);
  for (let pass=0;pass<passes;pass++) {
    for (let j=0;j<N;j++) {
      const row = j*N;
      let sum = 0;
      for (let i=-r;i<=r;i++) sum += a[row+(i&mask)];
      for (let i=0;i<N;i++) { b[row+i] = sum*w; sum += a[row+((i+r+1)&mask)]-a[row+((i-r)&mask)]; }
    }
    [a,b] = [b,a];
    // columns, a whole row at a time
    const sums = new Float64Array(N);
    for (let j=-r;j<=r;j++) { const row = (j&mask)*N; for (let i=0;i<N;i++) sums[i] += a[row+i]; }
    for (let j=0;j<N;j++) {
      const row = j*N, on = ((j+r+1)&mask)*N, off = ((j-r)&mask)*N;
      for (let i=0;i<N;i++) { b[row+i] = sums[i]*w; sums[i] += a[on+i]-a[off+i]; }
    }
    [a,b] = [b,a];
  }
  return a;
}
