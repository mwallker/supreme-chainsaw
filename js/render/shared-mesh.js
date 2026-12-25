import * as THREE from 'three';

/**
 * Draws patches from all over the land in one call, as long as they share a shape and a material. A patch is {matrix, color, count, away}:
 * the first `count` of its instances are drawn, and `away` is how far it is from the camera. The buffers are written again only after a
 * patch has joined, left or changed.
 */
export function sharedMesh(parent, geometry, material, {tinted = true, userData = {}} = {}) {
  const patches = new Set();
  let mesh = null, stale = false;
  function make(room) {
    mesh?.removeFromParent();
    mesh?.dispose();
    mesh = new THREE.InstancedMesh(geometry,material,room);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (tinted) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(room*3),3).setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false; // only what is in view joins
    mesh.receiveShadow = true;
    mesh.userData = userData;
    parent.add(mesh);
  }
  return {
    join(patch) { patches.add(patch); stale = true; },
    leave(patch) { patches.delete(patch); stale = true; },
    /** A patch has another count or other contents. */
    touch() { stale = true; },
    fill() {
      if (!stale) return;
      stale = false;
      // What is near comes first and hides what is behind it.
      const list = [...patches].sort((a,b)=>a.away-b.away), total = list.reduce((n,p)=>n+p.count,0);
      if (total>(mesh?.instanceMatrix.count ?? 0)) make(Math.ceil(total*1.5));
      if (!mesh) return;
      mesh.count = total;
      mesh.visible = total>0;
      let at = 0;
      for (const {matrix,color,count} of list) {
        mesh.instanceMatrix.array.set(matrix.subarray(0,count*16),at*16);
        if (tinted) mesh.instanceColor.array.set(color.subarray(0,count*3),at*3);
        at += count;
      }
      for (const a of [mesh.instanceMatrix,mesh.instanceColor]) if (a && total) {
        a.clearUpdateRanges();
        a.addUpdateRange(0,total*a.itemSize);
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
