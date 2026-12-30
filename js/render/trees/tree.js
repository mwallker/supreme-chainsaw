import * as THREE from 'three';
import { GROUP, SHADOW_LEVEL, TASK } from '../enums.js';
import { MISSING } from '../missing.js';
import { isReady } from '../status.js';
import { named } from '../named.js';
import { veilOf } from './veil.js';
import { closest, detailOf, finest, shareOf, FADE, TREES } from '../detail.js';

// Puts trees on the ground: one of them, or a whole wood. Trees of one plan share their meshes, which are drawn for all of them
// at once at three levels of detail. Which tree is drawn at which level is decided when the camera moves.

const LEVELS = [0,1,2,SHADOW_LEVEL];
const HEAD = 1.1; // units from the ground to the head of whoever the camera looks at: branches hang over that, not over the feet
const LAST = 9; // see-through trees are drawn after everything else, or what is behind them would be missing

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
 * disposed of before. `clear` is how many units around
 * the focus of the camera no crown may hide, see veilOf(): those are seen through. Without it none is. `levels` says from which size on a tree is drawn near and at middle
 * detail, like TREES in detail.js: a dense wood cannot have as many single leaves. Then call `look(camera)` before every frame.
 */
export function plantTrees(places,shared,{clear,levels=TREES}={}) {
  const group = new THREE.Group(), kinds = new Map();
  for (const p of places) { if (!kinds.has(p.plan)) kinds.set(p.plan,[]); kinds.get(p.plan).push(p); }
  const stands = [], turn = new THREE.Quaternion(), matrix = new THREE.Matrix4(), frustum = new THREE.Frustum(), ball = new THREE.Sphere(), off = new THREE.Vector3(), goal = new THREE.Vector3(), seen = new THREE.Matrix4(), now = new THREE.Matrix4();
  const hidden = new Set(); // places that are empty now
  let shade = 0; // the reach of the shadows at the last look
  let fading = false; // some trees change their level now
  let gone = false, distant = false, stale = true, limit = finest;
  const job = shared.shop.run([...kinds.keys()].map(plan=>({kind:TASK.GROW,plan,levels:LEVELS})));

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
        mesh.name = named(GROUP.TREES,species);
        if (shadow) {
          // One simple shape casts the shadow of every level, and draws nothing itself. It is a little smaller than the crown, so that
          // leaves do not lie in the shade of their own pad in patches.
          const {geometry} = mesh;
          mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          mesh.castShadow = !shared.baked;
          geometry.setDrawRange(0,0);
          mesh.onBeforeShadow = ()=>geometry.setDrawRange(0,Infinity);
          mesh.onAfterShadow = ()=>geometry.setDrawRange(0,0);
        } else {
          mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(list.length*3),3).setUsage(THREE.DynamicDrawUsage);
          mesh.geometry.setAttribute('dissolve',new THREE.InstancedBufferAttribute(new Float32Array(list.length).fill(1),1).setUsage(THREE.DynamicDrawUsage));
          mesh.geometry.setAttribute('veil',new THREE.InstancedBufferAttribute(new Float32Array(list.length),1).setUsage(THREE.DynamicDrawUsage));
          mesh.receiveShadow = true;
          mesh.count = 0;
        }
        if (!shadow || !shared.baked) group.add(mesh);
        return mesh;
      });
      // Trees that are seen through: the same shapes, drawn for their depth and then for their colour.
      const panes = clear===undefined || !isReady('tree:'+species) ? null : meshes.slice(0,3).map(({geometry:whole})=>{
        const geometry = new THREE.BufferGeometry().setIndex(whole.index), one = (n,many)=>new THREE.InstancedBufferAttribute(new Float32Array(many*n),n).setUsage(THREE.DynamicDrawUsage);
        for (const id of ['position','normal','uv','tone','sway']) geometry.setAttribute(id,whole.attributes[id]);
        geometry.setAttribute('dissolve',one(1,list.length)); geometry.setAttribute('veil',one(1,list.length));
        const pair = shared.glassOf(species,season,biome).map((material,k)=>{
          const mesh = new THREE.InstancedMesh(geometry,material,list.length);
          Object.assign(mesh,{frustumCulled:false, name:named(GROUP.TREES,species), receiveShadow:true, renderOrder:LAST+k*.1, count:0});
          group.add(mesh);
          return mesh;
        });
        pair[0].instanceMatrix.setUsage(THREE.DynamicDrawUsage); pair[1].instanceMatrix = pair[0].instanceMatrix;
        pair[0].instanceColor = pair[1].instanceColor = one(3,list.length);
        return pair;
      });
      stands.push({plan, matrices, tints, meshes, panes, list, last:new Int8Array(list.length).fill(-1), before:new Float64Array(list.length), from:new Int8Array(list.length).fill(-1), since:new Float64Array(list.length), round:Math.hypot(high/2,reach)*1.05, counts:grown[k].map(d=>d.triangles)});
    });
  }
  const ready = Promise.all([job.ready,...[...new Set(places.map(p=>p.plan.species))].map(id=>shared.ready(id))]).then(([grown])=>{ if (gone || !grown) return false; plant(grown); return true; });

  return {group, ready,
    /** The height of the first tree, and the triangles of its levels. */
    high:places[0].plan.high, many:places.length,
    get counts() { const [near,middle,far,shadow] = stands[0]?.counts || []; return {near,middle,far,shadow}; },
    /** The triangles that are drawn now. */
    get triangles() { return stands.reduce((n,s)=>n+s.meshes.slice(0,3).reduce((m,mesh,l)=>m+(mesh.count+2*(s.panes?.[l][0].count || 0))*s.counts[l],0),0); },
    recede(on) { distant = on; stale = true; },
    /** Hands over the shapes that cast the shadows, with all trees that are there and not only those near the camera. See SkyShade. */
    blockers(to) {
      for (const {plan,matrices,meshes,list} of stands) {
        const there = list.flatMap((place,i)=>hidden.has(place) ? [] : [i]);
        to.wood(meshes[3].geometry,shared.caster(plan.species).map,there.flatMap(i=>[...matrices.subarray(i*16,i*16+16)]));
        for (const i of there) for (const {points:[[x,y,z,thick]]} of plan.trunks) { off.set(x,y,z).applyMatrix4(matrix.fromArray(matrices,i*16)); to.foot(off.x,off.z,thick*(list[i].scale || 1)); }
      }
    },
    /** Show the tree at `places[i]`, or take it away. The others stay as they are. Returns whether that changed anything. */
    show(i,on) {
      if (hidden.has(places[i])!==on) return false;
      if (on) hidden.delete(places[i]); else hidden.add(places[i]);
      return stale = true;
    },
    /**
     * Choose what to draw. Costs nothing while the camera stands still and no tree changes its level: then both are drawn for a moment, and the
     * new one takes over pixel by pixel. `sun` is what the shadows cover: a square around `at` that reaches as
     * far as `reach` to both sides along `right` and `up`. Without it every tree casts one.
     * `focus` is the point {x, z} that the camera turns round. A tree then has the detail that it needs where it comes closest in a whole turn, so
     * that none changes while the camera turns.
     */
    look(camera,sun,focus) {
      now.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      if (limit!==finest) { limit = finest; stale = true; }
      if (!stale && !fading && seen.equals(now) && shade===sun?.reach) return;
      seen.copy(now); stale = false; shade = sun?.reach;
      frustum.setFromProjectionMatrix(now);
      const eye = camera.position, lens = camera.projectionMatrix.elements[5], time = performance.now();
      // What the camera looks at: the point on its line of sight above `focus`. Trees in between are seen through.
      camera.getWorldDirection(off);
      const flat = Math.hypot(off.x,off.z);
      if (focus) goal.copy(eye).addScaledVector(off,flat>.05 ? Math.hypot(focus.x-eye.x,focus.z-eye.z)/flat : eye.y);
      goal.y += HEAD;
      fading = false;
      for (const {plan,matrices,tints,meshes,panes,list,last,before,from,since,round} of stands) {
        for (const mesh of meshes) mesh.count = 0;
        if (panes) for (const [mesh] of panes) mesh.count = 0;
        for (let i=0;i<list.length;i++) {
          if (hidden.has(list[i])) continue;
          const o = i*16, scale = list[i].scale || 1;
          ball.center.set(matrices[o+12],matrices[o+13]+plan.high*scale/2,matrices[o+14]); ball.radius = round*scale;
          if (!shared.baked && (!sun || Math.abs(off.subVectors(ball.center,sun.at).dot(sun.right))<sun.reach+ball.radius && Math.abs(off.dot(sun.up))<sun.reach+ball.radius))
            meshes[3].instanceMatrix.array.set(matrices.subarray(o,o+16),meshes[3].count++*16);
          const veil = panes && focus ? veilOf(eye,goal,[matrices[o+12],matrices[o+13],matrices[o+14]],plan.crownFrom*scale,plan.high*scale,plan.reach*scale,clear) : 0;
          const away = ball.center.distanceTo(eye), own = distant ? 2 : detailOf(shareOf(plan.detail*scale,closest(eye,ball.center,focus),lens),last[i],away<before[i]-1e-4,levels);
          const level = veil===1 ? Math.max(1,own) : own; // it is drawn twice, and nobody looks at its single leaves
          const was = last[i];
          last[i] = level; before[i] = away; // of a tree out of view too, or it would change when a turn of the camera brings it in
          if (!frustum.intersectsSphere(ball)) { from[i] = -1; continue; }
          if (was>=0 && was!==level) { from[i] = was; since[i] = time; }
          const done = from[i]<0 ? 1 : (time-since[i])/FADE;
          /** `part` is how much of its pixels a level has, and below 0 it has those that the other one leaves. */
          const add = (l,part,mesh = meshes[l])=>{
            if (veil>0 && mesh===meshes[l]) add(l,part,panes[l][0]);
            const j = mesh.count++;
            mesh.instanceMatrix.array.set(matrices.subarray(o,o+16),j*16);
            mesh.instanceColor.array.set(tints.subarray(i*3,i*3+3),j*3);
            mesh.geometry.attributes.dissolve.array[j] = part;
            mesh.geometry.attributes.veil.array[j] = veil;
          };
          if (done>=1) { from[i] = -1; add(level,1); continue; }
          fading = true;
          add(level,Math.max(.001,done)); add(from[i],-Math.max(.001,done));
        }
        if (panes) for (const [depth,colour] of panes) colour.visible = (colour.count = depth.count)>0;
        for (const mesh of panes ? [...meshes,...panes.map(p=>p[0])] : meshes) {
          mesh.visible = mesh.count>0;
          if (!mesh.visible) continue;
          for (const a of [mesh.instanceMatrix,mesh.instanceColor,mesh.geometry.attributes.dissolve,mesh.geometry.attributes.veil]) if (a) { a.clearUpdateRanges(); a.addUpdateRange(0,mesh.count*a.itemSize); a.needsUpdate = true; }
        }
      }
    },
    dispose() { gone = true; job.cancel(); group.removeFromParent(); for (const {meshes,panes} of stands) for (const m of [...meshes,...panes?.flat() || []]) { m.geometry.dispose(); m.dispose(); } },
  };
}
