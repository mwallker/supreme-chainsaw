import * as THREE from 'three';
import { MISSING } from '../missing.js';
import { isReady } from '../status.js';

// Puts trees on the ground: one of them, or a whole wood. Trees of one plan share their meshes, which are drawn for all of them
// at once at three levels of detail. Which tree is drawn at which level is decided when the camera moves.

/** Up to which distance from the camera a tree of common size is drawn near and at middle detail, in metres. */
const NEAR = 24, MIDDLE = 44, SLACK = 1.06; // a tree changes back only a little later, so that it does not flicker between two levels
const LEVELS = [0,1,2,'shadow'];

function geometryOf({position,normal,uv,tone,sway,index},shadow) {
  const geo = new THREE.BufferGeometry(), set = (id,data,n,normalized)=>geo.setAttribute(id,new THREE.BufferAttribute(data,n,normalized));
  set('position',position,3); set('uv',uv,2,true);
  if (!shadow) { set('normal',normal,4,true); set('tone',tone,4,true); set('sway',sway,4,true); }
  geo.setIndex(new THREE.BufferAttribute(index,1));
  return geo;
}

/**
 * `places` are trees as {plan, at:[x, y, z], yaw, scale, tint}; those with the same plan object share their meshes. `shared` comes from
 * treeMaterials. Returns the trees at once and grows them in workers: wait for `ready`, a promise for true, or false if they were
 * disposed of before. Then call `look(camera)` before every frame.
 */
export function plantTrees(places,shared) {
  const group = new THREE.Group(), kinds = new Map();
  for (const p of places) { if (!kinds.has(p.plan)) kinds.set(p.plan,[]); kinds.get(p.plan).push(p); }
  const stands = [], turn = new THREE.Quaternion(), matrix = new THREE.Matrix4(), frustum = new THREE.Frustum(), ball = new THREE.Sphere(), seen = new THREE.Matrix4(), now = new THREE.Matrix4();
  const felled = new Set(); // places that are empty now
  let gone = false, distant = false, stale = true;
  const job = shared.shop.run([...kinds.keys()].map(plan=>({kind:'grow',plan,levels:LEVELS})));

  function plant(grown) {
    [...kinds].forEach(([plan,list],k)=>{
      const matrices = new Float32Array(list.length*16), tints = new Float32Array(list.length*3), {species,season,biome,high,reach} = plan;
      list.forEach(({at,yaw=0,scale=1,tint=[1,1,1]},i)=>{
        matrix.compose(new THREE.Vector3(...at),turn.setFromAxisAngle(THREE.Object3D.DEFAULT_UP,yaw),new THREE.Vector3(scale,scale,scale)).toArray(matrices,i*16);
        tints.set(tint,i*3);
      });
      const meshes = grown[k].map((data,l)=>{
        const shadow = l===3, mesh = new THREE.InstancedMesh(geometryOf(data,shadow),shadow ? shared.caster(species) : isReady('tree:'+species) ? shared.of(species,season,biome) : MISSING,list.length);
        mesh.frustumCulled = false; // `look` does that for each tree
        if (shadow) {
          // One simple shape casts the shadow of every level, and draws nothing itself. It is a little smaller than the crown, so that
          // leaves do not lie in the shade of their own pad in patches.
          const {geometry} = mesh;
          mesh.instanceMatrix.array.set(matrices);
          mesh.castShadow = true;
          geometry.setDrawRange(0,0);
          mesh.onBeforeShadow = ()=>geometry.setDrawRange(0,Infinity);
          mesh.onAfterShadow = ()=>geometry.setDrawRange(0,0);
        } else {
          mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(list.length*3),3).setUsage(THREE.DynamicDrawUsage);
          mesh.receiveShadow = true;
          mesh.count = 0;
        }
        group.add(mesh);
        return mesh;
      });
      stands.push({plan, matrices, tints, meshes, list, last:new Int8Array(list.length).fill(-1), round:Math.hypot(high/2,reach)*1.05, counts:grown[k].map(d=>d.triangles)});
    });
    for (const p of felled) clear(p);
  }
  /** The shadow of a felled tree shrinks to nothing. `look` leaves out the rest. */
  function clear(place) {
    const s = stands.find(s=>s.list.includes(place)), shadow = s?.meshes[3];
    if (!shadow) return;
    shadow.setMatrixAt(s.list.indexOf(place),matrix.makeScale(0,0,0));
    shadow.instanceMatrix.needsUpdate = true;
  }
  const ready = Promise.all([job.ready,...[...new Set(places.map(p=>p.plan.species))].map(id=>shared.ready(id))]).then(([grown])=>{ if (gone || !grown) return false; plant(grown); return true; });

  return {group, ready,
    /** The height of the first tree, and the triangles of its levels. */
    high:places[0].plan.high, many:places.length,
    get counts() { const [near,middle,far,shadow] = stands[0]?.counts || []; return {near,middle,far,shadow}; },
    /** The triangles that are drawn now. */
    get triangles() { return stands.reduce((n,s)=>n+s.meshes.slice(0,3).reduce((m,mesh,l)=>m+mesh.count*s.counts[l],0),0); },
    recede(on) { distant = on; stale = true; },
    /** Take away the tree at `places[i]`. The others stay as they are. */
    fell(i) { felled.add(places[i]); clear(places[i]); stale = true; },
    /** Choose what to draw. Costs nothing while the camera stands still. */
    look(camera) {
      now.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      if (!stale && seen.equals(now)) return;
      seen.copy(now); stale = false;
      frustum.setFromProjectionMatrix(now);
      const {x,y,z} = camera.position;
      for (const {plan,matrices,tints,meshes,list,last,round} of stands) {
        for (let l=0;l<3;l++) meshes[l].count = 0;
        for (let i=0;i<list.length;i++) {
          if (felled.has(list[i])) continue;
          const o = i*16, scale = list[i].scale || 1;
          ball.center.set(matrices[o+12],matrices[o+13]+plan.high*scale/2,matrices[o+14]); ball.radius = round*scale;
          if (!frustum.intersectsSphere(ball)) continue;
          // A larger tree keeps its detail longer. `distance` is that at which one of common size would look the same.
          const distance = Math.hypot(ball.center.x-x,ball.center.y-y,ball.center.z-z)/scale, was = last[i];
          const level = distant ? 2 : distance<NEAR*(was===0 ? SLACK : 1) ? 0 : distance<MIDDLE*(was>=0 && was<2 ? SLACK : 1) ? 1 : 2, mesh = meshes[level], j = mesh.count++;
          last[i] = level;
          mesh.instanceMatrix.array.set(matrices.subarray(o,o+16),j*16);
          mesh.instanceColor.array.set(tints.subarray(i*3,i*3+3),j*3);
        }
        for (let l=0;l<3;l++) {
          const mesh = meshes[l];
          mesh.visible = mesh.count>0;
          if (!mesh.visible) continue;
          for (const a of [mesh.instanceMatrix,mesh.instanceColor]) { a.clearUpdateRanges(); a.addUpdateRange(0,mesh.count*a.itemSize); a.needsUpdate = true; }
        }
      }
    },
    dispose() { gone = true; job.cancel(); group.removeFromParent(); for (const {meshes} of stands) for (const m of meshes) { m.geometry.dispose(); m.dispose(); } },
  };
}
