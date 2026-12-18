import * as THREE from 'three';

// One clock drives the pressure front, rolling pockets of flame and ballistic
// sparks. All positions are relative to the impact radius, in world space.
export function explosion(origin, radius, poison, noiseMap, lowPower) {
  const mesh = new THREE.Group();
  mesh.position.copy(origin);
  mesh.scale.setScalar(radius + 0.6);
  const age = { value: 0 };
  const hot = { value: new THREE.Color(poison ? '#dcff5c' : '#ffcc35') };
  const edge = { value: new THREE.Color(poison ? '#459d28' : '#ed410d') };

  // March a single volume so the rolling front and the core blend at every angle.
  const clouds = new THREE.Mesh(new THREE.BoxGeometry(2.8, .8, 2.8).translate(0,.4,0), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    defines: { STEPS: lowPower ? 56 : 112 },
    uniforms: { age, noiseMap, hot, edge },
    vertexShader: `
      varying vec3 entry, direction;
      void main() {
        entry = position;
        direction = (modelMatrix * vec4(position,1.)).xyz - cameraPosition;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      uniform sampler2D noiseMap;
      uniform float age;
      uniform vec3 hot, edge;
      varying vec3 entry, direction;
      float noise3(vec3 p) {
        vec3 f = fract(p);
        f = f*f*(3.-2.*f);
        vec2 shift = vec2(37.,17.);
        vec2 uv = floor(p.xy)+f.xy+shift*floor(p.z)+.5;
        return mix(texture2D(noiseMap,uv/128.).r,texture2D(noiseMap,(uv+shift)/128.).r,f.z)-.5;
      }
      void main() {
        vec3 ray = normalize(direction);
        vec3 exitDist = (vec3(1.4,.4,1.4)-sign(ray)*(entry-vec3(0.,.4,0.)))/max(abs(ray),vec3(.00001));
        float spread = 1.-pow(max(0.,1.-age*2.35),3.);
        float front = .78*spread+.21*age;
        float width = .18+.21*spread-.13*age;
        // Clip the ray to the expanding cylinder. Grazing views need more
        // samples than overhead views for the same distance between samples.
        float radius = front+width+.18;
        float aa = max(dot(ray.xz,ray.xz),.000001);
        float b = dot(entry.xz,ray.xz);
        float disc = b*b-aa*(dot(entry.xz,entry.xz)-radius*radius);
        if(disc<=0.) discard;
        float start = max(0.,(-b-sqrt(disc))/aa);
        float end = min(min(exitDist.x,min(exitDist.y,exitDist.z)),(-b+sqrt(disc))/aa);
        if(end<=start) discard;
        float stepSize = 3.0/float(STEPS);
        float scale = .55+.66*spread+.47*age;
        // Filter out noise finer than the spacing along this ray.
        float spacing = stepSize*length(vec3(ray.xz/scale,abs(ray.y)+.35*length(ray.xz)));
        const float billowFrequency = 7.2;
        const float detailFrequency = 14.;
        float detail = 1.-smoothstep(.42,1.1,spacing*detailFrequency);
        float fine = 1.-smoothstep(.42,1.1,spacing*21.);
        vec4 sum = vec4(0.);
        for(int i=0;i<STEPS;i++){
          float travel = start+float(i)*stepSize;
          if(travel>=end) break;
          float segment = min(stepSize,end-travel);
          vec3 q = entry+ray*(travel+.5*segment);
          float r = length(q.xz);
          // Carry the turbulence outward with the flame, curling over its leading edge.
          vec3 p = q;
          p.xz /= scale;
          p.y += .35*r-.6*age;
          float billow = noise3(p*billowFrequency+3.);
          float n = billow+.45*detail*noise3(p*detailFrequency+.5*billow+age);
          if(fine>0.) n += .14*fine*noise3(p*21.+.4*n);
          float rim = width-length(vec2(r-front-.18*billow,q.y-.105-.23*billow));
          float core = .37-length(vec2(.28*r,q.y-.09))-.53*age;
          float d = max(rim,core)+.43*n;
          float density = smoothstep(-.04,.14,d)*smoothstep(0.,.055,q.y+.02);
          density *= 1.-smoothstep(front+width,front+width+.18,r);
          float heat = d*1.8+.39-1.52*age+.55*n;
          vec3 flame = mix(edge,hot,smoothstep(.04,.53,heat));
          flame = mix(flame,vec3(1.,.98,.8),smoothstep(.55,.93,heat));
          vec3 soot = vec3(.12,.095,.09)*(.65+q.y+n*.6);
          vec3 rgb = mix(soot,flame,smoothstep(-.24,.04,heat));
          float a = 1.-exp(-density*segment*13.);
          sum += (1.-sum.a)*vec4(rgb,1.)*a;
          if(sum.a>.99) break;
        }
        gl_FragColor = vec4(sum.rgb/max(sum.a,.0001),sum.a*(1.-smoothstep(.43,.98,age)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  const ring = new THREE.Mesh(new THREE.RingGeometry(.94, 1, 72).rotateX(-Math.PI/2),
    new THREE.MeshBasicMaterial({ color: hot.value, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  const sparks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1),
    new THREE.MeshBasicMaterial({ color: hot.value, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    lowPower ? 28 : 64);
  sparks.frustumCulled = false;
  sparks.renderOrder = 2;
  mesh.add(ring, clouds, sparks);

  const pose = new THREE.Object3D();
  const tangent = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  function update(t) {
    age.value = t;
    const spread = 1 - Math.pow(Math.max(0, 1 - t*4), 3);
    ring.scale.setScalar(.12 + spread*.88 + t*.55);
    ring.material.opacity = Math.max(0, .86 - t*2.4);
    for (let i = 0; i < sparks.count; i++) {
      const a = i*2.4;
      const speed = 1.45 + .83*Math.sin(i*37);
      const vertical = .8 + .6*Math.cos(i*19);
      const u = Math.max(0,t - (i%5)*.021);
      const reach = speed*(1 - Math.exp(-5*u));
      const dy = vertical - 4.8*u;
      const dx = speed*5*Math.exp(-5*u);
      const width = (.009 + .006*Math.cos(i)) * (1-t);
      pose.position.set(Math.cos(a)*reach, .13 + u*(vertical-2.4*u), Math.sin(a)*reach);
      tangent.set(Math.cos(a)*dx, dy, Math.sin(a)*dx).normalize();
      pose.quaternion.setFromUnitVectors(up,tangent);
      pose.scale.set(width, width*(1.6+17*Math.exp(-9*u)), width);
      if (pose.position.y < 0 || (t < .021*(i%5))) pose.scale.setScalar(0);
      pose.updateMatrix();
      sparks.setMatrixAt(i,pose.matrix);
    }
    sparks.instanceMatrix.needsUpdate = true;
  }
  return { mesh, update };
}
