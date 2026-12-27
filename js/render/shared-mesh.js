import * as THREE from 'three';

/**
 * Draws instances from all over the land in one call, as long as they share a shape and a material. To choose them anew, call `clear`, `add` each
 * one as instance `i` of a source {matrix, color}, and then `fill`. The first ones hide what is behind them, so near ones should come first.
 * Without that nothing is written: while the camera stands still the buffers stay as they are.
 */
export function sharedMesh(parent, geometry, material, {tinted = true, userData = {}, name = ''} = {}) {
  let mesh = null, count = 0, room = 0, matrices = null, colors = null;
  function grow() {
    const old = mesh;
    room = Math.max(32,room*2);
    mesh = new THREE.InstancedMesh(geometry,material,room);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (tinted) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(room*3),3).setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false; // only what is in view is added
    mesh.receiveShadow = true;
    mesh.userData = userData;
    mesh.name = name; // for the list of draw calls
    if (old) {
      mesh.instanceMatrix.array.set(matrices);
      if (tinted) mesh.instanceColor.array.set(colors);
      old.removeFromParent();
      old.dispose();
    }
    matrices = mesh.instanceMatrix.array;
    colors = mesh.instanceColor?.array;
    parent.add(mesh);
  }
  return {
    clear() { count = 0; },
    add({matrix,color},i) {
      if (count===room) grow();
      for (let k=0,from=i*16,to=count*16;k<16;k++) matrices[to+k] = matrix[from+k];
      if (tinted) for (let k=0;k<3;k++) colors[count*3+k] = color[i*3+k];
      count++;
    },
    fill() {
      if (!mesh) return;
      mesh.count = count;
      mesh.visible = count>0;
      for (const a of [mesh.instanceMatrix,mesh.instanceColor]) if (a && count) {
        a.clearUpdateRanges();
        a.addUpdateRange(0,count*a.itemSize);
        a.needsUpdate = true;
      }
    },
  };
}

/** Calls `draw` with one mesh for each shape that `patches` have, and all of their first `count(patch)` instances. They are gone afterwards. */
export function drawOnce(patches, shapeOf, count, draw) {
  const shapes = new Map();
  for (const p of patches) { const geo = shapeOf(p); if (!shapes.has(geo)) shapes.set(geo,[]); shapes.get(geo).push(p); }
  const plain = new THREE.MeshBasicMaterial(), meshes = [...shapes].map(([geo,list])=>{
    const m = new THREE.InstancedMesh(geo,plain,list.reduce((n,p)=>n+count(p),0));
    m.name = 'Baked once/Shadows on the ground';
    m.frustumCulled = false;
    if (list.every(p=>p.color)) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(m.instanceMatrix.count*3),3);
    let at = 0;
    for (const p of list) {
      m.instanceMatrix.array.set(p.matrix.subarray(0,count(p)*16),at*16);
      m.instanceColor?.array.set(p.color.subarray(0,count(p)*3),at*3);
      at += count(p);
    }
    return m;
  }).filter(m=>m.count);
  draw(meshes);
  for (const m of meshes) m.dispose();
  plain.dispose();
}
