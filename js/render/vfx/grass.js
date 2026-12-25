import * as THREE from 'three';
import { mulberry32 } from '../../rng.js';
import { bending, breeze, gusts } from './wind.js';

// Folded leaves have a shaded foot and a lighter, swept tip. Bake one
// small bouquet per species and vary its scale, rotation and tint per instance.
export function plant(kind) {
  const pos = [], colors = [], uvs = [], indices = [];
  const random = mulberry32(153);
  const uvRandom = mulberry32(752);
  function point(x,y,z,color) {
    pos.push(x,y,z);
    colors.push(...new THREE.Color(color).toArray());
  }
  function leaf(angle,offset,height,reach,width,base,tip,y=0) {
    const x = Math.cos(angle), z = Math.sin(angle), i = pos.length/3;
    // Each blade samples a different vertical strip of the painted fibers.
    const u = uvRandom()*.72, v = uvRandom()*.32, du = .16+uvRandom()*.1, dv = .55+uvRandom()*.12;
    uvs.push(u,v,u+du,v,u,v+dv*.64,u+du,v+dv*.64,u+du*.5,v+dv*.69,u+du*.5,v+dv);
    const mid = new THREE.Color(base).lerp(new THREE.Color(tip),0.45);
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
    leaf(0,0,.49,.014,.009,0x4c6031,0x959561);
    for (let i=0;i<17;i++) {
      const t = i/17;
      leaf(i*2.4,0,.045,.052-.035*t,.026-.014*t,0x714d87,t>.75?0xfff9f0:0xe9c8ee,.19+t*.28);
    }
  } else if (kind==='flower') {
    leaf(0,0,.232,0,.009,0x455b2b,0x9b9b52);
    for (let i=0;i<7;i++) leaf(i*2.4,0,.016+random()*.022,.06,.02,0xffae33,0xfff8ee,.22);
  } else {
    const wide = kind==='herb';
    for (let i=0;i<(wide?7:9);i++) {
      const h = random();
      leaf(i*2.4,random()*.056,.044+h*(wide ? .131:.124),
        .06+(1-h)*.11+random()*.04,wide ? .043:.013+random()*.012,
        wide?0x343b2b:0x626044,wide?0xb6b46e:0xc8be83);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setAttribute('leafUv',new THREE.Float32BufferAttribute(uvs,2));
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

/** The grass of the campaign. Its tufts are low and seen from afar, so they bend further than those of the meadow. */
export function grassMaterial() {
  const leafTexture = new THREE.TextureLoader().load(new URL('../../../img/terrain/grass-leaf.webp', import.meta.url).href);
  leafTexture.wrapS = leafTexture.wrapT = THREE.RepeatWrapping;
  leafTexture.colorSpace = THREE.SRGBColorSpace;
  const grassLeaves = new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
  grassLeaves.onBeforeCompile = shader => {
    shader.uniforms.leafTexture = {value:leafTexture};
    Object.assign(shader.uniforms,breeze);
    shader.vertexShader = 'attribute vec2 leafUv; varying vec2 fiberUv;\n'+gusts+shader.vertexShader.replace(
      '#include <begin_vertex>', `#include <begin_vertex>
      // Vary the sample per tuft without changing the plants' placement.
      vec2 origin = instanceMatrix[3].xz;
      fiberUv = leafUv + vec2(fract(sin(dot(origin,vec2(12.9898,78.233)))*43758.5453),
                              fract(sin(dot(origin,vec2(39.346,11.135)))*23421.631));
      float seed = fract(dot(origin,vec2(.754877,.56984)));
      ${bending(1.9,.05)}`);
    shader.fragmentShader = 'uniform sampler2D leafTexture; varying vec2 fiberUv;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>', `#include <color_fragment>
      vec3 fiber = texture2D(leafTexture,fiberUv).rgb;
      float grain = dot(fiber,vec3(.299,.587,.114));
      diffuseColor.rgb *= mix(.72,1.36,smoothstep(.15,.43,grain));`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  grassLeaves.addEventListener('dispose',()=>leafTexture.dispose());
  return grassLeaves;
}
