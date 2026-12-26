import * as THREE from 'three';

// Draw tapered branching fractures once. Wrapping each stroke keeps the
// lines continuous at texture boundaries and across adjacent ice tiles.
let fractures;
export function fractureMap() {
  if (fractures) return fractures;
  const canvas = document.createElement('canvas');
  const side = canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  ctx.fillRect(0,0,side,side);
  let seed = 7241;
  const random = () => (seed = Math.imul(seed,1664525)+1013904223 >>> 0)/4294967296;
  ctx.lineCap = 'round';
  function split(x,y,angle,length,width) {
    const steps = Math.ceil(length/32);
    for (let i=0;i<steps;i++) {
      const dir = angle+(random()-0.5)*0.82;
      const dx = Math.cos(dir)*length/steps, dy = Math.sin(dir)*length/steps;
      ctx.lineWidth = width*(1-i/steps)+0.4;
      ctx.beginPath();
      for (const ox of [0,x<side/2 ? side : -side]) {
        for (const oy of [0,y<side/2 ? side : -side]) {
          ctx.moveTo(x+ox,y+oy);
          ctx.lineTo(x+dx+ox,y+dy+oy);
        }
      }
      ctx.stroke();
      x = (x+dx+side)%side;
      y = (y+dy+side)%side;
      if (width>1.3 && random()<0.28) {
        split(x,y,dir+(random()<0.5 ? -1 : 1)*(0.48+random()),length*0.33,width*0.48);
      }
    }
  }
  ctx.strokeStyle = '#fff';
  for (let i=0;i<12;i++) {
    const x = (i%4+random())*side/4, y = (Math.floor(i/4)+random())*side/3;
    const a = random()*6.28;
    for (let j=0;j<3;j++) split(x,y,a+j*2.09,85+random()*240,1.3+random()*2);
  }
  fractures = new THREE.CanvasTexture(canvas);
  fractures.wrapS = fractures.wrapT = THREE.RepeatWrapping;
  return fractures;
}

export function iceMaterial(noiseMap) {
  return new THREE.ShaderMaterial({
    defines:{ PAINTED_ICE:1 },
    transparent:true, depthWrite:false, vertexColors:true, toneMapped:false,
    polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2,
    uniforms:{ noiseMap, cracks:{value:fractureMap()}, daylight:{value:1} },
    vertexShader:`
      varying vec3 world;
      varying float mask;
      void main() {
        world = position;
        mask = color.a;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);
      }`,
    fragmentShader:`
      varying vec3 world;
      varying float mask;
      uniform sampler2D noiseMap, cracks;
      uniform float daylight;
      vec2 grain(vec2 p) {
        return texture2D(noiseMap,(p+0.5)/128.0).rg;
      }
      void main() {
        vec2 p = world.xz;
        vec3 view = normalize(cameraPosition-world);
        vec2 dust = grain(p*28.0);
        vec2 warp = grain(p*4.2)-0.5;
        float depth = mask+0.34*warp.x+0.29*(dust.x-0.5);
        // Fractures at the surface stay fixed. Blue strata and submerged
        // fissures shift with the view to suggest thickness.
        vec2 bed = p-view.xz*0.094;
        float deep = texture2D(cracks,bed*0.23).r;
        float seam = texture2D(cracks,p*0.23).r;
        vec2 layers = grain(bed*1.65+0.32*warp);
        float strata = layers.x*0.65+layers.y*0.35;
        vec3 blue = mix(vec3(0.026,0.22,0.49),vec3(0.17,0.74,0.87),strata);
        blue += vec3(0.02,0.095,0.12)*smoothstep(0.48,0.53,strata);
        blue += deep*vec3(0.02,0.25,0.33);
        vec2 uv = vec2(dot(p,vec2(0.57,0.82)),dot(p,vec2(-0.82,0.57)));
        vec2 sky = grain(uv*vec2(4.3,0.84)+view.xz*1.5+warp*0.11);
        float glint = smoothstep(0.65,0.69,sky.r)*smoothstep(0.2,0.75,sky.g);
        blue += vec3(0.18,0.24,0.26)*(glint+0.8*(1.0-view.y));
        float rime = 1.0-smoothstep(0.35,0.98,depth+0.35*warp.y);
        float frost = max(rime,0.53*smoothstep(0.71,0.91,dust.y+0.42*warp.x));
        #ifdef PAINTED_ICE
          // Soften the cyan in the ice body without dulling frost and fractures.
          float luma = dot(blue,vec3(0.2126,0.7152,0.0722));
          blue = mix(blue,vec3(luma),0.22);
        #endif
        vec3 color = mix(blue,vec3(0.75,0.97,1.0),frost);
        color = mix(color,vec3(0.96,1.0,1.0),min(1.0,seam*1.6));
        gl_FragColor = vec4(color*mix(vec3(0.39,0.52,0.76),vec3(1.0),daylight),
                            smoothstep(0.10,0.27,depth)*min(1.0,0.84+0.13*frost+0.15*seam));
      }`
  });
}

// Cut a translucent prism with an uneven crown. Shorter crystals grow
// outwards at the foot of the shell, all in the same draw.
function crystalGeometry(shell, box = false) {
  const vertices = [], corners = [];
  function prism(x,z,radius,h,lean,sides,phase) {
    const body = shell && radius === 1;
    const ring = (r,y) => Array.from({length:sides},(_,i) => {
      const a = i*2*Math.PI/sides+phase;
      if (body && box) {
        // Chamfer the corners without cutting through a rectangular lid.
        const reach = 0.96/Math.max(Math.abs(Math.cos(a)),Math.abs(Math.sin(a)));
        return [reach*Math.cos(a),y*(1+0.03*Math.sin(i)),reach*Math.sin(a)];
      }
      const rise = y*(1+(body ? 0.125 : 0.085)*Math.sin(7.3*i+phase));
      if (body) r *= 1+0.085*Math.cos(4.6*i+2*y);
      return [x+radius*r*Math.cos(a)+lean*rise*Math.cos(phase),h*rise,
              z+radius*r*Math.sin(a)+lean*rise*Math.sin(phase)];
    });
    const base = ring(0.89,0), waist = ring(1,0.29), top = ring(body ? 0.96 : 0.76,body ? 0.77 : 0.61);
    const tip = [x+lean*Math.cos(phase)+radius*(body ? -0.39 : 0.21),h,z+lean*Math.sin(phase)+(body ? 0.23 : 0)];
    for (let i=0;i<sides;i++) {
      const j = (i+1)%sides;
      for (const [a,b] of [[base,waist],[waist,top]]) {
        vertices.push(...a[i],...b[i],...a[j],...a[j],...b[i],...b[j]);
        // Suppress the internal diagonal where two triangles form one face.
        corners.push(1,0,0, 1,1,0, 1,0,1, 1,0,1, 0,1,1, 0,0,1);
      }
      vertices.push(...top[i],...tip,...top[j]);
      corners.push(1,0,0, 0,1,0, 0,0,1);
    }
  }
  prism(0,0,1,1,0,box ? 12 : shell ? 8 : 5,box ? 0 : 0.19);
  if (shell) for (let i=0;i<7;i++) {
    const a = i*2.4;
    prism(0.84*Math.cos(a),0.84*Math.sin(a),0.19+0.06*Math.sin(i*7),0.31+0.20*Math.cos(i*5),0.38,5,a);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  // Barycentric coordinates give the facets a fine, antialiased edge.
  geo.setAttribute('corner',new THREE.Float32BufferAttribute(corners,3));
  geo.computeVertexNormals();
  return geo;
}

function crystalMaterial(alpha, shell = false) {
  return new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, toneMapped:false,
    defines:shell ? { ICE_SHELL:1 } : {},
    uniforms:{ alpha:{value:alpha}, cracks:{value:shell ? fractureMap() : null} },
    vertexShader:`
      varying vec2 offsetUV;
      varying vec3 local;
      varying vec3 bary;
      varying vec3 face;
      varying float height;
      attribute vec3 corner;
      void main() {
        // Vary the cut by fitted dimensions, stable while the actor moves.
        offsetUV = vec2(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz))*1.67;
        local = position;
        bary = corner;
        vec4 p = vec4(position,1.0);
        vec3 n = normal;
        #ifdef USE_INSTANCING
          p = instanceMatrix*p;
          mat3 m = mat3(instanceMatrix);
          n = m*(normal/max(vec3(0.000001),vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]))));
        #endif
        height = position.y;
        face = normalize(normalMatrix*n);
        gl_Position = projectionMatrix*modelViewMatrix*p;
      }`,
    fragmentShader:`
      uniform sampler2D cracks;
      uniform float alpha;
      varying vec2 offsetUV;
      varying vec3 local;
      varying vec3 bary;
      varying vec3 face;
      varying float height;
      void main() {
        float edge = 1.0-smoothstep(0.1,0.85,face.z);
        float light = dot(face,normalize(vec3(-0.45,0.77,0.4)));
        float frost = 1.0-smoothstep(0.03,0.32,height);
        vec3 ice = mix(vec3(0.12,0.47,0.86),vec3(0.53,0.91,1.0),0.5+light*0.5);
        ice = mix(ice,vec3(0.91,1.0,1.0),max(0.66*frost,smoothstep(0.6,0.9,light)));
        vec3 line = 1.0-smoothstep(vec3(0.0),max(fwidth(bary),vec3(0.0001)),bary);
        float glint = max(line.x,max(line.y,line.z))*(0.105+0.25*abs(light));
        ice = mix(ice,vec3(0.83,0.98,1.0),glint);
        #ifdef ICE_SHELL
          vec2 uv = vec2(local.x+0.64*local.z,local.y*2.5-local.z*0.45);
          float seam = texture2D(cracks,uv*0.14+offsetUV).r;
          float cap = smoothstep(0.70,0.96,height+0.095*local.x);
          float rim = max(edge,0.78*max(frost,cap));
          float streak = abs(fract(dot(uv,vec2(0.87,1.31))+0.55*face.x)-0.5);
          float shine = (1.0-smoothstep(0.015,0.06,streak))*max(0.0,light);
          glint *= 0.42;
          ice = mix(vec3(0.03,0.34,0.75),vec3(0.30,0.90,1.0),0.5+0.5*light);
          ice = mix(ice,vec3(0.84,0.99,1.0),clamp(glint+0.58*rim+shine+seam,0.0,1.0));
          gl_FragColor = vec4(ice,min(0.94,alpha*(0.34+0.57*rim+glint+0.62*seam+shine)));
        #else
          gl_FragColor = vec4(ice,alpha*min(1.0,0.43+0.35*edge+0.22*max(frost,abs(light))+glint));
        #endif
      }`
  });
}

export function iceChips() {
  return [crystalGeometry(false),crystalMaterial(0.94)];
}

const shellGeo = crystalGeometry(true);
const boxGeo = crystalGeometry(true,true);
shellGeo.userData.shared = boxGeo.userData.shared = true; // stays when a frozen thing goes
let shellMat;
export function frozenShell(target, box = false) {
  // Exclude the parent's world transform when a moving actor freezes.
  const local = target.clone();
  local.position.set(0,0,0);
  local.rotation.set(0,0,0);
  local.scale.setScalar(1);
  const bounds = new THREE.Box3().setFromObject(local);
  if (target.parent && !target.parent.isScene) {
    bounds.min.multiply(target.scale);
    bounds.max.multiply(target.scale);
  }
  const size = bounds.getSize(new THREE.Vector3());
  const shell = new THREE.Mesh(box ? boxGeo : shellGeo,shellMat ??= crystalMaterial(0.96,true));
  const width = box ? 0.59 : 0.75;
  shell.scale.set(size.x*width+0.04,size.y*(box ? 1.38 : 1.26),size.z*width+0.04);
  shell.position.set((bounds.min.x+bounds.max.x)/2,0,(bounds.min.z+bounds.max.z)/2);
  shell.renderOrder = 3;
  shell.raycast = () => {};
  return shell;
}

export function chillMotes(pool, actor, t) {
  const {x,y,z} = actor.g.position;
  for (let i=0;i<14;i++) {
    const k = (t*(0.43+0.07*(i%4))+i*0.39)%1;
    const a = i*2.4+1.3*k;
    const r = 0.28+0.13*Math.sin(i*7);
    const s = 0.032*Math.sin(Math.PI*k);
    pool.add(x+r*Math.cos(a),y+actor.h*(1.15-k),z+r*Math.sin(a),s,s*2,s,a,i%2 ? '#c8ffff' : '#66cdff',k*3);
  }
}

// A directed volley for the ray, an expanding crown for the nova.
// Each event owns its mesh and material, released by the FX clock.
export function frostCast(origin, target, radius) {
  const count = target ? 32 : 46;
  const mesh = new THREE.InstancedMesh(crystalGeometry(false),crystalMaterial(1),count);
  mesh.position.copy(origin);
  mesh.renderOrder = 4;
  mesh.frustumCulled = false;
  const pulse = new THREE.Mesh(
    new THREE.PlaneGeometry(2,2).rotateX(-Math.PI/2),
    new THREE.ShaderMaterial({
      transparent:true, depthWrite:false, toneMapped:false, side:target ? THREE.DoubleSide : THREE.FrontSide,
      uniforms:{age:{value:0}},
      vertexShader:`
        varying vec2 p;
        void main() {
          p = position.xz;
          gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);
        }`,
      fragmentShader:`
        varying vec2 p;
        uniform float age;
        void main() {
          float a = atan(p.y,p.x);
          float r = length(p)+0.024*sin(a*13.0)+0.017*sin(a*23.0);
          float rim = 1.0-smoothstep(0.006,0.046,abs(r-0.87));
          float spokes = pow(abs(cos(a*9.0+0.28*sin(a*7.0))),16.0)*(0.5+0.5*sin(13.0*a+r));
          float haze = (1.0-smoothstep(0.65,0.92,r))*(0.35+0.55*spokes);
          gl_FragColor = vec4(mix(vec3(0.22,0.76,1.0),vec3(0.93,1.0,1.0),rim+0.3*spokes),
                              (rim*0.87+haze)*(1.0-age));
        }`
    })
  );
  pulse.renderOrder = 3;
  const group = new THREE.Group();
  group.add(mesh,pulse);
  pulse.position.copy(target || origin);
  const transform = new THREE.Object3D();
  const axis = new THREE.Vector3(0,1,0);
  const delta = target?.clone().sub(origin);
  const dir = new THREE.Vector3();
  const beam = target && new THREE.Mesh(
    new THREE.CylinderGeometry(0.015,0.042,1,7).translate(0,0.5,0),
    new THREE.MeshBasicMaterial({color:'#bafaff', transparent:true, depthWrite:false,
      blending:THREE.AdditiveBlending, toneMapped:false})
  );
  if (beam) {
    beam.position.copy(origin);
    beam.quaternion.setFromUnitVectors(axis,dir.copy(delta).normalize());
    beam.renderOrder = 5;
    group.add(beam);
  }
  function update(k) {
    mesh.material.uniforms.alpha.value = 1-Math.pow(k,3);
    const spread = 1-Math.pow(1-k,3);
    pulse.material.uniforms.age.value = k;
    pulse.scale.setScalar((target ? 0.48 : radius*1.15)*spread);
    if (beam) {
      beam.scale.y = delta.length()*Math.min(1,spread*1.35);
      beam.material.opacity = 1-k*k;
      pulse.quaternion.copy(beam.quaternion);
    }
    for (let i=0;i<count;i++) {
      const a = i*2.4;
      const x = Math.cos(a), z = Math.sin(a);
      const size = 0.62+0.36*Math.sin(13*i);
      const shard = i%2 === 0;
      if (target && i<12) {
        const f = i ? (i*0.618+k*0.54)%1 : 0;
        transform.position.copy(delta).multiplyScalar(f*spread);
        const offset = i ? (0.055+0.12*size)*Math.sin(f*Math.PI) : 0;
        transform.position.y += offset*Math.sin(a+7*k);
        transform.position.z += offset*Math.cos(a+7*k);
        dir.copy(delta).normalize();
        const width = (i ? 0.03*size : 0.078)*(1-k*k);
        transform.scale.set(width,delta.length()*spread*(i ? 0.13*size : 1),width);
      } else {
        const u = target ? Math.max(0,(k-0.18)/0.82) : k;
        const distance = target ? 0.68*u : radius*(0.58+0.44*size)*spread;
        transform.position.set(distance*x,shard ? 0 : 2.8*u*(1-u)*size,distance*z);
        dir.set(x*0.55,0.65+0.4*size,z*0.55).normalize();
        if (target) {
          dir.set(x,Math.sin(i*7.7),z).normalize();
          transform.position.copy(delta).addScaledVector(dir,distance);
        }
        const width = (shard ? 0.13 : 0.055)*size*Math.sin(Math.PI*u)*(target ? 0.56 : 1);
        transform.scale.set(width,width*(shard ? 6.5 : 2.5),width);
      }
      transform.quaternion.setFromUnitVectors(axis,dir);
      transform.updateMatrix();
      mesh.setMatrixAt(i,transform.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  return {mesh:group,update};
}
