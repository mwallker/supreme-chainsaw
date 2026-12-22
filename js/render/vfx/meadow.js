import { dryGround, shapeDunes } from './drylands.js';
import { cityFoundation, onStreet, overlayPaving, pavingMap } from './city.js';
import { dressRiver } from './river.js';
import { plantShadows } from './plant-shadows.js';
import * as THREE from 'three';
import { mulberry32, vnoise } from '../../rng.js';
import { T } from '../../data/tiles.js';
import { isReady } from '../status.js';
import { PINK, missingMaterial } from '../missing.js';
import { CELL, hx, hz } from '../../sim/hex.js';

// Wrap overlapping, chisel-ended strokes. The channels store independent
// values for broad daubs, small facets and tufts, with mipmaps for distant turf.
function brushMap(seed = 804) {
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
function grassMap(seed) {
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

function groundMaterial(geometry, biome, controls) {
  const pos = geometry.attributes.position;
  const light = new Float32Array(pos.count);
  for (let i=0;i<pos.count;i++) light[i] = sunlight(pos.getX(i),pos.getZ(i));
  geometry.setAttribute('sunlight',new THREE.BufferAttribute(light,1));
  const mat = new THREE.MeshLambertMaterial({vertexColors:true});
  const seed = biome ? controls.seed : 804;
  const strokes = brushMap(seed);
  const blades = biome?.light ? null : grassMap(seed);
  mat.addEventListener('dispose',()=>{
    strokes.dispose();
    blades?.dispose();
  });
  mat.onBeforeCompile = shader => {
    shader.uniforms.strokes = {value:strokes};
    shader.uniforms.grassDetail = {value:blades};
    shader.uniforms.grassStrength = controls.grassStrength;
    shader.uniforms.brushStrength = controls.brush;
    shader.uniforms.colorRange = controls.variation;
    shader.uniforms.landDark = {value:new THREE.Color(biome?.dark ?? 0)};
    shader.uniforms.landLight = {value:new THREE.Color(biome?.light ?? 0)};
    shader.vertexShader = 'attribute float sunlight; varying vec3 field;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nfield = vec3(position.xz,sunlight);');
    shader.fragmentShader = `
      uniform float brushStrength, grassStrength, colorRange;
      uniform vec3 landDark, landLight;
      varying vec3 field;
      uniform sampler2D strokes, grassDetail;
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 earth = diffuseColor.rgb;
      vec3 dab = texture2D(strokes,field.xy/4.7).rgb-.5;
      vec3 fleck = texture2D(strokes,field.yx/2.1).rgb-.5;
      dab *= brushStrength; fleck *= brushStrength;
      float paint = dot(dab,vec3(.62,.42,.18)) + dot(fleck,vec3(.26,.17,.1));
      float light = smoothstep(-.1,1.1,field.z+paint*.44);
      float grass = smoothstep(-.06,.105,earth.g-earth.r+paint*.17);
      float sand = smoothstep(.3,.58,earth.r);
      float shore = smoothstep(.03,.18,earth.b-earth.r);
      vec3 dirt = mix(vec3(.15,.095,.064),vec3(.319,.196,.12),light);
      vec3 turf = mix(vec3(.066,.066,.037),vec3(.184,.155,.05),light);
      turf += vec3(.046,.036,.014)*dab.b;
      vec3 soil = mix(dirt,turf,grass)*(1.+paint*.52);
      soil += vec3(.076,.060,.038)*smoothstep(.38,.47,fleck.y)*smoothstep(.05,.4,dab.g);
      if (landLight.r>0.) {
        float ridge = sin(field.y*7.+sin(field.x*1.7)+paint*.65);
        float relief = mix(.18,.82,light)+.09*ridge+.19*paint;
        soil = mix(landDark,landLight,clamp(relief,0.,1.))*(1.+paint*.39);
        soil *= mix(1.,.62,shore);
      } else {
        // Keep the original daubs visible and fade the blades along worn paths.
        float detail = (texture2D(grassDetail,field.xy/4.15).r*255.-128.)/127.;
        float coverage = grassStrength*brushStrength*smoothstep(.25,.88,grass);
        vec3 tips = mix(vec3(.43,.64,.36),vec3(.94,.78,.28),light);
        soil *= 1.+coverage*(tips*max(detail,0.)+vec3(.55,.36,.19)*min(detail,0.));
        soil = mix(mix(soil,earth,sand),vec3(.048,.038,.03)*(1.+paint),shore);
      }
      diffuseColor.rgb = soil*(1.+vec3(.55,.14,-.38)*colorRange*(dab.x+field.z-.5));
      // A tile that is not ready arrives pink: keep it pink.
      if (earth.r>.7 && earth.g<.02 && earth.b>.35) diffuseColor.rgb = earth;
    `);
  };
  return mat;
}

// Mean root, middle and tip colours sampled across each painted strip.
const bladeTones = [
  [0x544016,0x94915c,0xc3b98a], [0x6a4415,0xc9a64f,0xebce8d],
  [0x543f14,0x918b3f,0xc8bc7a], [0x59390f,0xa78933,0xd0b060],
];
const strips = [0,2,1,0,2,0,3,2,0,2,1,0];
const bladeRows = [
  [[0,.53],[.3,.96],[.58,1],[.81,.61],[1,0]],
  [[0,.58],[.54,1.05],[1,0]],
  [[0,.65],[.51,1.1],[1,0]],
];
function plant(kind, meadow, lod=0) {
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
    if (lod) {
      // Flat diamonds keep the petal tips and leaf spread without the fold.
      const tones = strip!==null ? bladeTones[strip] : i===0 ? [0x495426,0x899043,0xa8ad56]
        : kind==='lupine' ? [0x57205d,0x983dac,0xc799e1] : [0xe49536,0xf5d6b3,0xffeee0];
      const [foot,body,crown] = lod===2 ? tones : [base,mid,tip];
      if (lod===1) {
        const bottom = strip!==null ? 0 : i===0 ? .015 : .515;
        const span = strip!==null ? 1 : .47;
        bladeCoords.push(center,bottom,left,bottom+.64*span,right,bottom+.64*span,center,bottom+span);
      }
      point(x*offset,y,z*offset,foot);
      for (const w of [-width,width])
        point(x*(offset+reach*.32)-z*w,y+height*.64,z*(offset+reach*.32)+x*w,body);
      point(x*(offset+reach),y+height,z*(offset+reach),crown);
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
      const start = pos.length/3;
      for (const [row,[t,span]] of bladeRows[lod].entries()) {
        const d = .047*age+reach*t*(.24+.76*t);
        const y = height*t*(1+1.55*age*(1-t)-.42*age*t*t);
        const turn = angle+twist*t;
        const j = pos.length/3;
        for (const side of span ? [-1,1] : [0]) {
          const w = width*span*side;
          const color = lod===2 ? bladeTones[strip][row] : 0xffffff;
          point(x*d+.036*t-Math.sin(turn)*w,y,z*d+Math.cos(turn)*w,color);
          // Inset the strip edges and mirror alternate blades.
          if (lod!==2) bladeCoords.push((strip+.5+side*(i%2 ? -.43 : .43))/4,t);
        }
        if (j>start) {
          indices.push(j-2,j-1,j);
          if (span) indices.push(j-1,j+1,j);
        }
      }
    }
  } else {
    const wide = kind==='herb';
    for (let i=0;i<(wide?7:9);i++) {
      const h = random();
      const offset = random()*.056, reach = .06+(1-h)*.11+random()*.04;
      const width = wide ? .043 : .013+random()*.012;
      if ((lod===1 && i%3===2) || (lod===2 && i%2)) continue;
      leaf(i*2.4,offset,.044+h*(wide ? .131:.124),reach,width*(lod===2 ? 1.15 : 1),
        0xffffff,0xffffff,0,wide ? i%2*2 : strips[i]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  if (bladeCoords.length) geo.setAttribute('uv',new THREE.Float32BufferAttribute(bladeCoords,2));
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
    if (lod===2) colors.push(light*.12,green*.18,light*.029);
    else colors.push(light,green,light*.83);
  }
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  return geo;
}

// Intersect tilted fracture planes along each radial sample. Blend their
// normals only across the worn margins, independent of the triangulation.
function stoneGeometry(seed, detail) {
  const rand = mulberry32(seed);
  const large = detail >= 3;
  const round = large ? .79 : .92;
  const planes = [];
  function cut(x,y,z,d) {
    planes.push(new THREE.Vector3(x,y,z).normalize().divideScalar(d));
  }
  cut(rand()*.44-.22,1,rand()*.36-.18,.68+.23*rand());
  const sides = 5+Math.floor(rand()*3);
  for (let i=0;i<sides;i++) {
    const a = (i+rand()*.52)*Math.PI*2/sides;
    cut(Math.cos(a),rand()*.45-.15,Math.sin(a),.73+.25*rand());
    const pitch = .45+rand(), depth = .76+.32*rand();
    cut(Math.cos(a+.28),pitch,Math.sin(a+.28),large ? depth+.095 : depth);
  }
  // A chip is the intersection of three cuts. Only the innermost
  // limiting face of each wedge can bite into the exposed crest.
  const chips = [];
  if (large) for (let i=0;i<5;i++) {
    const a = (i+rand()*.72)*Math.PI*2/5;
    const axis = new THREE.Vector3(Math.cos(a),.58+.52*rand(),Math.sin(a)).normalize();
    const side = new THREE.Vector3(-Math.sin(a),0,Math.cos(a));
    const slope = new THREE.Vector3().crossVectors(axis,side);
    const reach = .75+.19*rand();
    chips.push([0,2.1,4.2].map(angle=>{
      const width = .45+.58*rand();
      return axis.clone().addScaledVector(side,width*Math.cos(angle))
        .addScaledVector(slope,.64*width*Math.sin(angle)).divideScalar(reach);
    }));
  }
  const geo = new THREE.IcosahedronGeometry(1,detail);
  const {position,normal} = geo.attributes;
  const dir = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i=0;i<position.count;i++) {
    dir.fromBufferAttribute(position,i);
    let limit = round;
    for (const plane of planes) limit = Math.max(limit,dir.dot(plane));
    const hull = limit;
    let fracture = null;
    for (const wedge of chips) {
      let face = wedge[0];
      for (let j=1;j<wedge.length;j++)
        if (dir.dot(wedge[j])<dir.dot(face)) face = wedge[j];
      if (dir.dot(face)>limit) {
        fracture = face;
        limit = dir.dot(face);
      }
    }
    n.copy(dir).multiplyScalar((large ? .025 : .085)+Math.max(0,round+.12-hull)*7);
    for (const plane of planes) {
      const weight = Math.max(0,1-(hull-dir.dot(plane))*(large ? 19 : 10));
      n.addScaledVector(plane,weight*weight);
    }
    if (fracture) {
      // Retain some of the original slope in deep notches. Blend the
      // supporting planes by the same amount as the radial displacement.
      const bite = .67;
      limit = hull+(limit-hull)*bite;
      n.normalize().multiplyScalar(1-bite).addScaledVector(fracture,bite);
    }
    const chip = vnoise(dir.x*6+dir.y*3,dir.z*6-dir.y*4,seed);
    dir.multiplyScalar((1+(chip-.5)*(large ? .046 : .08))/limit);
    n.normalize();
    position.setXYZ(i,dir.x,dir.y,dir.z);
    normal.setXYZ(i,n.x,n.y,n.z);
  }
  return geo;
}

function stoneMaterial(seed, variation, lava) {
  // Cast from both sides. Back faces alone leave a lit seam where a rock meets the ground.
  const mat = new THREE.MeshLambertMaterial({shadowSide:THREE.DoubleSide});
  const strokes = brushMap(seed);
  mat.addEventListener('dispose',()=>strokes.dispose());
  mat.onBeforeCompile = shader => {
    shader.uniforms.strokes = {value:strokes};
    shader.uniforms.lavaLight = {value:lava};
    shader.uniforms.stoneVariation = variation;
    const varyings = 'varying vec3 rockPos, rockNormal, rockOrigin;\n';
    shader.vertexShader = varyings+shader.vertexShader.replace(
      '#include <begin_vertex>', `
      #include <begin_vertex>
      rockPos = position;
      rockNormal = normal;
      rockOrigin = instanceMatrix[3].xyz;
      rockOrigin.y += position.y*instanceMatrix[1].y;`);
    shader.fragmentShader = varyings+'uniform bool lavaLight; uniform float stoneVariation; uniform sampler2D strokes;\n'+shader.fragmentShader.replace(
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
      if (lavaLight) {
        float bounce = (1.-smoothstep(-.1,.09,rockOrigin.y))*(1.-up*.78);
        totalEmissiveRadiance += vec3(.46,.057,.006)*bounce*(.74+.45*dab);
      }
      diffuseColor.rgb *= stone*mix(vec3(.28,.31,.4),vec3(1.),dry);
    `);
  };
  return mat;
}

// Keep the tone attached to the plant when its draw batch changes.
function plantMaterial(base, controls, pivot) {
  const mat = base.clone();
  mat.onBeforeCompile = shader=>{
    base.onBeforeCompile(shader);
    shader.uniforms.plantTone = controls;
    shader.uniforms.plantPivot = {value:pivot};
    shader.vertexShader = 'varying vec4 plantTint;\n'+shader.vertexShader.replace(
      '#include <color_vertex>', `
      #include <color_vertex>
      float seed = fract(dot(instanceMatrix[3].xz,vec2(.754877,.56984)));
      plantTint = vec4(instanceColor,seed*2.-1.);`);
    shader.fragmentShader = 'varying vec4 plantTint; uniform vec3 plantTone, plantPivot;\n'+
      shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 paint = mix(plantPivot*diffuse*plantTint.rgb,diffuseColor.rgb,plantTone.z);
      paint *= 1.+plantTone.x*plantTint.w*vec3(.44,.08,-.36);
      float grey = dot(paint,vec3(.2126,.7152,.0722));
      diffuseColor.rgb = mix(vec3(grey),paint,plantTone.y);`);
  };
  return mat;
}

// The shuffled source stays intact for density changes and baked shadows.
// Only visible plants are copied into the three draw batches.
function plantLevels(root, source, kind, meadow, plain) {
  const pad = kind==='pad';
  const levels = [0,1,2].map(level=>{
    const geo = !level ? source.geometry : pad ? lilyPad(level) : plant(kind,meadow,level);
    const mesh = new THREE.InstancedMesh(geo,level===2 ? plain : source.material,source.count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(source.count*3),3)
      .setUsage(THREE.DynamicDrawUsage);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    root.add(mesh);
    return mesh;
  });
  const projectionView = new THREE.Matrix4(), matrix = new THREE.Matrix4(), frustum = new THREE.Frustum();
  const bounds = new THREE.Sphere(), last = new Int8Array(source.count).fill(-1);
  const matrices = source.instanceMatrix.array;
  let count = -1;
  return camera=>{
    const projection = camera.projectionMatrix;
    const view = camera.matrixWorldInverse;
    projectionView.multiplyMatrices(projection,view);
    if (count===source.count && matrix.equals(projectionView)) return;
    matrix.copy(projectionView);
    count = source.count;
    frustum.setFromProjectionMatrix(matrix);
    for (const mesh of levels) mesh.count = 0;
    for (let i=0;i<count;i++) {
      const offset = i*16, height = matrices[offset+5];
      bounds.center.fromArray(matrices,offset+12);
      const width = Math.hypot(matrices[offset],matrices[offset+2]);
      bounds.radius = pad ? width*1.1 : Math.max(.55*height,.30*width);
      if (!frustum.intersectsSphere(bounds)) continue;
      // Larger river reeds stay detailed longer. A dead band avoids flicker.
      const distance = camera.position.distanceTo(bounds.center)/Math.sqrt(pad ? width*9 : height);
      const near = last[i]===0 ? 5.2 : 4.7;
      const far = last[i]===2 ? 10 : 11;
      const level = distance<near ? 0 : distance<far ? 1 : 2;
      last[i] = level;
      const mesh = levels[level], j = mesh.count++;
      mesh.instanceMatrix.array.set(matrices.subarray(offset,offset+16),j*16);
      mesh.instanceColor.copyAt(j,source.instanceColor,i);
    }
    for (const mesh of levels) {
      mesh.visible = mesh.count>0;
      if (!mesh.visible) continue;
      for (const attribute of [mesh.instanceMatrix,mesh.instanceColor]) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0,mesh.count*attribute.itemSize);
        attribute.needsUpdate = true;
      }
    }
  };
}

// Which catalog entry each instanced batch belongs to.
const BATCH_KEYS = {
  grass:'scenery:tufts', herb:'scenery:tufts', flower:'scenery:flowers', lupine:'scenery:flowers',
  pad:'scenery:lilypads', stone:'scenery:boulders', outcrop:'scenery:boulders', boulder:'scenery:boulders',
};
// Dry biomes paint their whole ground with one material, standing for one tile.
const DRY_TILES = {dunes:'tile:SAND', ashlands:'tile:ASH'};

export function dressMeadow(r, stoneSeed = 718, biome, road) {
  const map = r.view.map, random = mulberry32(biome ? stoneSeed : 718);
  const controls = {seed:stoneSeed, brush:{value:1}, grassStrength:{value:1}, variation:{value:0}};
  const root = new THREE.Group();
  r.scene.add(root);
  const plants = [], casters = [];
  const city = biome?.id==='city';
  r.p.tuft.mesh.visible = r.p.flower.mesh.visible = false;
  r.terrain.material.dispose();
  if (biome?.id==='dunes') shapeDunes(r,stoneSeed);
  const dryTile = DRY_TILES[biome?.id];
  r.terrain.material = dryTile
    ? isReady(dryTile) ? dryGround(r,biome,controls,brushMap(stoneSeed)) : missingMaterial()
    : groundMaterial(r.terrain.geometry, biome, controls);
  const groups = {grass:[],herb:[],flower:[],lupine:[],stone:[]};
  const grasses = [0xb6b799,0xf2da9c,0x939e85,0xbec29b,0xdbc38a];
  const stones = [0x887262,0x9f8270,0xb69b77,0x67594c];
  const pick = list => list[Math.floor(random()*list.length)];
  const sprouts = [];
  if (city) {
    controls.road = road;
    controls.pavingMap = pavingMap(stoneSeed,r.lowPower,(...tuft)=>sprouts.push(tuft),road);
  }
  function place(kind,x,z,size,tint) {
    if (city && onStreet(controls.pavingMap,x,z)) return;
    const y = r.gy(x,z);
    if (y < 0) return;
    const pebble = kind==='stone';
    const width = pebble?size:size*(0.78+random()*0.48);
    const color = new THREE.Color(tint).multiplyScalar(.38+.65*sunlight(x,z));
    // Mix low, spreading tufts with upright ones without changing placement.
    const height = kind==='grass' && !biome?.light ? 1.65-.82*width/size : pebble ? .41 : 1;
    groups[kind].push([x,y-0.007,z,width,size*height,width*(pebble?0.74:1),random()*6.28,color]);
  }
  for (let j=1;j<map.H-1;j++) for (let i=1;i<map.W-1;i++) {
    const tile = map.tile(i,j);
    if (tile===T.SHALLOW) continue;
    const x = hx(i,j), z = hz(i,j);
    // Dress both the bank and the stage where the effects play.
    const distance = biome ? Math.min(Math.hypot(x-hx(40,40),z-hz(40,biome.bank)),Math.hypot(x-hx(40,40),z-hz(40,40))) : Math.hypot(x-hx(38,40),z-hz(38,40));
    const lod = THREE.MathUtils.smoothstep(distance,5,12);
    if (random()<lod*0.94) continue;
    const meadow = tile===T.GRASS;
    const density = vnoise(x*1.17,z*1.17,923);
    // Keep the central surface demos clear, tapering into short turf at the edges.
    const verge = THREE.MathUtils.smoothstep(Math.hypot(x-hx(40,40),z-hz(40,40)),1.9,3.2);
    let cover = (meadow ? 1 : .13)*(biome?.cover ?? 1);
    // Keep the high dunes bare and gather dry scrub on sheltered ground.
    if (biome?.id==='dunes') cover *= (1-THREE.MathUtils.smoothstep(r.gy(x,z),.08,.41))
      *THREE.MathUtils.smoothstep(density,.36,.78);
    if (biome?.id==='ashlands') cover *= .26;
    const total = Math.floor(cover*(r.lowPower?5:9)*(.28+density)*verge+random());
    for (let k=0;k<total;k++) {
      const px = x+(random()-.5)*CELL, pz = z+(random()-.5)*CELL;
      const size = (.36+density*.47+random()*.29)*(meadow?1:.54);
      place(random()<.18 ? 'herb' : 'grass',px,pz,size,pick(grasses));
    }
    // A few colonies, each with a dominant species and smaller satellite blooms.
    if ((!biome || biome.id==='greenwood') && meadow && verge>.7 && random()<.068 && density>.32) {
      const purple = random()<.46;
      const petals = purple ? [0xfffaff,0xddd4ff,0xf2e5fc] :
        random()<.68 ? [0xfff0d8,0xffeee2,0xffdabd] : [0xffbc36,0xffdb59];
      const stems = (r.lowPower?5:9)+random()*8;
      for (let k=0;k<stems;k++) {
        const a = k*2.4, radius = .52*random();
        const px = x+radius*Math.cos(a), pz = z+radius*.68*Math.sin(a);
        place('herb',px,pz,.7+random()*.55,0xadb397);
        place(purple?'lupine':'flower',px,pz,.82+random()*.58-radius*.56,pick(petals));
      }
    }
    if (random()<(meadow ? .045:.27)) {
      const size = .024+random()**3*.068;
      for (let k=0;k<4;k++) place('stone',x+random()*.36-.18,z+random()*.36-.18,size/(1+k*.45),pick(stones));
    }
  }
  if (city) {
    r.water.visible = false;
    controls.coverage = {value:1};
    controls.reliefScale = {value:1};
    for (const [x,z,size] of sprouts) {
      groups.grass.push([x,r.gy(x,z)-.006,z,size,size,size,random()*6.28,new THREE.Color(pick(grasses))]);
    }
    overlayPaving(r.terrain.material,controls);
    if (road.shape==='cross') {
      const foundation = cityFoundation(controls,brushMap(stoneSeed),sunlight);
      if (!isReady('scenery:foundation')) {
        foundation.material.dispose();
        foundation.material = missingMaterial();
      }
      root.add(foundation);
    }
  }
  const waterPreview = city ? controls : Object.assign(dressRiver(r,groups,biome,stoneSeed),controls);
  const density = mulberry32(stoneSeed);
  waterPreview.vegetation = {
    set value(fraction) {
      for (const [mesh,total] of plants) {
        const count = Math.round(total*fraction);
        if (mesh.count===count) continue;
        mesh.count = count;
        shadows.invalidate();
      }
    }
  };
  // Keep the preview independent of vegetation density and the river RNG.
  const rand = mulberry32(stoneSeed);
  const outcrop = new THREE.Group();
  waterPreview.outcrop = outcrop;
  root.add(outcrop);
  groups.outcrop = [];
  groups.contact = [];
  if (!city) for (const [dx,dz,w] of [[0,0,.94],[-.87,.23,.54],[.74,-.32,.62],
      [.32,.63,.36],[1.84,.62,.46],[-1.95,-1.3,.68],[-.84,1.54,.29]]) {
    for (let i=0;i<5;i++) {
      const angle = rand()*6.28, offset = i ? w*(.76+rand()*.63) : 0;
      const x = (biome ? hx(40,40)-3.4 : hx(34,40))+dx+offset*Math.cos(angle);
      const z = (biome ? hz(40,biome.bank)-1.45 : hz(34,40))+dz+offset*Math.sin(angle);
      const size = i ? w*(.09+.25*rand()) : w;
      const y = r.gy(x,z), yaw = rand()*6.28;
      const tint = new THREE.Color(0x958177).multiplyScalar(.69+.46*rand());
      groups.outcrop.push([x,y-.08*size,z,size,size*(.58+.64*rand()),size*(.6+.32*rand()),yaw,tint]);
      groups.contact.push([x+.18*size,y+.006,z-.1*size,size*1.82,1,size*1.52,yaw]);
    }
  }
  const shade = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false,
    vertexShader:`varying vec2 uv0;
      void main(){ uv0=uv*2.0-1.0; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0); }`,
    fragmentShader:`varying vec2 uv0;
      void main(){gl_FragColor=vec4(0.09,0.067,0.07,0.42*(1.0-smoothstep(0.0,1.0,length(uv0))));}`
  });
  const leaves = new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
  // The two sides of a translucent blade share the same canopy lighting.
  leaves.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  const grass = leaves.clone();
  grass.onBeforeCompile = leaves.onBeforeCompile;
  const loader = new THREE.TextureLoader();
  grass.map = loader.load(new URL('../../../img/textures/grass-blades.webp',import.meta.url).href);
  grass.map.colorSpace = THREE.SRGBColorSpace;
  grass.map.anisotropy = 8;
  grass.addEventListener('dispose',()=>grass.map.dispose());
  const petals = leaves.clone();
  petals.onBeforeCompile = leaves.onBeforeCompile;
  petals.map = loader.load(new URL('../../../img/textures/petals-pads.webp',import.meta.url).href);
  petals.map.colorSpace = THREE.SRGBColorSpace;
  petals.map.anisotropy = 4;
  petals.addEventListener('dispose',()=>petals.map.dispose());
  const updates = [], sources = [];
  waterPreview.plantTones = {};
  const pivots = {grass:0x938950,herb:0x8e904e,flower:0xe8caa2,lupine:0x974fa9,pad:0x637432};
  const obj = new THREE.Object3D();
  waterPreview.stoneVariation = {value:0};
  const stone = stoneMaterial(stoneSeed, waterPreview.stoneVariation, biome?.id==='ashlands');
  if (biome) {
    leaves.color.setHex(biome.foliage);
    grass.color.copy(leaves.color);
    petals.color.multiply(leaves.color);
    stone.color.setHex(biome.rock);
  }
  waterPreview.groups = groups;
  function batch(kind,items,geo,material) {
    const key = BATCH_KEYS[kind], missing = key && !isReady(key);
    if (missing) material = missingMaterial({side:THREE.DoubleSide});
    const vegetation = material===petals || material===grass;
    // A shuffled prefix gives the density slider stable, even coverage.
    if (biome && vegetation) for (let i=items.length-1;i>0;i--) {
      const j = Math.floor(density()*(i+1));
      [items[i],items[j]] = [items[j],items[i]];
    }
    const shadow = material === shade;
    const mesh = new THREE.InstancedMesh(geo,material,items.length);
    items.forEach(([x,y,z,w,h,d,yaw,color],i)=>{
      obj.position.set(x,y,z);
      obj.rotation.y = yaw;
      obj.scale.set(w,h,d);
      obj.updateMatrix();
      mesh.setMatrixAt(i,obj.matrix);
      if (!shadow && !missing) mesh.setColorAt(i,color);
    });
    if (vegetation && items.length) {
      mesh.computeBoundingSphere();
      plants.push([mesh,items.length]);
    }
    mesh.receiveShadow = !shadow;
    // Rocks use the live shadow map. Plants and pebbles are baked into the ground.
    mesh.castShadow = kind==='outcrop' || kind==='boulder';
    if (items.length && !missing && ((vegetation && kind!=='pad') || kind==='stone')) casters.push(mesh);
    if (missing && kind==='pad') waterPreview.pads = mesh;
    if (vegetation) {
      const group = new THREE.Group();
      root.add(group);
      if (kind==='pad') waterPreview.pads = group;
      if (!items.length) {
        mesh.dispose();
        geo.dispose();
        return;
      }
      const tone = waterPreview.plantTones[kind] = {value:new THREE.Vector3(0,1,1)};
      const pivot = new THREE.Color(pivots[kind]);
      mesh.material = plantMaterial(material,tone,pivot);
      sources.push(mesh);
      updates.push(plantLevels(group,mesh,kind,!biome?.light,plantMaterial(leaves,tone,pivot)));
      return;
    }
    const parent = kind==='outcrop' || kind==='contact' ? outcrop : root;
    parent.add(mesh);
  }
  for (const [kind,items] of Object.entries(groups)) {
    if (kind==='outcrop' || kind==='boulder') {
      // Only large stones need extra samples along the silhouette.
      const variants = Array.from({length:7},()=>[]);
      for (const item of items) variants[item[3]<.16 ? 0 : 1+Math.floor(rand()*6)].push(item);
      variants.forEach((list,i)=>{
        if (!list.length) return;
        const detail = !i ? 1 : kind==='boulder' ? 3 : r.lowPower ? 7 : 14;
        batch(kind,list,stoneGeometry(stoneSeed+i,detail),stone);
      });
    } else if (kind==='stone') {
      batch(kind,items,stoneGeometry(stoneSeed,0),stone);
    } else if (kind==='contact') {
      batch(kind,items,new THREE.PlaneGeometry(2,2).rotateX(-Math.PI/2),shade);
    } else if (kind==='pad') {
      batch(kind,items,lilyPad(),petals);
    } else {
      batch(kind,items,plant(kind,!biome?.light),kind==='grass'||kind==='herb' ? grass : petals);
    }
  }
  const shadows = plantShadows(r,casters,r.rig.sun);
  const beforeRender = r.scene.onBeforeRender;
  r.scene.onBeforeRender = function(renderer,scene,camera,...args) {
    beforeRender.call(this,renderer,scene,camera,...args);
    for (const update of updates) update(camera);
  };
  if (!r.terrain.material.isMeshBasicMaterial) shadows.shade(r.terrain.material);
  waterPreview.updateShadows = shadows.update;
  waterPreview.dispose = ()=>{
    r.scene.onBeforeRender = beforeRender;
    for (const mesh of sources) mesh.dispose();
    shadows.dispose();
    root.removeFromParent();
    const materials = new Set([shade, leaves, grass, petals, stone, r.terrain.material]);
    root.traverse(mesh=>{
      if (!mesh.isMesh) return;
      if (mesh.isInstancedMesh) mesh.dispose();
      mesh.geometry.dispose();
      materials.add(mesh.material);
    });
    for (const material of materials) material.dispose();
  };
  return waterPreview;
}
