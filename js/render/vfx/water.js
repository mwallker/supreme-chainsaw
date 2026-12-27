import * as THREE from 'three';
import { puddleHead, puddleSurface } from '../shaders/water.glsl.js';

// Retain scene lighting, shadows and fog on puddles. Open water is painted by river.js.
export function shadeWater(material, clock) {
  material.customProgramCacheKey = () => 'water-puddle';
  material.onBeforeCompile = shader => {
    shader.uniforms.waterTime = clock;
    shader.vertexShader = 'varying vec2 waterPos;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nwaterPos = (modelMatrix*vec4(position,1.0)).xz;'
    );
    shader.fragmentShader = puddleHead + shader.fragmentShader.replace('#include <normal_fragment_begin>', puddleSurface);
  };
  return material;
}

// One instanced burst. Sample the ballistic path from the strike clock so
// pause, replay and frame-rate changes keep the spray aligned with the wake.
export function waterSpray(origin, seed) {
  const mesh = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(1),
    new THREE.MeshBasicMaterial({ color: '#b8faff', toneMapped: false }),
    22
  );
  mesh.position.copy(origin);
  mesh.frustumCulled = false;
  const drop = new THREE.Object3D();
  const drops = Array.from({length:mesh.count}, (_,i) => {
    const a = i*2.4 + seed*0.001;
    const speed = 1.65 + 0.87*Math.sin(5.3*i);
    return { x:Math.cos(a)*speed, z:Math.sin(a)*speed, y:2.55+0.94*Math.cos(3.7*i), size:0.029+0.012*Math.sin(2.1*i) };
  });
  function update(k) {
    const t = k*0.72;
    drops.forEach(({x,y,z,size},i) => {
      const height = t*(y-4.9*t);
      const width = size*Math.min(1,Math.max(0,height)*10);
      drop.position.set(x*t,height,z*t);
      drop.scale.set(width,width*1.65,width);
      drop.rotation.set(0,0,t*5+i);
      drop.updateMatrix();
      mesh.setMatrixAt(i,drop.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }
  return { mesh, update };
}
