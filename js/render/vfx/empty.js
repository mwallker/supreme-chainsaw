import * as THREE from 'three';
import { hx, hz } from '../../sim/hex.js';
import { stage } from './biomes.js';

// A grey floor and a few grey solids for scale and shadow. Nothing here moves,
// and everything stands clear of the stage so no effect touches it.
export function dressEmpty(r) {
  r.p.tuft.mesh.visible = r.p.flower.mesh.visible = false;
  r.water.visible = false;
  r.terrain.material.dispose();
  r.terrain.material = new THREE.MeshLambertMaterial({color:0x77787a});
  const root = new THREE.Group();
  root.position.set(hx(stage.x,stage.y),0,hz(stage.x,stage.y));
  const grey = new THREE.MeshLambertMaterial({color:0x96979a});
  for (const [geometry,x,y,z,turn] of [
    [new THREE.BoxGeometry(1,1,1),-4.6,.5,-3.1,.35],
    [new THREE.BoxGeometry(1.7,.4,.8),-5.6,.2,-1.2,.2],
    [new THREE.CylinderGeometry(.4,.4,1.5,32),-2.9,.75,-4.9,0],
    [new THREE.SphereGeometry(.5,32,20),-1.1,.5,-5.1,0],
  ]) {
    const mesh = new THREE.Mesh(geometry,grey);
    mesh.position.set(x,y+r.gy(root.position.x+x,root.position.z+z),z);
    mesh.rotation.y = turn;
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
  }
  r.scene.add(root);
  return {
    updateShadows() {},
    dispose() {
      root.removeFromParent();
      for (const mesh of root.children) mesh.geometry.dispose();
      grey.dispose();
      r.terrain.material.dispose();
    },
  };
}
