import * as THREE from 'three';
import { SPAN, rockFace } from './rock-face.js';
import { cliffHead, cliffPaint, cliffSunbeam, cliffNormal } from '../shaders/cliffs.glsl.js';
import { SUNBEAM } from '../shaders/sunbeam.glsl.js';

// The rock of steep ground, laid over the paint of any land. Ground is painted from above, which would smear down a wall. Here the wall is cut
// into large masses in space instead, which go round its corners, and each of them shows a piece of baked rock (rock-face.js) on the plane that
// it faces. The slope decides pixel by pixel where the turf ends. All masks are soft: the strokes of the ground have hard edges, and made the rock
// look torn.

/** What `cliff` of a palette leaves out. */
const PLAIN = {block:[.95,.62], tilt:.62, crack:1, bands:0, ledge:['#ffffff',0], fire:[0,0,0]};

// The middle of a block lies somewhere in its cell, but not near the sides. The paint and the relief have to agree on that.
const KEEP = .16, ROAM = 1-2*KEEP;

const baked = new Map(); // the same in every world
/** Takes 0.4 s for the first land with such rock. Without steep ground nothing shows it, and a single texel is enough. */
function rockMap(block,coarse,{NX,NZ,h}) {
  const steep = h.some((y,k)=>(k%NX<NX-1 && Math.abs(h[k+1]-y)>.1) || (k<NX*(NZ-1) && Math.abs(h[k+NX]-y)>.1));
  const size = !steep ? 1 : coarse ? 512 : 1024, key = steep ? [size,...block].join() : 'none';
  if (!baked.has(key)) {
    const map = new THREE.DataTexture(steep ? rockFace({size,block}) : new Uint8Array(4).fill(128),size,size);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.magFilter = THREE.LinearFilter;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.anisotropy = coarse ? 2 : 8;
    map.needsUpdate = true;
    baked.set(key,map);
  }
  return baked.get(key);
}

/**
 * Call the result from the onBeforeCompile of a ground material, after groundPaint and its own paint. The fragment shader then has `cliff`,
 * how much of a pixel is bare rock. `sun` points from the ground towards the light, and `coarse` saves memory.
 */
export function cliffFaces(mat, lat, {rock,cliff}, strokes, sun, coarse = false) {
  const {shade,light,vein,block,tilt,crack,bands,ledge,fire} = {...PLAIN,...cliff}, tint = new THREE.Color(rock), map = rockMap(block,coarse,lat);
  mat.addEventListener('dispose',()=>map.dispose()); // the picture is kept for the next land
  const uniforms = {
    cliffStrokes:{value:strokes}, cliffRock:{value:map}, cliffTone:{value:[shade,light,vein].map(c=>new THREE.Color(c).multiply(tint))},
    cliffBlock:{value:new THREE.Vector3(1/block[0],1/block[1],1/block[0])}, cliffSun:{value:sun.clone().normalize()},
    cliffLedge:{value:new THREE.Vector4(...new THREE.Color(ledge[0]).toArray(),ledge[1])},
    cliffTilt:{value:tilt}, cliffFire:{value:new THREE.Vector3(...fire)}, cliffCrack:{value:crack}, cliffBands:{value:bands},
  };
  return shader => {
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader = 'attribute vec4 groundWall; varying vec3 cliffAt, cliffUp, cliffWall; varying float cliffLit;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ncliffAt = position; cliffUp = normal; cliffWall = groundWall.xyz; cliffLit = groundWall.w-1.;') // the ground has no fourth number, which makes it 1
      // Shadows are looked up a little in front of a wall: its own low relief, seen from the sun almost edge on, would lie on it as stripes.
      .replace('#include <shadowmap_vertex>',THREE.ShaderChunk.shadowmap_vertex.replaceAll(/(shadowWorldNormal \* directionalLightShadows\[ i \]\.shadowNormalBias)/g,'$1+groundWall.xyz*.3*smoothstep(.3,.8,1.-groundWall.y)'));
    shader.fragmentShader = cliffHead(KEEP,ROAM,SPAN)+shader.fragmentShader.replace('#include <alphamap_fragment>',`${cliffPaint(SPAN)}\n#include <alphamap_fragment>`)
      // Where the wall itself turns away from the sun, no bent face may catch it. It turns slowly, or single faces would flare up near the shade.
      .replace('#include <lights_fragment_begin>',THREE.ShaderChunk.lights_fragment_begin).replace(SUNBEAM,cliffSunbeam)
      .replace('#include <normal_fragment_maps>',cliffNormal);
  };
}

const fract = v => v-Math.floor(v);
/** The same block as cliffBlockAt of the shader finds: `own` its numbers, `to` the way to its middle. Returns how far its nearest border is. */
function blockAt(x,y,z,own,to) {
  const cx = Math.floor(x-.5), cy = Math.floor(y-.5), cz = Math.floor(z-.5);
  let first = 99, second = 99, ax = 9, ay = 9, az = 9, bx = 9, by = 9, bz = 9;
  for (let k=0;k<=1;k++) for (let j=0;j<=1;j++) for (let i=0;i<=1;i++) {
    // the numbers of cliffHash
    let p = fract((cx+i)*.1031), q = fract((cy+j)*.1030), r = fract((cz+k)*.0973);
    const d = p*(q+33.33)+q*(p+33.33)+r*(r+33.33);
    p += d; q += d; r += d;
    const h0 = fract((p+q)*r), h1 = fract((p+p)*q), h2 = fract((q+p)*p);
    const dx = cx+i+KEEP+ROAM*h0-x, dy = cy+j+KEEP+ROAM*h1-y, dz = cz+k+KEEP+ROAM*h2-z, far = dx*dx+dy*dy+dz*dz;
    if (far<first) {
      second = first; bx = ax; by = ay; bz = az;
      first = far; ax = dx; ay = dy; az = dz;
      own[0] = h0; own[1] = h1; own[2] = h2;
    } else if (far<second) { second = far; bx = dx; by = dy; bz = dz; }
  }
  to[0] = ax; to[1] = ay; to[2] = az;
  return (second-first)*.5/Math.max(.001,Math.hypot(bx-ax,by-ay,bz-az));
}

/** The colour of rock that lies level, on a mountain or as bare ground. */
export function rockTone({rock,cliff}) {
  const [shade,light] = [cliff.shade,cliff.light].map(c=>new THREE.Color(c));
  return shade.lerp(light,.55).multiply(new THREE.Color(rock));
}

/**
 * Carves the blocks that the paint shows into the steep cells of a lattice, for groundMesh. Around the points of `aids`, where one climbs, the
 * wall stays as it is, and so it does where `rugged` says that a point lies deep inside of a mountain. `coarse` takes fewer points. `facing(x,z)` is the
 * normal of the ground before that.
 */
export function wallRelief({S,NX,NZ,h}, {cliff} = {}, {aids = [], rugged = null, coarse = false} = {}) {
  const {block,tilt} = {...PLAIN,...cliff}, {smoothstep} = THREE.MathUtils;
  const gx = new Float32Array(NX*NZ), gz = new Float32Array(NX*NZ);
  for (let j=0;j<NZ;j++) for (let i=0;i<NX;i++) {
    const k = j*NX+i, a = Math.max(0,i-1), b = Math.min(NX-1,i+1), c = Math.max(0,j-1), d = Math.min(NZ-1,j+1);
    gx[k] = (h[j*NX+b]-h[j*NX+a])/((b-a)*S); gz[k] = (h[d*NX+i]-h[c*NX+i])/((d-c)*S);
  }
  // How far apart the rows of points on a wall are. The paint has the small shapes and the cracks, the mesh only the large ones. The banks of
  // water are not carved. Mountains are the largest part of a campaign level, and nobody comes close to them: fewer points do there.
  const step = (k,n) => {
    if (Math.abs(h[k]-h[n])<=.3 || Math.max(h[k],h[n])<=.3 || (rugged && Math.min(rugged[k],rugged[n])>.6)) return 0;
    return coarse || (rugged && Math.max(rugged[k],rugged[n])>.1) ? .72 : .36;
  };
  // A wall is carved straight into the hill. Which way that is must not change quickly, or the points would cross each other behind a corner.
  const inX = calm(gx), inZ = calm(gz), wideX = calm(inX,5), wideZ = calm(inZ,5);
  function calm(list,passes = 3) {
    let from = list;
    for (let pass=0;pass<passes;pass++) {
      const to = new Float32Array(NX*NZ);
      for (let j=0;j<NZ;j++) for (let i=0;i<NX;i++) {
        let sum = 0;
        for (let b=-1;b<=1;b++) for (let a=-1;a<=1;a++) sum += from[Math.min(NZ-1,Math.max(0,j+b))*NX+Math.min(NX-1,Math.max(0,i+a))];
        to[j*NX+i] = sum/9;
      }
      from = to;
    }
    return from;
  }
  const mix = (g,k,s,t) => (g[k]*(1-s)+g[k+1]*s)*(1-t)+(g[k+NX]*(1-s)+g[k+NX+1]*s)*t;
  /** The slope before the wall was carved. `lean`, if given, becomes the way up the hill. */
  function slopeAt(x,z,lean,ax=inX,az=inZ) {
    const u = Math.min(NX-1.001,x/S), v = Math.min(NZ-1.001,z/S), i = Math.floor(u), j = Math.floor(v), s = u-i, t = v-j, k = j*NX+i;
    if (lean) {
      const a = mix(ax,k,s,t), b = mix(az,k,s,t), l = Math.max(1e-6,Math.hypot(a,b));
      lean[0] = a/l; lean[1] = b/l;
    }
    return Math.hypot(mix(gx,k,s,t),mix(gz,k,s,t));
  }
  const lean = [0,0], mass = [0,0,0], middle = [0,0,0];
  // Each face is a plane through the middle of its mass, turned as the paint turns it. The mass stands out or back as a whole. All of them
  // come down to the same groove at the border: the mesh is too coarse for a step, which would turn into teeth, and for the small blocks.
  const turned = (n,to) => 2.5*((n[0]-.5)*to[0]*block[0]+(n[1]-.5)*.6*to[1]*block[1]+(n[2]-.5)*to[2]*block[0]);
  function carve(at) {
    const [x,y,z] = at, slope = slopeAt(x,z,lean);
    let much = smoothstep(slope,.9,2.2);
    for (const a of aids) if (much) much *= smoothstep(Math.hypot(a.x-x,a.z-z),.6,1.3);
    if (!much) return;
    const rift = blockAt(x/block[0]*.4+3,y/block[1]*.4+3,z/block[0]*.4+3,mass,middle)*block[1]/.4;
    const large = .19+.34*(mass[2]-.5)+.55*tilt*turned(mass,middle);
    const out = much*(Math.max(0,Math.min(.38,large))*smoothstep(rift,0,.3)-.27);
    at[0] -= lean[0]*out; at[2] -= lean[1]*out;
  }
  /** Which way the ground faced before that. */
  function facing(x,z) { const slope = slopeAt(x,z,lean,wideX,wideZ), l = Math.hypot(1,slope); return [-lean[0]*slope/l,1/l,-lean[1]*slope/l]; }
  return {step, carve, facing};
}
