import { isReady } from '../status.js';
import * as THREE from 'three';
import { mulberry32, vnoise } from '../../rng.js';
import { paintRoute, roadCenter, roadSpan as span } from './roads.js';

const half = 1.36, kerb = .24;
const {x:cx,y:cz} = roadCenter;

export function onStreet(map,x,z) {
  function texel(p) {
    if (map.userData.repeat && Math.abs(p)>=8) p=Math.sign(p)*(2+(Math.abs(p)-2)%6);
    return Math.floor((p/span+.5)*map.image.width);
  }
  const {cos,sin}=map.userData;
  const i=texel((x-cx)*cos+(z-cz)*sin), j=texel((z-cz)*cos-(x-cx)*sin);
  const {data,width}=map.image;
  return i>=0 && j>=0 && i<width && j<width && data[4*(j*width+i)+3]>95;
}

// Paint the street once into a height / stone value / coverage image.
// Each metre spans 128 texels (64 in reduced mode). The outer reaches of
// each arm are reused beyond the central 16 m, never the crossing itself.
export function pavingMap(seed, reduced, sprout, road) {
  const size = reduced ? 1024 : 2048, scale = size/span;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d',{alpha:false,willReadFrequently:true});
  ctx.setTransform(scale,0,0,scale,size/2,size/2);
  const angle = road.shape==='straight' ? road.angle*Math.PI/180 : 0;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const rand = mulberry32(seed), weeds = mulberry32(seed+91);
  function paint(corners, value, wear=.035) {
    const [x,z] = corners[0];
    if (vnoise(x*.9,z*.9,seed+7)>.63 && weeds()<.23) {
      sprout(cx+x*cos-z*sin,cz+x*sin+z*cos,.24+weeds()*.24);
    }
    ctx.beginPath();
    for (let i=0;i<corners.length;i++) {
      const [a,b] = corners[i];
      for (const step of [-1,1]) {
        const [u,v] = corners[(i+step+corners.length)%corners.length];
        const f = Math.min(.32,wear*(.25+1.6*rand())/Math.hypot(u-a,v-b));
        ctx.lineTo(a+(u-a)*f,b+(v-b)*f);
      }
    }
    ctx.closePath();
    ctx.save();
    ctx.clip();
    const tone = value*(.87+.26*rand()), height = 190+60*rand();
    ctx.fillStyle = `rgb(${height},${tone},255)`;
    ctx.fill();
    ctx.lineJoin = 'round';
    const bevel = .042+.028*rand();
    for (const f of [1,.75,.5,.25]) {
      ctx.lineWidth = bevel*f;
      ctx.strokeStyle = `rgb(${height*(f-.18)},${tone*(.56+.44*Math.sqrt(f))},255)`;
      ctx.stroke();
    }
    ctx.restore();
  }
  const grey = 141, pale = 165, dark = 116;
  function course(start,end,near,far,length,tint,swap) {
    const point = (a,b)=>{
      const [x,z] = swap ? [b,a] : [a,b];
      if (Math.max(Math.abs(x),Math.abs(z))<=half) return [x,z];
      const warp = .067*(vnoise(x*1.6,z*1.6,seed+13)-.5);
      return [x+warp,z-warp*.75];
    };
    for (let a=start;a<end;) {
      let b = a+length*(.63+.72*rand());
      if (end-b<length*.48) b=end;
      paint([point(a,near),point(a,far),point(b,far),point(b,near)],tint);
      a=b;
    }
  }
  if (road.shape==='cross' && road.material==='stone') {
    ctx.fillStyle = 'rgb(0,73,255)';
    const radius = half+kerb;
    ctx.fillRect(-radius,-span/2,2*radius,span);
    ctx.fillRect(-span/2,-radius,span,2*radius);
    for (const swap of [true,false]) for (const sign of [-1,1]) {
      const start = sign<0 ? -span/2 : half, end = sign<0 ? -half : span/2;
      for (let j=0;j<8;j++) {
        const y = (j-4)*half/4;
        course(start,end,y,y+half/4,.55,j===0 || j===7 ? dark : grey,swap);
      }
      for (const side of [-1,1]) {
        const y = side<0 ? -half-kerb : half;
        course(start+(sign<0?0:kerb),end-(sign<0?kerb:0),y,y+kerb,.73,pale,swap);
      }
    }
    for (const x of [-half-kerb,half]) for (const z of [-half-kerb,half]) {
      paint([[x,z],[x,z+kerb],[x+kerb,z+kerb],[x+kerb,z]],pale,.023);
    }
    // The outermost course meets the square opening at all four corners.
    const polar = (a,r,square=false)=>{
      const x = Math.cos(a), z = -Math.sin(a);
      const scale = square ? half/Math.max(Math.abs(x),Math.abs(z)) : r;
      return [x*scale,z*scale];
    };
    paint(Array.from({length:8},(_,i)=>polar(i*Math.PI/4,.29)),pale);
    for (const [inner,outer,count,tint] of [[.29,.57,8,dark],[.57,.96,16,grey],[.96,1.15,24,pale],[1.15,half,24,grey]]) {
      for (let i=0;i<count;i++) {
        const a = i*2*Math.PI/count, b = (i+1)*2*Math.PI/count;
        paint([polar(a,inner),polar(a,outer,outer===half),polar(b,outer,outer===half),polar(b,inner)],
          tint,.024);
      }
    }
  } else {
    paintRoute(ctx,road,rand,paint);
  }
  // Central differences in metres. RG stores signed X/Z slopes, B the
  // stone value, A the overlay mask. Mipmaps filter all four together.
  const source = ctx.getImageData(0,0,size,size).data;
  const pixels = new Uint8Array(source.length);
  const slope = .031*scale*.5/255;
  const stride = size*4;
  for (let i=0;i<source.length;i+=4) {
    const column = i%stride;
    const x = column===0 || column===stride-4 ? 0 : (source[i-4]-source[i+4])*slope;
    const z = i<stride || i>=source.length-stride ? 0 : (source[i-stride]-source[i+stride])*slope;
    const k = 127/Math.hypot(x,1,z);
    pixels[i] = Math.round(128+x*k);
    pixels[i+1] = Math.round(128+z*k);
    pixels[i+2] = source[i+1];
    pixels[i+3] = source[i+2];
  }
  const map = new THREE.DataTexture(pixels,size,size);
  map.userData = {cos,sin,repeat:road.shape==='straight' || road.shape==='cross'};
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.anisotropy = reduced ? 2 : 8;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

// Compose in the terrain shader, with no second surface or depth offset.
export function overlayPaving(material, controls) {
  const base = material.onBeforeCompile;
  material.customProgramCacheKey = ()=>'painted-city-ground';
  material.addEventListener('dispose',()=>controls.pavingMap.dispose());
  material.onBeforeCompile = shader=>{
    base(shader);
    shader.uniforms.streetMap = {value:controls.pavingMap};
    shader.uniforms.roadDirt = {value:controls.road.material==='dirt'};
    shader.uniforms.roadMissing = {value:!isReady(`road:${controls.road.material}`)};
    const {cos,sin,repeat} = controls.pavingMap.userData;
    shader.uniforms.roadRepeat = {value:repeat};
    shader.uniforms.roadDirection = {value:new THREE.Vector2(cos,sin)};
    shader.uniforms.streetCenter = {value:new THREE.Vector2(cx,cz)};
    shader.uniforms.coverage = controls.coverage;
    shader.uniforms.reliefScale = controls.reliefScale;
    shader.fragmentShader = `
      uniform sampler2D streetMap;
      uniform vec2 streetCenter, roadDirection;
      uniform bool roadDirt, roadRepeat, roadMissing;
      uniform float coverage, reliefScale;
    `+shader.fragmentShader.replace('#include <normal_fragment_begin>',`
      mat2 rotation = mat2(roadDirection,vec2(-roadDirection.y,roadDirection.x));
      vec2 street = (field.xy-streetCenter)*rotation;
      vec2 folded = sign(street)*(2.+mod(abs(street)-2.,6.));
      vec2 uvRoad = mix(street,folded,step(vec2(8.),abs(street)))/16.+.5;
      if (!roadRepeat) uvRoad = street/16.+.5;
      vec4 road = textureGrad(streetMap,uvRoad,dFdx(street)/16.,dFdy(street)/16.);
      float layer = coverage*road.a;
      if (!roadRepeat && max(abs(street.x),abs(street.y))>=8.) layer=0.;
      vec2 xy = rotation*((road.rg*255.-128.)/127.);
      float ny = sqrt(max(.01,1.-dot(xy,xy)));
      vec3 pavingColor = vec3(1.,.815,.65)*pow(road.b,2.2);
      pavingColor *= (.57+.43*field.z)*(1.+paint*.68);
      pavingColor *= 1.+vec3(.56,.06,-.48)*colorRange*(dab.g+fleck.r);
      float moss = smoothstep(.16,.42,dab.r+.48*fleck.g)*smoothstep(.2,.6,length(xy));
      pavingColor = mix(pavingColor,vec3(.11,.105,.038),moss*.78);
      if (roadDirt) {
        float dust = clamp(road.b+.15*paint+.1*fleck.g,0.,1.);
        pavingColor = mix(vec3(.12,.068,.039),vec3(.47,.31,.16),dust);
        pavingColor *= (.56+.44*field.z)*(1.+paint*.46);
        pavingColor *= 1.+vec3(.35,.07,-.32)*colorRange*dab.r;
        layer = coverage*smoothstep(.04,.96,road.a+.46*paint*road.a*(1.-road.a)*4.);
      }
      // #ff00c8 in linear light: a road that is not ready.
      if (roadMissing) pavingColor = vec3(1.,0.,.578);
      diffuseColor.rgb = mix(diffuseColor.rgb,pavingColor,layer);
      #include <normal_fragment_begin>
      // Project the world-space gradient onto the actual ground tangent plane.
      vec3 slope = mat3(viewMatrix)*vec3(xy.x,0.,xy.y)/ny;
      normal = normalize(normal+layer*reliefScale*(slope-normal*dot(slope,normal)));
    `);
  };
}

export function cityFoundation(controls, strokes, sunlight) {
  const {seed,brush,variation} = controls;
  const rand = mulberry32(seed);
  const pos = [], colors = [], indices = [], margins = [];

  function slab(corners, top, tint, wear=.035) {
    const n = corners.length;
    const x = corners.reduce((sum,p)=>sum+p[0],0)/n;
    const z = corners.reduce((sum,p)=>sum+p[1],0)/n;
    const shade = sunlight(cx+x,cz+z);
    const color = new THREE.Color(tint).multiplyScalar((.57+.43*shade)*(.86+.26*rand()));
    const tilt = (rand()-.5)*.032;
    const base = pos.length/3;
    // Trim each corner by unequal amounts along its two adjoining seams.
    const outline = [];
    for (let i=0;i<n;i++) {
      const [a,b] = corners[i];
      for (const j of [(i+n-1)%n,(i+1)%n]) {
        const [u,v] = corners[j];
        const f = Math.min(.32,wear*(.25+1.6*rand())/Math.hypot(u-a,v-b));
        outline.push([a+(u-a)*f,b+(v-b)*f]);
      }
    }
    const count = outline.length;
    for (const [a,b] of outline) {
      const dx = a-x, dz = b-z, r = Math.hypot(dx,dz);
      const gap = .003+.007*rand(), bevel = .011+.023*rand();
      const y = top+tilt*dx+.008*(rand()-.5);
      for (const [inset,h,value] of [[gap,-.02,.31],[gap,y-.018,.68],[gap+bevel,y,1.]]) {
        pos.push(x+dx*(1-inset/r),h,z+dz*(1-inset/r));
        margins.push(inset===gap ? 1 : .53);
        colors.push(color.r*value,color.g*value,color.b*value);
      }
    }
    const center = pos.length/3;
    margins.push(0);
    pos.push(x,top+.005,z);
    colors.push(color.r,color.g,color.b);
    for (let i=0;i<count;i++) {
      const a = base+i*3, b = base+((i+1)%count)*3;
      indices.push(a,b,a+1,b,b+1,a+1,a+1,b+1,a+2,b+1,b+2,a+2,a+2,b+2,center);
    }
  }
  const grey = 0x91857a;
  function course(start,end,near,far,length,height,tint,swap=false) {
    const point = (a,b)=>swap ? [b,a] : [a,b];
    for (let a=start;a<end;) {
      let b = a+length*(.63+.72*rand());
      if (end-b<length*.48) b=end;
      const p = [point(a,near),point(a,far),point(b,far),point(b,near)];
      slab(swap ? p.reverse() : p,height+rand()*.015,tint);
      a=b;
    }
  }
  // Broken single-course foundation with a gap at the threshold.
  for (const z of [-5.5,-2.16]) {
    course(-6,-4.2,z,z+.43,.8,.29,grey);
    course(z===-5.5 ? -4.2 : -3.32,-1.98,z,z+.43,.72,.26,grey);
  }
  for (const x of [-6,-2.41]) course(-5.07,-2.16,x,x+.43,.72,.27,grey,true);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setAttribute('margin',new THREE.Float32BufferAttribute(margins,1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({vertexColors:true,shadowSide:THREE.DoubleSide});
  mat.addEventListener('dispose',()=>strokes.dispose());
  mat.onBeforeCompile = shader=>{
    Object.assign(shader.uniforms,{strokes:{value:strokes},brush,variation});
    shader.vertexShader = 'attribute float margin; varying float joint; varying vec3 paving;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\npaving = position; joint = margin;');
    shader.fragmentShader = `
      varying vec3 paving;
      varying float joint;
      uniform sampler2D strokes;
      uniform float brush, variation;
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 p = paving.xz+paving.y*vec2(.38,.57);
      vec3 a = texture2D(strokes,p/3.3).rgb-.5;
      vec3 b = texture2D(strokes,p.yx/1.26).rgb-.5;
      float dab = dot(a,vec3(.62,.38,.16))+.23*b.r+.13*b.g;
      float moss = smoothstep(.16,.42,a.r+.48*b.g)*smoothstep(.31,.77,joint+.25*dab);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.11,.105,.038),moss*.78*brush);
      diffuseColor.rgb *= 1.+brush*(.79*dab+.19*b.b);
      diffuseColor.rgb *= 1.+variation*vec3(.56,.06,-.48)*(a.g+b.r);
    `);
  };
  const mesh = new THREE.Mesh(geo,mat);
  mesh.position.set(cx,0,cz);
  mesh.receiveShadow = mesh.castShadow = true;
  return mesh;
}
