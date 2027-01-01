import { KIND } from '../../data/enums.js';
import { OBJECT } from '../../data/objects.js';
import { GROUND_ID, SURFACE } from '../../gameplay/enums.js';
import { BIOME, LAYER, PLANT, ROAD_SHAPE, SKY_WAY, SUN_WAY } from '../enums.js';
import { part } from './biome-parts.js';
import { cliffFaces } from './cliffs.js';
import { dressCrossings } from './crossings.js';
import { dressRiver, waterLook } from './river.js';
import { dressFalls } from './waterfalls.js';
import { plantShadows } from './plant-shadows.js';
import { SkyShade, seesSky } from './sky-shade.js';
import { REACH, stoneField, stoneGeometry } from './stones.js';
import { drawOnce, sharedMesh } from '../shared-mesh.js';
import { frameCost } from '../measure.js';
import { named } from '../named.js';
import { breeze } from './wind.js';
import { GRASS_LEAF, colonies, grassesOf, growGrass } from './grasses.js';
import { grassColours } from '../../data/palettes.js';
import * as THREE from 'three';
import { hash, mulberry32, vnoise } from '../../rng.js';
import { T } from '../../data/tiles.js';
import { isReady } from '../status.js';
import { missingMaterial } from '../missing.js';
import { drawnHeights, groundPaint } from '../ground.js';
import { CELL, hx, hz, neighbors, worldToHex } from '../../gameplay/hex.js';
import { CLIMB, ELEV } from '../../gameplay/map.js';
import { alignToGrid, outline, tooSteep } from '../../gameplay/walking.js';
import { discTiles } from '../../util.js';
import { paintRamp } from './paint.js';
import { meadowGroundHead, meadowGroundColours, stonePlace, stoneColours, plantVertexHead, plantTintVertex, plantFragmentHead, plantColours, plantThinning, contactVertex, contactFragment } from '../shaders/meadow.glsl.js';
import { bending, gusts } from '../shaders/wind.glsl.js';

// Wrap overlapping, chisel-ended strokes. The channels store independent
// values for broad daubs, small facets and tufts, with mipmaps for distant turf.
const painted = new Map();
function keep(key, make) {
  if (!painted.has(key)) painted.set(key, make());
  return painted.get(key);
}
function brushMap(seed = 804) { return keep(`brush/${seed}`, () => drawBrushMap(seed)); }
// Loaded once: a rebuilt world must not show black leaves while an image arrives again.
function leafMap(file, anisotropy) {
  return keep(file, () => {
    const map = new THREE.TextureLoader().load(new URL(`../../../img/textures/${file}`,import.meta.url).href);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = anisotropy;
    return map;
  });
}
function grassMap(seed) { return keep(`grass/${seed}`, () => drawGrassMap(seed)); }
function drawBrushMap(seed) {
  const size = 512, random = mulberry32(seed);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d',{willReadFrequently:true});
  ctx.fillStyle = '#777';
  ctx.fillRect(0,0,size,size);
  const data = new Uint8Array(size*size*4).fill(255);
  for (const [channel,count,length,width] of [[0,950,44,21],[1,5000,19,10],[2,9200,14,5]]) {
    for (let i=0;i<count;i++) {
      const x = random()*size, z = random()*size;
      const a = (channel===2 ? -1.1 : 0.6)+(random()-0.5)*1.8;
      const w = width*(0.5+random()), l = length*(0.55+random());
      const c = Math.floor(random()*256);
      ctx.fillStyle = `rgb(${c},${c},${c})`;
      const dx = Math.cos(a), dz = Math.sin(a);
      for (const px of [x,x<size/2?x+size:x-size]) for (const pz of [z,z<size/2?z+size:z-size]) {
        if (px<-length || px>size+length || pz<-length || pz>size+length) continue;
        ctx.setTransform(dx*l,dz*l,-dz*w,dx*w,px,pz);
        ctx.beginPath();
        ctx.moveTo(-.5,-.2); ctx.lineTo(-.2,-.55); ctx.lineTo(.5,-.35);
        ctx.lineTo(.37,.32); ctx.lineTo(-.36,.5);
        ctx.fill();
      }
    }
    const pixels = ctx.getImageData(0,0,size,size).data;
    for (let i=0;i<pixels.length;i+=4) data[i+channel] = pixels[i];
  }
  const texture = new THREE.DataTexture(data,size,size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

// A separate single-channel map keeps the fine grass independent of the broad
// soil strokes. Neutral grey preserves the ground, darker marks shade the roots.
function drawGrassMap(seed) {
  const size = 1024, random = mulberry32(seed);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0,0,size,size);
  // Paint a soft, shared foot and an uneven fringe across each bank.
  // Leave quiet gaps between banks so the underlying earth shows through.
  const wash = ctx.createRadialGradient(0,0,0,0,0,1);
  wash.addColorStop(0,'#343434');
  wash.addColorStop(1,'rgba(52,52,52,0)');
  const crown = ctx.createLinearGradient(0,0,0,-1);
  crown.addColorStop(0,'rgba(72,72,72,0)');
  crown.addColorStop(.38,'#b4b4b4');
  crown.addColorStop(1,'#fafafa');
  for (let i=0;i<295;i++) {
    const x = random()*size, y = random()*size;
    const wind = .65*Math.sin((x+2*y)*2*Math.PI/size);
    const angle = wind+(random()-.5)*1.5;
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const w = 24+random()*58, h = 16+random()*29;
    const opacity = .56+random()*.44;
    const fringe = new Path2D();
    const count = 4+Math.floor(w/9);
    for (let j=0;j<count;j++) {
      const t = (j+random()*.6)/count*2-1;
      const foot = random()*.35;
      const top = (.48+random()*.6)*(1-.55*t*t);
      const lean = (.12+random()*.32)*h/w;
      const width = (.6+random()*1.7)/count;
      fringe.moveTo(t-width,foot);
      fringe.quadraticCurveTo(t-width*.6,-top*.6,t+lean,-top);
      fringe.quadraticCurveTo(t+width,-top*.38,t+width,foot);
    }
    for (const px of [x,x<size/2?x+size:x-size]) for (const py of [y,y<size/2?y+size:y-size]) {
      if (px<-130 || px>size+130 || py<-130 || py>size+130) continue;
      ctx.setTransform(dx*w,dy*w,-dy*h,dx*h,px,py);
      ctx.globalAlpha = opacity*.82;
      ctx.fillStyle = wash;
      ctx.fillRect(-1,-1,2,2);
      ctx.globalAlpha = opacity;
      ctx.fillStyle = crown;
      ctx.fill(fringe);
    }
  }
  const pixels = ctx.getImageData(0,0,size,size).data;
  const mask = new Uint8Array(size*size);
  for (let i=0;i<mask.length;i++) mask[i] = pixels[i*4];
  const texture = new THREE.DataTexture(mask,size,size,THREE.RedFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

// Let the same swathes of light cross soil, grass and flower beds. With less than 1 for `patches` the dark ones among them are paler: they must not be
// taken for shade, in which it is dim for the rules.
function sunlight(x,z,patches = 1) {
  return 1-patches*(1-THREE.MathUtils.smoothstep(vnoise(x*.49,z*.49,123)*.69+vnoise(x*1.25,z*1.25,74)*.31,.24,.68));
}

function groundMaterial(lat, biome, controls, sun, coarse) {
  const {S,NX} = lat;
  const mat = new THREE.MeshLambertMaterial();
  const paint = groundPaint(mat,lat,lat.h.map((_,k)=>sunlight(k%NX*S,Math.floor(k/NX)*S,biome.look.patches)));
  const seed = controls.seed;
  const strokes = brushMap(seed), cliffs = cliffFaces(mat,lat,biome.look,strokes,sun,coarse);
  const {turf,soil,blades:tips,land} = biome.look.ground, blades = turf ? grassMap(seed) : null;
  const pair = colors=>({value:(colors || ['#000000','#000000']).map(c=>new THREE.Color(c))});
  mat.addEventListener('dispose',()=>{
    strokes.dispose();
    blades?.dispose();
  });
  mat.onBeforeCompile = shader => {
    paint(shader);
    shader.uniforms.strokes = {value:strokes};
    shader.uniforms.grassDetail = {value:blades};
    shader.uniforms.grassStrength = controls.grassStrength;
    shader.uniforms.brushStrength = controls.brush;
    shader.uniforms.colorRange = controls.variation;
    Object.assign(shader.uniforms,{soilTone:pair(soil),turfTone:pair(turf),bladeTone:pair(tips),landTone:pair(land),isTurf:{value:!!turf}});
    shader.vertexShader = 'varying vec2 spot;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nspot = position.xz;');
    shader.fragmentShader = meadowGroundHead+shader.fragmentShader.replace('#include <color_fragment>',meadowGroundColours);
    cliffs(shader);
  };
  return mat;
}

const strips = [0,2,1,0,2,0,3,2,0,2,1,0];
// The corners of a blade of grass, as rows of [how far up it, how wide]. At the usual size three triangles are left, which bend once. From afar it
// is two, and a single one for a young blade, which stands upright anyway. Old ones keep the bend: without it a tuft would collapse. Wider corners
// make up for the area that is lost.
const bladeRows = (lod,age) => [[[0,.53],[.3,.96],[.58,1],[.81,.61],[1,0]],[[0,.6],[.55,1.15],[1,0]],age<.5 ? [[0,2.2],[1,0]] : [[0,0],[.5,2.2],[1,0]]][lod];
export function plant(kind, meadow, lod=0) {
  const pos = [], colors = [], indices = [], bladeCoords = [];
  const random = mulberry32(153);
  function point(x,y,z,color) {
    pos.push(x,y,z);
    colors.push(...new THREE.Color(color).toArray());
  }
  function leaf(angle,offset,height,reach,width,base,tip,y=0,strip=null) {
    const x = Math.cos(angle), z = Math.sin(angle), i = pos.length/3;
    const mid = new THREE.Color(base).lerp(new THREE.Color(tip),0.45);
    // The first leaf of a flower is its stem. Petals occupy the top
    // quadrants of the atlas, with lupines on the right.
    const u = i>0 && kind===PLANT.LUPINE ? .5 : 0;
    const left = strip===null ? u+.015 : (strip+.07)/4;
    const right = strip===null ? u+.485 : (strip+.93)/4;
    const center = (left+right)/2;
    if (lod===2) {
      // One triangle: a leaf ends in its tip, and a petal is widest there.
      const bottom = strip!==null ? 0 : i===0 ? .015 : .515, span = strip!==null ? 1 : .47, petal = strip===null && i>0;
      const corner = (t,w,c) => { bladeCoords.push(w ? w<0 ? left : right : center,bottom+t*span); point(x*(offset+reach*t)-z*w,y+height*t,z*(offset+reach*t)+x*w,c); };
      corner(petal ? 0 : 1,0,petal ? base : tip);
      for (const side of [-1,1]) corner(petal ? .85 : 0,width*side*1.2,petal ? tip : base);
      indices.push(i,i+1,i+2);
      return;
    }
    if (lod && strip!==null) {
      // Turf keeps the outline of its leaves and loses only the fold.
      const at = (t,w,c) => { bladeCoords.push(w ? w<0 ? left : right : center,t); const d = offset+reach*(t<1 ? t/2 : 1); point(x*d-z*w,y+height*t,z*d+x*w,c); };
      for (const [t,w,c] of [[0,.55,base],[.64,1,mid]]) for (const side of [-1,1]) at(t,width*w*side,c);
      at(1,0,tip);
      for (const k of [0,1,3,0,3,2,2,3,4]) indices.push(i+k);
      return;
    }
    if (lod) {
      // Flat diamonds keep the petal tips and leaf spread without the fold.
      const bottom = i===0 ? .015 : .515, span = .47;
      bladeCoords.push(center,bottom,left,bottom+.64*span,right,bottom+.64*span,center,bottom+span);
      point(x*offset,y,z*offset,base);
      for (const w of [-width,width])
        point(x*(offset+reach*.32)-z*w,y+height*.64,z*(offset+reach*.32)+x*w,mid);
      point(x*(offset+reach),y+height,z*(offset+reach),tip);
      indices.push(i,i+2,i+1,i+1,i+2,i+3);
      return;
    }
    const bottom = strip!==null ? 0 : i===0 ? .015 : .515;
    const span = strip!==null ? 1 : .47;
    const shoulder = bottom+.64*span;
    bladeCoords.push(left,bottom,right,bottom,left,shoulder,right,shoulder,
      center,bottom+.69*span,center,bottom+span);
    const vertex = (d,h,w,c) => point(x*(offset+d)-z*w,y+h,z*(offset+d)+x*w,c);
    vertex(0,0,-width*0.55,base);
    vertex(0,0,width*0.55,base);
    vertex(reach*0.32,height*0.64,-width,mid);
    vertex(reach*0.32,height*0.64,width,mid);
    vertex(reach*0.28,height*0.69,0,mid.clone().multiplyScalar(1.3));
    vertex(reach,height,0,tip);
    for (const k of [0,1,4,0,4,2,1,3,4,2,4,5,4,3,5]) indices.push(i+k);
  }
  if (kind===PLANT.LUPINE) {
    leaf(0,0,.49,.014,.009,0xaaaaaa,0xffffff);
    const count = [17,13,7][lod];
    for (let i=0;i<count;i++) {
      const t = i/count;
      leaf(i*2.4,0,.045+.022*lod,.052-.035*t,(.026-.014*t)*(1+.2*lod),0xdddddd,t>.75?0xffffff:0xeeeaff,.19+t*.28);
    }
  } else if (kind===PLANT.FLOWER) {
    leaf(0,0,.232,0,.009,0xaaaaaa,0xffffff);
    const count = lod===2 ? 5 : 7;
    for (let i=0;i<count;i++) leaf(i*2.4,0,.016+random()*.022,.06,lod===2 ? .03 : .02,0xffe6bd,0xffffff,.22);
  } else if (meadow && kind===PLANT.GRASS) {
    // Young leaves rise through the centre. Older leaves bend back over
    // the foot, with a little twist so their edges catch the light.
    for (let i=0;i<12;i++) {
      const age = i/11, angle = i*2.4+random()*.55;
      const x = Math.cos(angle), z = Math.sin(angle);
      const height = (.27+.085*random())*(1-.45*age);
      const reach = .034+.14*age+.04*random();
      const width = .012+.012*random(), twist = (random()-.5)*1.8;
      // Favour sage and olive, with a few wheat and ochre leaves.
      const strip = strips[i];
      // Keep the same bends and seed sequence when a blade changes level.
      if (lod===2 && i%2) continue;
      let below = [];
      for (const [t,span] of bladeRows(lod,age)) {
        const d = .047*age+reach*t*(.24+.76*t);
        const y = height*t*(1+1.55*age*(1-t)-.42*age*t*t);
        const turn = angle+twist*t;
        const row = [];
        for (const side of span ? [-1,1] : [0]) {
          const w = width*span*side;
          row.push(pos.length/3);
          point(x*d+.036*t-Math.sin(turn)*w,y,z*d+Math.cos(turn)*w,0xffffff);
          // Inset the strip edges and mirror alternate blades.
          bladeCoords.push((strip+.5+side*(i%2 ? -.43 : .43))/4,t);
        }
        if (below.length>1) indices.push(...below,row[0]);
        if (below.length && row.length>1) indices.push(below.at(-1),row[1],row[0]);
        below = row;
      }
    }
  } else {
    // The first leaves point to all sides, however many of them are left. At the usual size that is all of them, or the ground would look bare.
    const wide = kind===PLANT.HERB, count = (wide ? [7,7,5] : [9,9,7])[lod];
    for (let i=0;i<count;i++) {
      const h = random();
      const offset = random()*.056, reach = .06+(1-h)*.11+random()*.04;
      const width = wide ? .043 : .013+random()*.012;
      leaf(i*2.4,offset,.044+h*(wide ? .131:.124),reach,width*(lod===2 ? 1.15 : 1),
        0xffffff,0xffffff,0,wide ? i%2*2 : strips[i]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(bladeCoords,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  // Grass transmits sunlight. Bias shading toward the canopy normal.
  const normals = geo.attributes.normal;
  for (let i=0;i<normals.count;i++) {
    const n = new THREE.Vector3().fromBufferAttribute(normals,i);
    n.y = Math.abs(n.y)+1.2;
    normals.setXYZ(i,...n.normalize().toArray());
  }
  return geo;
}

function lilyPad(lod=0) {
  const geo = new THREE.CircleGeometry(1,[24,12,7][lod],.12,6.04).rotateX(-Math.PI/2);
  const uv = geo.attributes.uv;
  for (let i=0;i<uv.count;i++) uv.setXY(i,.51+.48*uv.getX(i),.03+.47*uv.getY(i));
  const pos = geo.attributes.position, colors = [];
  const random = mulberry32(78);
  for (let i=0;i<pos.count;i++) {
    const radius = .88+.14*random();
    pos.setXYZ(i,pos.getX(i)*radius,0,pos.getZ(i)*radius);
    const light = i===0 ? .49 : .65+.54*random()+pos.getX(i)*.27;
    const green = light*(.91+.16*random());
    colors.push(light,green,light*.83);
  }
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  return geo;
}

/** `bounce` is the light that shines on the lower side of wet stones, from lava for example, or null. */
export function stoneMaterial(seed, variation, bounce = null) {
  // Cast from both sides. Back faces alone leave a lit seam where a rock meets the ground.
  const mat = new THREE.MeshLambertMaterial({shadowSide:THREE.DoubleSide});
  const strokes = brushMap(seed);
  mat.addEventListener('dispose',()=>strokes.dispose());
  mat.onBeforeCompile = shader => {
    shader.uniforms.strokes = {value:strokes};
    shader.uniforms.bounceLight = {value:new THREE.Vector3(...(bounce || [0,0,0]))};
    shader.uniforms.stoneVariation = variation;
    const varyings = 'varying vec3 rockPos, rockNormal, rockOrigin;\n';
    shader.vertexShader = varyings+shader.vertexShader.replace(
      '#include <begin_vertex>', stonePlace);
    shader.fragmentShader = varyings+'uniform vec3 bounceLight; uniform float stoneVariation; uniform sampler2D strokes;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',stoneColours);
  };
  return mat;
}

// Keep the tone attached to the plant when its draw batch changes, and bend it in the wind.
// `ramp` dyes them: the texture then only says how light a spot is, and the palette of the biome gives the colour. `ears` have a ramp of their own.
// `shine` is the light that the ears give off.
function plantMaterial(base, controls, pivot, ramp, ears, shine) {
  const mat = base.clone();
  mat.onBeforeCompile = shader=>{
    base.onBeforeCompile(shader);
    Object.assign(shader.uniforms,breeze);
    shader.uniforms.plantTone = controls;
    Object.assign(shader.uniforms,sparse);
    shader.uniforms.plantPivot = {value:pivot};
    const dye = colours => ({value:paintRamp(colours).map(c=>new THREE.Vector3(...c))});
    if (ramp) shader.uniforms.dye = dye(ramp);
    if (ears) Object.assign(shader.uniforms,{earDye:dye(ears),shine:{value:new THREE.Color(shine || 0)}});
    shader.vertexShader = plantVertexHead(ears)+gusts+plantThinning(RANKS,FADE)+shader.vertexShader.replace(
      '#include <color_vertex>', plantTintVertex(THREE.ShaderChunk.color_vertex.replaceAll('instanceColor','tint'),ears))
      .replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed *= grownAt(rank,distance(cameraPosition,instanceMatrix[3].xyz));\n'+bending());
    shader.fragmentShader = plantFragmentHead(ramp,ears)+shader.fragmentShader.replace('#include <color_fragment>', plantColours(ears));
  };
  mat.customProgramCacheKey = ()=>ears ? 'plant-dyed-ears' : ramp ? 'plant-dyed' : 'plant';
  return mat;
}

// The shuffled source stays intact for density changes and baked shadows.
// The world is dressed in square chunks, grown as the camera reaches them and kept for a while.
const CHUNK = 8, KEEP = 40;
const GROW_MS = 8; // how long the chunks that come into view may take in a frame while the world loads
export const KINDS = Object.values(PLANT);
const PLANTS = [PLANT.GRASS,PLANT.HERB,PLANT.FLOWER,PLANT.LUPINE,PLANT.PAD];
/** How far a growth of size 1 goes to each side at its foot. */
const FOOT = {crystal:.46, thorn:.39, spar:.44, stalagmite:.4};
const GROWTHS = [PLANT.CRYSTAL,PLANT.THORN], DRIPS = {spar:lod=>part.cave.sparShape(lod), stalagmite:lod=>part.cave.dripShape(3,lod)}, SOLID = new Set([PLANT.STONE,PLANT.BOULDER,...GROWTHS,...Object.keys(DRIPS)]); // what the void and the caverns grow is as hard as stone, see void.js and caverns.js
const isPlant = kind => !SOLID.has(kind); // the kinds of grass of the biome are plants too
// Width in metres of a leaf or petal of a plant of size 1. Of a lily pad, that of the marks on it.
const LEAF = {grass:.036, herb:.086, flower:.04, lupine:.05, pad:.5, crystal:.1, thorn:.08, spar:.10, stalagmite:.07};
// Grass and herbs from this size on, such as reeds, never get sparser.
const TALL = 1.2;
// How wide a leaf is on the screen, in pixels, down to where a plant keeps its shape and down to where it keeps most of its leaves.
const SHAPED = 8, DENSE = 3, SLACK = 1.06; // it loses detail only a little later, so that it does not flicker between two levels

/** The level of detail for leaves `pixels` wide: 0 in full, 1 simpler leaves, 2 half of them and simpler still. All have the texture. `was` is the level until now, or anything else if there was none. */
export function plantLevel(pixels, was = -1) {
  if (pixels*(was===0 ? SLACK : 1)>=SHAPED) return 0;
  return pixels*(was===0 || was===1 ? SLACK : 1)>=DENSE ? 1 : 2;
}

// Grass gets sparser with the distance from the camera: all of it stands within `full` metres and none beyond `none` metres. It has to go
// quickly: at a flat angle tufts hide each other, so that half of them still look like a full meadow. Flowers and tall plants all stay.
export const SPARSE = {full:4, none:22};
const FADE = .15; // the last plants of those that are left are smaller, so that none appears all at once
// The place of a plant in the shuffled list of its chunk is packed into its colour, in this many steps. It is 0 for plants that stay.
const RANKS = 1024;
const sparse = {turfFull:{value:SPARSE.full}, turfNone:{value:SPARSE.none}, turfShare:{value:1}};
const rankOf = (i, total) => 1+Math.floor(i/total*RANKS);
/** The share of the grass that is left at a distance from the camera. */
export const turfDensity = (distance, {full, none} = SPARSE) => Math.min(1,Math.max(0,(none-distance)/(none-full)))**3;
/** How large plant `i` of the `total` in its chunk is drawn. `share` of them are there at all. */
export const turfGrown = (i, total, distance, law, share = 1) =>
  Math.min(1,Math.max(0,(1+FADE-rankOf(i,total)/RANKS/Math.max(1e-5,share*turfDensity(distance,law)))/FADE));
/** How many of `total` plants have to be drawn if none is nearer than `distance`: the first ones of the list. */
export const turfCount = (total, distance, law, share = 1) =>
  Math.min(Math.round(total*share),Math.ceil(total*(1+FADE)*share*turfDensity(distance,law)));
/** How far from its root a plant of this shape can reach, whatever wind bends it: that turns it about the root. */
export function swayOf({attributes:{position}}) {
  let far = 0;
  for (let i=0;i<position.count;i++) far = Math.max(far,Math.hypot(position.getX(i),position.getZ(i))+Math.abs(position.getY(i)));
  return far;
}
/** Whether a ball can be seen. `planes` are the six of a frustum, as 24 numbers. */
export function inSight(planes, x, y, z, radius) {
  for (let k=0;k<24;k+=4) if (planes[k]*x+planes[k+1]*y+planes[k+2]*z+planes[k+3]<-radius) return false;
  return true;
}
/**
 * Calls `each(i, away)` for those plants of a patch that can be seen from `eye`: not for those beside the picture, those under fire or ice, whose
 * matrix is empty, and with `thin` not for those that the distance has shrunk to nothing. `reach` says how far each goes from its root, and `ball` holds all.
 */
export function eachSeen({total, matrix, reach, ball, away:nearest}, {planes, eye, law, share, thin}, each) {
  const count = thin ? turfCount(total,nearest,law,share) : Math.round(total*share), {x:bx,y:by,z:bz} = ball.center, inside = inSight(planes,bx,by,bz,-ball.radius);
  for (let i=0;i<count;i++) {
    const at = i*16, x = matrix[at+12], y = matrix[at+13], z = matrix[at+14];
    if (!matrix[at+5] || !(inside || inSight(planes,x,y,z,reach[i]))) continue;
    const away = Math.sqrt((x-eye.x)**2+(y-eye.y)**2+(z-eye.z)**2);
    if (!thin || turfGrown(i,total,away-.01,law,share)) each(i,away); // the shader counts less exactly
  }
}

// Which catalog entry each instanced batch belongs to.
const BATCH_KEYS = {
  grass:'scenery:tufts', herb:'scenery:tufts', flower:'scenery:flowers', lupine:'scenery:flowers',
  pad:'scenery:lilypads', stone:'scenery:boulders', boulder:'scenery:boulders', crystal:'scenery:crystals', thorn:'scenery:thorns',
  spar:'scenery:spars', stalagmite:'scenery:stalagmites',
};
const ready = kind => isReady(BATCH_KEYS[kind] || `grass:${kind}`);
// How much of a tile grows something. A tile that is not listed stays bare.
const COVER = {[T.GRASS]:1, [T.FOREST]:.8, [T.DIRT]:.13, [T.ROCKY]:.13, [T.SAND]:.13, [T.ASH]:.13};
// Things lying flat on the ground that plants must not hide.
const FLATTENS = new Set([SURFACE.FIRE,SURFACE.OIL,SURFACE.POISON,SURFACE.ICE,SURFACE.CRUST]), FLATTENS_GROUND = new Set([GROUND_ID.SCORCH,GROUND_ID.CRATER]);
// Objects that stand among the plants. Anything else gets a small clearing.
const OVERGROWN = new Set([OBJECT.TREE,OBJECT.BURNING_TREE,OBJECT.BURNT_TREE,OBJECT.STUMP,OBJECT.BUSH,OBJECT.ROCK,OBJECT.ORE,OBJECT.SULFUR_ROCK]);
const TINTS = [0xb6b799,0xf2da9c,0x939e85,0xbec29b,0xdbc38a];
const STONES = [0x887262,0x9f8270,0xb69b77,0x67594c];

// How far apart the colonies of the biome's own grasses are, and how many of them there are. Bare land stays bare between them.
const WILDS = {void:{step:2,share:.9,gather:5}, barrow:{step:2,share:.9,gather:5}, ashlands:{step:2,share:.9,gather:5}, dunes:{step:2,share:.85,gather:7}, city:{step:1.8,share:.95}};
const between = ([a,b],t) => a+(b-a)*t;

/**
 * Dresses the terrain the renderer has built: painted ground, plants, stones and water. This is the one painter
 * of the campaign and of the playground. `stage` ({x, z, bank}) is the playground's clearing with its rocks.
 * `built(x,z)` marks ground under a building, where nothing grows.
 */
export function dressMeadow(r, {biome, seed = 718, road = null, stage = null, built = null, cave:plan = null}) {
  const map = r.view.map, {look} = biome, meadowy = !!look.ground.turf;
  const city = biome.id===BIOME.CITY, dry = biome.id===BIOME.DUNES || biome.id===BIOME.ASHLANDS;
  const controls = {seed, brush:{value:1}, grassStrength:{value:1}, variation:{value:0}, stoneVariation:{value:0}};
  const root = new THREE.Group(), pads = new THREE.Group(), outcrop = new THREE.Group();
  root.add(pads,outcrop);
  r.scene.add(root);
  r.terrain.material.dispose();
  const blight = look.ground.crust ? part.blight.corruption(r,seed,{stage,built}) : null;
  const cave = look.cave ? part.cave.cavern(r,biome,seed,{stage,plan,built,strokes:brushMap(seed)}) : null;
  if (cave) root.add(cave.root);
  // What is in the way stands on the walking grid.
  const used = new Set(), align = (type,o)=>{ alignToGrid([Object.assign(o,{type})],used); return o; };
  for (const g of [...blight?.growths || [],...cave?.growths || []]) {
    const {x,z,yaw} = align(g.kind,{x:g.x,z:g.z,w:g.size*FOOT[g.kind],yaw:g.yaw});
    Object.assign(g,{x,z,yaw});
  }
  r.terrain.material = cave ? cave.ground(controls) : blight ? part.blight.blightGround(r,biome,controls,brushMap(seed),blight) : dry ? part.dry.dryGround(r,biome,controls,brushMap(seed))
    : groundMaterial(r.lat,biome,controls,r.rig.sun,r.lowPower);
  const fall = r.lat.falls ? dressFalls(r,r.lat.falls,{look,water:waterLook(r,biome)}) : null;
  const crossings = dressCrossings(r,biome,seed);
  const taken = (x,z) => !!built?.(x,z) || !!fall?.covers(x,z) || !!cave?.solid(x,z);

  const sprouts = [];
  let foundation = null;
  if (city) {
    controls.road = road;
    controls.pavingMap = part.town.pavingMap(seed,r.lowPower,(...tuft)=>sprouts.push(tuft),road);
    controls.coverage = {value:1};
    controls.reliefScale = {value:1};
    part.town.overlayPaving(r.terrain.material,controls);
    if (road.shape===ROAD_SHAPE.CROSS) {
      foundation = part.town.cityFoundation(controls,brushMap(seed),sunlight);
      if (!isReady('scenery:foundation')) {
        foundation.material.dispose();
        foundation.material = missingMaterial();
      }
      root.add(foundation);
    }
  }

  // ---- where nothing may grow
  const cleared = new Set(crossings?.cells);
  const near = (x,y) => discTiles(x,y,1).filter(([i,j])=>map.inb(i,j));
  for (const e of Object.values(r.view.state.entities || {}))
    if (e.kind===KIND.OBJECT && !OVERGROWN.has(e.type)) for (const [i,j] of near(e.x,e.y)) cleared.add(map.idx(i,j));
  for (const b of r.view.state.levelInfo?.buildings || []) if (!b.house) // a house has `built`
    for (let j=0;j<map.H;j++) for (let i=0;i<map.W;i++) {
      const x = hx(i,j), z = hz(i,j);
      if (x>=b.ax-.2 && x<=b.bx+.2 && z>=b.az-.2 && z<=b.bz+.2) cleared.add(map.idx(i,j));
    }
  // Keep the middle of the playground's stage clear, tapering into short turf at its edges.
  const verge = (x,z) => stage ? THREE.MathUtils.smoothstep(Math.hypot(x-stage.x,z-stage.z),1.9,3.2) : 1;

  const chunks = new Map(), highest = r.lat.h.reduce((most,y)=>Math.max(most,y),0);
  function chunk(x,z) {
    const i = Math.floor(x/CHUNK), j = Math.floor(z/CHUNK), key = `${i},${j}`;
    let c = chunks.get(key);
    if (!c) chunks.set(key, c = {i, j, tiles:[], extra:[], patches:null, seen:0,
      box:new THREE.Box3(new THREE.Vector3(i*CHUNK-1,-1,j*CHUNK-1), new THREE.Vector3((i+1)*CHUNK+1,highest+2,(j+1)*CHUNK+1))});
    return c;
  }
  for (let j=0;j<map.H;j++) for (let i=0;i<map.W;i++) chunk(hx(i,j),hz(i,j)).tiles.push([i,j]);

  const instance = (kind,x,y,z,w,h,d,yaw,color,tile) => ({kind,x,y,z,w,h,d,yaw,color,tile});
  const uphill = new THREE.Vector2(), ledge = new THREE.Vector2();
  /** Where the ground is too steep to hold anything. `uphill` then points up the wall. */
  function onWall(x,z) {
    const d = r.lat.S*.75;
    uphill.set(r.gy(x+d,z)-r.gy(x-d,z),r.gy(x,z+d)-r.gy(x,z-d));
    return uphill.length()>2*d*.9;
  }
  /** What would stand on a wall gathers along its foot, close to the rock, or at the crest, whichever is nearer. Null if both are far. */
  function beside(x,z,share) {
    onWall(x,z);
    const dx = uphill.x/uphill.length(), dz = uphill.y/uphill.length();
    for (let far=.1;far<.8;far+=.1) for (const way of [-far,far]) {
      if (onWall(x+dx*way,z+dz*way)) continue;
      // The wall is carved up to .3 m deep, so there is room at the foot.
      ledge.set(x+dx*way,z+dz*way);
      const y = r.gy(ledge.x,ledge.y);
      if (way<0) ledge.addScaledVector(uphill.set(dx,dz),.26*share);
      return {x:ledge.x,y,z:ledge.y};
    }
    return null;
  }
  // The kinds of grass that only this biome has stand in colonies, where the turf makes room for them.
  const own = grassesOf(biome.id), kinds = new Map(own.map(kind=>[kind.id,kind])), wilds = {step:2.1, share:.8, ...WILDS[biome.id]};
  const inland = colonies(own.filter(kind=>!kind.bank),seed,wilds), ashore = colonies(own.filter(kind=>kind.bank || kind.wet),seed+31,{step:1.9,share:.9});
  function crowded(x,z,where = inland) {
    const stubborn = hash(Math.round(x*512),Math.round(z*512),seed);
    return stubborn<.7 && (where(x,z)?.strong || 0)*.7>stubborn;
  }
  // A plant or pebble standing on the ground.
  function place(list,random,kind,x,z,size,tint,tile) {
    if (city && part.town.onStreet(controls.pavingMap,x,z)) return;
    let y = r.gy(x,z);
    if (y < -.04) return;
    const pebble = kind===PLANT.STONE;
    const width = pebble ? size : size*(0.78+random()*0.48);
    const color = new THREE.Color(tint).multiplyScalar(.38+.65*sunlight(x,z,biome.look.patches));
    // Mix low, spreading tufts with upright ones without changing placement.
    const height = kind===PLANT.GRASS && meadowy ? 1.65-.82*width/size : pebble ? .41 : kinds.has(kind) ? .5*(1+width/size) : 1;
    const yaw = random()*6.28;
    // after the last draw, so the rest of the meadow stays as it was
    if (taken(x,z) || (kind===PLANT.GRASS && crowded(x,z))) return;
    if (onWall(x,z)) {
      const spot = beside(x,z,yaw*7%1);
      if (!spot) return;
      ({x,y,z} = spot);
    }
    list.push(instance(kind,x,y-0.007,z,width,size*height,width*(pebble?0.74:1),yaw,color,tile));
  }
  for (const [x,z,size] of sprouts)
    chunk(x,z).extra.push(instance(PLANT.GRASS,x,r.gy(x,z)-.006,z,size,size,size,(x*13+z*7)%6.28,
      new THREE.Color(TINTS[Math.abs(Math.floor(x*31+z*17))%TINTS.length]),-1));

  for (const {kind,x,z,size,yaw,tone} of blight?.growths || [])
    if (!cleared.has(map.idx(...worldToHex(x,z))) && !fall?.covers(x,z)) chunk(x,z).extra.push(instance(kind,x,r.gy(x,z)-.01,z,size,size*(.85+.3*(tone-.75)),size,yaw,new THREE.Color().setScalar(tone),-1));

  for (const {kind,x,z,size,tall,yaw,color} of cave?.growths || [])
    if (!cleared.has(map.idx(...worldToHex(x,z)))) chunk(x,z).extra.push(instance(kind,x,r.gy(x,z)-.02,z,size,size*tall,size,yaw,color,-1));

  // ---- banks: wet stones, reeds and lily pads wherever land meets water or lava
  const stones = [], rafts = [];
  if (!city) {
    const random = mulberry32(seed+5);
    const wet = (i,j) => map.inb(i,j) && [T.SHALLOW,T.DEEP,T.LAVA].includes(map.tile(i,j));
    const add = item => chunk(item.x,item.z).extra.push(item);
    const level = r.water.position.y;
    function rubble(x,z,w,tile,{tone = 0x89756a, dark = .48, sunk = .05} = {}) {
      const h = w*(.45+.32*random()), d = w*.82, at = align(PLANT.BOULDER,{x,z,w,yaw:random()*6.28});
      return instance(PLANT.BOULDER,at.x,r.gy(at.x,at.z)-sunk*w,at.z,w,h,d,at.yaw,new THREE.Color(tone).multiplyScalar(dark+.65*random()),tile);
    }
    function stone(...where) {
      const item = rubble(...where);
      stones.push(item);
      add(item);
    }
    /** Stones and reeds at a place on the bank. `nx`, `nz` point to the water, which stands at `high`. `most` is the size of the largest stone. */
    function shore(mx,mz,nx,nz,k,{high = level, most = stage ? .6 : .3, often = .45, steep = false, bare = false} = {}) {
      const colony = vnoise(mx*1.6,mz*1.6,91);
      const along = () => (random()-.5)*.3;
      if (random()<often && !steep) {
        // Kept small in the campaign, where a big rock reads as an obstacle.
        const w = .052+most*colony*random()**1.5, a = along();
        stone(mx-nz*a,mz+nx*a,w,k);
        for (let p=0;p<2;p++) stone(mx+random()*.32-.16,mz+random()*.32-.16,w*(.14+.4*random()),k);
        // The pool's sunlit outcrop belongs to the playground's own bank only.
      }
      if (bare || random()>biome.cover*.9) return;
      const back = .04+random()*.2, a = along(), px = mx-nx*back-nz*a, pz = mz-nz*back+nx*a, y = r.gy(px,pz);
      if (y < high-.025 || steep || (fall && onWall(px,pz))) return;
      const scale = (.48+colony**3*1.9+random()*.45)*(biome.id===BIOME.MARSH ? 1.35 : 1)*(stage ? 1 : .75);
      const reed = instance(random()<.3?PLANT.HERB:PLANT.GRASS,px,y-.01,pz,scale,scale*1.6,scale,random()*6.28,
        new THREE.Color(random()<.5?0x929251:0xceaf65),k);
      if (!crowded(px,pz,ashore)) add(reed);
    }
    for (let j=0;j<map.H;j++) for (let i=0;i<map.W;i++) {
      if (wet(i,j)) continue;
      const k = map.idx(i,j), x = hx(i,j), z = hz(i,j);
      for (const [u,v] of near(i,j)) {
        if (!wet(u,v) || cleared.has(k)) continue;
        const dx = hx(u,v)-x, dz = hz(u,v)-z, length = Math.hypot(dx,dz), mx = x+dx/2, mz = z+dz/2;
        if (verge(mx,mz)<.5) continue;
        // steep: where a pool lies at the foot of a cliff
        shore(mx,mz,dx/length,dz/length,k,{steep:fall && (map.el(i,j)>map.el(u,v) || onWall(mx,mz)), bare:map.tile(u,v)===T.LAVA});
      }
      // Small rafts in the lee of the bank.
      if (![BIOME.GREENWOOD,BIOME.MARSH].includes(biome.id) || random()>.05) continue;
      const open = near(i,j).find(([u,v])=>wet(u,v) && map.tile(u,v)!==T.LAVA);
      if (!open) continue;
      const ox = hx(open[0],open[1]), oz = hz(open[0],open[1]);
      for (let p=0;p<8;p++) {
        const a = p*2.4, radius = .148*Math.sqrt(p);
        const px = ox+radius*Math.cos(a), pz = oz+radius*Math.sin(a), w = .078+.064*random();
        if (r.gy(px,pz)>level-.084 || verge(px,pz)<.5 || fall?.covers(px,pz)) continue;
        const item = instance(PLANT.PAD,px,level+.005+p*.0006,pz,w,1,w*.86,random()*6.28,
          new THREE.Color(random()<.5?0xfff4cd:0xc9d5af),-1);
        rafts.push(item);
        add(item);
      }
    }
    for (const {x,z,nx,nz,y} of fall?.stream?.banks || []) shore(x,z,nx,nz,map.idx(...worldToHex(x,z)),{high:y, most:.48, often:.85, bare:biome.id===BIOME.ASHLANDS});
    // Cattails and their like, on both sides of the edge of the water.
    const wading = mulberry32(seed+23);
    if (own.some(kind=>kind.bank)) for (let j=0;j<map.H;j++) for (let i=0;i<map.W;i++) {
      const k = map.idx(i,j);
      if (wet(i,j) || cleared.has(k)) continue;
      for (const [u,v] of near(i,j)) {
        if (!wet(u,v) || map.tile(u,v)===T.LAVA) continue;
        const t = .25+.6*wading(), px = hx(i,j)+(hx(u,v)-hx(i,j))*t+(wading()-.5)*.4, pz = hz(i,j)+(hz(u,v)-hz(i,j))*t+(wading()-.5)*.4, here = ashore(px,pz), chance = wading();
        const y = r.gy(px,pz);
        if (!here || chance>here.strong*here.kind.dense*(r.lowPower ? .35 : .6) || y<level-.16 || verge(px,pz)<.5 || onWall(px,pz) || taken(px,pz)) continue;
        const size = between(here.kind.size,wading())*(stage ? 1 : .85);
        add(instance(here.kind.id,px,y-.01,pz,size,size*(.88+.24*wading()),size,wading()*6.28,
          new THREE.Color(TINTS[Math.floor(wading()*TINTS.length)]).multiplyScalar(.5+.5*sunlight(px,pz,biome.look.patches)),k));
      }
    }
    // Rubble along the foot of cliffs, small enough not to look like an obstacle.
    for (let j=0;j<map.H;j++) for (let i=0;i<map.W;i++) {
      const k = map.idx(i,j), x = hx(i,j), z = hz(i,j);
      const above = near(i,j).filter(([u,v])=>map.el(u,v)>map.el(i,j)+1);
      if (!above.length || cleared.has(k) || wet(i,j) || map.tile(i,j)===T.MOUNTAIN || random()>.22) continue;
      const [u,v] = above[Math.floor(random()*above.length)], mx = (x+hx(u,v))/2, mz = (z+hz(u,v))/2;
      const spot = onWall(mx,mz) && beside(mx,mz,random());
      if (!spot || spot.y>r.gy(mx,mz) || spot.y<level+.1) continue;
      const w = .07+.2*random()**2;
      for (const size of [w,w*(.25+.3*random()),w*(.2+.2*random())]) {
        const px = spot.x+(size<w ? random()*.5-.25 : 0), pz = spot.z+(size<w ? random()*.5-.25 : 0);
        if (onWall(px,pz) && size!==w) continue;
        const item = {...rubble(px,pz,size,k), y:Math.min(r.gy(px,pz),spot.y)-.05*size};
        if (!fall?.covers(px,pz)) add(item);
      }
    }
    for (const {x,z,w} of crossings?.rubble() || []) if (r.gy(x,z)>level) stone(x,z,w,map.idx(...worldToHex(x,z)),{sunk:.2});
    for (const {x,z,w,tone} of fall?.rocks || []) stone(x,z,w,map.idx(...worldToHex(x,z)),{tone,dark:.6,sunk:.22});
  }

  // ---- the growth of one chunk, the same every time it is grown
  function grow(c) {
    const random = mulberry32((seed ^ Math.imul(c.i+101,73856093) ^ Math.imul(c.j+57,19349663))>>>0);
    const list = [...c.extra];
    for (const [i,j] of c.tiles) {
      const tile = map.tile(i,j), k = map.idx(i,j);
      if (!(tile in COVER) || cleared.has(k)) continue;
      const x = hx(i,j), z = hz(i,j);
      const meadow = tile===T.GRASS || tile===T.FOREST;
      const density = vnoise(x*1.17,z*1.17,923), clear = verge(x,z);
      let cover = COVER[tile]*biome.cover;
      // Keep the high dunes bare and gather dry scrub on sheltered ground.
      if (biome.id===BIOME.DUNES) cover *= (1-THREE.MathUtils.smoothstep(r.gy(x,z)-(stage ? map.elev[k]*ELEV : 0),.08,.41))
        *THREE.MathUtils.smoothstep(density,.36,.78)*(tile===T.SAND ? 3 : 1);
      if (biome.id===BIOME.ASHLANDS) cover *= .26;
      const total = Math.floor(cover*(r.lowPower?5:9)*(.28+density)*clear+random());
      for (let n=0;n<total;n++) {
        const px = x+(random()-.5)*CELL, pz = z+(random()-.5)*CELL;
        const size = (.36+density*.47+random()*.29)*(meadow?1:.54);
        place(list,random,random()<.18 ? PLANT.HERB : PLANT.GRASS,px,pz,size,TINTS[Math.floor(random()*TINTS.length)],k);
      }
      // A few colonies, each with a dominant species and smaller satellite blooms.
      if (biome.id===BIOME.GREENWOOD && tile===T.GRASS && clear>.7 && random()<.068 && density>.32) {
        const purple = random()<.46;
        const petals = purple ? [0xfffaff,0xddd4ff,0xf2e5fc] :
          random()<.68 ? [0xfff0d8,0xffeee2,0xffdabd] : [0xffbc36,0xffdb59];
        const stems = (r.lowPower?5:9)+random()*8;
        for (let n=0;n<stems;n++) {
          const a = n*2.4, radius = .52*random();
          const px = x+radius*Math.cos(a), pz = z+radius*.68*Math.sin(a);
          place(list,random,PLANT.HERB,px,pz,.7+random()*.55,0xadb397,k);
          place(list,random,purple?PLANT.LUPINE:PLANT.FLOWER,px,pz,.82+random()*.58-radius*.56,petals[Math.floor(random()*petals.length)],k);
        }
      }
      if (random()<(meadow ? .045 : .2)) {
        const size = .024+random()**3*.068;
        for (let n=0;n<4;n++) place(list,random,PLANT.STONE,x+random()*.36-.18,z+random()*.36-.18,size/(1+n*.45),
          STONES[Math.floor(random()*STONES.length)],k);
      }
    }
    // Drawn from numbers of their own, so that the rest of the meadow stays where it is.
    const wild = mulberry32((seed+77 ^ Math.imul(c.i+211,83492791) ^ Math.imul(c.j+31,39916801))>>>0), tries = r.lowPower ? 2 : 4, densest = Math.max(...own.map(kind=>kind.dense));
    if (own.length) for (const [i,j] of c.tiles) {
      const tile = map.tile(i,j), k = map.idx(i,j);
      if (!(tile in COVER) || cleared.has(k)) continue;
      // Sand is at home in the dunes, and ash in the Ashlands. Elsewhere bare ground carries little.
      const home = (biome.id===BIOME.DUNES && tile===T.SAND) || (biome.id===BIOME.ASHLANDS && tile===T.ASH) ? 1 : COVER[tile];
      for (let n=0;n<tries;n++) {
        const px = hx(i,j)+(wild()-.5)*CELL, pz = hz(i,j)+(wild()-.5)*CELL, room = home*(r.lowPower ? .6 : 1)/tries, chance = wild();
        const here = chance<densest*room && inland(px,pz); // most places need no closer look
        if (!here || chance>here.strong*here.kind.dense*verge(px,pz)*room) continue;
        place(list,wild,here.kind.id,px,pz,between(here.kind.size,wild()),TINTS[Math.floor(wild()*TINTS.length)],k);
      }
    }
    // A shuffled prefix gives the density slider stable, even coverage.
    for (let i=list.length-1;i>0;i--) {
      const j = Math.floor(random()*(i+1));
      [list[i],list[j]] = [list[j],list[i]];
    }
    return list;
  }

  // ---- shared geometry and materials
  const leaves = new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
  // The two sides of a translucent blade share the same canopy lighting.
  leaves.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  const textured = (file,anisotropy) => {
    const material = leaves.clone();
    material.onBeforeCompile = leaves.onBeforeCompile;
    material.map = leafMap(file,anisotropy);
    return material;
  };
  const grass = textured('grass-blades.webp',8), petals = textured('petals-pads.webp',4);
  const stone = stoneMaterial(seed,controls.stoneVariation,biome.id===BIOME.ASHLANDS ? [.40,.075,.014] : blight ? [.13,.022,.2] : null);
  petals.color.set(look.petals);
  stone.color.set(look.rock);
  const pink = missingMaterial({side:THREE.DoubleSide});

  const plantTones = {};
  const pivots = {grass:0x938950,herb:0x8e904e,flower:0xe8caa2,lupine:0x974fa9,pad:0x637432};
  const materials = {};
  for (const kind of PLANTS) {
    const tone = {value:new THREE.Vector3(0,1,1)}, pivot = new THREE.Color(pivots[kind]);
    const green = kind===PLANT.GRASS || kind===PLANT.HERB;
    materials[kind] = plantMaterial(green ? grass : petals,tone,pivot,green && look.grass);
    // Only offer to tune what this biome grows.
    if ((kind===PLANT.FLOWER || kind===PLANT.LUPINE) && biome.id!==BIOME.GREENWOOD) continue;
    if (kind===PLANT.PAD && ![BIOME.GREENWOOD,BIOME.MARSH].includes(biome.id)) continue;
    plantTones[kind] = tone;
  }
  for (const {id} of own) {
    const {leaf,ear} = grassColours(look,id);
    materials[id] = plantMaterial(grass,plantTones.grass,new THREE.Color(pivots.grass),leaf,ear,look.shine && new THREE.Color(look.glow).multiplyScalar(look.shine));
  }
  if (blight) materials.crystal = materials.thorn = part.blight.growthMaterial(r,look.glow);
  if (cave) Object.assign(materials,cave.materials);
  const motes = blight ? part.blight.voidMotes(r,look.glow,isReady('scenery:motes')) : null;
  if (motes) root.add(motes.points);
  const geometries = new Map();
  function geometry(kind,variant) {
    const key = `${kind}/${variant}`;
    let geo = geometries.get(key);
    if (!geo) geometries.set(key, geo = kind===PLANT.PAD ? lilyPad(variant)
      : kind===PLANT.STONE ? stoneGeometry(seed,-variant,{open:true})
      : GROWTHS.includes(kind) ? part.blight.voidGrowth(kind,variant)
      : DRIPS[kind] ? DRIPS[kind](variant)
      : kinds.has(kind) ? growGrass(kinds.get(kind),variant)
      : plant(kind,meadowy,variant));
    return geo;
  }

  const obj = new THREE.Object3D();
  const law = {...SPARSE};
  let fraction = 1, covered = new Set(), coveredKey = '';
  function hide(patch) {
    const {matrix,full,tiles} = patch;
    matrix.set(full);
    for (let i=0;i<tiles.length;i++) if (covered.has(tiles[i]))
      for (const e of [0,1,2,4,5,6,8,9,10]) matrix[i*16+e] = 0;
  }
  // Everything there is of a patch, whatever the camera sees.
  const whole = ({kind,total}) => isPlant(kind) ? Math.round(total*fraction) : total;
  const packed = new THREE.Color();
  /** What grows of one kind in one chunk. All chunks share the meshes that draw it: one for each kind and level of detail. `reach` is how far each plant goes from its root. */
  function patchOf(kind,items,turf = false) {
    const total = items.length, matrix = new Float32Array(total*16), color = new Float32Array(total*3);
    items.forEach((it,i)=>{
      obj.position.set(it.x,it.y,it.z);
      obj.rotation.y = it.yaw;
      obj.scale.set(it.w,it.h,it.d);
      obj.updateMatrix();
      obj.matrix.toArray(matrix,i*16);
      packed.copy(it.color);
      if (turf) packed.r += 2*rankOf(i,total);
      packed.toArray(color,i*3);
    });
    const shape = geometry(kind,0), most = pick=>items.reduce((n,it)=>Math.max(n,pick(it)),0);
    if (!shape.boundingSphere) shape.computeBoundingSphere();
    const {center,radius} = shape.boundingSphere, reach = it=>(center.length()+radius)*Math.max(it.w,it.h,it.d), sway = 1.1*swayOf(shape); // simpler leaves are a little wider
    const box = new THREE.Box3().setFromPoints(items), ball = new THREE.Sphere();
    box.getCenter(ball.center);
    ball.radius = most(it=>ball.center.distanceTo(it)+reach(it));
    const patch = {kind,turf,total,matrix,color,full:matrix.slice(),tiles:items.map(it=>it.tile), missing:!ready(kind),
      box, ball, bounds:box.clone().expandByScalar(most(reach)),
      leaf:Float32Array.from(items,it=>(LEAF[kind] ?? (kinds.has(kind) ? GRASS_LEAF : 1))*it.w), reach:Float32Array.from(items,it=>sway*Math.max(it.w,it.h,it.d)), level:new Uint8Array(total).fill(9), sent:0, away:0};
    if (covered.size) hide(patch);
    return patch;
  }
  const meshes = new Map();
  function meshOf({kind,missing},level) {
    const key = `${kind}/${level}`;
    if (!meshes.has(key)) meshes.set(key,sharedMesh(kind===PLANT.PAD ? pads : root,geometry(kind,level),
      missing ? pink : materials[kind] || stone,{tinted:!missing,userData:{kind,level,missing},name:kind===PLANT.STONE ? 'Stones/Pebbles' : named(isPlant(kind) ? 'Plants' : 'Stones',kinds.get(kind)?.name || kind)}));
    return meshes.get(key);
  }
  const planes = new Float64Array(24);
  /** Gives the plants of a patch that can be seen to the meshes that draw them: each has its own level of detail, by its size on the screen. `scale` is how many pixels a metre has at a distance of one metre. */
  function send(patch,eye,scale) {
    const {kind,missing,leaf,level} = patch, levels = [];
    patch.sent = 0;
    eachSeen(patch,{planes,eye,law,share:isPlant(kind) ? fraction : 1,thin:patch.turf && !missing},(i,away)=>{
      const pixels = scale*leaf[i]/away, now = missing ? 0 : kind===PLANT.STONE ? +(pixels<(level[i]===1 ? 5.4 : 5)) : plantLevel(pixels,level[i]);
      level[i] = now;
      (levels[now] ||= meshOf(patch,now)).add(patch,i);
      patch.sent++;
    });
  }
  const bouldersMissing = !isReady('scenery:boulders'), field = stoneField(root,bouldersMissing ? pink : stone,!bouldersMissing);
  /** A stone for the field: one of the small shape 0, which has no chips, or of a large shape. */
  function rock({x,y,z,w,h,d,yaw,color,tile},shape) {
    obj.position.set(x,y,z);
    obj.rotation.y = yaw;
    obj.scale.set(w,h,d);
    obj.updateMatrix();
    return {x,y,z,w,tile,reach:REACH*Math.max(w,h,d),matrix:Float32Array.from(obj.matrix.elements),color:Float32Array.from(color.toArray()),shape:{seed:seed+shape,large:shape>0}};
  }
  const thins = it => it.tile>=0 && (kinds.has(it.kind) ? !kinds.get(it.kind).stays : it.w<TALL);
  function build(c) {
    const byKind = Object.fromEntries([...KINDS,...kinds.keys()].map(kind=>[kind,[]]));
    for (const item of grow(c)) byKind[item.kind].push(item);
    c.patches = [];
    c.rocks = [];
    for (const [kind,items] of Object.entries(byKind)) {
      if (!items.length) continue;
      if (kind===PLANT.BOULDER) { // only large ones need extra samples along the silhouette
        c.rocks = items.map((it,i)=>rock(it,it.w<.16 ? 0 : 1+i%2));
        continue;
      }
      // Grass gets sparser with distance. Tall plants also keep their detail longer.
      const turf = kind===PLANT.GRASS || kind===PLANT.HERB || kinds.has(kind) ? items.filter(thins) : [], rest = turf.length ? items.filter(it=>!thins(it)) : items;
      if (turf.length) c.patches.push(patchOf(kind,turf,true));
      if (rest.length) c.patches.push(patchOf(kind,rest));
    }
  }
  const drop = c => { c.patches = c.rocks = null; };

  // ---- the playground's sunlit outcrop beside its bank
  let outcropRocks = [];
  const boulders = [...stones];
  if (stage && !city) {
    const random = mulberry32(seed);
    const items = [], contact = [];
    for (const [dx,dz,w] of [[0,0,.94],[-.87,.23,.54],[.74,-.32,.62],
        [.32,.63,.36],[1.84,.62,.46],[-1.95,-1.3,.68],[-.84,1.54,.29]]) {
      for (let i=0;i<5;i++) {
        const angle = random()*6.28, offset = i ? w*(.76+random()*.63) : 0;
        const size = i ? w*(.09+.25*random()) : w;
        const {x,z,yaw} = align(PLANT.BOULDER,{x:stage.x-3.4+dx+offset*Math.cos(angle), z:stage.bank-1.45+dz+offset*Math.sin(angle), w:size, yaw:random()*6.28}), y = r.gy(x,z);
        const tint = new THREE.Color(0x958177).multiplyScalar(.69+.46*random());
        items.push({x,y:y-.08*size,z,w:size,h:size*(.58+.64*random()),d:size*(.6+.32*random()),yaw,color:tint});
        contact.push({x:x+.18*size,y:y+.006,z:z-.1*size,w:size*1.82,h:1,d:size*1.52,yaw});
      }
    }
    boulders.push(...items);
    outcropRocks = items.map((it,i)=>rock(it,it.w<.16 ? 0 : 1+i%2)); // the two large shapes of the land, to share its draw calls
    const shade = new THREE.ShaderMaterial({
      transparent:true, depthWrite:false,
      vertexShader:contactVertex,
      fragmentShader:contactFragment
    });
    const contacts = new THREE.InstancedMesh(new THREE.PlaneGeometry(2,2).rotateX(-Math.PI/2),shade,contact.length);
    contacts.name = 'Stones/Shade at their foot';
    contacts.renderOrder = -4; // under a waterfall
    contact.forEach(({x,y,z,w,h,d,yaw},i)=>{
      obj.position.set(x,y,z);
      obj.rotation.y = yaw;
      obj.scale.set(w,h,d);
      obj.updateMatrix();
      contacts.setMatrixAt(i,obj.matrix);
    });
    outcrop.add(contacts);
  }

  const solids = boulders.map(({x,z,w,d,yaw})=>({type:'boulder',x,z,w,d,yaw}));
  for (const {kind,x,z,size,yaw} of [...blight?.growths || [],...cave?.growths || []])
    if (!cleared.has(map.idx(...worldToHex(x,z))) && !fall?.covers(x,z)) solids.push({type:kind,x,z,w:size*FOOT[kind],d:size*FOOT[kind],yaw});
  // The walls of the cliffs, looked for when somebody asks. A steep bank or dune without a step that is too high beside it can be walked on.
  let walls = null;
  function cliffs() {
    const edge = new Uint8Array(map.W*map.H), cells = [], top = (x,z) => Math.max(r.gy(x,z),r.water.position.y);
    for (let j=0;j<map.H;j++) for (let i=0;i<map.W;i++) edge[map.idx(i,j)] = +neighbors(i,j).some(([a,b])=>map.inb(a,b) && Math.abs(map.el(a,b)-map.el(i,j))>CLIMB);
    for (let j=0;j<map.H;j++) for (let i=0;i<map.W;i++) if (near(i,j).some(([a,b])=>edge[map.idx(a,b)])) cells.push([i,j]);
    const points = cells.flatMap(([i,j])=>outline(i,j)), high = drawnHeights(r.terrain.geometry,points), before = high.map((_,n)=>top(...points[n]));
    high.forEach((h,n)=>{ high[n] = h===-Infinity ? before[n] : Math.max(h,r.water.position.y); });
    return cells.filter((_,n)=>tooSteep(high.subarray(n*7,n*7+7),before.subarray(n*7,n*7+7))).map(([i,j])=>({type:'cliff',x:hx(i,j),z:hz(i,j),w:.1,d:.1,yaw:0}));
  }

  // ---- water
  if (city) r.water.visible = false;
  const river = city ? {still:{value:false}, frozen:{value:false}, rippleStart:{value:-10}, focus:{value:new THREE.Vector2()}}
    : dressRiver(r,biome,seed,{stones,rafts,anchor:stage ? new THREE.Vector2(stage.x,stage.bank) : null, fall});

  const shadows = plantShadows(r,r.rig.sun,RANKS);
  // All plants are in the map, and the shadow of each goes when the plant does. On turf (`grass` of the painted ground) half of it stays, or
  // the meadow would get much lighter as the camera moves away. On sand and snow each spot without its tuft would be seen.
  const lush = !dry && biome.cover>=.3;
  shadows.shade(r.terrain.material,{uniforms:sparse, glsl:plantThinning(RANKS,FADE), strength:`(1.-cliff)*max(shadeLeft(place,length(vViewPosition)),${lush ? 'grass*mix(.5,1.,sqrt(densityAt(length(vViewPosition))))' : '0.'})`});
  // The shadows of large rocks fall on everything that belongs to the land. What moves in front of them is not shaded.
  // They are baked with those of the houses and trees, see sun-shade.js.
  const shades = r.sunShade;
  for (const material of new Set([r.terrain.material,r.water.material,...Object.values(materials)])) shades.shade(material);
  shades.shade(stone,SUN_WAY.STONE);
  const bridges = crossings?.build(root,r.terrain.material,(mat,layer)=>{ if (layer===LAYER.SOLID) shades.shade(mat); return mat; });
  if (fall) for (const material of [r.terrain.material,stone]) fall.shade(material);
  if (cave) { stone.color.multiplyScalar(1.7); cave.shade(stone); cave.shade(r.water.material,{mirror:true}); }

  if (r.skyShade && SkyShade.serves(biome)) {
    seesSky(r.terrain.material,r.skyShade,SKY_WAY.GROUND);
    seesSky(stone,r.skyShade);
    // Crystals and dripstone hide the sky from their own foot, so they look around them as stones do.
    for (const [material,kind] of new Map(Object.entries(materials).map(([kind,m])=>[m,kind]))) seesSky(material,r.skyShade,isPlant(kind) ? SKY_WAY.PLANT : SKY_WAY.SOLID);
    if (foundation && isReady('scenery:foundation')) seesSky(foundation.material,r.skyShade);
  }
  /** The stones that are large enough to shade what is beside them and not covered by fire or ice. */
  const largeStones = () => [...outcropRocks,...[...chunks.values()].flatMap(c=>c.extra.filter(it=>it.kind===PLANT.BOULDER && it.w>=.16)).map((it,i)=>rock(it,1+i%2))].filter(s=>s.shape.large && !covered.has(s.tile));
  let standing = -1; // how many of them there are
  /** Calls `draw` with a mesh of each kind of crystal, thorn and dripstone that is large enough. They are gone afterwards. */
  function castGrowths(draw) {
    for (const kind of Object.keys(FOOT)) {
      const items = ready(kind) ? [...chunks.values()].flatMap(c=>c.extra.filter(it=>it.kind===kind && it.w>=.4)) : [];
      if (!items.length) continue;
      const mesh = new THREE.InstancedMesh(geometry(kind,1),undefined,items.length);
      items.forEach(({x,y,z,w,h,d,yaw},i)=>{ obj.position.set(x,y,z); obj.rotation.y = yaw; obj.scale.set(w,h,d); obj.updateMatrix(); mesh.setMatrixAt(i,obj.matrix); });
      draw(mesh);
      mesh.dispose();
    }
  }

  const frustum = new THREE.Frustum(), projection = new THREE.Matrix4(), last = new THREE.Matrix4();
  const point = new THREE.Vector3();
  let rocks = new Set(), rocksKey = null, shown = [], frame = 0, pending = true, first = true, redraw = false, recast = true, height = 0;
  // Shadows stay when the camera comes closer, so they are always those of all plants in full, whatever
  // was left of a chunk when it was first seen.
  const bake = (patches,clear) => drawOnce(patches,p=>geometry(p.kind,0),whole,list=>shadows.draw(list,clear));
  const cast = (list,to) => { if (!bouldersMissing) field.cast(list.filter(s=>s.shape.large && !covered.has(s.tile)),meshes=>to.draw(meshes)); };
  const casters = c => c.patches.filter(p=>!p.missing && p.kind!==PLANT.PAD);

  return {
    ...controls, ...river, pads, outcrop,
    /** The stones, crystals and the like that stand on the land, and the cells on the walls of its cliffs, as { type, x, z, w, d, yaw } with half of their width and depth. Which are in the way says data/blocking.js. */
    solids:() => [...solids,...walls ||= cliffs()],
    /** Whether the stream of a fall runs on the hill at a point. It is no part of the map. */
    streamAt(x,z) { const at = fall?.stream?.at(x,z); return !!at && at.y>r.gy(x,z); },
    /** How high a bridge is at a point, or null where there is none, and whether one is close by. See crossings.js. */
    deckAt:crossings?.at, nearCrossing:crossings?.near,
    /** The mood of the light, see palettes.js. The renderer mixes it into the light of the day. */
    air:look.air,
    /** The colours of the finished picture, see palettes.js and ../paint-filter.js. */
    grade:look.grade,
    /** Under solid rock, where the floor is at a point: the camera does not climb over the rock. */
    footAt:cave?.footAt,
    /** And how high the rock is drawn there for a camera, which some of it is cut off for. */
    seenAt:cave?.seenAt,
    /** And whether a point lies in that rock. */
    inRock:cave?.solid,
    /** Whether all of it stands: the timber and stone of a mine and of bridges are painted first. */
    ready:cave?.ready || bridges?.ready,
    plantTones: city ? {grass:plantTones.grass} : plantTones,
    vegetation: {
      set value(next) {
        if (next===fraction) return;
        fraction = next;
        redraw = pending = true;
      }
    },
    /** How the grass gets sparser with distance. */
    thinning: {
      set(next) {
        if (next.full===law.full && next.none===law.none) return;
        Object.assign(law,next);
        pending = true;
      },
      /** What came of it in the last frame: how many tufts the graphics card gets of `all` in the chunks that are in view, and what is left at the lower edge, in the middle and at the upper edge of the screen. */
      report(camera) {
        const height = camera.position.y-r.camH, down = -Math.asin(camera.getWorldDirection(point).y), half = camera.fov*Math.PI/360;
        const turf = shown.filter(p=>p.turf), sum = pick=>turf.reduce((n,p)=>n+pick(p),0);
        return {drawn:sum(p=>p.sent), all:sum(whole), places:[down+half,down,down-half].map(angle=>{
          const away = angle>.01 ? height/Math.sin(Math.min(Math.PI/2,angle)) : Infinity;
          return {away,share:turfDensity(away,law)};
        })};
      },
    },
    /** Whether some of what is in view has not grown yet. */
    get growing() { return pending; },
    /** Grows what has come into view and picks the level of detail. Called by the renderer every frame. */
    update(camera) {
      river.focus.value.set(r.cam.x,r.cam.y);
      motes?.update(camera);
      cave?.update(camera);
      fall?.update({frozen:river.frozen.value, camera});
      projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      const moved = pending || !projection.equals(last) || height!==r.gl.domElement.height;
      const fresh = [], newRocks = [], now = [];
      if (moved) {
        last.copy(projection);
        height = r.gl.domElement.height;
        const scale = height/2*camera.projectionMatrix.elements[5]; // pixels per metre at a distance of one metre
        sparse.turfFull.value = law.full;
        sparse.turfNone.value = law.none;
        sparse.turfShare.value = fraction;
        frustum.setFromProjectionMatrix(projection);
        frame++;
        pending = false;
        const visible = [...chunks.values()].filter(c=>frustum.intersectsBox(c.box))
          .map(c=>[c,c.box.clampPoint(camera.position,point).distanceTo(camera.position)])
          .sort((a,b)=>a[1]-b[1]);
        // Everything in the first view at once, then a couple of chunks a frame. Behind a loading screen, as many as take a few ms,
        // the nearest first, so that the screen stays alive.
        let budget = first || r.loading ? Infinity : 2, grew = 0;
        const until = r.loading ? performance.now()+GROW_MS : Infinity;
        for (const [c] of visible) {
          if (!c.patches) {
            if (budget<=0 || grew && performance.now()>until) { pending = true; continue; }
            budget--; grew++;
            const from = frameCost.mark();
            build(c);
            frameCost.did('Land coming into view', from);
            fresh.push(...casters(c));
            newRocks.push(...c.rocks);
          }
          c.seen = frame;
          // By the plants themselves, not by the chunk: its box is far taller than they are.
          for (const patch of c.patches) {
            // Each lets something through at the corners of the picture that the other one finds.
            if (!frustum.intersectsBox(patch.bounds) || !frustum.intersectsSphere(patch.ball)) continue;
            patch.away = patch.box.distanceToPoint(camera.position);
            now.push(patch);
          }
        }
        shown = now.sort((a,b)=>a.away-b.away); // what is near hides what is behind it
        frustum.planes.forEach(({normal,constant},k)=>planes.set([normal.x,normal.y,normal.z,constant],k*4));
        for (const mesh of meshes.values()) mesh.clear();
        for (const patch of shown) send(patch,camera.position,scale);
        for (const mesh of meshes.values()) mesh.fill();
        first = false;
        const key = visible.map(([c])=>c.rocks?.length ? c.i+','+c.j : '').sort().join(' ')+coveredKey;
        if (key!==rocksKey) {
          rocksKey = key;
          rocks = new Set([...outcropRocks,...visible.flatMap(([c])=>c.rocks || [])].filter(s=>!covered.has(s.tile)));
        }
        field.show(rocks,camera,frustum,scale);
        const grown = [...chunks.values()].filter(c=>c.patches);
        if (grown.length>KEEP) for (const c of grown.sort((a,b)=>a.seen-b.seen).slice(0,grown.length-KEEP))
          if (c.seen!==frame) drop(c);
      }
      if (redraw) bake([...chunks.values()].flatMap(c=>c.patches ? casters(c) : []),true);
      else if (fresh.length) bake(fresh);
      redraw = false;
      if (recast) shades.touch();
      else if (newRocks.length) cast(newRocks,shades);
      recast = false;
    },
    /** Lays plants flat under fire, ice, oil and scorched ground. */
    cover(state) {
      const next = new Set();
      for (const [k,s] of Object.entries(state.surfaces || {})) if (FLATTENS.has(s.type)) next.add(+k);
      for (const [k,g] of Object.entries(state.ground || {})) if (FLATTENS_GROUND.has(g.type)) next.add(+k);
      const key = [...next].sort().join();
      if (key===coveredKey) return;
      coveredKey = key;
      covered = next;
      recast = pending = true;
      for (const c of chunks.values()) for (const patch of c.patches || []) hide(patch);
      if (standing>=0 && largeStones().length!==standing) r.skyShade?.touch();
    },
    updateShadows() {},
    /** Calls `draw` with meshes of all stones that are large enough for a baked shadow. */
    sunStones(draw) { cast([...outcropRocks,...[...chunks.values()].flatMap(c=>c.rocks || [])],{draw}); },
    /** What of the land keeps the sky from what is beside it, apart from the ground. See SkyShade. */
    blockers(to) {
      const stones = bouldersMissing ? [] : largeStones();
      standing = stones.length;
      field.cast(stones,meshes=>{ for (const m of meshes) to.solid(m); });
      castGrowths(mesh=>to.solid(mesh));
      bridges?.blockers(to);
      cave?.blockers(to);
      if (foundation) to.solid(foundation);
    },
    /** A spot near a place where a kind of plant stands close together, among all that has been seen so far, as {x, z}. Null if there is none. */
    thicket(kind,near) {
      let best = null, most = -Infinity;
      for (const c of chunks.values()) for (const p of c.patches || []) if (p.kind===kind) for (let i=0;i<p.total;i++) {
        const at = n => [p.full[n*16+12],p.full[n*16+14]], [x,z] = at(i);
        let count = -.6*Math.hypot(x-near.x,z-near.z);
        for (let n=0;n<p.total;n++) { const [u,v] = at(n); if (Math.hypot(u-x,v-z)<.6) count++; }
        if (count>most) { most = count; best = {x,z}; }
      }
      return best;
    },
    dispose() {
      shadows.dispose();
      field.dispose();
      motes?.dispose();
      cave?.dispose();
      fall?.dispose();
      bridges?.dispose();
      root.removeFromParent();
      const used = new Set([leaves,grass,petals,stone,pink,r.terrain.material,...Object.values(materials)]);
      root.traverse(mesh=>{
        if (!mesh.isMesh) return;
        if (mesh.isInstancedMesh) mesh.dispose();
        mesh.geometry.dispose();
        used.add(mesh.material);
      });
      for (const geo of geometries.values()) geo.dispose();
      for (const material of used) material.dispose();
    },
  };
}
