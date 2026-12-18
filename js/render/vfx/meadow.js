import * as THREE from 'three';
import { mulberry32, vnoise } from '../../rng.js';
import { T } from '../../data/tiles.js';
import { CELL, hx, hz } from '../../sim/hex.js';

// Bake short, overlapping leaf ridges into the turf. Wrap every stroke so
// its relief and the slopes derived from it meet across the texture edges.
function turfRelief() {
  const size = 512, random = mulberry32(804);
  const height = new Float32Array(size*size);
  const at = (x,z) => (z & (size-1))*size + (x & (size-1));
  for (let i=0;i<850;i++) {
    const x = random()*size, z = random()*size;
    const heading = random()*Math.PI*2;
    const mound = 0.4+random()*0.5;
    for (let j=0;j<9;j++) {
      const angle = heading+(random()-0.5)*4.5;
      const dx = Math.cos(angle), dz = Math.sin(angle);
      const length = 8+random()*15, width = 1.6+random()*2;
      const peak = mound*(0.6+random()*0.6);
      for (let k=0;k<length;k+=0.5) {
        const t = k/length, w = width*(1-t*t);
        const ridge = peak*(0.45+0.55*Math.sin(t*Math.PI));
        for (let d=-w;d<w;d+=0.5) {
          const index = at(Math.round(x+dx*k-dz*d),Math.round(z+dz*k+dx*d));
          height[index] = Math.max(height[index],ridge*(1-Math.abs(d)/w));
        }
      }
    }
  }
  // Red and green hold the horizontal normal offsets, blue holds height.
  const data = new Uint8ClampedArray(size*size*4);
  for (let z=0;z<size;z++) for (let x=0;x<size;x++) {
    const i = at(x,z);
    data[4*i] = 128+125*(height[at(x-1,z)]-height[at(x+1,z)]);
    data[4*i+1] = 128+125*(height[at(x,z-1)]-height[at(x,z+1)]);
    data[4*i+2] = 255*height[i];
    data[4*i+3] = 255;
  }
  const texture = new THREE.DataTexture(new Uint8Array(data.buffer),size,size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

// Work in metres so the painted detail stays fixed under orbit and zoom.
function groundMaterial(noise) {
  const mat = new THREE.MeshLambertMaterial({vertexColors:true});
  const relief = turfRelief();
  mat.addEventListener('dispose',()=>relief.dispose());
  mat.onBeforeCompile = shader => {
    shader.uniforms.turfRelief = {value:relief};
    shader.uniforms.soilNoise = noise;
    shader.vertexShader = 'varying vec2 fieldPos;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nfieldPos = position.xz;');
    shader.fragmentShader = `
      varying vec2 fieldPos;
      uniform sampler2D soilNoise, turfRelief;
      vec3 grain(vec2 p) { return texture2D(soilNoise,(p+0.5)/128.0).rgb-0.5; }
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 earth = diffuseColor.rgb;
      vec3 broad = grain(fieldPos*1.6);
      vec3 chips = grain(fieldPos*8.0+1.4*broad.xy);
      vec3 grit = grain(fieldPos*36.0);
      float mottle = broad.x*0.55+chips.x*0.35+grit.x*0.10;
      float grass = smoothstep(-0.02,0.07,earth.g-earth.r+mottle*0.27);
      float sand = smoothstep(0.31,0.58,earth.r);
      float shore = smoothstep(0.03,0.18,earth.b-earth.r);
      vec3 dirt = mix(vec3(0.19,0.10,0.054),vec3(0.35,0.212,0.111),
                      smoothstep(-0.32,0.34,mottle));
      vec3 turf = mix(vec3(0.039,0.112,0.042),vec3(0.15,0.25,0.057),
                      smoothstep(-0.32,0.35,broad.y+chips.y*0.34));
      vec3 tuft = texture2D(turfRelief,fieldPos/3.2).rgb;
      float raised = smoothstep(0.03,0.77,tuft.b);
      turf *= mix(vec3(0.42,0.49,0.38),vec3(1.38,1.42,1.02),raised);
      turf += vec3(0.045,0.047,0.006)*raised;
      vec3 soil = mix(mix(dirt,earth,sand),turf,grass);
      float fleck = smoothstep(0.30,0.43,grit.y+chips.z*0.23);
      soil *= 1.0+chips.z*0.21+grit.x*0.19+fleck*0.26;
      diffuseColor.rgb = mix(soil,earth,shore);
    `).replace('#include <normal_fragment_begin>',`
      #include <normal_fragment_begin>
      vec2 slope = (tuft.rg*2.0-1.0)*grass*(1.0-shore);
      normal = normalize(normal + mat3(viewMatrix)*vec3(slope.x,0.0,slope.y));
    `);
  };
  return mat;
}

// Folded leaves have a shaded foot and a lighter, swept tip. Bake one
// small bouquet per species and vary its scale, rotation and tint per instance.
function plant(kind) {
  const pos = [], colors = [], indices = [];
  const random = mulberry32(153);
  function point(x,y,z,color) {
    pos.push(x,y,z);
    colors.push(...new THREE.Color(color).toArray());
  }
  function leaf(angle,offset,height,reach,width,base,tip,y=0) {
    const x = Math.cos(angle), z = Math.sin(angle), i = pos.length/3;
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
  if (kind==='flower') {
    leaf(0,0,0.21,0,0.009,0x34582b,0x87a64a);
    for (let i=0;i<6;i++) leaf(i*Math.PI/3,0,0.019,0.066,0.021,0xffac20,0xfff9d5,0.2);
  } else {
    const wide = kind==='herb';
    for (let i=0;i<(wide?7:10);i++) {
      const h = random();
      leaf(i*2.4,random()*0.06,0.08+h*(wide?0.12:0.19),
        0.045+(1-h)*0.12+random()*0.05,wide?0.043:0.012+random()*0.01,
        wide?0x173b29:0x486124,wide?0x8abc64:0xbfd669);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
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

export function dressMeadow(r) {
  const map = r.view.map, random = mulberry32(718);
  r.p.tuft.mesh.visible = r.p.flower.mesh.visible = false;
  r.terrain.material.dispose();
  r.terrain.material = groundMaterial(r.p.flame.mesh.material.uniforms.noiseMap);
  const groups = {grass:[],herb:[],flower:[],stone:[],shade:[]};
  const infill = mulberry32(931);
  const green = [0x92be86,0xe4d684,0x9aca8b,0xb7dc99];
  const stones = [0x887262,0x9f8270,0xb69b77,0x67594c];
  const pick = list => list[Math.floor(random()*list.length)];
  function place(kind,x,z,size,tint) {
    const y = r.gy(x,z);
    if (y < 0) return;
    const pebble = kind==='stone';
    const width = pebble?size:size*(0.78+random()*0.48);
    groups[kind].push([x,y-0.007,z,width,size*(pebble?0.54:1),width*(pebble?0.74:1),random()*6.28,tint]);
    const radius = pebble?size*1.65:width*0.22;
    groups.shade.push([x,y+0.004,z,radius,1,radius,0,0xffffff]);
  }
  for (let j=1;j<map.H-1;j++) for (let i=1;i<map.W-1;i++) {
    const tile = map.tile(i,j);
    if (tile===T.SHALLOW) continue;
    const x = hx(i,j), z = hz(i,j);
    // Thin distant scenery outside the showroom's camera targets.
    const distance = Math.hypot(x-hx(38,40),z-hz(38,40));
    const lod = THREE.MathUtils.smoothstep(distance,5,11);
    if (random()<lod*0.93) continue;
    const density = vnoise(x*1.3,z*1.3,923);
    const meadow = tile===T.GRASS;
    const count = meadow ? Math.floor((r.lowPower?4:7)*density+random()) : 0;
    for (let k=0;k<count;k++) {
      const px = x+(random()-0.5)*CELL, pz = z+(random()-0.5)*CELL;
      place(random()<0.14?'herb':'grass',px,pz,0.45+density*0.46+random()*0.52,pick(green));
      if (random()<0.048) place('flower',px,pz,0.88+random()*0.44,pick([0xffdb55,0xfffcf4,0xffaca3]));
    }
    // Fill gaps under the taller clumps with a jittered layer of short grass.
    // Its separate seed keeps the flowers, stones and original clumps in place.
    if (meadow) {
      const grid = r.lowPower ? 2 : 3;
      for (let k=0;k<grid*grid;k++) {
        if (infill()<lod) continue;
        const px = x+CELL*((k%grid+infill())/grid-0.5);
        const pz = z+CELL*((Math.floor(k/grid)+infill())/grid-0.5);
        const y = r.gy(px,pz);
        if (y<0) continue;
        const width = 0.75+infill()*0.43;
        const height = 0.35+density*0.33+infill()*0.31;
        groups.grass.push([px,y-0.006,pz,width,height,width,infill()*6.28,
          green[Math.floor(infill()*green.length)]]);
      }
    }
    if (random()<(meadow?0.05:0.19)) {
      const size = 0.028+random()**3*0.074;
      for (let k=0;k<3;k++) place('stone',x+random()*0.32-0.16,z+random()*0.32-0.16,size/(1+k*0.6),pick(stones));
    }
  }
  const shade = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false,
    vertexShader:`varying vec2 uv0;
      void main(){ uv0=uv*2.0-1.0; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0); }`,
    fragmentShader:`varying vec2 uv0;
      void main(){gl_FragColor=vec4(0.035,0.055,0.024,0.46*(1.0-smoothstep(0.0,1.0,length(uv0))));}`
  });
  const leaves = new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
  // The two sides of a translucent blade share the same canopy lighting.
  leaves.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  const obj = new THREE.Object3D();
  for (const [kind,items] of Object.entries(groups)) {
    const shadow = kind==='shade', rock = kind==='stone';
    const geo = shadow ? new THREE.PlaneGeometry(2,2).rotateX(-Math.PI/2) :
      rock ? new THREE.IcosahedronGeometry(1,0) : plant(kind);
    const mesh = new THREE.InstancedMesh(geo,shadow?shade:rock?new THREE.MeshLambertMaterial():leaves,items.length);
    items.forEach(([x,y,z,w,h,d,yaw,color],i)=>{
      obj.position.set(x,y,z);
      obj.rotation.y = yaw;
      obj.scale.set(w,h,d);
      obj.updateMatrix();
      mesh.setMatrixAt(i,obj.matrix);
      if (!shadow) mesh.setColorAt(i,new THREE.Color(color));
    });
    mesh.receiveShadow = !shadow;
    r.scene.add(mesh);
  }
}
