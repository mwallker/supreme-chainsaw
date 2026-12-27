import * as THREE from 'three';
import { chimneySmokeVertex, chimneySmokeFragment } from '../shaders/chimney-smoke.glsl.js';

/** A thin column of chimney smoke, drawn as soft puffs that rise, widen and lean with the wind. */
export function chimneySmoke(count=11) {
  const corner = [], puff = [], index = [];
  for (let i=0;i<count;i++) {
    for (const [x,y] of [[-1,-1],[1,-1],[1,1],[-1,1]]) { corner.push(x,y,0); puff.push(i/count,(i*.618)%1); }
    index.push(i*4,i*4+1,i*4+2,i*4,i*4+2,i*4+3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(corner,3));
  geometry.setAttribute('puff',new THREE.Float32BufferAttribute(puff,2));
  geometry.setIndex(index);
  const uniforms = {seconds:{value:0}, daylight:{value:1}};
  const material = new THREE.ShaderMaterial({uniforms, transparent:true, depthWrite:false,
    vertexShader:chimneySmokeVertex,
    fragmentShader:chimneySmokeFragment});
  const mesh = new THREE.Mesh(geometry,material);
  mesh.frustumCulled = false;
  return {mesh, uniforms, dispose() { mesh.removeFromParent(); geometry.dispose(); material.dispose(); }};
}
