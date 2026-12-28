// Natural bridges over lava and void: arches that were left standing when the rest of the rock fell in. They are of the same rock as the cliffs of
// their biome and wear its paint, and what flows under them lights them from below. crossings-plan.js says where they are.
import * as THREE from 'three';
import { hash, mulberry32, vnoise } from '../../rng.js';
import { isReady } from '../status.js';
import { missingMaterial } from '../missing.js';
import { named } from '../draw-list.js';
import { cliffFaces, rockTone } from './cliffs.js';
import { crossingDust, crossingGlow } from '../shaders/crossings.glsl.js';
import { HALF, REST, across, cellsOf } from './crossings-plan.js';

const {smoothstep, lerp} = THREE.MathUtils;
const THICK = .3, ROUND = 22, EACH = .13; // metres of rock in the middle of the arch, corners around it, and metres from one ring of them to the next
const DEEP = -.8; // how far down its feet go
const rise = half => .46+.2*half;

/** The rock is broken into blocks: which one a place belongs to. Their sides stand out by different amounts. */
const blockAt = (s,t,seed) => [Math.floor(s/.66+.7*vnoise(t*1.4,seed,5)+seed),Math.floor(t/.8+.6*vnoise(s*1.2,seed,6)+.5)];

/** The top of a bridge at `s` metres along it and `t` across. It starts and ends a little below the ground, where its sides slope down as well, so that it grows out of the land, `foot` being the heights of that at both ends. */
function topAt({half,seed,foot}, s, t) {
  const u = s/(half+REST), side = Math.min(1.3,Math.abs(t)/HALF), end = smoothstep(Math.abs(u),.45,.95), body = (1-u*u)**1.3;
  return lerp(foot[0],foot[1],(u+1)/2)-.05+(rise(half)+.05)*body*(1-.10*side**4-end*.95*side**2.5)+(.12*(vnoise(s*1.1+seed,t*1.1+9,7)-.5)+.10*(hash(...blockAt(s,t,seed),4)-.5))*(1-u*u);
}
/** Metres from the middle to one side. It is broader where it grows out of the banks, and no two places are alike. */
const wideAt = ({half,seed}, s, way) => HALF*(.90+.36*(s/(half+REST))**4+.22*(vnoise(s*.8+seed,way*5+3,11)-.4));

function shape(bridge) {
  const {x,z,sin,cos,half,seed} = bridge, far = half+REST, rings = Math.ceil(2*far/EACH), pos = [], index = [];
  for (let j=0;j<=rings;j++) {
    const s = (j/rings*2-1)*far, hollow = smoothstep(Math.abs(s)/half,.5,1.02);
    for (let i=0;i<ROUND;i++) {
      const a = (i+.5)/ROUND*Math.PI*2, c = Math.cos(a), d = Math.sin(a), way = Math.sign(c), out = Math.abs(c)**.6;
      let t = way*out*wideAt(bridge,s,way);
      const top = topAt(bridge,s,t), low = Math.min(top-THICK*(1.25-.5*out),lerp(top-THICK,DEEP,hollow)); // a vault below, thinner at its sides
      let y = lerp(low,top,.5+.5*Math.sign(d)*Math.abs(d)**.55);
      const rough = d>.35 ? .04 : .2; // it is worn smooth where one walks
      const [n,m] = blockAt(s,y*1.9+way*3,seed), end = smoothstep(Math.abs(s)/far,.72,1);
      t += way*(rough*(vnoise(s*1.7+seed,y*2.3+way*7,5)-.5)+(d>.35 ? .10 : .26)*(hash(n,m,seed)-.6));
      if (d<.35) y += rough*.6*(vnoise(s*1.9+seed,t*1.9,3)-.5)+.12*(hash(n,m,seed+1)-.5);
      const l = s-Math.sign(s)*end*1.1*vnoise(t*1.5+seed,Math.sign(s)*4+9,8); // its ends run out into the land at different lengths
      pos.push(x+l*sin+t*cos,y-.10*end,z+l*cos-t*sin);
    }
  }
  for (let j=0;j<rings;j++) for (let i=0;i<ROUND;i++) {
    const a = j*ROUND+i, b = j*ROUND+(i+1)%ROUND, c = a+ROUND, d = b+ROUND;
    index.push(a,b,c,b,d,c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  geo.setAttribute('groundWall',geo.attributes.normal);
  geo.computeBoundingSphere();
  return geo;
}

/** The paint of the cliffs on a body of its own, which is rock all over. `glow` shines on it from below. */
function rockMaterial(r, look, strokes, glow) {
  const mat = new THREE.MeshLambertMaterial({color:rockTone(look)}), cliffs = cliffFaces(mat,r.lat,look,strokes,r.rig.sun,r.lowPower);
  mat.customProgramCacheKey = ()=>'crossing';
  mat.onBeforeCompile = shader => {
    // What groundPaint tells of the land: bare stone, far above its foot and far below its crest.
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>','vec4 groundTone = vec4(0.,0.,0.,1.), groundCover = vec4(0.,0.,-9.,9.);\n#include <color_fragment>');
    cliffs(shader);
    shader.uniforms.crossingGlow = {value:new THREE.Color(...glow)};
    shader.uniforms.crossingDust = {value:new THREE.Color(look.ground.dust || look.ground.soil[1])};
    shader.fragmentShader = 'uniform vec3 crossingGlow, crossingDust;\n'+shader.fragmentShader.replace('float limit = .70+fray','float limit = 9.') // no turf on it
      .replace('diffuseColor.rgb = mix(diffuseColor.rgb,max(stone,vec3(.004)),cliff);',crossingDust)
      .replace('#include <aomap_fragment>',crossingGlow);
  };
  return mat;
}

/**
 * The bridges of `map.crossings`, or null if there are none. `at(x,z)` is the height of what one walks on there, or null beside them. `meshes` cast
 * shadows into the map of rock-shadows.js, and `material` can take them from it. Nothing grows on the `cells`.
 */
export function dressCrossings(r, biome, seed, strokes) {
  const plans = r.view.map.crossings;
  if (!plans?.length) return null;
  const list = plans.map((plan,n)=>{
    const far = plan.half+REST;
    return {...plan, seed:seed%97+n*13, foot:[-far,far].map(s=>r.gy(plan.x+s*plan.sin,plan.z+s*plan.cos))};
  });
  const glow = biome.id==='ashlands' ? [3.4,1.0,.16] : [1.7,.28,1.5];
  const material = isReady('scenery:crossing') ? rockMaterial(r,biome.look,strokes,glow) : missingMaterial(), group = new THREE.Group(), one = new THREE.Matrix4();
  const meshes = list.map(bridge=>{
    const mesh = new THREE.InstancedMesh(shape(bridge),material,1); // of one, as the map of the shadows takes instances
    mesh.setMatrixAt(0,one);
    mesh.receiveShadow = true;
    mesh.name = named('Stones','bridges');
    group.add(mesh);
    return mesh;
  });
  return {
    group, meshes, material, cells:list.flatMap(bridge=>cellsOf(r.view.map,bridge,HALF+.35)),
    at(x,z) {
      for (const bridge of list) {
        const [s,t] = across(bridge,x,z);
        if (Math.abs(s)>=bridge.half+REST || Math.abs(t)>wideAt(bridge,s,Math.sign(t))*.96) continue;
        const y = topAt(bridge,s,t);
        return y>r.gy(x,z) ? y : null;
      }
      return null;
    },
    /** Stones that lie beside its feet, as {x, z, w}: too small to be in the way. */
    rubble() {
      const random = mulberry32(seed+61), stones = [];
      for (const {x,z,sin,cos,half} of list) for (const end of [-1,1]) for (const way of [-1,1]) for (let n=0;n<5;n++) {
        const s = end*(half+.05+(REST+.1)*random()), t = way*(HALF*(1.02+.12*random())+(n>2 ? .3*random() : 0));
        stones.push({x:x+s*sin+t*cos, z:z+s*cos-t*sin, w:n ? .07+.14*random() : .22+.1*random()});
      }
      return stones;
    },
    /** Whether a point is on a bridge or so close that a tree would stand in the way. */
    near:(x,z) => list.some(bridge=>{ const [s,t] = across(bridge,x,z); return Math.abs(s)<bridge.half+REST+1.2 && Math.abs(t)<HALF+.6; }),
  };
}
