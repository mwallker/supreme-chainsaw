// The ground is a regular lattice of heights (`lat` of the renderer: S is its spacing, NX and NZ its points, h their heights).
// Its paint lies in textures with a texel for each point, so triangles only follow its shape, and level ground takes few.
import * as THREE from 'three';
import { neighbors } from '../gameplay/hex.js';

const LEVEL = 1e-4; // heights that differ by less are the same
const CLOSE = .02, BEND = .1; // how far a slope may be from its true shape, in metres, and from its true steepness
const ROUNDS = 6, SHIFT = .2; // of `roundWalls`, and by how many metres it may lift or lower a point: creatures stand on the edge
const SHORE = .9; // m²: how far `smoothShores` spreads a height
const STEPS = 10; // rounds of `easeSteps`, which reach about two metres

/**
 * Draws the banks of open water as long curves. The river lies in cells, and its edge would show each of them. Heights near `level`, the surface of
 * the water, are evened out where the land beside it is low; rock that rises from the water stays as it is.
 */
export function smoothShores({S,NX,NZ,h}, level) {
  const reach = Math.max(1,Math.round(.8/S)), near = [];
  for (let j=1;j<NZ-1;j++) for (let i=1;i<NX-1;i++) {
    let lo = Infinity, hi = -Infinity;
    for (let b=Math.max(0,j-reach);b<=Math.min(NZ-1,j+reach);b++) for (let a=Math.max(0,i-reach);a<=Math.min(NX-1,i+reach);a++) { const v = h[b*NX+a]; if (v<lo) lo = v; if (v>hi) hi = v; }
    if (lo<level && hi>level && hi<level+.6) near.push(j*NX+i,Math.min(1,(level+.6-hi)/.25));
  }
  const next = new Float32Array(near.length/2), rounds = Math.round(SHORE/(S*S));
  for (let round=0;round<rounds;round++) {
    for (let n=0;n<next.length;n++) {
      const k = near[n*2];
      next[n] = h[k]+near[n*2+1]*((h[k-1]+h[k+1]+h[k-NX]+h[k+NX])*.125+(h[k-NX-1]+h[k-NX+1]+h[k+NX-1]+h[k+NX+1])*.0625-h[k]*.75);
    }
    for (let n=0;n<next.length;n++) h[near[n*2]] = next[n];
  }
}

/**
 * The simulation counts height in whole levels, so a gentle slope is a staircase with treads of a metre or more. Returns how far to move each
 * cell, in levels, to make one slope of it: neighbours share their heights unless a wall of two levels or more stands between them. No cell moves
 * by more than half a level, and `held` ones not at all. Ground without steps nearby stays exactly as it is.
 */
export function easeSteps({W,H,elev}, held = null) {
  const now = Float32Array.from(elev), next = Float32Array.from(elev), links = new Int32Array(W*H*6).fill(-1);
  for (let y=0;y<H;y++) for (let x=0;x<W;x++) neighbors(x,y).forEach(([a,b],n) => {
    const k = y*W+x, o = b*W+a;
    if (a>=0 && b>=0 && a<W && b<H && Math.abs(elev[o]-elev[k])<2) links[k*6+n] = o;
  });
  for (let round=0;round<STEPS;round++) {
    for (let k=0;k<W*H;k++) {
      if (held?.[k]) continue;
      let sum = 0, n = 0;
      for (let l=k*6;l<k*6+6;l++) if (links[l]>=0) { sum += now[links[l]]-now[k]; n++; }
      next[k] = Math.max(elev[k]-.5,Math.min(elev[k]+.5,now[k]+sum/(n+1)));
    }
    now.set(next);
  }
  return now.map((v,k)=>v-elev[k]);
}

/**
 * The edge of a cliff runs along the hexes of the map, which shows as a row of teeth. This rounds it: each point of a wall takes in the heights
 * beside it along the wall, not those up and down, so the wall stays as steep as it is. That also makes small rocks smaller; what they lose lies
 * on one side all along their edge, while teeth lose and win by turns, so the loss is evened out in the same way and given back.
 * No point moves by more than SHIFT, for creatures stand on the edge. `share(k)` is how far a point may change, 0 to 1.
 */
export function roundWalls({S,NX,NZ,h}, share = () => 1) {
  const at = (list,x,z) => {
    x = Math.max(0,Math.min(NX-1.001,x)); z = Math.max(0,Math.min(NZ-1.001,z));
    const i = Math.floor(x), j = Math.floor(z), s = x-i, t = z-j, k = j*NX+i;
    return (list[k]*(1-s)+list[k+1]*s)*(1-t)+(list[k+NX]*(1-s)+list[k+NX+1]*s)*t;
  };
  const shares = h.map((v,k)=>v>0 ? share(k) : 0);
  // Evens out a list along the walls of the lattice.
  const even = (list,rounds) => {
    for (let round=0;round<rounds;round++) {
      const from = list.slice(), shape = list===h ? from : h;
      for (let j=1;j<NZ-1;j++) for (let i=1;i<NX-1;i++) {
        const k = j*NX+i;
        if (!shares[k]) continue;
        // the slope over nine points, or the teeth would turn it
        let x = 0, z = 0;
        for (let n=-1;n<=1;n++) { x += shape[k+n*NX+1]-shape[k+n*NX-1]; z += shape[k+NX+n]-shape[k-NX+n]; }
        const steep = Math.hypot(x,z)/(6*S);
        if (steep<.7) continue;
        const u = -z/(6*S*steep), v = x/(6*S*steep);
        list[k] += shares[k]*Math.min(1,(steep-.7)/.5)*.5*((at(from,i+u,j+v)+at(from,i-u,j-v))/2-from[k]);
      }
    }
  };
  const before = h.slice();
  even(h,ROUNDS);
  const loss = before.map((v,k)=>v-h[k]);
  even(loss,ROUNDS*3);
  for (let k=0;k<h.length;k++) h[k] = Math.max(before[k]-SHIFT,Math.min(before[k]+SHIFT,h[k]+loss[k]));
}

/**
 * The mesh of a lattice: two triangles for each cell where the ground bends, large ones over what is level or slopes evenly. The heights of
 * points inside of a large triangle are moved onto it (by about CLOSE at most), so afterwards the surface goes through every lattice point again and
 * all that stands or lies on the ground can go by the lattice. No corner lies on the edge of another triangle, where gaps would sparkle:
 * a large area takes in every corner that its neighbours have on its border.
 *
 * `walls` carves the rock of steep cells, see cliffs.js. `step(k,n)` is how many metres apart the side between the points k and n is cut, each time
 * at the same heights on all sides, or 0 where it stays whole. `carve(at)` moves a point. `spots` of the result has x and z of each point before
 * that. `normal` follows the lattice, not the triangles, whose sizes would show in the light; it is zero at the points of walls, which are to
 * follow their triangles.
 */
export function groundMesh({S,NX,NZ,h}, walls = null) {
  const used = new Uint8Array(NX*NZ), index = [], areas = [], gx = new Float32Array(NX*NZ), gz = new Float32Array(NX*NZ);
  for (let j=0;j<NZ;j++) for (let i=0;i<NX;i++) {
    const k = j*NX+i, a = Math.max(0,i-1), b = Math.min(NX-1,i+1), c = Math.max(0,j-1), d = Math.min(NZ-1,j+1);
    gx[k] = (h[j*NX+b]-h[j*NX+a])/((b-a)*S); gz[k] = (h[d*NX+i]-h[c*NX+i])/((d-c)*S);
  }
  const steep = new Uint8Array(NX*NZ), cut = a => steep[a]; // cells of a wall
  if (walls) for (let j=0;j<NZ-1;j++) for (let i=0;i<NX-1;i++) { const a = j*NX+i, b = a+1, c = a+NX, d = c+1; steep[a] = +!!(walls.step(a,b) || walls.step(c,d) || walls.step(a,c) || walls.step(b,d)); }
  // Whether two triangles can stand for all cells of an area, in shape and in light. The line of the water and what lies under it stay as they are.
  const fits = (x0,z0,x1,z1) => {
    const a = z0*NX+x0, b = z0*NX+x1, c = z1*NX+x0, d = z1*NX+x1;
    let low = 0;
    for (let j=z0;j<=z1;j++) for (let i=x0;i<=x1;i++) {
      if (i<x1 && j<z1 && cut(j*NX+i)) return false;
      low = Math.min(low,h[j*NX+i]);
    }
    const near = low<0 ? LEVEL : CLOSE, bend = low<0 ? LEVEL : BEND;
    for (let j=z0;j<=z1;j++) for (let i=x0;i<=x1;i++) {
      const u = (i-x0)/(x1-x0), v = (j-z0)/(z1-z0), k = j*NX+i, off = l => Math.abs((v>=u ? l[a]+(l[c]-l[a])*v+(l[d]-l[c])*u : l[a]+(l[b]-l[a])*u+(l[d]-l[b])*v)-l[k]);
      if (off(h)>near || off(gx)>bend || off(gz)>bend) return false;
    }
    return true;
  };
  // Cover the map with squares cut off at its edge, as large as they fit. `sizes` has the power of two of the square on each cell.
  const sizes = new Uint8Array(NX*NZ), fill = (x0,z0,power) => {
    for (let j=z0;j<Math.min(NZ-1,z0+2**power);j++) sizes.fill(power,j*NX+x0,j*NX+Math.min(NX-1,x0+2**power));
  };
  (function cover(x0,z0,power) {
    if (x0>=NX-1 || z0>=NZ-1 || !power) return;
    if (fits(x0,z0,Math.min(NX-1,x0+2**power),Math.min(NZ-1,z0+2**power))) return fill(x0,z0,power);
    for (const [i,j] of [[0,0],[1,0],[0,1],[1,1]]) cover(x0+i*2**(power-1),z0+j*2**(power-1),power-1);
  })(0,0,Math.ceil(Math.log2(Math.max(NX,NZ)-1)));
  // Neighbours are at most twice as large, so that no triangle is a long sliver.
  for (let power=0;power<14;power++) for (let j=0;j<NZ-1;j++) for (let i=0;i<NX-1;i++) if (sizes[j*NX+i]===power)
    for (let y=Math.max(0,j-1);y<=Math.min(NZ-2,j+1);y++) for (let x=Math.max(0,i-1);x<=Math.min(NX-2,i+1);x++)
      for (let much=sizes[y*NX+x];much>power+1;much--) {
        const x0 = x>>much<<much, z0 = y>>much<<much;
        fill(x0,z0,much-1); // the four quarters
        for (const [a,b] of [[1,0],[0,1],[1,1]]) if (x0+a*2**(much-1)<NX-1 && z0+b*2**(much-1)<NZ-1) fill(x0+a*2**(much-1),z0+b*2**(much-1),much-1);
      }
  for (let j=0;j<NZ-1;j++) for (let i=0;i<NX-1;i++) {
    const a = j*NX+i, size = 2**sizes[a];
    if (i%size || j%size) continue;
    const x = Math.min(NX-1,i+size), z = Math.min(NZ-1,j+size), b = j*NX+x, c = z*NX+i, d = z*NX+x;
    used[a] = used[b] = used[c] = used[d] = 1;
    if (size>1) areas.push([a,b,c,d]);
    else if (!cut(a)) index.push(a,c,b,b,c,d);
  }
  const line = (from,to,step) => { const list = []; for (let k=from;k<=to;k+=step) if (used[k]) list.push(k); return list; };
  // Triangles between two opposite sides, whose corners are given in the same direction.
  const zip = (p,q) => {
    for (let i=0,j=0;i<p.length-1 || j<q.length-1;)
      if (i===p.length-1 || (j<q.length-1 && q[j+1]-q[0]<=p[i+1]-p[0])) index.push(p[i],q[j],q[++j]);
      else index.push(p[i],q[j],p[++i]);
  };
  const whole = index.length;
  for (const [a,b,c,d] of areas) {
    const left = line(a,c,NX), right = line(b,d,NX), back = line(a,b,1), front = line(c,d,1);
    if (left.length+right.length===4) zip(back,front);
    else if (back.length+front.length===4) zip(right,left);
    else {
      // Corners on sides that meet: all round a point inside.
      const middle = a+NX*Math.floor((c-a)/NX/2)+Math.floor((b-a)/2);
      const ring = [...left,...front.slice(1),...right.reverse().slice(1),...back.reverse().slice(1)];
      used[middle] = 1;
      for (let k=1;k<ring.length;k++) index.push(middle,ring[k-1],ring[k]);
    }
  }
  // Lay the points inside of large triangles onto them.
  for (let t=whole;t<index.length;t+=3) {
    const [p,q,r] = [index[t],index[t+1],index[t+2]], [px,qx,rx] = [p%NX,q%NX,r%NX], [pz,qz,rz] = [p,q,r].map(k=>Math.floor(k/NX)), all = (qz-pz)*(rx-px)-(qx-px)*(rz-pz);
    for (let j=Math.min(pz,qz,rz);j<=Math.max(pz,qz,rz);j++) for (let i=Math.min(px,qx,rx);i<=Math.max(px,qx,rx);i++) if (!used[j*NX+i]) {
      const v = ((j-pz)*(rx-px)-(i-px)*(rz-pz))/all, w = ((qz-pz)*(i-px)-(qx-px)*(j-pz))/all;
      if (v>-1e-9 && w>-1e-9 && v+w<1+1e-9) h[j*NX+i] = h[p]+(h[q]-h[p])*v+(h[r]-h[p])*w;
    }
  }
  // Leave out the points without a triangle.
  const position = [], normal = [], own = new Uint32Array(NX*NZ);
  for (let k=0;k<used.length;k++) if (used[k]) {
    own[k] = position.length/3;
    position.push(k%NX*S,h[k],Math.floor(k/NX)*S);
    const i = k%NX, j = Math.floor(k/NX), l = Math.hypot(gx[k],1,gz[k]);
    if (walls && [[i,j],[i-1,j],[i,j-1],[i-1,j-1]].some(([x,z])=>x>=0 && z>=0 && x<NX-1 && z<NZ-1 && cut(z*NX+x))) normal.push(0,0,0);
    else normal.push(-gx[k]/l,1/l,-gz[k]/l);
  }
  for (let k=0;k<index.length;k++) index[k] = own[index[k]];
  const spots = position.filter((_,k)=>k%3!==1);
  if (walls) carveWalls({S,NX,NZ,h},walls,steep,position,index,own,spots);
  const normals = new Float32Array(position.length);
  normals.set(normal);
  return {position:new Float32Array(position), index:new Uint32Array(index), spots:new Float32Array(spots), normal:normals};
}

/**
 * Adds the cells of walls. Their sides are cut at certain heights, the same for all, and the points of a height are joined across the cell. So the
 * mesh of a wall lies in level rows, whichever way it runs, and cells that share a side have the same points on it.
 */
function carveWalls({S,NX,NZ,h},{step,carve},steep,position,index,own,spots) {
  const sides = new Map(), at = [0,0,0], moved = new Uint8Array(own.length);
  const corner = k => {
    if (!moved[k]) { // its place in the plan is still in `spots`
      moved[k] = 1;
      const p = own[k]*3;
      for (let c=0;c<3;c++) at[c] = position[p+c];
      carve(at);
      for (let c=0;c<3;c++) position[p+c] = at[c];
    }
    return own[k];
  };
  /** The points of the side from k up to n, without its ends. */
  const between = (k,n) => {
    const key = Math.min(k,n)*4+(Math.abs(k-n)===1 ? 0 : Math.abs(k-n)===NX ? 1 : 2);
    if (sides.has(key)) return sides.get(key);
    const list = [], each = step(k,n), rise = h[n]-h[k];
    if (each) for (let m=Math.floor(h[k]/each)+1;m*each<h[n];m++) {
      const t = (m*each-h[k])/rise;
      if (Math.min(t,1-t)*rise<.2*each) continue; // too close to a corner for a triangle of its own
      const x = (k%NX+(n%NX-k%NX)*t)*S, z = (Math.floor(k/NX)+(Math.floor(n/NX)-Math.floor(k/NX))*t)*S;
      list.push(position.length/3);
      spots.push(x,z);
      at[0] = x; at[1] = m*each; at[2] = z;
      carve(at);
      position.push(...at);
    }
    sides.set(key,list);
    return list;
  };
  const twice = (p,q,r) => (spots[q*2+1]-spots[p*2+1])*(spots[r*2]-spots[p*2])-(spots[q*2]-spots[p*2])*(spots[r*2+1]-spots[p*2+1]), flat = 1e-7*S*S;
  /** Fills the area inside of `ring`, points of the lattice in the order of their triangles, if one goes up all the way on both sides of it. */
  function fill(ring) {
    const n = ring.length, order = ring.map((_,i)=>i).sort((a,b)=>h[ring[a]]-h[ring[b]] || a-b), low = order[0], top = order[n-1];
    const climb = turn => {
      const path = [corner(ring[low])];
      for (let i=low;i!==top;) {
        const next = (i+turn+n)%n;
        if (h[ring[next]]<h[ring[i]]) return null;
        path.push(...between(ring[i],ring[next]),corner(ring[next]));
        i = next;
      }
      return path;
    };
    const right = climb(1), left = right && climb(-1);
    if (!left) return false;
    // Go up on both sides at once.
    const found = [right[0],right[1],left[1]], y = p => position[p*3+1];
    let i = 1, j = 1;
    while (right.length-1-i+left.length-1-j>1) {
      const a = i<right.length-1 && twice(right[i],right[i+1],left[j])>flat, b = j<left.length-1 && twice(right[i],left[j+1],left[j])>flat;
      if (a && (!b || y(right[i+1])<=y(left[j+1]))) { found.push(right[i],right[i+1],left[j]); i++; }
      else if (b) { found.push(right[i],left[j+1],left[j]); j++; }
      else return ears([...right,...left.slice(1,-1).reverse()]);
    }
    index.push(...found);
    return true;
  }
  /** Fills a ring of points of the mesh one by one. Only needed where a side that climbs less has more points. */
  function ears(ring) {
    while (ring.length>2) {
      let best = -1, short = Infinity;
      for (let i=0;i<ring.length;i++) {
        const [p,q,r] = [ring.at(i-1),ring[i],ring[(i+1)%ring.length]], far = Math.hypot(position[p*3]-position[r*3],position[p*3+1]-position[r*3+1],position[p*3+2]-position[r*3+2]);
        if (far<short && twice(p,q,r)>flat && (ring.length===3 || ring.some((_,k)=>{ const rest = ring.filter((_,o)=>o!==i), m = rest.length; return twice(rest[k%m],rest[(k+1)%m],rest[(k+2)%m])>flat; }))) { best = i; short = far; }
      }
      if (best<0) break;
      index.push(ring.at(best-1),ring[best],ring[(best+1)%ring.length]);
      ring.splice(best,1);
    }
    return true;
  }
  for (let j=0;j<NZ-1;j++) for (let i=0;i<NX-1;i++) {
    const a = j*NX+i, b = a+1, c = a+NX, d = c+1;
    if (!steep[a] || fill([a,c,d,b])) continue;
    // A saddle: the two triangles of a plain cell.
    fill([a,c,b]); fill([b,c,d]);
  }
}

/**
 * Cuts the ground of a large map, or the ceiling over it, into square pieces, so that only those in view are drawn. They share the points and the material of `mesh`, whatever that
 * gets later, and `mesh` itself stays out of the scene: it is there for whoever wants all of the ground.
 */
export function groundPieces(mesh, size = 24) {
  const {index,attributes} = mesh.geometry, at = attributes.position.array, from = index.array, cells = new Map(), group = new THREE.Group();
  for (let t=0;t<from.length;t+=3) {
    const a = from[t]*3, b = from[t+1]*3, c = from[t+2]*3, key = Math.floor((at[a]+at[b]+at[c])/3/size)+','+Math.floor((at[a+2]+at[b+2]+at[c+2])/3/size);
    if (!cells.has(key)) cells.set(key,[]);
    cells.get(key).push(from[t],from[t+1],from[t+2]);
  }
  for (const list of cells.values()) {
    const geometry = new THREE.BufferGeometry(), box = new THREE.Box3(), point = new THREE.Vector3();
    geometry.attributes = attributes; // the same object, as painters add to it
    geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(list),1));
    for (const k of list) box.expandByPoint(point.fromArray(at,k*3));
    geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const piece = new THREE.Mesh(geometry,mesh.material);
    let own = null; // such as the edges of its triangles, for a moment
    Object.defineProperty(piece,'material',{get:()=>own || mesh.material, set:next=>{ own = next===mesh.material ? null : next; }});
    piece.castShadow = mesh.castShadow; piece.receiveShadow = mesh.receiveShadow; piece.name = mesh.name;
    group.add(piece);
  }
  return group;
}

/** A texture over the whole ground, with one value of each list (two or four of them) for a lattice point. */
function groundMap({NX,NZ}, ...lists) {
  const n = lists.length, data = new Uint16Array(NX*NZ*n);
  lists.forEach((list,c)=>{ for (let k=0;k<NX*NZ;k++) data[k*n+c] = THREE.DataUtils.toHalfFloat(list[k]); });
  const map = new THREE.DataTexture(data,NX,NZ,n===2 ? THREE.RGFormat : THREE.RGBAFormat,THREE.HalfFloatType);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

/** The lowest and the highest ground around each lattice point, as far as a wall is wide: its foot and its crest. */
function reaches({S,NX,NZ,h}) {
  const n = Math.max(1,Math.round(.8/S)), across = (from,pick) => {
    const rows = new Float32Array(NX*NZ), all = new Float32Array(NX*NZ);
    for (let j=0;j<NZ;j++) for (let i=0;i<NX;i++) { let v = from[j*NX+i]; for (let a=Math.max(0,i-n);a<=Math.min(NX-1,i+n);a++) v = pick(v,from[j*NX+a]); rows[j*NX+i] = v; }
    for (let j=0;j<NZ;j++) for (let i=0;i<NX;i++) { let v = rows[j*NX+i]; for (let b=Math.max(0,j-n);b<=Math.min(NZ-1,j+n);b++) v = pick(v,rows[b*NX+i]); all[j*NX+i] = v; }
    return all;
  };
  return [across(h,Math.min),across(h,Math.max)];
}

/**
 * Lays the paint of the lattice on a ground material. Call the result from its onBeforeCompile: the fragment shader then has
 * `groundTone` (the colour of the tiles, and how far they are rock, floor or wall) and `groundCover` (how far there is a road,
 * and `light`, a value for each lattice point, and how high the foot and the crest of the nearest wall are). Both are vec4.
 */
export function groundPaint(mat, lat, light = new Float32Array(lat.NX*lat.NZ)) {
  const {red,green,blue,stone,road} = lat.paint, tone = groundMap(lat,red,green,blue,stone), cover = groundMap(lat,road,light,...reaches(lat));
  const size = new THREE.Vector2(lat.NX,lat.NZ);
  mat.addEventListener('dispose',()=>{ tone.dispose(); cover.dispose(); });
  return shader => {
    Object.assign(shader.uniforms,{groundToneMap:{value:tone}, groundCoverMap:{value:cover}, groundSize:{value:size}, groundStep:{value:lat.S}});
    shader.vertexShader = 'uniform vec2 groundSize; uniform float groundStep; varying vec2 groundSpot;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\ngroundSpot = (position.xz/groundStep+.5)/groundSize;');
    shader.fragmentShader = 'uniform sampler2D groundToneMap, groundCoverMap; varying vec2 groundSpot;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>','vec4 groundTone = texture2D(groundToneMap,groundSpot), groundCover = texture2D(groundCoverMap,groundSpot);\n#include <color_fragment>');
  };
}

/**
 * How high a ground mesh is drawn at some points: the highest place of its triangles above each [x, z], or -Infinity beside it. The lattice does
 * not know this at a cliff, whose rock is carved into the hill (wallRelief). All points at once, as the triangles are gone through one by one.
 */
export function drawnHeights(geometry, points) {
  const at = geometry.attributes.position.array, index = geometry.index.array, high = new Float32Array(points.length).fill(-Infinity), cells = new Map(), key = (i,j) => i*4096+j;
  points.forEach(([x,z],n) => { const k = key(Math.floor(x),Math.floor(z)); if (cells.has(k)) cells.get(k).push(n); else cells.set(k,[n]); });
  for (let t=0;t<index.length;t+=3) {
    const a = index[t]*3, b = index[t+1]*3, c = index[t+2]*3, ax = at[a], az = at[a+2], bx = at[b], bz = at[b+2], cx = at[c], cz = at[c+2];
    const area = (bx-ax)*(cz-az)-(cx-ax)*(bz-az);
    if (Math.abs(area)<1e-9) continue; // upright: seen from above it is a line
    const i1 = Math.floor(Math.max(ax,bx,cx)), j0 = Math.floor(Math.min(az,bz,cz)), j1 = Math.floor(Math.max(az,bz,cz));
    for (let i=Math.floor(Math.min(ax,bx,cx));i<=i1;i++) for (let j=j0;j<=j1;j++) for (const n of cells.get(key(i,j)) || []) {
      const [x,z] = points[n], v = ((x-ax)*(cz-az)-(cx-ax)*(z-az))/area, w = ((bx-ax)*(z-az)-(x-ax)*(bz-az))/area;
      if (v>=-1e-4 && w>=-1e-4 && v+w<=1.0001) high[n] = Math.max(high[n],at[a+1]+(at[b+1]-at[a+1])*v+(at[c+1]-at[a+1])*w);
    }
  }
  return high;
}
