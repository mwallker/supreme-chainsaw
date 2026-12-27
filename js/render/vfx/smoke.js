import * as THREE from 'three';
import { mulberry32 } from '../../rng.js';
import { smokeVertex, smokeFragment } from '../shaders/smoke.glsl.js';

// March through a bounded volume above the showroom's flat clearing.
export function smokeVolume(renderer, mask, shared) {
  const random = mulberry32(519);
  const noise = new THREE.Data3DTexture(Uint8Array.from({length:32**3},()=>random()*256),32,32,32);
  noise.format = THREE.RedFormat;
  noise.wrapS = noise.wrapT = noise.wrapR = THREE.RepeatWrapping;
  noise.minFilter = noise.magFilter = THREE.LinearFilter;
  noise.needsUpdate = true;

  const uniforms = {
    ...shared, volumeNoise:{value:noise}, daylight:renderer.surf.ice.mesh.material.uniforms.daylight,
    plume:{value:false}, clock:{value:0}, source:{value:new THREE.Vector2()},
    density:{value:1}, opacity:{value:1}, brightness:{value:1}, height:{value:1},
  };
  const material = new THREE.ShaderMaterial({
    uniforms, transparent:true, depthWrite:false, depthTest:false, side:THREE.BackSide,
    defines:{ STEPS:renderer.lowPower ? 20 : 40 },
    vertexShader:smokeVertex,
    fragmentShader:mask + smokeFragment
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2,1,2).translate(0,.5,0),material);
  mesh.visible = false;
  mesh.name = 'Effects/Smoke';
  renderer.scene.add(mesh);
  let active = false;
  return {
    select(preset,x,z,radius) {
      active = preset?.volume === true;
      mesh.visible = active;
      uniforms.plume.value = preset?.to === 'smoke';
      mesh.position.set(x,0,z);
      mesh.scale.set(radius,1,radius);
    },
    update(seconds,values) {
      if (!active) return;
      uniforms.source.value.set(values.x,values.z);
      uniforms.clock.value = seconds*values.speed;
      uniforms.height.value = mesh.scale.y = values.height*(uniforms.plume.value ? 3.05 : 1.72)*Math.sqrt(values.intensity);
      mesh.visible = values.intensity > 0;
      uniforms.opacity.value = 1-values.transparency;
      uniforms.density.value = values.intensity*values.density;
      uniforms.brightness.value = values.brightness;
    }
  };
}
