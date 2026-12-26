// The land that the void has corrupted: dead soil eaten by a dark crust with glowing veins, a rift in place of the river, crystals and
// thorns that grow where the corruption is strongest, and motes that rise from it. meadow.js and river.js call this for a biome whose
// ground has a `crust`, in the campaign and in the playground alike.
import * as THREE from 'three';
import { hash, mulberry32, vnoise } from '../../rng.js';
import { groundPaint } from '../ground.js';
import { PINK } from '../missing.js';
import { cliffFaces } from './cliffs.js';

const {smoothstep} = THREE.MathUtils;

/**
 * Where the corruption is and what grows out of it. `at` is its strength for each point of the lattice, from 0 to 1, and from about .5 on the
 * crust covers the soil. `growths` are {kind, x, z, size, yaw, tone}. On the playground's `stage` it is weaker, and nothing grows there.
 */
export function corruption(r, seed, {stage = null, built = null} = {}) {
  const {S,NX,NZ,h} = r.lat, level = r.water.position.y, wide = (NX-1)*S, deep = (NZ-1)*S;
  const away = (x,z) => stage ? Math.hypot(x-stage.x,z-stage.z) : Infinity;
  const spread = (x,z) => {
    const patches = .72*vnoise(x*.24,z*.24,seed+401)+.28*vnoise(x*.7,z*.7,seed+402);
    const rift = 1-smoothstep(r.gy(x,z),level,level+.12); // it comes from the rift
    return (patches-.5)*2.1+.44+.4*rift-.3*(1-smoothstep(away(x,z),1,4));
  };
  const flatAt = (x,z,d) => Math.max(Math.abs(r.gy(x+d,z)-r.gy(x-d,z)),Math.abs(r.gy(x,z+d)-r.gy(x,z-d)))<d*1.1;
  const growths = [], STEP = 2.3, random = mulberry32(seed+403);
  for (let j=0;j<deep/STEP;j++) for (let i=0;i<wide/STEP;i++) {
    const x = (i+.15+.7*hash(i,j,seed+404))*STEP, z = (j+.15+.7*hash(i,j,seed+405))*STEP, force = spread(x,z), size = random(), many = Math.floor(random()*4), kind = random()<.58 ? 'crystal' : 'thorn';
    for (let n=0;n<=many;n++) {
      const a = random()*6.28, far = n ? .35+.6*random() : 0, px = x+far*Math.cos(a), pz = z+far*Math.sin(a), yaw = random()*6.28, tone = .75+.5*random(), part = n ? .22+.3*random() : 1;
      // Smaller in the campaign, where a large one would read as an obstacle.
      const own = (stage ? .7+.95*size*size : .3+.25*size)*part;
      if (force<.62 || px<.5 || pz<.5 || px>wide-.5 || pz>deep-.5 || away(px,pz)<(stage?.radius ?? 4.3) || built?.(px,pz)) continue;
      if (r.gy(px,pz)<level+.05 || !flatAt(px,pz,.3)) continue;
      growths.push({kind,x:px,z:pz,size:own,yaw,tone});
    }
  }
  const at = new Float32Array(NX*NZ);
  for (let k=0;k<at.length;k++) at[k] = Math.min(.8,Math.max(0,spread(k%NX*S,Math.floor(k/NX)*S)));
  // The ground is darkest and its veins are brightest at the foot of what grows there.
  for (const g of growths) {
    const reach = .45+1.1*g.size, i0 = Math.round(g.x/S), j0 = Math.round(g.z/S), n = Math.ceil(reach/S);
    for (let j=Math.max(0,j0-n);j<=Math.min(NZ-1,j0+n);j++) for (let i=Math.max(0,i0-n);i<=Math.min(NX-1,i0+n);i++) {
      const near = 1-Math.hypot(i*S-g.x,j*S-g.z)/reach, k = j*NX+i;
      if (near>0) at[k] = Math.max(at[k],Math.min(1,.35+.85*near));
    }
  }
  return {at,growths};
}

// ---- two pictures that repeat, drawn once for every world
const pictures = new Map();
function keep(key, make) {
  if (!pictures.has(key)) pictures.set(key,make());
  return pictures.get(key);
}
const CELLS = 32, VEINS = 8; // how many waves of the noise there are until it repeats, and the side of the picture of veins in metres

/** Four soft noises from -1 to 1. One look at it costs far less than working them out for every pixel. */
const murkMap = () => keep('murk',()=>{
  const size = 512, data = new Uint16Array(size*size*4), step = CELLS/size, half = THREE.DataUtils.toHalfFloat;
  for (let c=0;c<4;c++) {
    const random = mulberry32(61+c), grid = Float32Array.from({length:CELLS*CELLS},()=>random()*2-1), at = (i,j) => grid[(j%CELLS)*CELLS+i%CELLS];
    for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
      const u = x*step, v = y*step, i = Math.floor(u), j = Math.floor(v), s = (u-i)**2*(3-2*(u-i)), t = (v-j)**2*(3-2*(v-j));
      data[(y*size+x)*4+c] = half((at(i,j)*(1-s)+at(i+1,j)*s)*(1-t)+(at(i,j+1)*(1-s)+at(i+1,j+1)*s)*t);
    }
  }
  const map = new THREE.DataTexture(data,size,size,THREE.RGBAFormat,THREE.HalfFloatType);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
});

/** Veins that branch like roots. Red is the vein, and green how far along it a spot lies, times the red. Coarse levels of it serve as the light around them. */
const veinMap = coarse => keep(`veins/${coarse}`,()=>{
  const size = coarse ? 512 : 1024, unit = size/VEINS, random = mulberry32(4021), canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d',{willReadFrequently:true});
  ctx.fillStyle = '#000';
  ctx.fillRect(0,0,size,size);
  ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'lighten';
  const strands = [];
  function strand(x,y,angle,long,wide,from,order) {
    const step = .07, bend = (random()-.5)*.25;
    for (let far=0;far<long;far+=step) {
      const t = far/long, w = wide*(1-.8*t);
      angle += bend*step*4+(random()-.5)*.62;
      const u = x+Math.cos(angle)*step, v = y+Math.sin(angle)*step;
      strands.push([x,y,u,v,w,from+far,order]);
      x = u; y = v;
      if (order<3 && random()<[.17,.19,.13][order]) strand(x,y,angle+(random()<.5 ? -1 : 1)*(.5+.6*random()),(long-far)*(.35+.4*random()),w*.62,from+far,order+1);
    }
  }
  for (let i=0;i<9;i++) strand((i%3+.2+.6*random())*VEINS/3,(Math.floor(i/3)+.2+.6*random())*VEINS/3,random()*6.28,2.4+1.8*random(),.05+.03*random(),0,0);
  for (const [x,y,u,v,w,far,order] of strands.sort((a,b)=>a[4]-b[4])) {
    const light = [1,.86,.66,.5][order]*Math.min(1,.45+w*18), wide = Math.max(1.3,w*unit);
    ctx.strokeStyle = `rgb(${Math.round(255*light)},${Math.round(255*light*Math.min(1,far/6))},0)`;
    ctx.lineWidth = wide;
    ctx.beginPath();
    for (const dx of [-size,0,size]) for (const dy of [-size,0,size]) {
      const px = x*unit+dx, py = y*unit+dy;
      if (px<-20 || py<-20 || px>size+20 || py>size+20) continue;
      ctx.moveTo(px,py); ctx.lineTo(u*unit+dx,v*unit+dy);
    }
    ctx.stroke();
  }
  const pixels = ctx.getImageData(0,0,size,size).data, data = new Uint8Array(size*size*2);
  for (let i=0;i<size*size;i++) { data[i*2] = pixels[i*4]; data[i*2+1] = pixels[i*4+1]; }
  const map = new THREE.DataTexture(data,size,size,THREE.RGFormat);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = coarse ? 2 : 8;
  map.needsUpdate = true;
  return map;
});

const murk = `
  uniform sampler2D murkMap;
  uniform float voidTime;
  uniform vec3 voidLight;
  // Dim violet turns blue on the screen, so what only smoulders is redder than what shines.
  #define voidGloom (voidLight*vec3(1.12,1.4,.6))
  vec4 murk(vec2 p) { return texture2D(murkMap,p/${CELLS.toFixed(1)}); }
  // The beat of all that is corrupted. It runs along the veins, away from their roots.
  float beatAt(float far) { float wave = .5+.5*sin(voidTime*1.3-far); return .3+.7*wave*wave; }
`;
const veins = coarse => `
  uniform sampler2D veinMap;
  /** Veins at a point: how much of one there is, the light around it, and how far along it is. */
  vec3 veinsAt(vec2 p) {
    vec2 uv = p/${VEINS.toFixed(1)};
    vec2 vein = texture2D(veinMap,uv).rg, wide = texture2D(veinMap,uv,${coarse ? '3.' : '4.'}).rg;
    float glow = wide.r+.8*texture2D(veinMap,uv,${coarse ? '4.6' : '5.6'}).r;
    return vec3(vein.r,glow,6.*wide.g/max(.02,wide.r));
  }
`;
const lit = (r,glow) => ({murkMap:{value:murkMap()}, voidTime:r.waterTime, voidLight:{value:new THREE.Color(glow)}});

// ---- the ground
/** `blight` is what corruption() found. */
export function blightGround(r, biome, controls, strokes, blight) {
  const {soil,crust} = biome.look.ground, pair = colors=>({value:colors.map(c=>new THREE.Color(c))}), map = veinMap(r.lowPower);
  const mat = new THREE.MeshLambertMaterial(), paint = groundPaint(mat,r.lat,blight.at), cliffs = cliffFaces(mat,r.lat,biome.look,strokes,r.rig.sun,r.lowPower);
  mat.customProgramCacheKey = ()=>'void-ground';
  mat.addEventListener('dispose',()=>{ strokes.dispose(); map.dispose(); murkMap().dispose(); }); // the pictures themselves are kept
  mat.onBeforeCompile = shader => {
    paint(shader);
    Object.assign(shader.uniforms,lit(r,biome.look.glow),{strokes:{value:strokes}, veinMap:{value:map}, soil:pair(soil), crust:pair(crust),
      strength:controls.brush, variation:controls.variation, level:{value:r.water.position.y}});
    shader.vertexShader = 'varying vec3 field;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfield = position;');
    shader.fragmentShader = `
      varying vec3 field;
      uniform sampler2D strokes;
      uniform float strength, variation, level;
      uniform vec3 soil[2], crust[2];
      ${murk}
      ${veins(r.lowPower)}
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      vec2 p = field.xz;
      vec3 brush = texture2D(strokes,p/2.7).rgb-.5, fleck = texture2D(strokes,p.yx/1.3).rgb-.5;
      vec4 broad = murk(p*.73), small = murk(p*2.6+7.), fine = murk(p*12.7);
      float grain = dot(brush,vec3(.58,.65,.41))+.3*fine.x;
      #include <color_fragment>
      vec3 earth = groundTone.rgb; // the tile's own colour
      vec2 made = vec2(groundTone.a,groundCover.r);

      // Dead soil: grey and dusty, with the last warmth going out of it.
      float dust = .62*broad.x+.4*small.x+.5*grain;
      vec3 dead = mix(soil[0],soil[1],smoothstep(-.7,.62,dust));
      dead *= 1.+strength*(.42*grain+.22*fleck.b);
      dead *= 1.+variation*vec3(.2,-.04,.16)*broad.w;

      // The crust eats into it with a ragged edge, in folds that shine like oil.
      float sick = groundCover.g+.12*small.y+.05*small.z+.10*strength*grain;
      float eaten = smoothstep(.47,.55,sick);
      vec4 folds = murk((p+.28*small.zw)*vec2(1.5,2.3)+19.);
      float fold = folds.x+.42*murk((p+.2*broad.yz)*4.7+.5*grain).y;
      vec3 skin = mix(crust[0],crust[1],smoothstep(-.8,.9,fold+.6*strength*grain));
      skin *= 1.+strength*(.5*grain+.34*fleck.g+.16*fine.y);
      // A sheen lies on the upper side of each fold.
      float sheen = smoothstep(.02,.34,fold-.42*folds.y)*smoothstep(1.1,.5,fold);
      skin += crust[1]*vec3(.75,.7,1.15)*sheen*(.35+.5*strength*grain);
      vec3 land = mix(dead*mix(1.,.5,smoothstep(.16,.5,sick)),skin,eaten);

      vec3 vein = veinsAt(p+.16*small.xy+.05*fine.zw), hair = veinsAt(p.yx*vec2(-1.9,1.9)+3.1+.2*small.zw);
      float force = smoothstep(.5,.9,sick), beat = beatAt(vein.z+3.*broad.z);
      // Veins reach a little way into the soil that is still free, but are dark there.
      float reach = smoothstep(.34,.47,sick), line = smoothstep(.16,.62,vein.x), thin = smoothstep(.25,.8,hair.x)*smoothstep(.45,.7,sick);
      land *= 1.-.7*max(line*reach,.6*thin);
      float light = eaten*line*(.35+.95*force)*beat+.3*thin*force*(.35+.65*beat);
      float dim = eaten*.25*vein.y*(.15+.85*force)*beat+.10*smoothstep(.36,.5,sick)*(1.-eaten)*smoothstep(-.2,.7,small.y+broad.x)*(.4+.6*beat);
      float bank = 1.-smoothstep(.01,.26,field.y-level);
      dim += .26*bank*bank;
      totalEmissiveRadiance += strength*(voidLight*light*1.1+voidGloom*dim+vec3(.5,.26,.62)*smoothstep(.55,.95,vein.x)*eaten*force*beat*.8);

      // Rock, floor and wall keep their own colour under the same grain, and roads stay readable.
      diffuseColor.rgb = mix(land,earth*(1.+.8*grain),made.x);
      diffuseColor.rgb *= mix(vec3(1.),vec3(.8,.74,.72),made.y*(1.-eaten));
      totalEmissiveRadiance *= 1.-made.x;
      // A tile that is not ready arrives pink: keep it pink.
      if (earth.r>.7 && earth.g<.02 && earth.b>.35) { diffuseColor.rgb = earth; totalEmissiveRadiance = vec3(0.); }
    `);
    cliffs(shader);
    // The veins climb the rock and get weaker on the way up.
    shader.fragmentShader = shader.fragmentShader.replace('#include <alphamap_fragment>',`
      if (cliff>0.) {
        vec3 side = abs(normalize(cliffWall));
        vec2 on = side.x>side.z ? cliffAt.zy : cliffAt.xy;
        vec3 seam = veinsAt(on.yx*1.15+.2*murk(on*1.7).xy+5.);
        float low = 1.-smoothstep(.3,3.1,cliffAt.y+.7*murk(on*.6).z), throb = beatAt(2.4*cliffAt.y+seam.z);
        float split = smoothstep(.2,.65,seam.x);
        diffuseColor.rgb *= 1.-.7*cliff*split;
        totalEmissiveRadiance += voidLight*cliff*(.12+.88*low)*throb*1.15*split;
        totalEmissiveRadiance += voidGloom*cliff*(.12+.88*low)*throb*.24*seam.y;
      }
      #include <alphamap_fragment>`);
  };
  return mat;
}

// ---- the rift
/** It lies in the bed of the river, but one looks down into it. `bed` and `region` are those of river.js. */
export function voidSurface(r, mat, bed, region, glow) {
  mat.customProgramCacheKey = ()=>'void-rift';
  mat.transparent = false;
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms,lit(r,glow),{bed:{value:bed}, region:{value:region}});
    shader.fragmentShader = `
      uniform sampler2D bed;
      uniform vec4 region;
      ${murk}
      float cellHash(vec2 cell) { vec3 n = fract(cell.xyx*vec3(.1031,.1030,.0973)); n += dot(n,n.yzx+33.33); return fract((n.x+n.y)*n.z); }
      /** Sparks in the dark, each in a cell of its own. */
      float sparks(vec2 p, float share) {
        vec2 cell = floor(p);
        float own = cellHash(cell+97.);
        if (own<1.-share) return 0.;
        vec2 h = vec2(cellHash(cell+3.),cellHash(cell+51.));
        float size = .03+.05*h.x*h.y;
        return (1.-smoothstep(size*.2,size,length(p-cell-.2-.6*h)))*(.5+.5*sin(voidTime*(1.+2.*h.x)+40.*h.y));
      }
      /** How many metres it is to a thread of light, about. The threads are where a noise is zero, and are equally wide wherever it is flat. */
      float threadAt(vec2 p, float n) {
        const float e = .12;
        vec2 slope = vec2(murk(p+vec2(e,0.)).x-n,murk(p+vec2(0.,e)).x-n)/e;
        return abs(n)/max(.55,length(slope));
      }
    `+shader.fragmentShader.replace('#include <normal_fragment_begin>',`
      #include <normal_fragment_begin>
      vec3 eye = normalize(vViewPosition)*mat3(viewMatrix);
      vec2 p = cameraPosition.xz-(vViewPosition*mat3(viewMatrix)).xz-region.xy;
      float depth = .5-texture2D(bed,p/region.zw).r;
      float inside = smoothstep(.02,.34,depth);
      vec2 sink = eye.xz/max(.25,eye.y); // how far a layer moves for each metre that it lies below
      vec2 drift = vec2(.07,.025)*voidTime;
      // Three layers of slow clouds, the lower ones larger.
      vec4 bend = murk(p*.6+drift*.6);
      vec2 top = p+.7*bend.xy+drift, middle = p-sink*.6+.9*bend.zw-drift*.7, low = p-sink*1.9+.4*bend.xy+drift*.3;
      vec4 a = murk(top*1.1), b = murk(middle*.8+13.), c = murk(low*.55+31.), grit = murk(top*5.3+.8*a.xy);
      float cloud = c.x+.45*b.y+.2*a.z, veil = b.x+.4*a.y+.12*grit.x;
      vec3 body = vec3(.004,.0016,.0085);
      // Fibres run along the clouds, as in smoke that is lit from below.
      float fibre = pow(1.-abs(murk(top*vec2(1.3,2.4)+.9*b.xy+.5*a.zw).w),5.)*smoothstep(-.35,.6,veil), deepFibre = pow(1.-abs(murk(low*vec2(1.7,.9)+1.1*c.zw).z),6.)*smoothstep(-.2,.7,cloud);
      body += voidGloom*inside*(.035*smoothstep(-.1,1.1,cloud)+.07*pow(smoothstep(-.1,1.1,veil),2.)+.13*fibre+.07*deepFibre);
      body *= 1.-.6*smoothstep(-.1,.7,c.y+.3*a.w);
      // Threads of light curl through the upper two layers.
      float run = smoothstep(-.1,.75,b.z+.3*a.x), beat = beatAt(2.5*b.w+p.x*.7);
      float deep = threadAt(middle*.9+.22*a.zw,murk(middle*.9+.22*a.zw).x), near = threadAt(top*1.5+.16*grit.xy,murk(top*1.5+.16*grit.xy).x);
      float px = max(fwidth(p.x),fwidth(p.y)), wide = .006+.013*run;
      float core = 1.-smoothstep(wide*.4,wide+px,deep), wisp = 1.-smoothstep(.004,.018+px,near);
      vec3 light = run*beat*(voidLight*.8*core+voidGloom*.2*exp(-deep*8.))+vec3(.5,.27,.62)*core*core*run*run*beat*.45;
      light += voidLight*.24*wisp*smoothstep(.1,.8,a.x+.3*b.x);
      light *= mix(.2,1.,inside);
      light += vec3(.72,.55,1.)*inside*(.75*sparks((p-sink*1.2)*1.9,.16)+.4*sparks((p-sink*2.6)*3.1+5.,.13));
      // The edge smoulders where it eats the land.
      float bite = depth+.035*grit.y+.03*a.x+.02*grit.z;
      float rim = 1.-smoothstep(.0,.045,abs(bite-.035)), halo = exp(-max(0.,bite-.03)*12.), stir = .35+.65*smoothstep(-.5,.6,a.y+.4*grit.w);
      light += (voidLight*.85*rim*(.4+.6*beat)+voidGloom*.26*halo)*stir+vec3(.42,.2,.52)*rim*rim*stir*stir*beat*.6;
      diffuseColor = vec4(body*2.5,1.);
      totalEmissiveRadiance += body+light;
    `);
  };
}

// ---- what grows out of it
/** How a crystal cluster or a clump of thorns looks from nearby (0) or further away (1, 2). About 1 m high, with its foot at the origin. */
export function voidGrowth(kind, lod = 0) {
  const pos = [], grow = [], normal = [], crystal = kind==='crystal', random = mulberry32(crystal ? 77 : 59);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  /** A triangle. `smooth` are normals for its corners; without them it is flat. */
  const face = (corners, tone, smooth) => {
    n.crossVectors(a.subVectors(corners[1].p,corners[0].p),b.subVectors(corners[2].p,corners[0].p)).normalize();
    corners.forEach(({p,t},i) => { pos.push(p.x,p.y,p.z); normal.push(...(smooth ? smooth[i] : n).toArray()); grow.push(t,tone,+crystal); });
  };
  const count = crystal ? [8,6,4][lod] : [6,5,3][lod], sides = crystal ? [6,4,3][lod] : [5,4,3][lod];
  for (let i=0;i<(crystal ? 8 : 6);i++) {
    const turn = i*2.4+random()*.8, big = i ? .3+.45*random() : 1, tone = random(), lean = crystal ? (i ? .3+.45*random() : .1) : 0, start = random()*6.28, skew = random()-.5, thick = random();
    if (i>=count) break;
    const out = new THREE.Vector3(Math.cos(turn),0,Math.sin(turn)), foot = out.clone().multiplyScalar(i ? .1+.1*thick : 0);
    if (crystal) {
      // A prism that is widest below its point, which is cut off to one side.
      const axis = out.clone().multiplyScalar(Math.sin(lean)).setY(Math.cos(lean)), u = new THREE.Vector3(-out.z,0,out.x), v = u.clone().cross(axis);
      const wide = (.075+.05*thick)*Math.sqrt(big), long = big*(i ? .95 : 1);
      const ring = (t,w) => Array.from({length:sides},(_,k)=>{ const s = start+k/sides*Math.PI*2; return {t, p:foot.clone().addScaledVector(axis,long*t).addScaledVector(u,Math.cos(s)*w).addScaledVector(v,Math.sin(s)*w)}; });
      const low = ring(-.06,wide*.72), high = ring(.74+.08*skew,wide), tip = {t:1, p:foot.clone().addScaledVector(axis,long).addScaledVector(u,skew*wide*.8)};
      for (let k=0;k<sides;k++) {
        const m = (k+1)%sides;
        face([low[k],high[k],high[m]],tone); face([low[k],high[m],low[m]],tone); face([high[k],tip,high[m]],tone);
      }
      continue;
    }
    // A thorn rises outwards and hooks back over the middle.
    const rows = [6,4,2][lod], wide = (.05+.03*thick)*Math.sqrt(big), long = big*(.8+.2*thick), hook = .55+.5*thick;
    const at = t => foot.clone().addScaledVector(out,long*(.42*Math.sin(t*Math.PI*.72)-.3*hook*t*t*t)).addScaledVector(new THREE.Vector3(-out.z,0,out.x),long*.22*skew*t*t).setY(long*(-.05+1.05*Math.sin(t*1.45)));
    let below = null;
    for (let j=0;j<=rows;j++) {
      const t = j/rows, mid = at(t), axis = at(Math.min(1,t+.02)).sub(at(Math.max(0,t-.02))).normalize(), u = new THREE.Vector3(-out.z,0,out.x), v = u.clone().cross(axis).normalize();
      const w = wide*(1-t)**.8*(j%2 && !lod ? 1.12 : 1); // faint knuckles
      const ring = Array.from({length:sides},(_,k)=>{ const s = start+k/sides*Math.PI*2, way = u.clone().multiplyScalar(Math.cos(s)).addScaledVector(v,Math.sin(s)); return {t, way, p:mid.clone().addScaledVector(way,w)}; });
      if (below) for (let k=0;k<sides;k++) {
        const m = (k+1)%sides, list = [below[k],ring[k],ring[m]], rest = [below[k],ring[m],below[m]];
        if (j<rows) face(list,tone,list.map(c=>c.way));
        face(rest,tone,rest.map(c=>c.way));
      }
      below = ring;
    }
  }
  const geo = new THREE.BufferGeometry();
  for (const [name,list] of [['position',pos],['normal',normal],['grow',grow]]) geo.setAttribute(name,new THREE.Float32BufferAttribute(list,3));
  return geo;
}

export function growthMaterial(r, glow) {
  const mat = new THREE.MeshLambertMaterial({side:THREE.DoubleSide});
  mat.customProgramCacheKey = ()=>'void-growth';
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms,lit(r,glow));
    shader.vertexShader = 'attribute vec3 grow; varying vec3 grown, stands, spot;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      grown = grow; stands = instanceMatrix[3].xyz; spot = position;`);
    shader.fragmentShader = `varying vec3 grown, stands, spot;
      ${murk}
    `+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      {
        float t = clamp(grown.x,0.,1.), tone = grown.y, own = vColor.r;
        float edge = pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);
        float beat = beatAt(stands.x*1.9+stands.z*1.3+tone*2.);
        vec2 along = vec2(spot.x*7.+spot.z*5.+tone*30.,spot.y*2.6);
        if (grown.z>.5) {
          // Dark glass, with light that gathers in the point and in flaws along the stem.
          float flaw = smoothstep(.12,.75,murk(along).x+.4*murk(along*3.1).y);
          diffuseColor.rgb = mix(vec3(.018,.008,.04),vec3(.17,.07,.33),t*t)*own*(.8+.5*flaw);
          totalEmissiveRadiance += (voidGloom*(.05+.34*flaw*t)+voidLight*(.36*t*t*t+.4*edge*(.3+.7*t)))*own*(.62+.38*beat);
          totalEmissiveRadiance += vec3(.42,.22,.6)*smoothstep(.72,1.,t)*(.12+.3*beat*tone);
        } else {
          // Horn: nearly black, and split near the foot, where it glows inside.
          float n = abs(murk(along*vec2(1.3,2.2)).z), split = 1.-smoothstep(.02,.07+fwidth(n),n);
          diffuseColor.rgb = mix(vec3(.13,.07,.13),vec3(.035,.018,.045),t)*own*(.75+.5*tone);
          totalEmissiveRadiance += voidLight*((1.-smoothstep(.1,.62,t))*(.95*split+.05)*(.4+.6*beat));
          totalEmissiveRadiance += voidGloom*edge*(.16+.3*t);
        }
      }`);
  };
  return mat;
}

/** Sparks that rise from the ground around the camera and fade. Drawn as flat pink dots while they are not `ready`. They repeat in a box that moves along with it, so there are always as many. */
export function voidMotes(r, glow, ready = true) {
  const count = r.lowPower ? 160 : 420, BOX = 17, random = mulberry32(911), place = new Float32Array(count*3), own = new Float32Array(count*3);
  for (let i=0;i<count*3;i++) { place[i] = random(); own[i] = random(); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.BufferAttribute(place,3));
  geo.setAttribute('own',new THREE.BufferAttribute(own,3));
  const focus = {value:new THREE.Vector3()}, pixels = {value:1};
  const mat = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, blending:ready ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms:{voidTime:r.waterTime, focus, pixels, voidLight:{value:new THREE.Color(ready ? glow : PINK)}},
    vertexShader:`
      attribute vec3 own;
      uniform vec3 focus;
      uniform float voidTime, pixels;
      varying float light;
      varying float white;
      void main() {
        float age = fract(position.y+voidTime*(.045+.05*own.x));
        vec2 at = position.xz*${BOX.toFixed(1)}+.35*vec2(sin(voidTime*.7+own.y*40.),cos(voidTime*.6+own.z*40.))*(.3+age);
        at = focus.xz+mod(at-focus.xz,${BOX.toFixed(1)})-${(BOX/2).toFixed(1)};
        vec4 seen = viewMatrix*vec4(at.x,focus.y+age*(1.2+2.6*own.z),at.y,1.);
        gl_Position = projectionMatrix*seen;
        gl_PointSize = clamp(pixels*(.06+.12*own.y*own.y)/-seen.z,3.,40.);
        white = own.x;
        light = smoothstep(0.,.12,age)*(1.-smoothstep(.45,1.,age))*(.55+.45*sin(voidTime*(1.5+3.*own.x)+own.y*60.));
      }`,
    fragmentShader:ready ? `
      uniform vec3 voidLight;
      varying float light, white;
      void main() {
        float d = length(gl_PointCoord-.5)*2.;
        float core = 1.-smoothstep(.1,.42,d), halo = pow(max(0.,1.-d),2.);
        gl_FragColor = vec4(pow(voidLight,vec3(.6))*(.55*halo+.8*core)+vec3(.6,.45,.6)*core*white,light);
      }` : `
      uniform vec3 voidLight;
      void main() {
        if (length(gl_PointCoord-.5)>.5) discard;
        gl_FragColor = vec4(voidLight,1.);
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geo,mat);
  points.frustumCulled = false;
  return {points,
    update(camera) {
      focus.value.set(r.cam.x,r.gy(r.cam.x,r.cam.y),r.cam.y);
      pixels.value = r.gl.domElement.height/2*camera.projectionMatrix.elements[5];
    },
    dispose() { points.removeFromParent(); geo.dispose(); mat.dispose(); },
  };
}
