import * as THREE from 'three';

// A grey floor and nothing else, so that an effect can be judged by itself.
export function dressEmpty(r) {
  r.water.visible = false;
  r.terrain.material.dispose();
  r.terrain.material = new THREE.MeshLambertMaterial({color:0x77787a});
  return {
    updateShadows() {},
    dispose() { r.terrain.material.dispose(); },
  };
}
