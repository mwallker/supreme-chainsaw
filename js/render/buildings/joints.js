import { HOUSE_PART } from '../enums.js';
import { add, cross, dot, scale, sub, unit } from './vector.js';

// Ambient occlusion of a finished building. The elements are painted one by one and know nothing of each other, so where
// one beam runs into another nothing marks the joint. Once a house stands, every flat face gets its own patch on a small
// map, and rays from each point of it look for other parts close by. The result is one map for the house.

const STEP = .036;  // metres between two points of the map; a narrow face still gets four
const REACH = .26;  // how far a neighbour still casts its shade
const TOUCH = .12;  // closer than this it draws a darker line, where the parts touch
const WIDTH = 1024, LIMIT = 160; // texels: width of the map, and the longest side of a patch
const RAYS = 24;
const BURIED = 2;   // a point that no one sees
const SKIP = 4;     // first look only at every fourth point, and fill in where those agree
// Spread evenly over the half sphere, with more rays along the normal, as light falls.
const rays = Array.from({length:RAYS},(_,i)=>{ const r = Math.sqrt((i+.5)/RAYS), a = i*2.39996; return [r*Math.cos(a),r*Math.sin(a),Math.sqrt(1-r*r)]; });

/** The numbers that stand for these parts of a house in `pack`. Every other part gets one of its own. */
const BASE = 0, ROOF = 1, UPPER = 2;

/**
 * Put the shapes of a house into a few flat lists, which can be sent to a worker. Every shape has the `position` and `index`
 * lists of a mesh, and `part`, which names the part of each triangle. Parts can be hidden to look inside, and 'base' never is.
 * Parts with the same number in `kin`, one for each vertex, do not shade each other; 0 stands for no kin. A shape marked
 * `mute` casts shade but gets no place on the map.
 */
export function pack(shapes) {
  const sum = f=>shapes.reduce((n,s)=>n+f(s),0), corners = sum(s=>s.position.length/3), triangles = sum(s=>s.index.length/3);
  const out = {position:new Float64Array(corners*3), kin:new Uint8Array(corners), index:new Uint32Array(triangles*3), part:new Uint16Array(triangles), shapes:[]};
  const names = new Map([[HOUSE_PART.BASE,BASE],[HOUSE_PART.ROOF,ROOF],[HOUSE_PART.UPPER,UPPER]]);
  let first = 0, t = 0;
  for (const {position,index,kin,part,mute} of shapes) {
    out.position.set(position,first*3); out.kin.set(kin,first);
    for (let i=0;i<index.length;i++) out.index[t*3+i] = first+index[i];
    for (let i=0;i<part.length;i++) { if (!names.has(part[i])) names.set(part[i],names.size); out.part[t+i] = names.get(part[i]); }
    out.shapes.push({corners:position.length/3, triangles:part.length, mute:!!mute});
    first += position.length/3; t += part.length;
  }
  return out;
}

/**
 * Bake what `pack` made. Returns {spots, data, width, height}: a place on the map for each vertex, and two bytes per texel,
 * 255 in the open. The first counts all neighbours, the second only those that are still there when the house is opened.
 * The first texel is always open, so a mesh without places can use the same material.
 * Faces do not depend on each other, so several workers can share a house: each bakes `turn` of `of` and leaves the
 * rest of the map at 255, for `join`.
 */
export function bakeJoints({position,index,kin,part,shapes},turn=0,of=1) {
  const count = position.length/3, at = i=>[position[i*3],position[i*3+1],position[i*3+2]], mute = new Uint8Array(part.length);
  let next = 0;
  for (const s of shapes) { if (s.mute) mute.fill(1,next,next+s.triangles); next += s.triangles; }

  // ---- every triangle that can cast shade, sorted into cells
  const total = index.length/3, tri = new Float64Array(total*9), box = new Float64Array(total*6), cells = new Map(), family = new Uint8Array(total);
  const cell = v=>Math.floor(v/REACH), key = (x,y,z)=>(x+512)*1048576+(y+512)*1024+z+512;
  for (let t=0;t<total;t++) {
    family[t] = kin[index[t*3]];
    for (let k=0;k<3;k++) {
      let lo = Infinity, hi = -Infinity;
      for (let c=0;c<3;c++) { const v = position[index[t*3+c]*3+k]; tri[t*9+c*3+k] = v; lo = Math.min(lo,v); hi = Math.max(hi,v); }
      box[t*6+k] = lo; box[t*6+3+k] = hi;
    }
    for (let x=cell(box[t*6]);x<=cell(box[t*6+3]);x++) for (let y=cell(box[t*6+1]);y<=cell(box[t*6+4]);y++) for (let z=cell(box[t*6+2]);z<=cell(box[t*6+5]);z++) {
      const id = key(x,y,z);
      if (cells.has(id)) cells.get(id).push(t); else cells.set(id,[t]);
    }
  }

  // ---- faces: triangles that share corners
  const root = Int32Array.from({length:count},(_,i)=>i), find = i=>{ while (root[i]!==i) i = root[i] = root[root[i]]; return i; };
  for (let i=0;i<index.length;i+=3) { root[find(index[i+1])] = find(index[i]); root[find(index[i+2])] = find(index[i]); }
  const faces = new Map();
  for (let i=0;i<index.length;i+=3) { const id = find(index[i]); if (!faces.has(id)) faces.set(id,[]); faces.get(id).push(i/3); }

  // ---- a flat patch for every face that has a neighbour in front of it
  const spot = new Float32Array(count*2), patches = [], stamp = new Int32Array(total).fill(-1);
  let look = 0;
  for (const own of faces.values()) {
    if (mute[own[0]]) continue;
    look++;
    const corners = [...new Set(own.flatMap(f=>[index[f*3],index[f*3+1],index[f*3+2]]))], points = corners.map(at);
    let n = [0,0,0], along = [1,0,0], longest = 0;
    for (const f of own) {
      const p = [0,1,2].map(c=>at(index[f*3+c]));
      n = add(n,cross(sub(p[1],p[0]),sub(p[2],p[0])));
      for (let c=0;c<3;c++) { const e = sub(p[(c+1)%3],p[c]), l = dot(e,e); if (l>longest) { longest = l; along = e; } }
      stamp[f] = look;
    }
    if (dot(n,n)<1e-14) continue;
    n = unit(n);
    const u = unit(sub(along,scale(n,dot(along,n)))), v = cross(n,u), flat = points.map(p=>[dot(p,u),dot(p,v)]);
    const lo = [0,1].map(k=>Math.min(...flat.map(q=>q[k]))), size = [0,1].map(k=>Math.max(...flat.map(q=>q[k]))-lo[k]);
    const low = [0,1,2].map(k=>Math.min(...points.map(p=>p[k]))-REACH), high = [0,1,2].map(k=>Math.max(...points.map(p=>p[k]))+REACH), level = Math.max(...points.map(p=>dot(p,n)));
    const near = [], clan = family[own[0]];
    for (let x=cell(low[0]);x<=cell(high[0]);x++) for (let y=cell(low[1]);y<=cell(high[1]);y++) for (let z=cell(low[2]);z<=cell(high[2]);z++) for (const o of cells.get(key(x,y,z)) || []) {
      if (stamp[o]===look || clan && family[o]===clan) continue;
      stamp[o] = look;
      let front = false, inside = true;
      for (let k=0;k<3;k++) if (box[o*6+k]>high[k] || box[o*6+3+k]<low[k]) inside = false;
      for (let c=0;c<3 && !front;c++) front = tri[o*9+c*3]*n[0]+tri[o*9+c*3+1]*n[1]+tri[o*9+c*3+2]*n[2]>level+.006;
      if (inside && front) near.push(o);
    }
    if (!near.length) continue;
    const [w,h] = size.map(s=>Math.min(LIMIT,Math.max(s>.03 ? 4 : 2,Math.ceil(s/STEP)+1)));
    patches.push({own,corners,flat,n,u,v,lo,size,near,w,h});
  }

  // ---- lay the patches out in rows
  patches.sort((a,b)=>b.h-a.h);
  let x = 1, y = 0, row = 1;
  for (const p of patches) {
    if (x+p.w>WIDTH) { x = 0; y += row; row = 0; }
    p.x = x; p.y = y; x += p.w; row = Math.max(row,p.h);
  }
  const height = y+row, data = new Uint8Array(WIDTH*height*2).fill(255);

  // ---- share the work out: the largest patches first, each to whoever has the least so far
  const load = new Float64Array(of), mine = of===1 ? patches : [];
  if (of>1) for (const p of [...patches].sort((a,b)=>effort(b)-effort(a))) { const who = load.indexOf(Math.min(...load)); load[who] += effort(p); if (who===turn) mine.push(p); }

  // ---- look around from every texel. The outer texels lie on the edge of the face, so patches never run into each other.
  for (const patch of turn ? [] : patches) {
    const {corners,flat,lo,size,w,h,x,y} = patch;
    corners.forEach((c,i)=>{ for (let k=0;k<2;k++) spot[c*2+k] = ((k ? y : x)+.5+(size[k]>0 ? (flat[i][k]-lo[k])/size[k] : 0)*((k ? h : w)-1))/(k ? height : WIDTH); });
  }
  for (const patch of mine) {
    const {own,corners,flat,near,w,h,x,y} = patch, place = new Map(corners.map((c,i)=>[c,i])), face = own.map(f=>[0,1,2].map(c=>{ const i = index[f*3+c]; return {q:flat[place.get(i)], p:at(i)}; }));
    // The second channel leaves out what is hidden when the house is opened.
    const home = part[own[0]], stays = home===ROOF || home===UPPER ? [] : near.map(o=>part[o]===BASE || part[o]===home), some = stays.includes(true), all = some && !stays.includes(false);
    const maps = survey(patch,face,near,some && !all ? stays : null);
    const put = (known,channel)=>{ const v = soften(known,w,h); for (let j=0,i=0;j<h;j++) for (let q=0;q<w;q++,i++) data[((y+j)*WIDTH+x+q)*2+channel] = Math.round(255*v[i]); };
    put(maps[0],0);
    if (all) for (let j=0;j<h;j++) for (let q=0;q<w;q++) { const i = ((y+j)*WIDTH+x+q)*2; data[i+1] = data[i]; }
    else if (some) put(maps[1],1);
  }
  return {spots:spot, data, width:WIDTH, height};

  /**
   * How open every texel of a patch is, for one or two channels. In the frame of the patch (u, v and n) the rays are always
   * the same, so the triangles are turned into it once.
   */
  function survey({u,v,n,lo,size,w,h},face,near,stays) {
    const N = near.length;
    if (work.length<N*FIELDS) work = new Float64Array(N*FIELDS*2);
    const T = work;
    near.forEach((o,m)=>{
      const i = m*FIELDS;
      for (let c=0;c<3;c++) { const x = tri[o*9+c*3], y = tri[o*9+c*3+1], z = tri[o*9+c*3+2]; [u,v,n].forEach((a,k)=>{ T[i+c*3+k] = x*a[0]+y*a[1]+z*a[2]; }); }
      for (let k=0;k<3;k++) { const a = T[i+k], b = T[i+3+k], c = T[i+6+k]; T[i+9+k] = Math.min(a,b,c); T[i+12+k] = Math.max(a,b,c); T[i+15+k] = b-a; T[i+18+k] = c-a; }
      const [ex,ey,ez,fx,fy,fz] = T.subarray(i+15,i+21), nx = ey*fz-ez*fy, ny = ez*fx-ex*fz, nz = ex*fy-ey*fx;
      T[i+21] = nx; T[i+22] = ny; T[i+23] = nz; T[i+24] = REACH*REACH*(nx*nx+ny*ny+nz*nz); T[i+25] = !stays || stays[m] ? 1 : 0;
    });
    const maps = [0,1].slice(0,stays ? 2 : 1).map(()=>new Float32Array(w*h).fill(-1)), seen = new Uint8Array(w*h);
    // Most of the triangles are out of reach of most points, so every tile of the patch has a list of its own.
    const tiles = [], across = Math.floor(size[0]/TILE)+1, down = Math.floor(size[1]/TILE)+1;
    const around = (x,y)=>{
      const p = Math.max(0,Math.min(across-1,Math.floor((x-lo[0])/TILE))), q = Math.max(0,Math.min(down-1,Math.floor((y-lo[1])/TILE))), at = q*across+p;
      if (tiles[at]) return tiles[at];
      const x0 = lo[0]+p*TILE-1e-6, x1 = x0+TILE+2e-6, y0 = lo[1]+q*TILE-1e-6, y1 = y0+TILE+2e-6, list = [];
      for (let i=0,end=N*FIELDS;i<end;i+=FIELDS) {
        const dx = Math.max(0,T[i+9]-x1,x0-T[i+12]), dy = Math.max(0,T[i+10]-y1,y0-T[i+13]);
        if (dx*dx+dy*dy<=REACH*REACH) list.push(i);
      }
      return tiles[at] = list;
    };
    const find = (i,j)=>{
      const at = j*w+i;
      if (seen[at]) return;
      seen[at] = 1;
      nearest(face,lo[0]+size[0]*i/(w-1),lo[1]+size[1]*j/(h-1));
      const x = point[0], y = point[1], z = point[2];
      const px = x*u[0]+y*u[1]+z*u[2], py = x*v[0]+y*v[1]+z*v[2];
      open(T,around(px,py),px,py,x*n[0]+y*n[1]+z*n[2]+.004,!!stays);
      looked[at*2] = result[0]; looked[at*2+1] = result[1];
    };
    if (looked.length<w*h*2) looked = new Float32Array(w*h*2);
    maps.forEach((known,channel)=>{
      const look = (i,j)=>{ const at = j*w+i; if (known[at]===-1) { find(i,j); known[at] = looked[at*2+channel]; } return known[at]; };
      for (let j=0;j<h-1;j+=SKIP) for (let i=0;i<w-1;i+=SKIP) {
        const i1 = Math.min(w-1,i+SKIP), j1 = Math.min(h-1,j+SKIP), a = look(i,j), b = look(i1,j), c = look(i,j1), d = look(i1,j1);
        const even = Math.max(a,b,c,d)-Math.min(a,b,c,d)<.09;
        for (let q=j;q<=j1;q++) for (let p=i;p<=i1;p++) {
          if (!even) { look(p,q); continue; }
          const s = (p-i)/(i1-i), t = (q-j)/(j1-j);
          if (known[q*w+p]<0) known[q*w+p] = (a+(b-a)*s)*(1-t)+(c+(d-c)*s)*t;
        }
      }
    });
    return maps;
  }
}

/** Lay the share of another worker over the map of the first. */
export function join(map,share) { for (let i=0;i<map.length;i++) map[i] &= share[i]; }

/** About how long a patch takes. */
const effort = p=>p.w*p.h*(p.near.length+20);
const TILE = .15; // metres, see `around`
// Parts often touch in one plane, and there rounding alone would decide what a ray meets first. So within TIE metres the back
// of a face counts before the front of another, and a face does not count for points that lie in its own plane.
const TIE = 1e-6, NEAR = 1e-10;
const FIELDS = 26; // of a triangle in `work`: corners, lowest and highest, two edges, normal, how far its plane may be, and whether it stays
let work = new Float64Array(0), looked = new Float32Array(0);
const result = new Float64Array(2), point = new Float64Array(3), far = new Float64Array(RAYS), behind = new Uint8Array(RAYS), far1 = new Float64Array(RAYS), behind1 = new Uint8Array(RAYS);
const rayX = Float64Array.from(rays,r=>r[0]), rayY = Float64Array.from(rays,r=>r[1]), rayZ = Float64Array.from(rays,r=>r[2]);
// Seen from the point, a triangle covers a range of slopes x/z and y/z, and only the rays in both ranges can meet it. For every
// step of a slope the tables hold one bit for each ray that is not below it, and for each that is not above.
const STEPS = 512, STEEP = 7.5, slot = v=>v<=-STEEP ? 0 : v>=STEEP ? STEPS-1 : (v+STEEP)*(STEPS/STEEP/2)|0;
const bits = f=>Int32Array.from({length:STEPS},(_,i)=>rays.reduce((m,r,k)=>f(r,i) ? m|1<<k : m,0));
const fromX = bits((r,i)=>slot(r[0]/r[2])>=i), toX = bits((r,i)=>slot(r[0]/r[2])<=i), fromY = bits((r,i)=>slot(r[1]/r[2])>=i), toY = bits((r,i)=>slot(r[1]/r[2])<=i);

/**
 * How open the point (px,py,pz) is along z, from 0 to 1, or BURIED inside another part. A close neighbour takes more light
 * than one at the end of the reach. `list` has the places in `T` of the triangles to look at. With `two` the second result counts only those that stay.
 */
function open(T,list,px,py,pz,two) {
  far.fill(REACH); behind.fill(0);
  if (two) { far1.fill(REACH); behind1.fill(0); }
  for (let m=0;m<list.length;m++) {
    const i = list[m];
    const top = T[i+14]-pz;
    if (top<=0) continue; // below the horizon
    const lx = T[i+9]-px, hx = px-T[i+12], ly = T[i+10]-py, hy = py-T[i+13], lz = T[i+11]-pz;
    const gx = lx>0 ? lx : hx>0 ? hx : 0, gy = ly>0 ? ly : hy>0 ? hy : 0, gz = lz>0 ? lz : 0;
    if (gx*gx+gy*gy+gz*gz>REACH*REACH) continue;
    const sx = px-T[i], sy = py-T[i+1], sz = pz-T[i+2], nx = T[i+21], ny = T[i+22], nz = T[i+23];
    const away = sx*nx+sy*ny+sz*nz, plane = away*away;
    if (plane>T[i+24] || plane<T[i+24]*NEAR) continue; // too far from its plane, or in it
    const ex = T[i+15], ey = T[i+16], ez = T[i+17], fx = T[i+18], fy = T[i+19], fz = T[i+20];
    let x0, x1, y0, y1;
    if (lz>1e-6) {
      const a = -1/sz, b = 1/(ez-sz), c = 1/(fz-sz), ax = -sx*a, bx = (ex-sx)*b, cx = (fx-sx)*c, ay = -sy*a, by = (ey-sy)*b, cy = (fy-sy)*c;
      x0 = ax<bx ? ax : bx; if (cx<x0) x0 = cx; x1 = ax>bx ? ax : bx; if (cx>x1) x1 = cx;
      y0 = ay<by ? ay : by; if (cy<y0) y0 = cy; y1 = ay>by ? ay : by; if (cy>y1) y1 = cy;
      x0 -= 1e-6; x1 += 1e-6; y0 -= 1e-6; y1 += 1e-6;
    } else { // It crosses the horizon, where the slopes run off to one side: that of the point where an edge goes under.
      const az = -sz, bz = ez-sz, cz = fz-sz, ax = -sx, bx = ex-sx, cx = fx-sx, ay = -sy, by = ey-sy, cy = fy-sy;
      x0 = y0 = 9; x1 = y1 = -9;
      if (az>1e-6) { const p = ax/az, q = ay/az; if (p<x0) x0 = p; if (p>x1) x1 = p; if (q<y0) y0 = q; if (q>y1) y1 = q; }
      if (bz>1e-6) { const p = bx/bz, q = by/bz; if (p<x0) x0 = p; if (p>x1) x1 = p; if (q<y0) y0 = q; if (q>y1) y1 = q; }
      if (cz>1e-6) { const p = cx/cz, q = cy/cz; if (p<x0) x0 = p; if (p>x1) x1 = p; if (q<y0) y0 = q; if (q>y1) y1 = q; }
      // The sign of the place where an edge crosses, times a positive number.
      if (az>1e-6!==bz>1e-6) { const f = az>1e-6 ? 1 : -1, p = (bx*az-ax*bz)*f, q = (by*az-ay*bz)*f; if (p<1e-9) x0 = -9; if (p>-1e-9) x1 = 9; if (q<1e-9) y0 = -9; if (q>-1e-9) y1 = 9; }
      if (bz>1e-6!==cz>1e-6) { const f = bz>1e-6 ? 1 : -1, p = (cx*bz-bx*cz)*f, q = (cy*bz-by*cz)*f; if (p<1e-9) x0 = -9; if (p>-1e-9) x1 = 9; if (q<1e-9) y0 = -9; if (q>-1e-9) y1 = 9; }
      if (cz>1e-6!==az>1e-6) { const f = cz>1e-6 ? 1 : -1, p = (ax*cz-cx*az)*f, q = (ay*cz-cy*az)*f; if (p<1e-9) x0 = -9; if (p>-1e-9) x1 = 9; if (q<1e-9) y0 = -9; if (q>-1e-9) y1 = 9; }
      x0 -= 1e-6; x1 += 1e-6; y0 -= 1e-6; y1 += 1e-6;
    }
    let mask = fromX[slot(x0)]&toX[slot(x1)]&fromY[slot(y0)]&toY[slot(y1)];
    if (!mask) continue;
    // Everything that does not depend on the ray (Moeller and Trumbore), so that each ray costs three products.
    const ax = fy*sz-fz*sy, ay = fz*sx-fx*sz, az = fx*sy-fy*sx, bx = sy*ez-sz*ey, by = sz*ex-sx*ez, bz = sx*ey-sy*ex, stays = two && T[i+25]===1;
    while (mask) {
      const r = 31-Math.clz32(mask);
      mask ^= 1<<r;
      const dx = rayX[r], dy = rayY[r], dz = rayZ[r], det = -(dx*nx+dy*ny+dz*nz);
      if (away*det<=0) continue; // behind the ray, or beside it
      const t = away/det;
      const back = det<0 ? 1 : 0, reach = back===1 ? t-TIE : t+TIE; // of two faces in one place, one always counts
      if (reach>=far[r] && !(stays && reach<far1[r])) continue;
      const u = (dx*ax+dy*ay+dz*az)/det, v = (dx*bx+dy*by+dz*bz)/det;
      if (u<0 || v<0 || u+v>1) continue;
      if (reach<far[r] && t<REACH) { far[r] = t; behind[r] = back; }
      if (stays && reach<far1[r] && t<REACH) { far1[r] = t; behind1[r] = back; }
    }
  }
  result[0] = light(far,behind); result[1] = two ? light(far1,behind1) : 0;
}
function light(far,behind) {
  let sum = 0, touch = 0, backs = 0;
  for (let r=0;r<RAYS;r++) { const t = far[r]; sum += t/REACH; touch += t<TOUCH ? t/TOUCH : 1; backs += behind[r]; }
  return backs>RAYS*.6 ? BURIED : sum/RAYS*(.35+.65*touch/RAYS);
}

/**
 * A joint seldom runs along the texels, so the dark points inside the other part would give it a saw edge. Let them
 * continue the shade beside them instead, darker, and smooth the whole patch once.
 */
function soften(known,w,h) {
  let now = known;
  for (let round=0;round<3 && now.includes(BURIED);round++) {
    const next = now.slice();
    for (let j=0,at=0;j<h;j++) for (let i=0;i<w;i++,at++) if (now[at]===BURIED) { const v = blend(now,w,h,i,j,true); if (v>=0) next[at] = v*.35; }
    now = next;
  }
  for (let i=0;i<now.length;i++) if (now[i]===BURIED) now[i] = .2;
  const out = new Float32Array(w*h);
  for (let j=0,at=0;j<h;j++) for (let i=0;i<w;i++,at++) out[at] = blend(now,w,h,i,j,false);
  return out;
}
/** The mean of a texel and its neighbours, nearer ones first. It can pass over the buried ones, and is -1 if there are no others. */
function blend(list,w,h,i,j,open) {
  const p0 = i ? i-1 : 0, p1 = i<w-1 ? i+1 : i, q1 = j<h-1 ? j+1 : j;
  let sum = 0, n = 0;
  for (let q=j ? j-1 : 0;q<=q1;q++) for (let p=p0;p<=p1;p++) {
    const v = list[q*w+p];
    if (open && v===BURIED) continue;
    const k = (p===i ? 2 : 1)*(q===j ? 2 : 1);
    sum += v*k; n += k;
  }
  return n ? sum/n : -1;
}

/** Set `point` to the point of a face at (x,y) of its patch, or to the closest one on its edge. */
function nearest(triangles,x,y) {
  let best = Infinity;
  for (const [a,b,c] of triangles) {
    const A = a.q, B = b.q, C = c.q, bx = B[0]-A[0], by = B[1]-A[1], cx = C[0]-A[0], cy = C[1]-A[1], dx = x-A[0], dy = y-A[1], area = bx*cy-by*cx;
    if (area>1e-12 || area<-1e-12) {
      const s = (dx*cy-dy*cx)/area, r = (bx*dy-by*dx)/area;
      if (s>=0 && r>=0 && s+r<=1) { for (let k=0;k<3;k++) { const v = a.p[k]; point[k] = v+(b.p[k]-v)*s+(c.p[k]-v)*r; } return; }
    }
    for (let i=0;i<3;i++) {
      const p = i===0 ? a : i===1 ? b : c, q = i===0 ? b : i===1 ? c : a, px = p.q[0], py = p.q[1], ex = q.q[0]-px, ey = q.q[1]-py;
      const k = Math.max(0,Math.min(1,((x-px)*ex+(y-py)*ey)/(ex*ex+ey*ey || 1))), d = (px+ex*k-x)**2+(py+ey*k-y)**2;
      if (d<best) { best = d; for (let m=0;m<3;m++) point[m] = p.p[m]+(q.p[m]-p.p[m])*k; }
    }
  }
}
