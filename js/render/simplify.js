// Fewer triangles for the same shape. Corners are taken away one by one, always the one that is missed least: on a flat place first, on
// an edge last. The rest stay where they are, with the normals they had. (Garland and Heckbert, "Simplifying Surfaces with Color and
// Texture using Quadric Error Metrics", 1998.) No `three` here.

const D = 6; // a corner is its place and its normal, so that the light on the shape counts as well

/**
 * `mesh` is a closed surface {position, normal, index}, seen from outside, where every corner exists only once. Returns a mesh for each of
 * the numbers of triangles in `targets`, which go down. `light` is how much a normal counts against a place, and `matter(x, y, z)` how much
 * a part of the surface does.
 */
export function simplify({position, normal, index}, targets, {light = .06, matter = () => 1} = {}) {
  const n = position.length/3, at = new Float64Array(n*D), quadrics = new Float64Array(n*28), faces = [], around = Array.from({length:n},()=>new Set());
  for (let i=0;i<n;i++) for (let k=0;k<3;k++) { at[i*D+k] = position[i*3+k]; at[i*D+3+k] = normal[i*3+k]*light; }
  const flat = (a,b,c) => { // the normal of a triangle, as long as twice its area
    const [ux,uy,uz,vx,vy,vz] = [0,1,2].map(k=>at[b*D+k]-at[a*D+k]).concat([0,1,2].map(k=>at[c*D+k]-at[a*D+k]));
    return [uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx];
  };
  // The quadric of a triangle tells how far a point lies from the plane through its corners, in all six dimensions.
  for (let f=0;f<index.length;f+=3) {
    const [a,b,c] = [index[f],index[f+1],index[f+2]], e = new Float64Array(D), g = new Float64Array(D), q = new Float64Array(28);
    let el = 0, along = 0, gl = 0;
    for (let k=0;k<D;k++) { e[k] = at[b*D+k]-at[a*D+k]; el += e[k]**2; }
    el = Math.sqrt(el) || 1;
    for (let k=0;k<D;k++) { e[k] /= el; along += e[k]*(at[c*D+k]-at[a*D+k]); }
    for (let k=0;k<D;k++) { g[k] = at[c*D+k]-at[a*D+k]-along*e[k]; gl += g[k]**2; }
    gl = Math.sqrt(gl) || 1;
    let pe = 0, pg = 0, pp = 0;
    for (let k=0;k<D;k++) { g[k] /= gl; pe += at[a*D+k]*e[k]; pg += at[a*D+k]*g[k]; pp += at[a*D+k]**2; }
    const middle = [0,1,2].map(k=>(at[a*D+k]+at[b*D+k]+at[c*D+k])/3), weight = Math.hypot(...flat(a,b,c))*matter(...middle);
    let w = 0;
    for (let i=0;i<D;i++) for (let j=i;j<D;j++) q[w++] = (i===j ? 1 : 0)-e[i]*e[j]-g[i]*g[j];
    for (let i=0;i<D;i++) q[w++] = pe*e[i]+pg*g[i]-at[a*D+i];
    q[w] = pp-pe*pe-pg*pg;
    for (const v of [a,b,c]) { for (let k=0;k<28;k++) quadrics[v*28+k] += q[k]*weight; around[v].add(faces.length); }
    faces.push([a,b,c]);
  }
  const error = (u,v,p) => { // of the corners u and v together, if both were at p
    let sum = quadrics[u*28+27]+quadrics[v*28+27], w = 0;
    for (let i=0;i<D;i++) for (let j=i;j<D;j++,w++) sum += (i===j ? 1 : 2)*(quadrics[u*28+w]+quadrics[v*28+w])*at[p*D+i]*at[p*D+j];
    for (let i=0;i<D;i++,w++) sum += 2*(quadrics[u*28+w]+quadrics[v*28+w])*at[p*D+i];
    return sum;
  };

  // A heap of edges. An edge whose ends have changed since it was put in is out of date and skipped.
  const heap = [], age = new Uint32Array(n);
  const put = item => { let i = heap.push(item)-1; for (let up;i && heap[up=(i-1)>>1].cost>item.cost;i=up) heap[i] = heap[up]; heap[i] = item; };
  const take = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) { let i = 0; for (let c;(c=2*i+1)<heap.length;i=c) { if (c+1<heap.length && heap[c+1].cost<heap[c].cost) c++; if (heap[c].cost>=last.cost) break; heap[i] = heap[c]; } heap[i] = last; }
    return top;
  };
  const near = v => { const all = new Set(); for (const f of around[v]) for (const c of faces[f]) if (c!==v) all.add(c); return all; };
  const offer = (u,v) => { const cu = error(u,v,u), cv = error(u,v,v), [keep,gone] = cu<=cv ? [u,v] : [v,u]; put({cost:Math.min(cu,cv), keep, gone, a:age[keep], b:age[gone]}); };
  for (let v=0;v<n;v++) for (const u of near(v)) if (u>v) offer(u,v);

  let left = faces.length;
  const alive = new Uint8Array(n).fill(1);
  const fits = (keep,gone) => {
    const other = near(gone);
    let shared = 0;
    for (const v of near(keep)) if (other.has(v)) shared++;
    if (shared!==2) return false; // the surface would close up on itself
    for (const f of around[gone]) if (!faces[f].includes(keep)) {
      const old = flat(...faces[f]), next = flat(...faces[f].map(v=>v===gone ? keep : v)), long = Math.hypot(...next);
      if (long<1e-9 || old[0]*next[0]+old[1]*next[1]+old[2]*next[2]<.2*long*Math.hypot(...old)) return false; // a triangle would turn over
    }
    return true;
  };
  return targets.map(target=>{
    while (left>target && heap.length) {
      const {keep,gone,a,b} = take();
      if (!alive[keep] || !alive[gone] || age[keep]!==a || age[gone]!==b || !fits(keep,gone)) continue;
      for (const f of around[gone]) {
        if (faces[f].includes(keep)) { for (const v of faces[f]) if (v!==gone) around[v].delete(f); faces[f] = null; left--; }
        else { faces[f] = faces[f].map(v=>v===gone ? keep : v); around[keep].add(f); }
      }
      around[gone].clear();
      alive[gone] = 0;
      for (let k=0;k<28;k++) quadrics[keep*28+k] += quadrics[gone*28+k];
      age[keep]++;
      for (const v of near(keep)) offer(keep,v);
    }
    const place = new Map(), out = {position:[], normal:[], index:[]};
    for (const face of faces) if (face) for (const v of face) {
      if (!place.has(v)) { place.set(v,place.size); for (let k=0;k<3;k++) { out.position.push(position[v*3+k]); out.normal.push(normal[v*3+k]); } }
      out.index.push(place.get(v));
    }
    return out;
  });
}
