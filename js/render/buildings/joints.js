import { add, cross, dot, scale, sub, unit } from './kit.js';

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

/**
 * Every shape has the `position` and `index` lists of a mesh, and `part`, which names the part of each triangle. Parts can be
 * hidden to look inside, and 'base' never is. Parts with the same number in `kin`, one for each vertex, do not shade each
 * other; 0 stands for no kin. A shape marked `mute` casts shade but gets no place on the map.
 * Returns {spots, data, width, height}: for every shape a place on the map for each vertex, and two bytes per texel, 255 in
 * the open. The first counts all neighbours, the second only those that are still there when the house is opened.
 * The first texel is always open, so a mesh without places can use the same material.
 */
export function bakeJoints(shapes) {
  // One list of corners for all of them.
  const position = shapes.flatMap(s=>s.position), index = [], kin = shapes.flatMap(s=>s.kin), part = shapes.flatMap(s=>s.part), firsts = [];
  let count = 0;
  const mute = []; // ranges of triangles
  for (const s of shapes) { firsts.push(count); if (s.mute) mute.push([index.length/3,(index.length+s.index.length)/3]); for (const i of s.index) index.push(count+i); count += s.position.length/3; }
  const at = i=>[position[i*3],position[i*3+1],position[i*3+2]];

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
  let turn = 0;
  for (const own of faces.values()) {
    if (mute.some(([a,b])=>own[0]>=a && own[0]<b)) continue;
    turn++;
    const corners = [...new Set(own.flatMap(f=>[index[f*3],index[f*3+1],index[f*3+2]]))], points = corners.map(at);
    let n = [0,0,0], along = [1,0,0], longest = 0;
    for (const f of own) {
      const p = [0,1,2].map(c=>at(index[f*3+c]));
      n = add(n,cross(sub(p[1],p[0]),sub(p[2],p[0])));
      for (let c=0;c<3;c++) { const e = sub(p[(c+1)%3],p[c]), l = dot(e,e); if (l>longest) { longest = l; along = e; } }
      stamp[f] = turn;
    }
    if (dot(n,n)<1e-14) continue;
    n = unit(n);
    const u = unit(sub(along,scale(n,dot(along,n)))), v = cross(n,u), flat = points.map(p=>[dot(p,u),dot(p,v)]);
    const lo = [0,1].map(k=>Math.min(...flat.map(q=>q[k]))), size = [0,1].map(k=>Math.max(...flat.map(q=>q[k]))-lo[k]);
    const low = [0,1,2].map(k=>Math.min(...points.map(p=>p[k]))-REACH), high = [0,1,2].map(k=>Math.max(...points.map(p=>p[k]))+REACH), level = Math.max(...points.map(p=>dot(p,n)));
    const near = [], clan = family[own[0]];
    for (let x=cell(low[0]);x<=cell(high[0]);x++) for (let y=cell(low[1]);y<=cell(high[1]);y++) for (let z=cell(low[2]);z<=cell(high[2]);z++) for (const o of cells.get(key(x,y,z)) || []) {
      if (stamp[o]===turn || clan && family[o]===clan) continue;
      stamp[o] = turn;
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

  // ---- look around from every texel. The outer texels lie on the edge of the face, so patches never run into each other.
  const turned = new Float64Array(RAYS*3), far = new Float64Array(RAYS), behind = new Uint8Array(RAYS);
  for (const {own,corners,flat,n,u,v,lo,size,near,w,h,x,y} of patches) {
    corners.forEach((c,i)=>{ [0,1].forEach(k=>{ spot[c*2+k] = ([x,y][k]+.5+(size[k]>0 ? (flat[i][k]-lo[k])/size[k] : 0)*([w,h][k]-1))/[WIDTH,height][k]; }); });
    rays.forEach((r,i)=>{ for (let k=0;k<3;k++) turned[i*3+k] = u[k]*r[0]+v[k]*r[1]+n[k]*r[2]; });
    const place = new Map(corners.map((c,i)=>[c,i])), mine = own.map(f=>[0,1,2].map(c=>{ const i = index[f*3+c]; return {q:flat[place.get(i)], p:at(i)}; }));
    const put = (near,channel)=>{ if (near.length) soften(survey(near),w,h).forEach((v,i)=>{ data[((y+Math.floor(i/w))*WIDTH+x+i%w)*2+channel] = Math.round(255*v); }); };
    put(near,0);
    if (part[own[0]]!=='roof' && part[own[0]]!=='upper') put(near.filter(o=>part[o]==='base' || part[o]===part[own[0]]),1);
    function survey(near) {
      const known = new Float32Array(w*h).fill(-1);
      const look = (i,j)=>known[j*w+i]!==-1 ? known[j*w+i] : known[j*w+i] = open(nearest(mine,lo[0]+size[0]*i/(w-1),lo[1]+size[1]*j/(h-1)),n,near);
      for (let j=0;j<h-1;j+=SKIP) for (let i=0;i<w-1;i+=SKIP) {
        const i1 = Math.min(w-1,i+SKIP), j1 = Math.min(h-1,j+SKIP), a = look(i,j), b = look(i1,j), c = look(i,j1), d = look(i1,j1);
        const even = Math.max(a,b,c,d)-Math.min(a,b,c,d)<.09;
        for (let q=j;q<=j1;q++) for (let p=i;p<=i1;p++) {
          if (!even) { look(p,q); continue; }
          const s = (p-i)/(i1-i), t = (q-j)/(j1-j);
          if (known[q*w+p]<0) known[q*w+p] = (a+(b-a)*s)*(1-t)+(c+(d-c)*s)*t;
        }
      }
      return known;
    }
  }
  return {spots:firsts.map((f,i)=>spot.subarray(f*2,(firsts[i+1] ?? count)*2)), data, width:WIDTH, height};

  /**
   * How open the point `p` is towards `n`, from 0 to 1, or BURIED inside another part. A close neighbour takes more light
   * than one at the end of the reach.
   */
  function open(p,n,near) {
    const px = p[0]+n[0]*.004, py = p[1]+n[1]*.004, pz = p[2]+n[2]*.004;
    far.fill(REACH); behind.fill(0);
    for (const o of near) {
      const b = o*6, i = o*9;
      const gx = Math.max(0,box[b]-px,px-box[b+3]), gy = Math.max(0,box[b+1]-py,py-box[b+4]), gz = Math.max(0,box[b+2]-pz,pz-box[b+5]);
      if (gx*gx+gy*gy+gz*gz>REACH*REACH) continue;
      const sx = px-tri[i], sy = py-tri[i+1], sz = pz-tri[i+2], ex = tri[i+3]-tri[i], ey = tri[i+4]-tri[i+1], ez = tri[i+5]-tri[i+2], fx = tri[i+6]-tri[i], fy = tri[i+7]-tri[i+1], fz = tri[i+8]-tri[i+2];
      // Everything that does not depend on the ray (Moeller and Trumbore), so that each ray costs three products.
      const nx = ey*fz-ez*fy, ny = ez*fx-ex*fz, nz = ex*fy-ey*fx, away = sx*nx+sy*ny+sz*nz;
      if (away*away>REACH*REACH*(nx*nx+ny*ny+nz*nz)) continue;
      const ax = fy*sz-fz*sy, ay = fz*sx-fx*sz, az = fx*sy-fy*sx, bx = sy*ez-sz*ey, by = sz*ex-sx*ez, bz = sx*ey-sy*ex;
      for (let r=0;r<RAYS;r++) {
        const dx = turned[r*3], dy = turned[r*3+1], dz = turned[r*3+2], det = -(dx*nx+dy*ny+dz*nz);
        if (away*det<=0) continue; // behind the ray, or beside it
        const t = away/det;
        if (t>=far[r]) continue;
        const u = (dx*ax+dy*ay+dz*az)/det, v = (dx*bx+dy*by+dz*bz)/det;
        if (u>=0 && v>=0 && u+v<=1) { far[r] = t; behind[r] = det<0 ? 1 : 0; }
      }
    }
    let sum = 0, touch = 0, backs = 0;
    for (let r=0;r<RAYS;r++) { sum += far[r]/REACH; touch += Math.min(1,far[r]/TOUCH); backs += behind[r]; }
    return backs>RAYS*.6 ? BURIED : sum/RAYS*(.35+.65*touch/RAYS);
  }
}

/**
 * A joint seldom runs along the texels, so the dark points inside the other part would give it a saw edge. Let them
 * continue the shade beside them instead, darker, and smooth the whole patch once.
 */
function soften(known,w,h) {
  const around = (list,i,j,use) => { for (let q=Math.max(0,j-1);q<=Math.min(h-1,j+1);q++) for (let p=Math.max(0,i-1);p<=Math.min(w-1,i+1);p++) use(list[q*w+p],(p===i ? 2 : 1)*(q===j ? 2 : 1)); };
  let now = known;
  for (let round=0;round<3 && now.includes(BURIED);round++) {
    const next = now.slice();
    for (let j=0;j<h;j++) for (let i=0;i<w;i++) if (now[j*w+i]===BURIED) {
      let sum = 0, n = 0;
      around(now,i,j,(v,k)=>{ if (v!==BURIED) { sum += v*k; n += k; } });
      if (n) next[j*w+i] = sum/n*.35;
    }
    now = next;
  }
  now = now.map(v=>v===BURIED ? .2 : v);
  return now.map((_,at)=>{ let sum = 0, n = 0; around(now,at%w,Math.floor(at/w),(v,k)=>{ sum += v*k; n += k; }); return sum/n; });
}

/** The point of a face at (x,y) of its patch, or the closest one on its edge. */
function nearest(triangles,x,y) {
  let best = Infinity, found = triangles[0][0].p;
  for (const t of triangles) {
    const [a,b,c] = t, area = (b.q[0]-a.q[0])*(c.q[1]-a.q[1])-(b.q[1]-a.q[1])*(c.q[0]-a.q[0]);
    if (Math.abs(area)>1e-12) {
      const s = ((x-a.q[0])*(c.q[1]-a.q[1])-(y-a.q[1])*(c.q[0]-a.q[0]))/area, r = ((b.q[0]-a.q[0])*(y-a.q[1])-(b.q[1]-a.q[1])*(x-a.q[0]))/area;
      if (s>=0 && r>=0 && s+r<=1) return a.p.map((v,k)=>v+(b.p[k]-v)*s+(c.p[k]-v)*r);
    }
    for (let i=0;i<3;i++) {
      const p = t[i], q = t[(i+1)%3], ex = q.q[0]-p.q[0], ey = q.q[1]-p.q[1], k = Math.max(0,Math.min(1,((x-p.q[0])*ex+(y-p.q[1])*ey)/(ex*ex+ey*ey || 1)));
      const d = (p.q[0]+ex*k-x)**2+(p.q[1]+ey*k-y)**2;
      if (d<best) { best = d; found = p.p.map((v,m)=>v+(q.p[m]-v)*k); }
    }
  }
  return found;
}
