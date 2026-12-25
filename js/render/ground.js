// The ground is a regular lattice of heights (`lat` of the renderer: S is its spacing, NX and NZ its points, h their heights).
// Its paint lies in textures with a texel for each point, so triangles only follow its shape, and level ground takes few.
import * as THREE from 'three';

const LEVEL = 1e-4; // heights that differ by less are the same

/**
 * The mesh of a lattice: two triangles for each cell where the ground has a shape, large ones over what is level.
 * The surface still goes through every lattice point. No corner lies on the edge of another triangle, where gaps would
 * sparkle: a large area takes in every corner that its neighbours have on its border.
 */
export function groundMesh({S,NX,NZ,h}) {
  const used = new Uint8Array(NX*NZ), free = new Uint8Array(NX*NZ), index = [], areas = [];
  // A point is level when all its neighbours are as high. Its normal points straight up, so cells between four such points
  // can be merged without a change in the light.
  const level = (i,j) => {
    for (let b=Math.max(0,j-1);b<=Math.min(NZ-1,j+1);b++) for (let a=Math.max(0,i-1);a<=Math.min(NX-1,i+1);a++)
      if (Math.abs(h[b*NX+a]-h[j*NX+i])>LEVEL) return 0;
    return 1;
  };
  const flat = Uint8Array.from(h,(_,k)=>level(k%NX,Math.floor(k/NX)));
  for (let j=0;j<NZ-1;j++) for (let i=0;i<NX-1;i++) {
    const a = j*NX+i, b = a+1, c = a+NX, d = c+1;
    free[a] = flat[a] & flat[b] & flat[c] & flat[d];
    if (free[a]) continue;
    index.push(a,c,b,b,c,d);
    used[a] = used[b] = used[c] = used[d] = 1;
  }
  // Cover the rest with squares cut off at the edge of the map. A large one keeps its distance from every shape, so that the
  // triangles grow step by step and none is a long sliver. `rough` counts the cells that are not free, summed from the corner.
  const rough = new Uint32Array(NX*NZ);
  for (let j=1;j<NZ;j++) for (let i=1;i<NX;i++)
    rough[j*NX+i] = rough[(j-1)*NX+i]+rough[j*NX+i-1]-rough[(j-1)*NX+i-1]+(free[(j-1)*NX+i-1] ? 0 : 1);
  const shapes = (x0,z0,x1,z1) => rough[z1*NX+x1]-rough[z0*NX+x1]-rough[z1*NX+x0]+rough[z0*NX+x0];
  // Slopes too gentle for `level` add up over a distance.
  const even = (x0,z0,x1,z1) => {
    for (let j=z0;j<=z1;j++) for (let i=x0;i<=x1;i++) if (Math.abs(h[j*NX+i]-h[z0*NX+x0])>LEVEL) return false;
    return true;
  };
  (function cover(x0,z0,size) {
    if (x0>=NX-1 || z0>=NZ-1) return;
    const x1 = Math.min(NX-1,x0+size), z1 = Math.min(NZ-1,z0+size), far = size>>1;
    if (shapes(x0,z0,x1,z1)===(x1-x0)*(z1-z0)) return;
    if (size===1 || (!shapes(Math.max(0,x0-far),Math.max(0,z0-far),Math.min(NX-1,x1+far),Math.min(NZ-1,z1+far)) && even(x0,z0,x1,z1))) {
      const a = z0*NX+x0, b = z0*NX+x1, c = z1*NX+x0, d = z1*NX+x1;
      areas.push([a,b,c,d]);
      used[a] = used[b] = used[c] = used[d] = 1;
      return;
    }
    for (const [i,j] of [[0,0],[1,0],[0,1],[1,1]]) cover(x0+i*far,z0+j*far,far);
  })(0,0,2**Math.ceil(Math.log2(Math.max(NX,NZ))));
  const line = (from,to,step) => { const list = []; for (let k=from;k<=to;k+=step) if (used[k]) list.push(k); return list; };
  // Triangles between two opposite sides, whose corners are given in the same direction.
  const zip = (p,q) => {
    for (let i=0,j=0;i<p.length-1 || j<q.length-1;)
      if (i===p.length-1 || (j<q.length-1 && q[j+1]-q[0]<=p[i+1]-p[0])) index.push(p[i],q[j],q[++j]);
      else index.push(p[i],q[j],p[++i]);
  };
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
  // Leave out the points without a triangle.
  const position = [], own = new Uint32Array(NX*NZ);
  for (let k=0;k<used.length;k++) if (used[k]) {
    own[k] = position.length/3;
    position.push(k%NX*S,h[k],Math.floor(k/NX)*S);
  }
  return {position:new Float32Array(position), index:Uint32Array.from(index,k=>own[k])};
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

/**
 * Lays the paint of the lattice on a ground material. Call the result from its onBeforeCompile: the fragment shader then has
 * `groundTone` (the colour of the tiles, and how far they are rock, floor or wall) and `groundCover` (how far there is a road,
 * and `light`, a value for each lattice point). Both are vec4.
 */
export function groundPaint(mat, lat, light = new Float32Array(lat.NX*lat.NZ)) {
  const {red,green,blue,stone,road} = lat.paint, tone = groundMap(lat,red,green,blue,stone), cover = groundMap(lat,road,light);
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
