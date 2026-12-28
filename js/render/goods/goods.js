// The barrels, crates, chests and strongboxes of the game, drawn from plans of plan.js. Each is one mesh in the material that the houses use.
import * as THREE from 'three';
import { GOODS_KIND, GROUP, TASK } from '../enums.js';
import { MISSING } from '../missing.js';
import { sharedBuilding } from '../buildings/shared.js';
import { named } from '../draw-list.js';
import { closest, detailOf, finest, shareOf, FADE, GOODS } from '../detail.js';
import { footFragment, footVertex } from '../shaders/goods.glsl.js';
import { choices, goodsPlan, seedOf } from './plan.js';
import { goodsMesh } from './model.js';

/** Which plan the generator makes for each type of object. */
const KINDS = {barrel:GOODS_KIND.BARREL, crate:GOODS_KIND.CRATE, chest:GOODS_KIND.CHEST, strongbox:GOODS_KIND.STRONGBOX, quest_cache:GOODS_KIND.CHEST};
export const isGoods = type => Object.hasOwn(KINDS,type);
/** The plan of an object. It can say how it is made: `seed`, `wear`, `wood` and any of the `choices`. Otherwise all follows from its id, and stays the same wherever it is pushed. */
export function planOf(e,open) {
  const kind = KINDS[e.type], made = {kind, seed:seedOf(e), wear:e.wear, wood:e.wood, liquid:e.liquid, locked:e.locked, open:!!open};
  for (const id of Object.keys(choices[kind])) made[id] = e[id];
  return goodsPlan(made);
}

const stores = new WeakMap();
/** The painted wood for a renderer. It takes a while to paint, unless a house or an earlier visit has done it. `ready` is a promise for the moment when things can be shown. */
function woodOf(r) {
  if (!stores.has(r)) {
    const {ready,materials} = sharedBuilding(r), own = {materials, painted:false, things:new Set(), seen:new Float64Array(8), stale:true, fading:false, feet:null};
    const material = materials.jointed('goods'), sample = goodsMesh(goodsPlan({kind:GOODS_KIND.CRATE,seed:1}),material).mesh;
    sample.geometry.setAttribute('jointSpot',new THREE.BufferAttribute(new Float32Array(sample.geometry.attributes.position.count*2),2));
    sample.receiveShadow = true;
    own.ready = ready.then(()=>r.warm(sample)).then(()=>{ sample.geometry.dispose(); material.free(); own.painted = own.stale = true; });
    stores.set(r,own);
  }
  return stores.get(r);
}
/** Begins with the paint. Returns a promise for its end. */
export const prepareGoods = r => woodOf(r).ready;

// ------------------------------------------------------------ ambient occlusion
const KEPT = 48, shades = new Map(); // the shade of the last plans: a thing that is built again, such as a chest that opens and shuts, has it at once
/** The baked shade of a plan as {map, ready}: where its parts are close to each other or to the ground. `ready` is a promise for the map of joints.js, or null. */
function shadeOf(plan,occlusion,shop) {
  const key = JSON.stringify(plan);
  let own = shades.get(key);
  shades.delete(key);
  if (!own) {
    own = {map:null};
    own.ready = shop.run([{kind:TASK.BAKE, house:occlusion(), turn:0, of:1}]).ready.then(all=>{ if (!all) shades.delete(key); return own.map = all?.[0] || null; });
  }
  shades.set(key,own);
  if (shades.size>KEPT) shades.delete(shades.keys().next().value);
  return own;
}
function dress(thing,{data,width,height,spots}) {
  const {mesh} = thing, at = mesh.geometry.attributes.jointSpot;
  thing.map = new THREE.DataTexture(data,width,height,THREE.RGFormat);
  thing.map.magFilter = thing.map.minFilter = THREE.LinearFilter;
  thing.map.needsUpdate = true;
  at.array.set(spots.subarray(0,at.array.length)); at.needsUpdate = true;
  mesh.material.shade(thing.map);
}

/** Adds the model of an object to a group. Without a renderer `r`, as in a test of the shapes, there is no paint. */
export function addGoods(group,e,open,r) {
  const wood = r && woodOf(r), plan = planOf(e,open), {mesh,levels,occlusion} = goodsMesh(plan,wood ? wood.materials.jointed('goods') : MISSING);
  group.add(mesh);
  if (!wood) return;
  const {geometry,material} = mesh, box = new THREE.Box3(), p = new THREE.Vector3();
  geometry.setAttribute('jointSpot',new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count*2),2)); // the first texel, which is open
  for (let i=0;i<geometry.attributes.position.count;i++) { p.fromBufferAttribute(geometry.attributes.position,i); if (!plan.open || p.y<plan.foot+plan.high) box.expandByPoint(p); } // without an open lid, which hangs in the air
  const half = [(box.max.x-box.min.x)/2-.02,(box.max.z-box.min.z)/2-.02];
  const thing = {group, mesh, levels, size:Math.max(plan.top,half[0]*2,half[1]*2), foot:[...half,plan.kind===GOODS_KIND.BARREL ? Math.min(...half) : .02], level:-1, from:-1, since:0, away:0, map:null, gone:false, at:new Float64Array(4).fill(NaN)};
  wood.things.add(thing); wood.stale = true;
  geometry.addEventListener('dispose',()=>{ if (thing.gone) return; thing.gone = true; thing.map?.dispose(); material.fade.value.set(0,0,1); material.free(); wood.things.delete(thing); wood.stale = true; });
  const shade = shadeOf(plan,occlusion,wood.materials.shop);
  if (shade.map) dress(thing,shade.map); else shade.ready.then(map=>{ if (map && !thing.gone) dress(thing,map); });
  if (!wood.painted) { mesh.visible = false; wood.ready.then(()=>{ mesh.visible = true; r.gl.shadowMap.needsUpdate = true; }); }
}

// ------------------------------------------------------------ the shade on the ground
const ROOM = .2, LIFT = .008, SLOPE = .25; // m
/** One draw call for the shade at the foot of all things. It lies along the slope that they stand on. */
function layFeet(r,own) {
  const shown = [...own.things].filter(t=>t.mesh.visible);
  if (!own.feet || own.feet.instanceMatrix.count<shown.length) {
    const old = own.feet, size = Math.max(16,shown.length*2), plane = new THREE.PlaneGeometry(2,2).rotateX(-Math.PI/2);
    plane.setAttribute('foot',new THREE.InstancedBufferAttribute(new Float32Array(size*3),3));
    own.feet = new THREE.InstancedMesh(plane,old?.material || new THREE.ShaderMaterial({transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-2, uniforms:{room:{value:ROOM}}, vertexShader:footVertex, fragmentShader:footFragment}),size);
    own.feet.name = named(GROUP.OBJECTS,'Shade at their foot'); own.feet.frustumCulled = false; own.feet.renderOrder = -4; // under a waterfall
    if (old) { old.removeFromParent(); old.geometry.dispose(); old.dispose(); }
  }
  const {feet} = own, foot = feet.geometry.attributes.foot, M = new THREE.Matrix4();
  if (feet.parent!==r.scene) r.scene.add(feet);
  shown.forEach(({group:{position:p,rotation},foot:own},i)=>{
    const c = Math.cos(rotation.y), s = Math.sin(rotation.y), level = Math.abs(r.gy(p.x,p.z)-p.y)<.06; // or it stands on a floor
    const rise = (x,z)=>level ? (r.gy(p.x+x*SLOPE,p.z+z*SLOPE)-r.gy(p.x-x*SLOPE,p.z-z*SLOPE))/SLOPE/2 : 0;
    M.set(c,0,s,p.x, rise(c,-s),1,rise(s,c),p.y+LIFT, -s,0,c,p.z, 0,0,0,1);
    feet.setMatrixAt(i,M); foot.setXYZ(i,...own);
  });
  feet.count = shown.length; feet.visible = shown.length>0;
  feet.instanceMatrix.needsUpdate = foot.needsUpdate = true;
}

// ------------------------------------------------------------ levels of detail
const AT = new THREE.Vector3();
/** Shows one level, or two while one dissolves into the other: they lie one behind the other in the index, so it is still one draw call. */
function show({mesh,levels},from,to,done) {
  const a = levels[Math.min(from,to)], b = levels[Math.max(from,to)];
  mesh.geometry.setDrawRange(a[0],b[0]+b[1]-a[0]);
  mesh.material.fade.value.set(from,to,done);
}
/** Has a thing been put somewhere else, or shown, since the last frame? */
function moved({group:{position:p,rotation},mesh,at}) {
  if (at[0]===p.x && at[1]===p.y && at[2]===p.z && at[3]===rotation.y+(mesh.visible ? 0 : 100)) return false;
  at[0] = p.x; at[1] = p.y; at[2] = p.z; at[3] = rotation.y+(mesh.visible ? 0 : 100);
  return true;
}
/**
 * Chooses the detail of all things by their size on the screen, see js/render/detail.js: it stays as it is while the camera only turns round the point it looks at.
 * Called for every frame. While nothing moves it only compares a few numbers.
 */
export function detailGoods(r) {
  const own = stores.get(r); if (!own) return;
  for (const t of own.things) if (moved(t)) own.stale = true;
  const {position:p,projectionMatrix:{elements}} = r.camera, {seen} = own, now = [p.x,p.y,p.z,elements[5],r.cam.x,r.cam.y,r.lowPower ? 1 : 0,finest];
  if (!own.stale && !own.fading && now.every((v,i)=>v===seen[i])) return;
  if (own.stale) layFeet(r,own);
  seen.set(now); own.stale = own.fading = false;
  const focus = {x:r.cam.x, z:r.cam.y}, time = performance.now(), part = r.lowPower ? .6 : 1; // small devices get the plain ones sooner
  for (const t of own.things) {
    AT.copy(t.group.position); AT.y += t.size/2;
    const away = AT.distanceTo(p), level = detailOf(shareOf(t.size,closest(p,AT,focus),elements[5])*part,t.level,away<t.away-1e-4,GOODS);
    t.away = away;
    if (level!==t.level) {
      if (t.level<0) show(t,level,level,1); else { t.from = t.level; t.since = time; }
      t.level = level;
    }
    if (t.from<0) continue;
    const done = (time-t.since)/FADE;
    if (done>=1) { t.from = -1; show(t,level,level,1); } else { own.fading = true; show(t,t.from,level,Math.max(0,done)); }
  }
}
