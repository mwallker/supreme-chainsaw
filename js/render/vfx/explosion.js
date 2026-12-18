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
  const count = lowPower ? 10 : 16;
  const clouds = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { age, noiseMap, hot, edge },
    vertexShader: `
      varying vec2 p;
      varying float seed;
      void main() {
        p = position.xy;
        seed = float(gl_InstanceID) * 13.73;
        vec4 center = modelViewMatrix * instanceMatrix[3];
        center.xy += p * vec2(1., .48) * length(modelViewMatrix[0].xyz) * instanceMatrix[0].x;
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader: `
      uniform sampler2D noiseMap;
      uniform float age;
      uniform vec3 hot, edge;
      varying vec2 p;
      varying float seed;
      void main() {
        vec2 uv = (p - vec2(0.,age*1.6)) * .035 + seed;
        vec2 warp = texture2D(noiseMap, uv).rg - .5;
        float grain = texture2D(noiseMap, uv*3.1 + warp*.018).r;
        float depth = .73 - length(p + warp*.35) + .23*(grain-.5);
        float heat = depth + .63 - age*2.35 + .1*sin(seed);
        vec3 soot = mix(vec3(.026,.019,.022), vec3(.24,.205,.18), clamp(.43+p.y*.4+warp.x*.6,0.,1.));
        vec3 flame = mix(edge, hot, smoothstep(.1,.55,heat));
        flame = mix(flame, vec3(1.,.98,.8), smoothstep(.58,.93,heat));
        vec3 rgb = mix(soot, flame, smoothstep(-.19,.12,heat));
        float alpha = smoothstep(0.,.21,depth-age*age*.59)*(1.-smoothstep(.42,1.,age));
        gl_FragColor = vec4(rgb,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }), count);
  clouds.frustumCulled = false;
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
    for (let i = 0; i < count; i++) {
      const a = i*2.4 + t*.65;
      const h = i/count;
      const reach = spread * (1.05 - .42*h) * (.93 + .14*Math.sin(i*17)) + t*.23;
      const size = (.14 + .31*spread + h*.1) * (1 + .21*Math.cos(i*13));
      pose.position.set(Math.cos(a)*reach, .07 + spread*(.04+h*h*.08) + t*(.04+h*.04), Math.sin(a)*reach);
      // The billboard shader reads only translation and uniform scale.
      pose.matrix.makeScale(size,size,size).setPosition(pose.position);
      clouds.setMatrixAt(i,pose.matrix);
    }
    clouds.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < sparks.count; i++) {
      const a = i*2.4;
      const speed = 1.45 + .83*Math.sin(i*37);
      const vertical = .42 + .3*Math.cos(i*19);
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
