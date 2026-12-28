import * as THREE from 'three';
import { blastMarkVertex, blastMarkFragment, lickVertex, lickFragment, blastCloudVertex, blastCloudFragment } from '../shaders/explosion.glsl.js';

// As in the freeze transition, the front crosses a fixed field. Only the
// arrival time and cooling affect coverage. The grain never moves.
function scorch(origin, noiseMap, age) {
  const mark = new THREE.Mesh(new THREE.PlaneGeometry(2,2).rotateX(-Math.PI/2),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false,
      uniforms: { noiseMap, age, seed: { value: new THREE.Vector2(origin.x, origin.z) } },
      vertexShader: blastMarkVertex,
      fragmentShader: blastMarkFragment
    }));
  mark.renderOrder = -3.6; // on the ground, under surfaces and waterfalls
  return mark;
}

// Small fires thrown out around the burst. They go out with the effect, so they
// never read as burning ground.
function licks(origin, noiseMap, age, thick, colors, count) {
  const fires = new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1).translate(0,.5,0), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { noiseMap, age, thick, ...colors },
    vertexShader: lickVertex,
    fragmentShader: lickFragment
  }), count);
  const spot = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    const a = i*2.4 + origin.x + .8*Math.sin(i*5.1), reach = (i%4 ? .88 : .5) + .26*Math.abs(Math.sin(i*4.7 + origin.z)), size = .11 + .15*Math.pow(Math.sin(i*2.9), 2);
    fires.setMatrixAt(i, spot.makeScale(size,size,size).setPosition(Math.cos(a)*reach, 0, Math.sin(a)*reach));
  }
  fires.frustumCulled = false;
  fires.renderOrder = -.5; // under the smoke and the fireball
  return fires;
}

// One clock drives the pressure front, rolling pockets of flame and ballistic
// sparks. All positions are relative to the impact radius, in world space.
export function explosion(origin, radius, poison, noiseMap, lowPower, fx = {}, sky = 1) {
  const tune = (k) => fx[k] ?? 1; // live sliders (see settings.js)
  const mesh = new THREE.Group();
  mesh.position.copy(origin);
  mesh.scale.setScalar(radius + 0.6);
  const age = { value: 0 }, thick = { value: .5 }, smoke = { value: 1 }, size = { value: .9 };
  const dust = { value: 1 };
  const body = { value: new THREE.Color(poison ? '#91da28' : '#ff9417') };
  const hot = { value: new THREE.Color(poison ? '#dcff5c' : '#ffdc6e') };
  const edge = { value: new THREE.Color(poison ? '#459d28' : '#ec5a0e') };

  if (!poison) mesh.add(scorch(origin, noiseMap, age));
  const clouds = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2., 2.8).translate(0,1.,0), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    defines: { STEPS: lowPower ? 40 : 72, POISON: poison ? 1 : 0 },
    uniforms: { age, noiseMap, hot, body, edge, dust, thick, size, smoke, sky: { value: sky },
      seed: { value: new THREE.Vector3(origin.x*3.7 % 19, origin.y, origin.z*5.3 % 23) } },
    vertexShader: blastCloudVertex,
    fragmentShader: blastCloudFragment
  }));
  const sparks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1),
    new THREE.MeshBasicMaterial({ color: hot.value, transparent: true, depthWrite: false, blending: poison ? THREE.AdditiveBlending : THREE.NormalBlending }),
    lowPower ? 12 : 26);
  sparks.frustumCulled = false;
  sparks.renderOrder = 4;
  mesh.add(clouds, sparks);
  // Only the poison burst throws anything solid: drops of its liquid.
  const drops = poison && new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8),
    new THREE.MeshStandardMaterial({ transparent: true, color: '#8bb92d', roughness: .19 }), lowPower ? 10 : 24);
  if (drops) {
    drops.frustumCulled = false;
    drops.renderOrder = 3;
    mesh.add(drops);
  }
  if (!poison) mesh.add(licks(origin, noiseMap, age, thick, { hot, body, edge }, lowPower ? 5 : 9));

  const pose = new THREE.Object3D();
  const tangent = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  function update(t) {
    age.value = t;
    smoke.value = Math.min(2, tune('blastSmoke'));
    thick.value = tune('blastDensity'); size.value = tune('blastSize');
    dust.value = tune('blastDust');
    if (drops) {
      const amount = tune('blastDebris');
      for (let i = 0; i < drops.count; i++) {
        const a = i*2.4 + 1, speed = 1.1 + .85*Math.abs(Math.sin(i*5));
        const vy = 1.4 + 1.2*Math.abs(Math.cos(i*13)), u = Math.max(0, t - .035 - (i%4)*.014);
        const y = .1 + vy*u - 3.4*u*u, on = u > 0 && y > .02 && i < drops.count*Math.min(1, amount/1.5);
        const z = on ? .015 + .021*Math.abs(Math.sin(i*17)) : 0;
        pose.position.set(Math.cos(a)*speed*u*1.45, Math.max(y, 0), Math.sin(a)*speed*u*1.45);
        pose.rotation.set(u*9 + i, u*7, i);
        pose.scale.set(z*.78, z, z*.78);
        pose.updateMatrix(); drops.setMatrixAt(i, pose.matrix);
      }
      drops.instanceMatrix.needsUpdate = true;
    }
    if (!poison) sparks.material.color.copy(hot.value).lerp(edge.value, Math.min(1, t*5)).multiplyScalar(1.5);
    sparks.material.opacity = 1 - THREE.MathUtils.smoothstep(t, poison ? .18 : .5, poison ? .75 : 1);
    const sparkN = sparks.count*Math.min(1, tune('blastSparks')/1.2);
    for (let i = 0; i < sparks.count; i++) {
      const a = i*2.4;
      const speed = (poison ? 1.04 : 1.38) + .52*Math.sin(i*37);
      const vertical = (poison ? .8 : 1.24) + .6*Math.cos(i*19);
      const u = Math.max(0,t - (i%5)*.021);
      const drag = poison ? 5 : 8;
      const reach = speed*(1 - Math.exp(-drag*u));
      const dy = vertical - 4.8*u;
      const dx = speed*drag*Math.exp(-drag*u);
      const width = (.006 + .003*Math.cos(i)) * (1-t);
      pose.position.set(Math.cos(a)*reach, .13 + u*(vertical-2.4*u), Math.sin(a)*reach);
      tangent.set(Math.cos(a)*dx, dy, Math.sin(a)*dx).normalize();
      pose.quaternion.setFromUnitVectors(up,tangent);
      pose.scale.set(width, width*(1.6+8*Math.exp(-9*u)), width);
      if (!poison && i%2) {
        // Every other spark is a slow ember, carried up over the blast by the heat.
        const out = .25 + .75*Math.abs(Math.sin(i*7)), sway = .06*Math.sin(9*t + i);
        const flake = (.008 + .004*Math.sin(i*3))*(1 - THREE.MathUtils.smoothstep(t, .55, .98));
        pose.position.set(Math.cos(a)*out*(1 - Math.exp(-7*u)) + sway,
          .15 + (.75 + .5*Math.cos(i*5))*(1 - Math.exp(-4*u)) + .35*u, Math.sin(a)*out*(1 - Math.exp(-7*u)) - sway);
        pose.rotation.set(5*t + i, 3*t, i);
        pose.scale.set(flake, flake*1.7, flake*.5);
      }
      if (i >= sparkN || pose.position.y < 0 || (t < .021*(i%5))) pose.scale.setScalar(0);
      pose.updateMatrix();
      sparks.setMatrixAt(i,pose.matrix);
    }
    sparks.instanceMatrix.needsUpdate = true;
  }

  return { mesh, update };
}
