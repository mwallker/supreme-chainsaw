import { dressRiver } from './river.js';
import * as THREE from 'three';
import { mulberry32, vnoise } from '../../rng.js';
import { T } from '../../data/tiles.js';
import { CELL, hx, hz } from '../../sim/hex.js';

// Wrap overlapping, chisel-ended strokes. The channels store independent
// values for broad daubs, small facets and tufts, with mipmaps for distant turf.
function brushMap() {
  const size = 512, random = mulberry32(804);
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

// Let the same swathes of light cross soil, grass and flower beds.
function sunlight(x,z) {
  return THREE.MathUtils.smoothstep(vnoise(x*.49,z*.49,123)*.69+vnoise(x*1.25,z*1.25,74)*.31,.24,.68);
}

function groundMaterial(geometry) {
  const pos = geometry.attributes.position;
  const light = new Float32Array(pos.count);
  for (let i=0;i<pos.count;i++) light[i] = sunlight(pos.getX(i),pos.getZ(i));
  geometry.setAttribute('sunlight',new THREE.BufferAttribute(light,1));
  const mat = new THREE.MeshLambertMaterial({vertexColors:true});
  const strokes = brushMap();
  mat.addEventListener('dispose',()=>strokes.dispose());
  mat.onBeforeCompile = shader => {
    shader.uniforms.strokes = {value:strokes};
    shader.vertexShader = 'attribute float sunlight; varying vec3 field;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nfield = vec3(position.xz,sunlight);');
    shader.fragmentShader = `
      varying vec3 field;
      uniform sampler2D strokes;
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 earth = diffuseColor.rgb;
      vec3 dab = texture2D(strokes,field.xy/4.7).rgb-.5;
      vec3 fleck = texture2D(strokes,field.yx/2.1).rgb-.5;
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
      diffuseColor.rgb = mix(mix(soil,earth,sand),vec3(.048,.038,.03)*(1.+paint),shore);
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

function lilyPad() {
  const geo = new THREE.CircleGeometry(1,24,.12,6.04).rotateX(-Math.PI/2);
  const pos = geo.attributes.position, colors = [];
  const random = mulberry32(78);
  for (let i=0;i<pos.count;i++) {
    const radius = .88+.14*random();
    pos.setXYZ(i,pos.getX(i)*radius,0,pos.getZ(i)*radius);
    const light = i===0 ? .49 : .65+.54*random()+pos.getX(i)*.27;
    colors.push(light,light*(.91+.16*random()),light*.83);
  }
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  return geo;
}

function bankStone() {
  const geo = new THREE.IcosahedronGeometry(1,1);
  const pos = geo.attributes.position;
  for (let i=0;i<pos.count;i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const scale = .84+.23*vnoise(x*3,z*3,45);
    pos.setXYZ(i,x*scale,Math.min(y,.74)*scale+.1*x,z*scale);
  }
  geo.computeVertexNormals();
  return geo;
}

function stoneMaterial() {
  const mat = new THREE.MeshLambertMaterial();
  const strokes = brushMap();
  mat.addEventListener('dispose',()=>strokes.dispose());
  mat.onBeforeCompile = shader => {
    shader.uniforms.strokes = {value:strokes};
    shader.vertexShader = 'varying vec3 rockPos;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nrockPos = (instanceMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader = 'varying vec3 rockPos; uniform sampler2D strokes;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`
      #include <color_fragment>
      vec2 p = rockPos.xz + rockPos.y*vec2(.45,.76);
      float dab = texture2D(strokes,p/1.76).r + .5*texture2D(strokes,p/.65).g - .75;
      float dry = smoothstep(-.095,.055,rockPos.y+.08*dab);
      diffuseColor.rgb *= mix(vec3(.21,.24,.33),vec3(1.,.91,.86),dry)*(1.+.65*dab);
      diffuseColor.rgb += vec3(.083,.067,.012)*smoothstep(.26,.39,dab)*dry;
    `);
  };
  return mat;
}

export function dressMeadow(r) {
  const map = r.view.map, random = mulberry32(718);
  r.p.tuft.mesh.visible = r.p.flower.mesh.visible = false;
  r.terrain.material.dispose();
  r.terrain.material = groundMaterial(r.terrain.geometry);
  const groups = {grass:[],herb:[],flower:[],lupine:[],stone:[],shade:[]};
  const grasses = [0xb6b799,0xf2da9c,0x939e85,0xbec29b,0xdbc38a];
  const stones = [0x887262,0x9f8270,0xb69b77,0x67594c];
  const pick = list => list[Math.floor(random()*list.length)];
  function place(kind,x,z,size,tint) {
    const y = r.gy(x,z);
    if (y < 0) return;
    const pebble = kind==='stone';
    const width = pebble?size:size*(0.78+random()*0.48);
    const color = new THREE.Color(tint).multiplyScalar(.38+.65*sunlight(x,z));
    groups[kind].push([x,y-0.007,z,width,size*(pebble?0.41:1),width*(pebble?0.74:1),random()*6.28,color]);
    const radius = pebble?size*1.65:width*0.23;
    groups.shade.push([x+.32*radius,y+0.004,z-.21*radius,radius,1,radius,0,0xffffff]);
  }
  for (let j=1;j<map.H-1;j++) for (let i=1;i<map.W-1;i++) {
    const tile = map.tile(i,j);
    if (tile===T.SHALLOW) continue;
    const x = hx(i,j), z = hz(i,j);
    const distance = Math.hypot(x-hx(38,40),z-hz(38,40));
    const lod = THREE.MathUtils.smoothstep(distance,5,12);
    if (random()<lod*0.94) continue;
    const meadow = tile===T.GRASS;
    const density = vnoise(x*1.17,z*1.17,923);
    // Keep the central surface demos clear, tapering into short turf at the edges.
    const verge = THREE.MathUtils.smoothstep(Math.hypot(x-hx(40,40),z-hz(40,40)),1.9,3.2);
    const cover = meadow ? 1 : .13;
    const total = Math.floor(cover*(r.lowPower?5:9)*(.28+density)*verge+random());
    for (let k=0;k<total;k++) {
      const px = x+(random()-.5)*CELL, pz = z+(random()-.5)*CELL;
      const size = (.36+density*.47+random()*.29)*(meadow?1:.54);
      place(random()<.18 ? 'herb' : 'grass',px,pz,size,pick(grasses));
    }
    // A few colonies, each with a dominant species and smaller satellite blooms.
    if (meadow && verge>.7 && random()<.068 && density>.32) {
      const purple = random()<.46;
      const petals = purple ? [0xc1a1d4,0xa78bbb,0xb498c4] :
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
  const waterPreview = dressRiver(r, groups);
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
  const obj = new THREE.Object3D();
  for (const [kind,items] of Object.entries(groups)) {
    const shadow = kind==='shade', rock = kind==='stone';
    const geo = kind==='boulder' ? bankStone() :
      kind==='pad' ? lilyPad() :
      shadow ? new THREE.PlaneGeometry(2,2).rotateX(-Math.PI/2) :
      rock ? new THREE.IcosahedronGeometry(1,0) : plant(kind);
    const material = kind==='boulder' ? stoneMaterial() : shadow ? shade :
      rock || kind==='pad' ? new THREE.MeshLambertMaterial({vertexColors:kind==='pad'}) : leaves;
    const mesh = new THREE.InstancedMesh(geo,material,items.length);
    items.forEach(([x,y,z,w,h,d,yaw,color],i)=>{
      obj.position.set(x,y,z);
      obj.rotation.y = yaw;
      obj.scale.set(w,h,d);
      obj.updateMatrix();
      mesh.setMatrixAt(i,obj.matrix);
      if (!shadow) mesh.setColorAt(i,color);
    });
    mesh.receiveShadow = !shadow;
    if (kind==='pad') waterPreview.pads = mesh;
    r.scene.add(mesh);
  }
  return waterPreview;
}
