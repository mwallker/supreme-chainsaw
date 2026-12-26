import { dryGround } from './drylands.js';
import { cliffFaces } from './cliffs.js';
import { blightGround, corruption, growthMaterial, voidGrowth, voidMotes } from './void.js';
import { cityFoundation, onStreet, overlayPaving, pavingMap } from './city.js';
import { dressRiver } from './river.js';
import { plantShadows } from './plant-shadows.js';
import { rockShadows } from './rock-shadows.js';
import { REACH, stoneField, stoneGeometry } from './stones.js';
import { drawOnce, sharedMesh } from '../shared-mesh.js';
import { bending, breeze, gusts } from './wind.js';
import { GRASS_LEAF, colonies, grassesOf, growGrass } from './grasses.js';
import { grassColours } from './palettes.js';
import * as THREE from 'three';
import { hash, mulberry32, vnoise } from '../../rng.js';
import { T } from '../../data/tiles.js';
import { isReady } from '../status.js';
import { missingMaterial } from '../missing.js';
import { groundPaint } from '../ground.js';
import { CELL, hx, hz, worldToHex } from '../../sim/hex.js';
import { discTiles } from '../../util.js';
import { RAMP_GLSL, paintRamp } from './paint.js';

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

// Let the same swathes of light cross soil, grass and flower beds.
function sunlight(x,z) {
  return THREE.MathUtils.smoothstep(vnoise(x*.49,z*.49,123)*.69+vnoise(x*1.25,z*1.25,74)*.31,.24,.68);
}

function groundMaterial(lat, biome, controls, sun, coarse) {
  const {S,NX} = lat;
  const mat = new THREE.MeshLambertMaterial();
  const paint = groundPaint(mat,lat,lat.h.map((_,k)=>sunlight(k%NX*S,Math.floor(k/NX)*S)));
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
    shader.fragmentShader = `
      varying vec2 spot;
      uniform float brushStrength, grassStrength, colorRange;
      uniform vec3 soilTone[2], turfTone[2], bladeTone[2], landTone[2];
      uniform bool isTurf;
      uniform sampler2D strokes, grassDetail;
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 earth = groundTone.rgb;
      vec3 field = vec3(spot,groundCover.g);
      vec2 made = vec2(groundTone.a,groundCover.r);
      vec3 dab = texture2D(strokes,field.xy/4.7).rgb-.5;
      vec3 fleck = texture2D(strokes,field.yx/2.1).rgb-.5;
      dab *= brushStrength; fleck *= brushStrength;
      float paint = dot(dab,vec3(.62,.42,.18)) + dot(fleck,vec3(.26,.17,.1));
      float light = smoothstep(-.1,1.1,field.z+paint*.44);
      float grass = smoothstep(-.06,.105,earth.g-earth.r+paint*.17);
      float sand = smoothstep(.3,.58,earth.r);
      float shore = smoothstep(.03,.18,earth.b-earth.r);
      vec3 dirt = mix(soilTone[0],soilTone[1],light);
      vec3 turf = mix(turfTone[0],turfTone[1],light);
      turf += .25*turfTone[1]*dab.b;
      vec3 soil = mix(dirt,turf,grass)*(1.+paint*.52);
      soil += vec3(.076,.060,.038)*smoothstep(.38,.47,fleck.y)*smoothstep(.05,.4,dab.g);
      if (!isTurf) {
        float ridge = sin(field.y*7.+sin(field.x*1.7)+paint*.65);
        float relief = mix(.18,.82,light)+.09*ridge+.19*paint;
        soil = mix(landTone[0],landTone[1],clamp(relief,0.,1.))*(1.+paint*.39);
        soil *= mix(1.,.62,shore);
      } else {
        // Keep the original daubs visible and fade the blades along worn paths.
        float detail = (texture2D(grassDetail,field.xy/4.15).r*255.-128.)/127.;
        float coverage = grassStrength*brushStrength*smoothstep(.25,.88,grass);
        vec3 tips = mix(bladeTone[0],bladeTone[1],light);
        soil *= 1.+coverage*(tips*max(detail,0.)+vec3(.55,.36,.19)*min(detail,0.));
        soil = mix(mix(soil,earth,sand),vec3(.048,.038,.03)*(1.+paint),shore);
      }
      diffuseColor.rgb = soil*(1.+vec3(.55,.14,-.38)*colorRange*(dab.x+field.z-.5));
      // Rock, floor and wall keep their own colour under the same brush; a road stays readable on snow and marsh.
      diffuseColor.rgb = mix(diffuseColor.rgb,earth*(1.+paint*.9)*mix(.78,1.2,light),made.x);
      if (!isTurf) diffuseColor.rgb *= mix(vec3(1.),vec3(.68,.57,.46),made.y);
      // A tile that is not ready arrives pink: keep it pink.
      if (earth.r>.7 && earth.g<.02 && earth.b>.35) diffuseColor.rgb = earth;
    `);
    cliffs(shader);
  };
  return mat;
}

const strips = [0,2,1,0,2,0,3,2,0,2,1,0];
// The corners of a blade of grass, as rows of [how far up it, how wide]. Further away two triangles are left, which still bend, and at last a
// single one for a young blade, which stands upright anyway. Old ones keep the bend: without it a tuft would collapse. Wider corners make up
// for the area that is lost.
const bladeRows = (lod,age) => lod===0 ? [[0,.53],[.3,.96],[.58,1],[.81,.61],[1,0]] : lod===2 && age<.5 ? [[0,2.2],[1,0]] : [[0,0],[.5,lod===1 ? 1.6 : 2.2],[1,0]];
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
    const u = i>0 && kind==='lupine' ? .5 : 0;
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
    if (lod) {
      // Flat diamonds keep the petal tips and leaf spread without the fold.
      const bottom = strip!==null ? 0 : i===0 ? .015 : .515;
      const span = strip!==null ? 1 : .47;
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
  if (kind==='lupine') {
    leaf(0,0,.49,.014,.009,0xaaaaaa,0xffffff);
    const count = [17,13,7][lod];
    for (let i=0;i<count;i++) {
      const t = i/count;
      leaf(i*2.4,0,.045+.022*lod,.052-.035*t,(.026-.014*t)*(1+.2*lod),0xdddddd,t>.75?0xffffff:0xeeeaff,.19+t*.28);
    }
  } else if (kind==='flower') {
    leaf(0,0,.232,0,.009,0xaaaaaa,0xffffff);
    const count = lod===2 ? 5 : 7;
    for (let i=0;i<count;i++) leaf(i*2.4,0,.016+random()*.022,.06,lod===2 ? .03 : .02,0xffe6bd,0xffffff,.22);
  } else if (meadow && kind==='grass') {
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
      if ((lod===1 && i%4===3) || (lod===2 && i%2)) continue;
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
    // The first leaves point to all sides, however many of them are left.
    const wide = kind==='herb', count = (wide ? [7,5,4] : [9,6,5])[lod];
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
      '#include <begin_vertex>', `
      #include <begin_vertex>
      rockPos = position;
      rockNormal = normal;
      rockOrigin = instanceMatrix[3].xyz;
      rockOrigin.y += position.y*instanceMatrix[1].y;`);
    shader.fragmentShader = varyings+'uniform vec3 bounceLight; uniform float stoneVariation; uniform sampler2D strokes;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`
      #include <color_fragment>
      vec3 q = rockPos;
      // Project onto the dominant faces in local space so marks turn
      // around the shoulder without stretching into streaks on steep sides.
      vec3 w = rockNormal*rockNormal;
      w *= w;
      w /= max(.001,w.x+w.y+w.z);
      vec2 uv = rockOrigin.xz;
      vec3 a = w.x*texture2D(strokes,q.zy*vec2(.17,.37)+uv).rgb
             + w.y*texture2D(strokes,q.xz*vec2(.21,.245)+uv).rgb
             + w.z*texture2D(strokes,q.xy*vec2(.17,.37)+uv).rgb-.5;
      vec3 b = texture2D(strokes,q.xz+q.y*vec2(-.83,1.42)+uv).rgb-.5;
      float shoulder = rockNormal.y;
      // Let the plane carry the colour. Brush strokes vary mainly in value.
      float dab = a.r+.44*a.g+.24*b.r;
      float up = smoothstep(.3,.76,shoulder+mix(.24,.31,stoneVariation)*dab);
      float dry = smoothstep(-.095,.055,rockOrigin.y+.06*dab);
      vec3 stone = mix(vec3(.58,.64,.76),vec3(1.13,1.12,1.09),up);
      float shade = 1.-smoothstep(-.42,-.14,dab);
      stone *= 1.-.18*shade;
      // Both palettes share the same stroke field and fracture geometry.
      vec3 painted = mix(vec3(.54,.62,.92),vec3(1.33,1.08,.86),up);
      float clay = smoothstep(.08,.31,a.g+.24*b.r);
      painted *= mix(vec3(.94,.97,1.06),vec3(1.22,1.,.84),clay);
      painted = mix(painted,vec3(.39,.46,.69)*(1.+.46*up),shade*.71);
      float ochre = smoothstep(.16,.42,b.r+.48*a.b)*4.*shade*(1.-shade);
      painted = mix(painted,vec3(1.46,1.08,.56),ochre*up*.82);
      float moss = a.r+.48*b.r+.3*b.g;
      float slope = smoothstep(.0,.45,shoulder);
      stone = mix(stone,vec3(.62,.67,.39),smoothstep(.36,.53,moss)*slope*.62);
      painted = mix(painted,vec3(.58,.65,.19),smoothstep(.32,.49,moss)*slope*.87);
      // Shortened normals mark turns in the surface. Catch only worn edges.
      float edge = smoothstep(.035,.22,1.-dot(rockNormal,rockNormal));
      float fleck = smoothstep(.23,.44,a.b+.35*b.g+.28*a.g);
      float scuff = edge*smoothstep(-.18,.22,dab)+fleck*(.45+.55*edge);
      scuff *= smoothstep(.04,.64,shoulder);
      stone += vec3(.59,.56,.49)*scuff;
      painted += vec3(.87,.64,.34)*scuff;
      float foot = smoothstep(.0,.32,q.y+.045*dab);
      stone *= 1.+.35*dab+.14*b.b+.1*b.g;
      painted *= 1.+.46*dab+.16*b.b+.12*b.g;
      stone = mix(stone,painted,stoneVariation)*(.59+.41*foot);
      // Broken seam with a narrow light-facing lip. Fade below pixel scale.
      vec2 fault = texture2D(strokes,uv).rg;
      float kink = abs(q.z-fault.x+.5);
      float split = q.x+(fault.y-.5)*.54+.29*q.z-.24*q.y
                  + (.22+.38*fault.x)*kink-.31*abs(kink-.24)+.056*b.g+.029*a.g;
      float px = max(.004,fwidth(split));
      float taper = smoothstep(.0,.54,q.z+.72-fault.x+.29*a.g)*(1.-smoothstep(.018,.09,px));
      float seam = 1.-smoothstep(.0,.019+px,abs(split));
      float lip = 1.-smoothstep(.0,.017+px,abs(split-.024));
      stone *= 1.+taper*(.36*lip-.74*seam);
      totalEmissiveRadiance += bounceLight*(1.-smoothstep(-.1,.09,rockOrigin.y))*(1.-up*.78)*(.74+.45*dab);
      diffuseColor.rgb *= stone*mix(vec3(.28,.31,.4),vec3(1.),dry);
    `);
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
    shader.vertexShader = `varying vec4 plantTint;\n${ears ? 'attribute float ear; varying float onEar;\n' : ''}`+gusts+THINNING+shader.vertexShader.replace(
      '#include <color_vertex>', `
      float rank = floor(instanceColor.r*.5);
      vec3 tint = vec3(instanceColor.r-2.*rank,instanceColor.gb);
      ${THREE.ShaderChunk.color_vertex.replaceAll('instanceColor','tint')}
      float seed = fract(dot(instanceMatrix[3].xz,vec2(.754877,.56984)));
      plantTint = vec4(tint,seed*2.-1.);${ears ? 'onEar = ear;' : ''}`)
      .replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed *= grownAt(rank,distance(cameraPosition,instanceMatrix[3].xyz));\n'+bending());
    shader.fragmentShader = `varying vec4 plantTint; uniform vec3 plantTone, plantPivot;
      ${ramp ? RAMP_GLSL+dyeing(ears) : 'vec3 dyed(vec3 c) { return c; }'}
    `+shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 paint = mix(dyed(plantPivot*diffuse*plantTint.rgb),dyed(diffuseColor.rgb),plantTone.z);
      paint *= 1.+plantTone.x*plantTint.w*vec3(.44,.08,-.36);
      float grey = dot(paint,vec3(.2126,.7152,.0722));
      diffuseColor.rgb = mix(vec3(grey),paint,plantTone.y);${ears ? '\ntotalEmissiveRadiance += step(.5,onEar)*shine*(.3+paint);' : ''}`);
  };
  mat.customProgramCacheKey = ()=>ears ? 'plant-dyed-ears' : ramp ? 'plant-dyed' : 'plant';
  return mat;
}
// Some of the paint shows through, so that blades of one tuft still differ.
const dyeing = ears => `
  uniform vec3 dye[4];
  ${ears ? 'uniform vec3 earDye[4], shine; varying float onEar;' : ''}
  vec3 dyed(vec3 c) {
    float light = dot(c,vec3(.2126,.7152,.0722));
    float at = 1.3*sqrt(light)-.06;
    vec3 tone = pow(${ears ? 'onEar>.5 ? stop(earDye,at) : ' : ''}stop(dye,at),vec3(2.2));
    return mix(c*dot(tone,vec3(.2126,.7152,.0722))/max(light,.004),tone,.8);
  }
`;

// The shuffled source stays intact for density changes and baked shadows.
// The world is dressed in square chunks, grown as the camera reaches them and kept for a while.
const CHUNK = 8, KEEP = 40;
const KINDS = ['grass','herb','flower','lupine','pad','stone','boulder','crystal','thorn'];
const PLANTS = ['grass','herb','flower','lupine','pad'];
const GROWTHS = ['crystal','thorn'], SOLID = new Set(['stone','boulder',...GROWTHS]); // what the void grows is as hard as stone, see void.js
const isPlant = kind => !SOLID.has(kind); // the kinds of grass of the biome are plants too
// Width in metres of a leaf or petal of a plant of size 1. Of a lily pad, that of the marks on it.
const LEAF = {grass:.036, herb:.086, flower:.04, lupine:.05, pad:.5, crystal:.1, thorn:.08};
// Grass and herbs from this size on, such as reeds, choose their level apart from the turf around them.
const TALL = 1.2;
// How wide a leaf is on the screen, in pixels, down to where a plant keeps its shape and down to where it keeps most of its leaves.
const SHAPED = 8, DENSE = 3, SLACK = 1.06; // it loses detail only a little later, so that it does not flicker between two levels

/** The level of detail for leaves `pixels` wide: 0 in full, 1 simpler leaves, 2 half of them and simpler still. All have the texture. `was` is the level until now. */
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
/** Rounds a count up to steps, and keeps `was` while that is near enough: the shader hides the few that are too many, and buffers can stay as they are while the camera moves. */
export function turfStep(count, whole, was = -1) {
  if (!count) return 0;
  const step = Math.ceil(whole/16), next = Math.min(whole,Math.ceil(count/Math.max(1,step))*step);
  return was>=next && was<=Math.min(whole,next+step) ? was : next;
}
const THINNING = `
#define RANKS ${RANKS}.
uniform float turfFull, turfNone, turfShare;
float densityAt(float away) { float left = clamp((turfNone-away)/(turfNone-turfFull),0.,1.); return left*left*left; } // turfDensity()
float grownAt(float rank, float away) { return rank<.5 ? 1. : clamp((1.+${FADE}-rank/RANKS/max(1e-5,turfShare*densityAt(away)))/${FADE},0.,1.); } // turfGrown()
// What is left of the shadow of a plant with this place in the map of shadows.
float shadeLeft(float place, float away) { return place<.05 ? 1. : grownAt(max(1.,(place-.1)/.9*RANKS),away); }
`;

// Which catalog entry each instanced batch belongs to.
const BATCH_KEYS = {
  grass:'scenery:tufts', herb:'scenery:tufts', flower:'scenery:flowers', lupine:'scenery:flowers',
  pad:'scenery:lilypads', stone:'scenery:boulders', boulder:'scenery:boulders', crystal:'scenery:crystals', thorn:'scenery:thorns',
};
const ready = kind => isReady(BATCH_KEYS[kind] || `grass:${kind}`);
// How much of a tile grows something. A tile that is not listed stays bare.
const COVER = {[T.GRASS]:1, [T.FOREST]:.8, [T.DIRT]:.13, [T.ROCKY]:.13, [T.SAND]:.13, [T.ASH]:.13};
// Things lying flat on the ground that plants must not hide.
const FLATTENS = new Set(['fire','oil','poison','ice','crust']), FLATTENS_GROUND = new Set(['scorch','crater']);
// Objects that stand among the plants. Anything else gets a small clearing.
const OVERGROWN = new Set(['tree','burning_tree','burnt_tree','stump','bush','rock','ore','sulfur_rock']);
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
export function dressMeadow(r, {biome, seed = 718, road = null, stage = null, built = null}) {
  const map = r.view.map, {look} = biome, meadowy = !!look.ground.turf;
  const city = biome.id==='city', dry = biome.id==='dunes' || biome.id==='ashlands';
  const controls = {seed, brush:{value:1}, grassStrength:{value:1}, variation:{value:0}, stoneVariation:{value:0}};
  const root = new THREE.Group(), pads = new THREE.Group(), outcrop = new THREE.Group();
  root.add(pads,outcrop);
  r.scene.add(root);
  r.terrain.material.dispose();
  const blight = look.ground.crust ? corruption(r,seed,{stage,built}) : null;
  r.terrain.material = blight ? blightGround(r,biome,controls,brushMap(seed),blight) : dry ? dryGround(r,biome,controls,brushMap(seed))
    : groundMaterial(r.lat,biome,controls,r.rig.sun,r.lowPower);

  const sprouts = [];
  if (city) {
    controls.road = road;
    controls.pavingMap = pavingMap(seed,r.lowPower,(...tuft)=>sprouts.push(tuft),road);
    controls.coverage = {value:1};
    controls.reliefScale = {value:1};
    overlayPaving(r.terrain.material,controls);
    if (road.shape==='cross') {
      const foundation = cityFoundation(controls,brushMap(seed),sunlight);
      if (!isReady('scenery:foundation')) {
        foundation.material.dispose();
        foundation.material = missingMaterial();
      }
      root.add(foundation);
    }
  }

  // ---- where nothing may grow
  const cleared = new Set();
  const near = (x,y) => discTiles(x,y,1).filter(([i,j])=>map.inb(i,j));
  for (const e of Object.values(r.view.state.entities || {}))
    if (e.kind==='object' && !OVERGROWN.has(e.type)) for (const [i,j] of near(e.x,e.y)) cleared.add(map.idx(i,j));
  for (const b of r.view.state.levelInfo?.buildings || []) if (!b.house) // a house has `built`
    for (let j=0;j<map.H;j++) for (let i=0;i<map.W;i++) {
      const x = hx(i,j), z = hz(i,j);
      if (x>=b.ax-.2 && x<=b.bx+.2 && z>=b.az-.2 && z<=b.bz+.2) cleared.add(map.idx(i,j));
    }
  // Keep the middle of the playground's stage clear, tapering into short turf at its edges.
  const verge = (x,z) => stage ? THREE.MathUtils.smoothstep(Math.hypot(x-stage.x,z-stage.z),1.9,3.2) : 1;

  const chunks = new Map();
  function chunk(x,z) {
    const i = Math.floor(x/CHUNK), j = Math.floor(z/CHUNK), key = `${i},${j}`;
    let c = chunks.get(key);
    if (!c) chunks.set(key, c = {i, j, tiles:[], extra:[], patches:null, seen:0,
      box:new THREE.Box3(new THREE.Vector3(i*CHUNK-1,-1,j*CHUNK-1), new THREE.Vector3((i+1)*CHUNK+1,7,(j+1)*CHUNK+1))});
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
    if (city && onStreet(controls.pavingMap,x,z)) return;
    let y = r.gy(x,z);
    if (y < -.04) return;
    const pebble = kind==='stone';
    const width = pebble ? size : size*(0.78+random()*0.48);
    const color = new THREE.Color(tint).multiplyScalar(.38+.65*sunlight(x,z));
    // Mix low, spreading tufts with upright ones without changing placement.
    const height = kind==='grass' && meadowy ? 1.65-.82*width/size : pebble ? .41 : kinds.has(kind) ? .5*(1+width/size) : 1;
    const yaw = random()*6.28;
    // after the last draw, so the rest of the meadow stays as it was
    if (built?.(x,z) || (kind==='grass' && crowded(x,z))) return;
    if (onWall(x,z)) {
      const spot = beside(x,z,yaw*7%1);
      if (!spot) return;
      ({x,y,z} = spot);
    }
    list.push(instance(kind,x,y-0.007,z,width,size*height,width*(pebble?0.74:1),yaw,color,tile));
  }
  for (const [x,z,size] of sprouts)
    chunk(x,z).extra.push(instance('grass',x,r.gy(x,z)-.006,z,size,size,size,(x*13+z*7)%6.28,
      new THREE.Color(TINTS[Math.abs(Math.floor(x*31+z*17))%TINTS.length]),-1));

  for (const {kind,x,z,size,yaw,tone} of blight?.growths || [])
    if (!cleared.has(map.idx(...worldToHex(x,z)))) chunk(x,z).extra.push(instance(kind,x,r.gy(x,z)-.01,z,size,size*(.85+.3*(tone-.75)),size,yaw,new THREE.Color().setScalar(tone),-1));

  // ---- banks: wet stones, reeds and lily pads wherever land meets water or lava
  const stones = [], rafts = [];
  if (!city) {
    const random = mulberry32(seed+5);
    const wet = (i,j) => map.inb(i,j) && [T.SHALLOW,T.DEEP,T.LAVA].includes(map.tile(i,j));
    const add = item => chunk(item.x,item.z).extra.push(item);
    const level = r.water.position.y;
    function rubble(x,z,w,tile) {
      const y = r.gy(x,z)-.05*w, h = w*(.45+.32*random()), d = w*.82;
      return instance('boulder',x,y,z,w,h,d,random()*6.28,new THREE.Color(0x89756a).multiplyScalar(.48+.65*random()),tile);
    }
    function stone(...where) {
      const item = rubble(...where);
      stones.push(item);
      add(item);
    }
    for (let j=0;j<map.H;j++) for (let i=0;i<map.W;i++) {
      if (wet(i,j)) continue;
      const k = map.idx(i,j), x = hx(i,j), z = hz(i,j);
      for (const [u,v] of near(i,j)) {
        if (!wet(u,v) || cleared.has(k)) continue;
        const dx = hx(u,v)-x, dz = hz(u,v)-z, length = Math.hypot(dx,dz);
        const nx = dx/length, nz = dz/length, mx = x+dx/2, mz = z+dz/2;
        if (verge(mx,mz)<.5) continue;
        const colony = vnoise(mx*1.6,mz*1.6,91);
        const along = () => (random()-.5)*.3;
        if (random()<.45) {
          // Kept small in the campaign, where a big rock reads as an obstacle.
          const w = .052+(stage ? .6 : .3)*colony*random()**1.5, a = along();
          stone(mx-nz*a,mz+nx*a,w,k);
          for (let p=0;p<2;p++) stone(mx+random()*.32-.16,mz+random()*.32-.16,w*(.14+.4*random()),k);
          // The pool's sunlit outcrop belongs to the playground's own bank only.
        }
        if (map.tile(u,v)===T.LAVA || random()>biome.cover*.9) continue;
        const back = .04+random()*.2, a = along(), px = mx-nx*back-nz*a, pz = mz-nz*back+nx*a, y = r.gy(px,pz);
        if (y < level-.025) continue;
        const scale = (.48+colony**3*1.9+random()*.45)*(biome.id==='marsh' ? 1.35 : 1)*(stage ? 1 : .75);
        const reed = instance(random()<.3?'herb':'grass',px,y-.01,pz,scale,scale*1.6,scale,random()*6.28,
          new THREE.Color(random()<.5?0x929251:0xceaf65),k);
        if (!crowded(px,pz,ashore)) add(reed);
      }
      // Small rafts in the lee of the bank.
      if (!['greenwood','marsh'].includes(biome.id) || random()>.05) continue;
      const open = near(i,j).find(([u,v])=>wet(u,v) && map.tile(u,v)!==T.LAVA);
      if (!open) continue;
      const ox = hx(open[0],open[1]), oz = hz(open[0],open[1]);
      for (let p=0;p<8;p++) {
        const a = p*2.4, radius = .148*Math.sqrt(p);
        const px = ox+radius*Math.cos(a), pz = oz+radius*Math.sin(a), w = .078+.064*random();
        if (r.gy(px,pz)>level-.084 || verge(px,pz)<.5) continue;
        const item = instance('pad',px,level+.005+p*.0006,pz,w,1,w*.86,random()*6.28,
          new THREE.Color(random()<.5?0xfff4cd:0xc9d5af),-1);
        rafts.push(item);
        add(item);
      }
    }
    // Cattails and their like, on both sides of the edge of the water.
    const wading = mulberry32(seed+23);
    if (own.some(kind=>kind.bank)) for (let j=0;j<map.H;j++) for (let i=0;i<map.W;i++) {
      const k = map.idx(i,j);
      if (wet(i,j) || cleared.has(k)) continue;
      for (const [u,v] of near(i,j)) {
        if (!wet(u,v) || map.tile(u,v)===T.LAVA) continue;
        const t = .25+.6*wading(), px = hx(i,j)+(hx(u,v)-hx(i,j))*t+(wading()-.5)*.4, pz = hz(i,j)+(hz(u,v)-hz(i,j))*t+(wading()-.5)*.4, here = ashore(px,pz), chance = wading();
        const y = r.gy(px,pz);
        if (!here || chance>here.strong*here.kind.dense*(r.lowPower ? .35 : .6) || y<level-.16 || verge(px,pz)<.5 || onWall(px,pz) || built?.(px,pz)) continue;
        const size = between(here.kind.size,wading())*(stage ? 1 : .85);
        add(instance(here.kind.id,px,y-.01,pz,size,size*(.88+.24*wading()),size,wading()*6.28,
          new THREE.Color(TINTS[Math.floor(wading()*TINTS.length)]).multiplyScalar(.5+.5*sunlight(px,pz)),k));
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
        if (!onWall(px,pz) || size===w) add({...rubble(px,pz,size,k), y:Math.min(r.gy(px,pz),spot.y)-.05*size});
      }
    }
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
      if (biome.id==='dunes') cover *= (1-THREE.MathUtils.smoothstep(r.gy(x,z),.08,.41))
        *THREE.MathUtils.smoothstep(density,.36,.78)*(tile===T.SAND ? 3 : 1);
      if (biome.id==='ashlands') cover *= .26;
      const total = Math.floor(cover*(r.lowPower?5:9)*(.28+density)*clear+random());
      for (let n=0;n<total;n++) {
        const px = x+(random()-.5)*CELL, pz = z+(random()-.5)*CELL;
        const size = (.36+density*.47+random()*.29)*(meadow?1:.54);
        place(list,random,random()<.18 ? 'herb' : 'grass',px,pz,size,TINTS[Math.floor(random()*TINTS.length)],k);
      }
      // A few colonies, each with a dominant species and smaller satellite blooms.
      if (biome.id==='greenwood' && tile===T.GRASS && clear>.7 && random()<.068 && density>.32) {
        const purple = random()<.46;
        const petals = purple ? [0xfffaff,0xddd4ff,0xf2e5fc] :
          random()<.68 ? [0xfff0d8,0xffeee2,0xffdabd] : [0xffbc36,0xffdb59];
        const stems = (r.lowPower?5:9)+random()*8;
        for (let n=0;n<stems;n++) {
          const a = n*2.4, radius = .52*random();
          const px = x+radius*Math.cos(a), pz = z+radius*.68*Math.sin(a);
          place(list,random,'herb',px,pz,.7+random()*.55,0xadb397,k);
          place(list,random,purple?'lupine':'flower',px,pz,.82+random()*.58-radius*.56,petals[Math.floor(random()*petals.length)],k);
        }
      }
      if (random()<(meadow ? .045 : .2)) {
        const size = .024+random()**3*.068;
        for (let n=0;n<4;n++) place(list,random,'stone',x+random()*.36-.18,z+random()*.36-.18,size/(1+n*.45),
          STONES[Math.floor(random()*STONES.length)],k);
      }
    }
    // Drawn from numbers of their own, so that the rest of the meadow stays where it is.
    const wild = mulberry32((seed+77 ^ Math.imul(c.i+211,83492791) ^ Math.imul(c.j+31,39916801))>>>0), tries = r.lowPower ? 2 : 4, densest = Math.max(...own.map(kind=>kind.dense));
    if (own.length) for (const [i,j] of c.tiles) {
      const tile = map.tile(i,j), k = map.idx(i,j);
      if (!(tile in COVER) || cleared.has(k)) continue;
      // Sand is at home in the dunes, and ash in the Ashlands. Elsewhere bare ground carries little.
      const home = (biome.id==='dunes' && tile===T.SAND) || (biome.id==='ashlands' && tile===T.ASH) ? 1 : COVER[tile];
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
  const stone = stoneMaterial(seed,controls.stoneVariation,biome.id==='ashlands' ? [.46,.057,.006] : blight ? [.13,.022,.2] : null);
  petals.color.set(look.petals);
  stone.color.set(look.rock);
  const pink = missingMaterial({side:THREE.DoubleSide});

  const plantTones = {};
  const pivots = {grass:0x938950,herb:0x8e904e,flower:0xe8caa2,lupine:0x974fa9,pad:0x637432};
  const materials = {};
  for (const kind of PLANTS) {
    const tone = {value:new THREE.Vector3(0,1,1)}, pivot = new THREE.Color(pivots[kind]);
    const green = kind==='grass' || kind==='herb';
    materials[kind] = plantMaterial(green ? grass : petals,tone,pivot,green && look.grass);
    // Only offer to tune what this biome grows.
    if ((kind==='flower' || kind==='lupine') && biome.id!=='greenwood') continue;
    if (kind==='pad' && !['greenwood','marsh'].includes(biome.id)) continue;
    plantTones[kind] = tone;
  }
  for (const {id} of own) {
    const {leaf,ear} = grassColours(look,id);
    materials[id] = plantMaterial(grass,plantTones.grass,new THREE.Color(pivots.grass),leaf,ear,look.shine && new THREE.Color(look.glow).multiplyScalar(look.shine));
  }
  if (blight) materials.crystal = materials.thorn = growthMaterial(r,look.glow);
  const motes = blight ? voidMotes(r,look.glow,isReady('scenery:motes')) : null;
  if (motes) root.add(motes.points);
  const geometries = new Map();
  function geometry(kind,variant) {
    const key = `${kind}/${variant}`;
    let geo = geometries.get(key);
    if (!geo) geometries.set(key, geo = kind==='pad' ? lilyPad(variant)
      : kind==='stone' ? stoneGeometry(seed,-variant,{open:true})
      : GROWTHS.includes(kind) ? voidGrowth(kind,variant)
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
    patch.mesh?.touch();
  }
  // Everything there is of a patch, whatever the camera sees.
  const whole = ({kind,total}) => isPlant(kind) ? Math.round(total*fraction) : total;
  const packed = new THREE.Color();
  /** What grows of one kind in one chunk. All chunks share the meshes that draw it: one for each kind and level of detail. */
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
    const {center,radius} = shape.boundingSphere, reach = it=>(center.length()+radius)*Math.max(it.w,it.h,it.d);
    const box = new THREE.Box3().setFromPoints(items), ball = new THREE.Sphere();
    box.getCenter(ball.center);
    ball.radius = most(it=>ball.center.distanceTo(it)+reach(it));
    const patch = {kind,turf,total,matrix,color,full:matrix.slice(),tiles:items.map(it=>it.tile), missing:!ready(kind),
      box, ball, bounds:box.clone().expandByScalar(most(reach)),
      leaf:(LEAF[kind] ?? (kinds.has(kind) ? GRASS_LEAF : 1))*most(it=>it.w), level:-1, count:-1, away:0, seen:0, mesh:null};
    if (covered.size) hide(patch);
    return patch;
  }
  const meshes = new Map();
  function meshOf({kind,missing},level) {
    const key = `${kind}/${level}`;
    if (!meshes.has(key)) meshes.set(key,sharedMesh(kind==='pad' ? pads : root,geometry(kind,level),
      missing ? pink : materials[kind] || stone,{tinted:!missing,userData:{kind,level,missing}}));
    return meshes.get(key);
  }
  function show(patch,level,count) {
    const mesh = meshOf(patch,level);
    if (patch.mesh!==mesh) {
      patch.mesh?.leave(patch);
      mesh.join(patch);
    } else if (patch.count!==count) mesh.touch();
    Object.assign(patch,{mesh,level,count});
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
      if (kind==='boulder') { // only large ones need extra samples along the silhouette
        c.rocks = items.map((it,i)=>rock(it,it.w<.16 ? 0 : 1+i%2));
        continue;
      }
      // Grass gets sparser with distance. Tall plants also keep their detail longer.
      const turf = kind==='grass' || kind==='herb' || kinds.has(kind) ? items.filter(thins) : [], rest = turf.length ? items.filter(it=>!thins(it)) : items;
      if (turf.length) c.patches.push(patchOf(kind,turf,true));
      if (rest.length) c.patches.push(patchOf(kind,rest));
    }
  }
  const drop = c => { c.patches = c.rocks = null; };

  // ---- the playground's sunlit outcrop beside its bank
  let outcropRocks = [];
  if (stage && !city) {
    const random = mulberry32(seed);
    const items = [], contact = [];
    for (const [dx,dz,w] of [[0,0,.94],[-.87,.23,.54],[.74,-.32,.62],
        [.32,.63,.36],[1.84,.62,.46],[-1.95,-1.3,.68],[-.84,1.54,.29]]) {
      for (let i=0;i<5;i++) {
        const angle = random()*6.28, offset = i ? w*(.76+random()*.63) : 0;
        const x = stage.x-3.4+dx+offset*Math.cos(angle), z = stage.bank-1.45+dz+offset*Math.sin(angle);
        const size = i ? w*(.09+.25*random()) : w;
        const y = r.gy(x,z), yaw = random()*6.28;
        const tint = new THREE.Color(0x958177).multiplyScalar(.69+.46*random());
        items.push({x,y:y-.08*size,z,w:size,h:size*(.58+.64*random()),d:size*(.6+.32*random()),yaw,color:tint});
        contact.push({x:x+.18*size,y:y+.006,z:z-.1*size,w:size*1.82,h:1,d:size*1.52,yaw});
      }
    }
    outcropRocks = items.map((it,i)=>rock(it,it.w<.16 ? 0 : 1+i%6));
    const shade = new THREE.ShaderMaterial({
      transparent:true, depthWrite:false,
      vertexShader:`varying vec2 uv0;
        void main(){ uv0=uv*2.0-1.0; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0); }`,
      fragmentShader:`varying vec2 uv0;
        void main(){gl_FragColor=vec4(0.09,0.067,0.07,0.42*(1.0-smoothstep(0.0,1.0,length(uv0))));}`
    });
    const contacts = new THREE.InstancedMesh(new THREE.PlaneGeometry(2,2).rotateX(-Math.PI/2),shade,contact.length);
    contact.forEach(({x,y,z,w,h,d,yaw},i)=>{
      obj.position.set(x,y,z);
      obj.rotation.y = yaw;
      obj.scale.set(w,h,d);
      obj.updateMatrix();
      contacts.setMatrixAt(i,obj.matrix);
    });
    outcrop.add(contacts);
  }

  // ---- water
  if (city) r.water.visible = false;
  const river = city ? {still:{value:false}, frozen:{value:false}, rippleStart:{value:-10}, focus:{value:new THREE.Vector2()}}
    : dressRiver(r,biome,seed,{stones,rafts,anchor:stage ? new THREE.Vector2(stage.x,stage.bank) : null});

  const shadows = plantShadows(r,r.rig.sun,RANKS);
  // All plants are in the map, and the shadow of each goes when the plant does. On turf (`grass` of the painted ground) half of it stays, or
  // the meadow would get much lighter as the camera moves away. On sand and snow each spot without its tuft would be seen.
  const lush = !dry && biome.cover>=.3;
  shadows.shade(r.terrain.material,{uniforms:sparse, glsl:THINNING, strength:`(1.-cliff)*max(shadeLeft(place,length(vViewPosition)),${lush ? 'grass*mix(.5,1.,sqrt(densityAt(length(vViewPosition))))' : '0.'})`});
  // The shadows of large rocks fall on everything that belongs to the land. What moves in front of them is not shaded.
  const shades = rockShadows(r,r.rig.sun);
  for (const material of new Set([r.terrain.material,r.water.material,...Object.values(materials)])) shades.shade(material);
  shades.shade(stone,true);

  const frustum = new THREE.Frustum(), projection = new THREE.Matrix4(), last = new THREE.Matrix4();
  const point = new THREE.Vector3();
  let rocks = new Set(), rocksKey = null, shown = [], frame = 0, pending = true, first = true, redraw = false, recast = true, height = 0;
  // Shadows stay when the camera comes closer, so they are always those of all plants in full, whatever
  // was left of a chunk when it was first seen.
  const bake = (patches,clear) => drawOnce(patches,p=>geometry(p.kind,0),whole,list=>shadows.draw(list,clear));
  const cast = (list,clear) => { if (!bouldersMissing) field.cast(list.filter(s=>s.shape.large && !covered.has(s.tile)),meshes=>shades.draw(meshes,clear)); };
  const casters = c => c.patches.filter(p=>!p.missing && p.kind!=='pad');

  return {
    ...controls, ...river, pads, outcrop,
    /** The mood of the light, see palettes.js. The renderer mixes it into the light of the day. */
    air:look.air,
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
      /** What came of it in the last frame: how many tufts of those in view the graphics card gets (a few more than have a size there), and what is left at the lower edge, in the middle and at the upper edge of the screen. */
      report(camera) {
        const height = camera.position.y-r.camH, down = -Math.asin(camera.getWorldDirection(point).y), half = camera.fov*Math.PI/360;
        const turf = shown.filter(p=>p.turf), sum = pick=>turf.reduce((n,p)=>n+pick(p),0);
        return {drawn:sum(p=>p.count), all:sum(whole), places:[down+half,down,down-half].map(angle=>{
          const away = angle>.01 ? height/Math.sin(Math.min(Math.PI/2,angle)) : Infinity;
          return {away,share:turfDensity(away,law)};
        })};
      },
    },
    /** Grows what has come into view and picks the level of detail. Called by the renderer every frame. */
    update(camera) {
      river.focus.value.set(r.cam.x,r.cam.y);
      motes?.update(camera);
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
        // Everything in the first view at once, then a couple of chunks a frame.
        let budget = first ? Infinity : 2;
        for (const [c] of visible) {
          if (!c.patches) {
            if (budget<=0) { pending = true; continue; }
            budget--;
            build(c);
            fresh.push(...casters(c));
            newRocks.push(...c.rocks);
          }
          c.seen = frame;
          // By the plants themselves, not by the chunk: its box is far taller than they are.
          for (const patch of c.patches) {
            const {kind,box,level:was} = patch;
            // Each lets something through at the corners of the picture that the other one finds.
            if (!frustum.intersectsBox(patch.bounds) || !frustum.intersectsSphere(patch.ball)) continue;
            const pixels = scale*patch.leaf/(patch.away = box.distanceToPoint(camera.position));
            show(patch,patch.missing ? 0 : kind==='stone' ? +(pixels<(was===1 ? 5.4 : 5)) : plantLevel(pixels,was),
              patch.turf && !patch.missing ? turfStep(turfCount(patch.total,patch.away,law,fraction),whole(patch),patch.count) : whole(patch));
            patch.seen = frame;
            now.push(patch);
          }
        }
        for (const patch of shown) if (patch.seen!==frame) {
          patch.mesh.leave(patch);
          patch.mesh = null;
        }
        shown = now;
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
      if (recast) cast([...outcropRocks,...[...chunks.values()].flatMap(c=>c.rocks || [])],true);
      else if (newRocks.length) cast(newRocks);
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
    },
    updateShadows() {},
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
      shades.dispose();
      field.dispose();
      motes?.dispose();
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
