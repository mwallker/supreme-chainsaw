// The barrels, crates and chests of the game, drawn from plans of plan.js. Each is one mesh in the material that the houses use.
import * as THREE from 'three';
import { MISSING } from '../missing.js';
import { sharedBuilding } from '../buildings/shared.js';
import { choices, goodsPlan, seedOf } from './plan.js';
import { goodsMesh } from './model.js';

/** Which plan the generator makes for each type of object. */
const KINDS = {barrel:'barrel', crate:'crate', chest:'chest', quest_cache:'chest'};
export const isGoods = type => Object.hasOwn(KINDS,type);
/** The plan of an object. It can say how it is made: `seed`, `wear` and any of the `choices`. Otherwise all follows from its id, and stays the same wherever it is pushed. */
export function planOf(e,open) {
  const kind = KINDS[e.type], made = {kind, seed:seedOf(e), wear:e.wear, liquid:e.liquid, locked:e.locked, open:!!open};
  for (const id of Object.keys(choices[kind])) made[id] = e[id];
  return goodsPlan(made);
}

const stores = new WeakMap();
/** The painted wood for a renderer. It takes a while to paint, unless a house or an earlier visit has done it. `ready` is a promise for the moment when things can be shown. */
function woodOf(r) {
  if (!stores.has(r)) {
    const {ready,materials} = sharedBuilding(r), own = {material:materials.solid, painted:false, seen:new Float64Array(5)};
    const sample = goodsMesh(goodsPlan({kind:'crate',seed:1}),own.material).mesh;
    sample.receiveShadow = true;
    own.ready = ready.then(()=>r.warm(sample)).then(()=>{ sample.geometry.dispose(); own.painted = true; });
    stores.set(r,own);
  }
  return stores.get(r);
}
/** Begins with the paint. Returns a promise for its end. */
export const prepareGoods = r => woodOf(r).ready;

/** Adds the model of an object to a group. Without a renderer `r`, as in a test of the shapes, there is no paint. */
export function addGoods(group,e,open,r) {
  const wood = r && woodOf(r), {mesh,levels} = goodsMesh(planOf(e,open),wood ? wood.material : MISSING);
  if (wood) {
    mesh.userData.goods = {levels, level:0};
    wood.seen[0] = NaN; // its detail has to be chosen
    if (!wood.painted) { mesh.visible = false; wood.ready.then(()=>{ mesh.visible = true; r.gl.shadowMap.needsUpdate = true; }); }
  }
  group.add(mesh);
}

/** From how many pixels to a metre a level of detail is used. It is left a little later than it is taken up, or it would flicker. */
const FROM = [70,26], SLACK = .88, AT = new THREE.Vector3();
export function levelAt(pixels,was = -1) {
  const level = FROM.findIndex((from,i)=>pixels>=from*(was>=0 && i>=was ? SLACK : 1));
  return level<0 ? FROM.length : level;
}
/** Chooses the detail of all things in `dyn`, the models of the renderer. Called for every frame, and does nothing while the camera stands still. */
export function detailGoods(r) {
  const own = stores.get(r); if (!own) return;
  const {position:p} = r.camera, {seen} = own, metre = r.size.height*r.camera.projectionMatrix.elements[5]/2*(r.lowPower ? .6 : 1); // small devices get the plain ones sooner
  if (seen[0]===p.x && seen[1]===p.y && seen[2]===p.z && seen[3]===metre && seen[4]===r.dyn.size) return;
  seen[0] = p.x; seen[1] = p.y; seen[2] = p.z; seen[3] = metre; seen[4] = r.dyn.size;
  for (const {g} of r.dyn.values()) {
    const mesh = g.children[0], goods = mesh?.userData.goods; if (!goods) continue;
    const level = levelAt(metre/AT.copy(g.position).distanceTo(p),goods.level);
    if (level===goods.level) continue;
    goods.level = level;
    mesh.geometry.setDrawRange(...goods.levels[level]);
  }
}
