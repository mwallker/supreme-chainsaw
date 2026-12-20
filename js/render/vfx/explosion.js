import * as THREE from 'three';

// One clock drives the pressure front, rolling pockets of flame and ballistic
// sparks. All positions are relative to the impact radius, in world space.
export function explosion(origin, radius, poison, noiseMap, lowPower, fx = {}) {
  const tune = (k) => fx[k] ?? 1; // live sliders (see settings.js)
  const mesh = new THREE.Group();
  mesh.position.copy(origin);
  mesh.scale.setScalar(radius + 0.6);
  const age = { value: 0 }, thick = { value: .5 }, smoke = { value: 1 }, size = { value: .9 };
  const hot = { value: new THREE.Color(poison ? '#dcff5c' : '#ffcc35') };
  const edge = { value: new THREE.Color(poison ? '#459d28' : '#ed410d') };

  // March a single volume so the rolling front and the core blend at every angle.
  const clouds = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2., 2.8).translate(0,1.,0), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    defines: { STEPS: lowPower ? 56 : 112 },
    uniforms: { age, noiseMap, hot, edge, thick, size, smoke },
    vertexShader: `
      varying vec3 entry, direction;
      void main() {
        entry = position;
        direction = (modelMatrix * vec4(position,1.)).xyz - cameraPosition;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      uniform sampler2D noiseMap;
      uniform float age, thick, size, smoke;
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
        vec3 exitDist = (vec3(1.4,1.,1.4)-sign(ray)*(entry-vec3(0.,1.,0.)))/max(abs(ray),vec3(.00001));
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
          // A fireball that swells and climbs off the ground, cooling into a rolling smoke head.
          float lift = 1.-exp(-3.2*age);
          vec3 bc = vec3(0.,.2+.62*lift,0.);
          float ball = (.27+.34*sqrt(age))*size-length((q-bc)*vec3(1.,.85,1.))-.3*age*age;
          float d = max(max(rim,core),ball)+.43*n;
          float density = smoothstep(-.04,.14,d)*smoothstep(0.,.055,q.y+.02);
          density *= max(1.-smoothstep(front+width,front+width+.18,r), smoothstep(.0,.2,.7-length(q-vec3(0.,.2+.62*lift,0.))));
          float heat = d*1.8+.39+.2*(1.-smoothstep(0.,.35,age))-1.35*age+.55*n-.35*smoothstep(.2,1.1,q.y)*age;
          vec3 flame = mix(edge,hot,smoothstep(.04,.53,heat));
          flame = mix(flame,vec3(1.,.98,.8),smoothstep(.55,.93,heat));
          vec3 soot = vec3(.12,.095,.09)*(.65+q.y+n*.6);
          vec3 rgb = mix(soot,flame,smoothstep(-.24,.04,heat));
          rgb *= 1.+.7*smoothstep(.3,.9,heat)*(1.-age);
          float a = 1.-exp(-density*segment*26.*thick*mix(smoke,1.,smoothstep(-.24,.04,heat)));
          sum += (1.-sum.a)*vec4(rgb,1.)*a;
          if(sum.a>.99) break;
        }
        gl_FragColor = vec4(sum.rgb/max(sum.a,.0001),sum.a*(1.-smoothstep(.55,.99,age)));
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
  // dust shock ring, rolling smoke puffs and ballistic debris
  const dust = new THREE.Mesh(new THREE.RingGeometry(.7, 1, 72).rotateX(-Math.PI/2),
    new THREE.MeshBasicMaterial({ color: poison ? '#7fa04a' : '#9a8468', transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  const puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: poison ? '#3d4a2a' : '#3a3532', transparent: true, depthWrite: false }), lowPower ? 8 : 18);
  puffs.frustumCulled = false;
  const debris = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial({ color: poison ? '#2c3a1e' : '#2a2320' }), lowPower ? 10 : 24);
  debris.frustumCulled = false;
  mesh.add(ring, dust, clouds, sparks, puffs, debris);

  const pose = new THREE.Object3D();
  const tangent = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  function update(t) {
    age.value = t;
    smoke.value = Math.min(2, tune('blastSmoke'));
    thick.value = tune('blastDensity'); size.value = tune('blastSize');
    const dustAmt = tune('blastDust'), sw = 1 - Math.pow(1 - Math.min(1, t*1.6), 3);
    dust.scale.setScalar(.15 + sw*1.05);
    dust.material.opacity = Math.max(0, .5*(1 - t*1.7))*Math.min(1, dustAmt);
    dust.visible = dustAmt > 0 && dust.material.opacity > .01;
    const smokeAmt = tune('blastSmoke');
    puffs.material.opacity = Math.min(1, smokeAmt)*.32*smoothstep(.12, .35, t)*(1 - smoothstep(.55, 1, t));
    for (let i = 0; i < puffs.count; i++) {
      const u = Math.max(0, t - .06 - (i%6)*.025), a = i*2.4, rr = .18 + .5*(1 - Math.exp(-3*u))*(.5 + .5*Math.abs(Math.sin(i*5)));
      const s = (.1 + .14*Math.abs(Math.sin(i*3)))*(.5 + 1.5*Math.sqrt(u))*(i < puffs.count*Math.min(1, smokeAmt/1.2) ? 1 : 0);
      pose.position.set(Math.cos(a)*rr, .12 + u*(.9 + .7*Math.abs(Math.cos(i*7))), Math.sin(a)*rr);
      pose.quaternion.identity();
      pose.scale.setScalar(t < .06 ? 0 : s);
      pose.updateMatrix(); puffs.setMatrixAt(i, pose.matrix);
    }
    puffs.instanceMatrix.needsUpdate = true;
    const debrisAmt = tune('blastDebris');
    for (let i = 0; i < debris.count; i++) {
      const a = i*2.9 + 1, speed = .9 + .9*Math.abs(Math.sin(i*11)), vy = 1.4 + 1.2*Math.abs(Math.cos(i*13)), u = Math.min(t*1.3, .9);
      const y = .1 + vy*u - 3.4*u*u, on = y > .02 && i < debris.count*Math.min(1, debrisAmt/1.5);
      pose.position.set(Math.cos(a)*speed*u*1.2, Math.max(y, 0), Math.sin(a)*speed*u*1.2);
      pose.rotation.set(u*9 + i, u*7, i);
      const z = on ? .02 + .018*Math.abs(Math.sin(i*17)) : 0;
      pose.scale.set(z, z*.7, z*1.3);
      pose.updateMatrix(); debris.setMatrixAt(i, pose.matrix);
    }
    debris.instanceMatrix.needsUpdate = true;
    pose.rotation.set(0, 0, 0);
    const spread = 1 - Math.pow(Math.max(0, 1 - t*4), 3);
    ring.scale.setScalar(.12 + spread*.88 + t*.55);
    ring.material.opacity = Math.max(0, .86 - t*2.4);
    const sparkN = sparks.count*Math.min(1, tune('blastSparks')/1.2);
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
      if (i >= sparkN || pose.position.y < 0 || (t < .021*(i%5))) pose.scale.setScalar(0);
      pose.updateMatrix();
      sparks.setMatrixAt(i,pose.matrix);
    }
    sparks.instanceMatrix.needsUpdate = true;
  }
  function smoothstep(a, b, x) { const k = Math.min(1, Math.max(0, (x - a)/(b - a))); return k*k*(3 - 2*k); }
  return { mesh, update };
}
