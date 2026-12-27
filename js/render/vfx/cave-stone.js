// Crystals and dripstone: their shapes, the sheets they are painted on, and their materials. Both are solid things that take the light of the world as
// the rock and the timber beside them do. caverns.js decides where they stand and what light the cave adds.
import * as THREE from 'three';
import { mulberry32, vnoise } from '../../rng.js';
import { rockFace } from './rock-face.js';
import { SIDES, TIPS, gemFaces } from './gem-face.js';
import { dripFade } from '../shaders/caverns.glsl.js';
import { bendNormal, dripPaint, gemPaint, stoneHead, stoneVertex, stoneVertexHead } from '../shaders/cave-stone.glsl.js';

const sheets = new Map(); // the same in every world
function sheet(key, size, paint) {
  if (!sheets.has(key)) {
    const map = new THREE.DataTexture(paint(),size,size);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.magFilter = THREE.LinearFilter;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.anisotropy = 8;
    map.needsUpdate = true;
    sheets.set(key,map);
  }
  return sheets.get(key);
}

function geometry(lists, index) {
  const geo = new THREE.BufferGeometry();
  for (const [name,list,n] of lists) geo.setAttribute(name,new THREE.Float32BufferAttribute(list,n));
  if (index) geo.setIndex(index);
  return geo;
}

/**
 * A cluster of crystals that lean to the east, about 1 m high: a stout one with smaller ones at its foot. Each is a prism of six unequal sides that
 * widens a little towards a slanting point. `lod` 0 is the finest. `uv` lies on the sheet of gemFaces, `along` is the way up a stem, and `grow` is how
 * far up it a corner lies, with a number of its own for each face.
 */
export function sparShape(lod = 0) {
  const count = [8,6,4][lod], random = mulberry32(4177), pos = [], normal = [], uv = [], along = [], grow = [], a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  const face = (corners,axis,own) => {
    n.crossVectors(a.subVectors(corners[1].p,corners[0].p),b.subVectors(corners[2].p,corners[0].p)).normalize();
    for (const {p,t,at} of corners) { pos.push(p.x,p.y,p.z); normal.push(n.x,n.y,n.z); uv.push(...at); along.push(axis.x,axis.y,axis.z); grow.push(t,own); }
  };
  for (let i=0;i<8;i++) {
    const big = i ? .30+.42*random()**1.2 : 1, turn = i ? i*2.4+random()*.8 : .2, tilt = i ? .28+.40*random() : .12, start = random()*6.28, thick = .85+.4*random(), skew = random()-.5, off = i ? .11+.10*random() : 0;
    const wear = Array.from({length:6},()=>[.78+.44*random(),random()]), pick = Math.floor(random()*8);
    if (i>=count) continue;
    const out = new THREE.Vector3(Math.cos(turn),0,Math.sin(turn)), axis = out.clone().multiplyScalar(Math.sin(tilt)).setY(Math.cos(tilt)), u = new THREE.Vector3(-out.z,0,out.x), v = u.clone().cross(axis), foot = out.clone().multiplyScalar(off).setY(-.07);
    // Small and distant ones have four sides, a little wider, so that they look as thick as those with six.
    const sides = lod>1 || lod && i ? 4 : 6, wide = .135*thick*big**.75*(sides<6 ? 1.08 : 1), long = big*1.05, neck = .66+.10*skew;
    const turns = wear.slice(0,sides).map(([w],k)=>start+(k+.42*(w-1))/sides*Math.PI*2);
    const at = (t,w,s) => foot.clone().addScaledVector(axis,long*t).addScaledVector(u,Math.cos(s)*w).addScaledVector(v,Math.sin(s)*w);
    // The point lies off the middle, so its faces are unequal, and some begin lower than others.
    const low = turns.map(s=>at(0,wide*.80,s)), high = turns.map((s,k)=>({t:neck+.13*(wear[k][1]-.5)+.09*Math.cos(s-start),s})).map(({t,s})=>({t,p:at(t,wide,s)})), tip = at(1,0,0).addScaledVector(u,skew*wide*.8).addScaledVector(v,(wear[0][1]-.5)*wide*.8);
    for (let k=0;k<sides;k++) {
      const m = (k+1)%sides, own = wear[k][1], [sx,sy,sw,sh] = SIDES[(pick+k*3)%8], [tx,ty,tw,th] = TIPS[(pick+k)%8];
      const L0 = {p:low[k],t:0,at:[sx,sy]}, R0 = {p:low[m],t:0,at:[sx+sw,sy]}, L1 = {p:high[k].p,t:high[k].t,at:[sx,sy+sh]}, R1 = {p:high[m].p,t:high[m].t,at:[sx+sw,sy+sh]};
      face([L0,L1,R1],axis,own); face([L0,R1,R0],axis,own);
      face([{...L1,at:[tx,ty]},{p:tip,t:1,at:[tx+tw/2,ty+th]},{...R1,at:[tx+tw,ty]}],axis,(own+.37)%1);
    }
  }
  return geometry([['position',pos,3],['normal',normal,3],['uv',uv,2],['along',along,3],['grow',grow,2]]);
}

/**
 * A stump of dripstone on a broad foot, 1 m high, `count` with smaller ones beside it. It swells a little in tiers, and water has cut
 * flutes between them. `lod` 0 is the finest.
 */
export function dripShape(count = 3, lod = 0) {
  const sides = [15,9,6][lod], rows = [15,8,3][lod], random = mulberry32(37), pos = [], normal = [], uv = [], along = [], index = [];
  for (let n=0;n<3;n++) {
    const a = 1+n*2.3+random()*.8, big = n ? .30+.28*random() : 1, x = n ? .20*Math.cos(a) : 0, z = n ? .20*Math.sin(a) : 0, wide = .165*big**.45, lean = [(random()-.5)*.14,(random()-.5)*.14], own = random()*50;
    const ledges = Array.from({length:3},(_,i)=>({at:.14+.24*i+.16*random(),out:.08+.14*random(),wave:random()*6.28})), flutes = [3,5,7].map(k=>({k,at:random()*6.28,much:.13/Math.sqrt(k)*1.4,twist:random()-.5}));
    if (n>=count) break;
    const first = pos.length/3;
    const radius = (t,turn) => {
      let w = .15+.85*(1-t)**.92; // a blunt end
      for (const l of ledges) { const d = t-l.at-.035*Math.sin(2*turn+l.wave); w += l.out*(1-t)*(d>0 ? Math.exp(-d*7) : Math.exp(d*16)); } // it swells where water stood still for a while
      w += .50*Math.exp(-t*12);
      for (const f of flutes) w *= 1+f.much*Math.cos(f.k*turn+f.at+f.twist*t*3);
      return wide*Math.max(.09,w)*(1+.24*(vnoise(Math.cos(turn)*1.6+own,Math.sin(turn)*1.6+t*5,7)-.5))*(t>.97 ? .5 : 1);
    };
    for (let j=0;j<=rows;j++) for (let i=0;i<=sides;i++) {
      const t = j/rows, turn = i%sides/sides*Math.PI*2, w = radius(t,turn), e = .02, slope = (radius(Math.min(.96,t+e),turn)-radius(Math.max(0,t-e),turn))/(2*e)/big, round = (radius(t,turn+.2)-radius(t,turn-.2))/.4/w;
      pos.push(x+Math.cos(turn)*w+lean[0]*t*t*big,(t*1.05-.05)*big,z+Math.sin(turn)*w+lean[1]*t*t*big);
      const nx = Math.cos(turn)+round*Math.sin(turn), nz = Math.sin(turn)-round*Math.cos(turn), ny = t>.97 ? 2 : Math.max(.04,-slope*.8), l = Math.hypot(nx,ny,nz);
      normal.push(nx/l,ny/l,nz/l); uv.push(-i/sides+own,t*big/(Math.PI*2*wide)+own); along.push(0,1,0);
    }
    for (let j=0;j<rows;j++) for (let i=0;i<sides;i++) { const k = first+j*(sides+1)+i, up = k+sides+1; index.push(k,up,k+1,k+1,up,up+1); }
    const top = pos.length/3, k = first+rows*(sides+1);
    pos.push(x+lean[0]*big,1.015*big,z+lean[1]*big); normal.push(0,1,0); uv.push(own+.5,big/(Math.PI*2*wide)+own+.03); along.push(1,0,0);
    for (let i=0;i<sides;i++) index.push(k+i,top,k+i+1);
  }
  return geometry([['position',pos,3],['normal',normal,3],['uv',uv,2],['along',along,3]],index);
}

// Down to how many pixels a dripstone is thick from its middle to its side for each level of `dripShape`. It gets coarser only a little later than finer.
const THICK = [46,13,0], SLACK = 1.08;
/** The level of detail of a dripstone `pixels` thick; `was` is the level until now. */
export const dripLevel = (pixels, was = -1) => THICK.findIndex((from,i)=>pixels*(i===was ? SLACK : 1)>=from);

function painted(key, uniforms, colours, head = '') {
  const mat = new THREE.MeshLambertMaterial();
  mat.defines = key==='cave-gem' ? {GEM:''} : {DRIP:''};
  mat.customProgramCacheKey = ()=>key;
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader = stoneVertexHead+shader.vertexShader.replace('#include <begin_vertex>',stoneVertex);
    shader.fragmentShader = stoneHead+head+shader.fragmentShader.replace('#include <color_fragment>',colours).replace('#include <normal_fragment_maps>',bendNormal);
  };
  return mat;
}
/** The colour of an instance is the colour of its stone. `inner` is how much light the stone gives, which rises and falls a little with `time`. */
export const gemMaterial = ({coarse = false, inner = .44, time = {value:0}} = {}) => painted('cave-gem',{stoneSheet:{value:sheet(`gem${coarse}`,coarse ? 512 : 1024,()=>gemFaces({size:coarse ? 512 : 1024}))}, stoneBend:{value:.75}, gemInner:{value:inner}, gemTime:time},gemPaint,'uniform float gemInner, gemTime;\n');
/**
 * `tones` go from shade to light, and `lime` is what the water left on top. An instance has its brightness in the red of its colour, and in the green how
 * rusty it is. `hangs` is the uniform
 * that shows what hangs from the ceiling. */
export const dripMaterial = ({tones,lime,hangs,coarse = false}) => painted(`cave-drip${hangs ? '-hangs' : ''}`,{...hangs && {caveInside:hangs}, stoneSheet:{value:sheet(`drip${coarse}`,coarse ? 512 : 1024,()=>rockFace({size:coarse ? 512 : 1024,seed:31,block:[.72,1.5]}))}, stoneBend:{value:1}, dripTones:{value:[...tones,lime].map(c=>new THREE.Color(c))}},(hangs ? dripFade : '')+dripPaint,'uniform vec3 dripTones[3];\n'+(hangs ? 'uniform float caveInside;\n' : ''));
/** The rock of the ceiling. */
export const roofSheet = () => sheet('roof',512,()=>rockFace({size:512,seed:14,block:[.95,1]}));
