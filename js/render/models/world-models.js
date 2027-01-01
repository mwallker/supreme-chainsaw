// The one way to put a 3D model into the world: "a house there", "a tree here". The playground, the stress test and the render
// catalog make their models with these functions. Nothing is modelled here: each function hands over to the module that does it.
//
//   createHouse(r, { x, z, yaw, seed, skin, roof, … })      choices and sliders of blueprints/house.js, or a finished `plan`
//   createTree(r, { x, z, yaw, scale, seed, species, … })    options of blueprints/tree.js, or a finished `plan`
//   createTrees(r, [{ … }, { … }])                           a whole wood as one model
//   createObject(r, 'barrel', { x, z, yaw, liquid, … })      data/objects.js, with the fields that such an object has in the game
//   createGoods(r, 'chest', { x, z, yaw, seed, trim, … })    a barrel, crate, chest or strongbox that is made to order: choices of goods/plan.js, `wear` and its state
//   createMasonry(r, { x, z, yaw, seed, kind, … })           a wall or an arcade of dressed stone: choices and options of blueprints/masonry.js, or a finished `plan`
//   createCreature(r, 'creature:wolf', { x, z, yaw, … })     a key of CREATURES in creatures.js
//   createModel(r, 'house:timber', { x, z, … })              any of them by its key in MODELS
//
// `r` is the renderer and x, z are metres in the world; the height comes from the ground, so make the ground first. Every function
// returns { key, ready, bounds(), remove() }: `ready` is a promise for true once the model stands, or false if it was removed before.
// A key that status.js calls not ready, and one that nobody knows, is drawn pink.
import * as THREE from 'three';
import { ITEM } from '../../data/items.js';
import { BARREL, ELEMENT, KIND, LEAN_TO, NPC, SHAPE, WING } from '../../data/enums.js';
import { AUTO, GABLES, GROUP, LAYER } from '../enums.js';
import { hash } from '../../rng.js';
import { placeAt } from '../../util.js';
import { hx, hz, worldToHex } from '../../gameplay/hex.js';
import { OBJECTS, OBJECT } from '../../data/objects.js';
import { ENEMIES } from '../../data/enemies.js';
import { CLASSES } from '../../data/classes.js';
import { MISSING } from '../missing.js';
import { isReady } from '../status.js';
import { isStill } from '../stillness.js';
import { levelScenery } from '../vfx/land.js';
import { choices, cottagePlan, covers, PATH } from '../../blueprints/house.js';
import { buildCottage } from '../buildings/cottage.js';
import { sharedBuilding } from '../buildings/shared.js';
import { chimneySmoke } from '../buildings/smoke.js';
import { kinds, treePlan } from '../../blueprints/tree.js';
import { species } from '../../blueprints/tree-species.js';
import { treeMaterials } from '../trees/textures.js';
import { plantTrees } from '../trees/tree.js';
import { detailGoods, isGoods, prepareGoods } from '../goods/goods.js';
import { MASONRY } from '../../data/enums.js';
import { masonryPlan, masonryReach } from '../../blueprints/masonry.js';
import { masonryMaterials, SURFACE } from '../masonry/materials.js';
import { buildMasonry } from '../masonry/build.js';
import { shadeMasonry } from '../masonry/shade.js';
import { CREATURES } from './creatures.js';
import { PROPS, STATIC_PROPS } from './objects.js';

// ------------------------------------------------------------ what there is
/**
 * Every kind of model by its key, for the render catalog. `sample` is how a card shows it, `handled` whether somebody draws it, and
 * `cliff` marks what leans on a rock face.
 */
export const MODELS = new Map();
const SKINS = { stone: 'Fieldstone', timber: 'Timber frame', plaster: 'Plaster', boards: 'Boards' };
for (const skin of choices.skin) if (skin !== AUTO) MODELS.set(`house:${skin}`, { group: GROUP.HOUSES, name: `Cottage, ${(SKINS[skin] || skin).toLowerCase()}`, handled: true, sample: { seed: 5, storeys: 1, wing: WING.NONE, leanTo: LEAN_TO.NONE, gables: GABLES.PLAIN } });
for (const id of kinds) MODELS.set(`tree:${id}`, { group: GROUP.TREES, name: species[id].title, handled: true, sample: { seed: 718, shape: SHAPE.BROAD } });
const FILLED = { lit: true, liquid: BARREL.OIL, herb: ITEM.HEALROOT, tk: ELEMENT.FROST, items: [{ id: ITEM.HEALING_POTION }] };
MODELS.set(`walls:${MASONRY.WALL}`, { group: GROUP.HOUSES, name: 'Cathedral wall', handled: true, sample: { seed: 5, bays: 2, ruin: 0 } });
MODELS.set(`walls:${MASONRY.ARCADE}`, { group: GROUP.HOUSES, name: 'Arcade on columns', handled: true, sample: { seed: 5, bays: 2, ruin: 0 } });
MODELS.set(`walls:${MASONRY.TOWER}`, { group: GROUP.HOUSES, name: 'Stone tower', handled: true, sample: { seed: 5, height: .8 } });
MODELS.set(`walls:${MASONRY.GATE}`, { group: GROUP.HOUSES, name: 'Gatehouse', handled: true, sample: { seed: 5, height: .8 } });
for (const [id, { n }] of Object.entries(OBJECTS)) MODELS.set(`object:${id}`, { group: GROUP.OBJECTS, name: n, handled: !!(PROPS[id] || STATIC_PROPS[id]), sample: FILLED, cliff: [OBJECT.SCAFFOLD, OBJECT.BURNING_SCAFFOLD, OBJECT.LEDGE].includes(id) });
for (const [id, { n }] of Object.entries(ENEMIES)) MODELS.set(`creature:${id}`, { group: GROUP.CREATURES, name: n, sample: {} });
MODELS.set('creature:dummy', { group: GROUP.CREATURES, name: 'Training dummy', sample: {} });
MODELS.set('npc:villager', { group: GROUP.CREATURES, name: 'Villager (NPC)', sample: {} });
MODELS.set('npc:townsfolk', { group: GROUP.CREATURES, name: 'Quest contact (NPC)', sample: {} });
for (const [id, { n }] of Object.entries(CLASSES)) MODELS.set(`player:${id}`, { group: GROUP.PLAYERS, name: n, sample: { color: '#3a7fae' } });
for (const [key, m] of MODELS) m.handled ??= !!CREATURES[key];

// ------------------------------------------------------------ what each renderer has
const stores = new WeakMap();
function storeOf(r) {
  if (!stores.has(r)) stores.set(r, { records: new Map(), houses: new Set(), woods: new Set(), walls: new Set(), masonry: null, smokes: [], serial: 0, building: null, wood: null, painted: false, batch: null });
  return stores.get(r);
}
const quality = (r) => [r.lowPower, r.lowPower ? 2 : 8];
/**
 * What all houses of a renderer share. It takes a while to paint, so ask for it early: `begun` is a promise for the moment when the
 * painters work by themselves, and `ready` for the end. `way` can force where the work is done, see buildings/workshop.js.
 */
export function prepareHouses(r, way) {
  const { ready, materials } = (storeOf(r).building ||= sharedBuilding(r, way));
  return { begun: materials.shop.begun, ready };
}
/** The same for trees. Each species is painted when the first one of it is planted. */
export function prepareTrees(r, way) { return { begun: (storeOf(r).wood ||= treeMaterials(...quality(r), way, r.skyShade, r.sunShade)).shop.begun }; }

/** What stands still has come or gone: its shadow and the shade that it gives have to be made again. */
const changed = (r) => { r.gl.shadowMap.needsUpdate = true; r.skyShade?.touch(); r.sunShade?.touch(); };
const show = (r, group) => { r.scene.add(group); changed(r); };
/**
 * What the handles of houses, their parts and woods have in common. `handle` with its `model` stays in the set `kept`, which is drawn, until it
 * is removed. `leave` is called just before its meshes are freed.
 */
function keep(r, kept, handle, leave) {
  const { model } = handle;
  let distant = false;
  Object.defineProperty(handle, 'distant', { enumerable: true, get: () => distant, set(on) { if (on !== distant) { distant = on; model.recede?.(on); } } });
  handle.stands = handle.gone = false;
  handle.remove = () => {
    if (handle.gone) return;
    handle.gone = true; handle.stands = false;
    kept.delete(handle);
    changed(r); // before its shapes are freed
    leave?.();
    model.dispose();
  };
  kept.add(handle);
  return handle;
}

// ------------------------------------------------------------ houses
const PINK = Object.fromEntries([LAYER.SOLID, LAYER.LEAF, LAYER.STRAW, LAYER.IRON, LAYER.GLOW, LAYER.DAY].map((layer) => [layer, MISSING]));

/** The ground that a house will take, as a test (x, z) => boolean. Nothing should grow there, so it is known before the house is built. */
export function houseFootprint({ x, z, yaw = 0, plan, ...options }) {
  const own = plan || cottagePlan(options), c = Math.cos(yaw), s = Math.sin(yaw), { main, wing, annex, door } = own;
  // Growing grass asks for every blade, so most answers come from a circle round the house, and none makes an array.
  const reach = 0.12 + Math.hypot(Math.max(main.x1, -main.x0) + (annex?.out || 0), Math.max(main.z1, -main.z0, wing?.z1 || 0, door[1] + PATH)), near = reach * reach;
  return (wx, wz) => {
    const dx = wx - x, dz = wz - z;
    return dx * dx + dz * dz < near && covers(own, dx * c - dz * s, dx * s + dz * c, 0.12);
  };
}

/** Brings a building on. The first one waits until its textures are painted and its shaders compiled. Resolves to whether it stands. */
async function raise(r, model, handle) {
  const own = storeOf(r);
  if (!own.painted) {
    await Promise.all([prepareHouses(r).ready, r.warm(model.group)]);
    own.painted = true;
  }
  if (!handle.gone) { show(r, model.group); handle.stands = true; }
  return !handle.gone;
}

/**
 * A house whose middle is at x, z. The handle also has `plan`, `model` (see buildings/cottage.js), `stands`, and what can change later:
 * `inside` opens it towards the camera, `door` is how far its door is open, from 0 to 1, and `distant` draws the far model. `lift` is how far
 * its floor lies above the highest ground below it.
 */
export function createHouse(r, { x, z, yaw = 0, plan, distant = false, lift = 0.1, ...options }) {
  prepareHouses(r);
  plan ||= cottagePlan(options);
  const own = storeOf(r), key = `house:${plan.skin}`, { materials } = own.building, { out, back } = placeAt(x, z, yaw), pink = !isReady(key);
  // Level the floor just above the highest ground under the house. The walls reach down to the rest.
  const { main: { x0, x1, z0, z1 }, wing } = plan;
  let floor = -Infinity;
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) floor = Math.max(floor, r.gy(...out(x0 + (x1 - x0) * i / 8, z0 + ((wing?.z1 ?? z1) - z0) * j / 8)));
  floor += lift;
  const model = buildCottage(plan, pink ? PINK : materials, (u, v) => r.gy(...out(u, v)) - floor), { group } = model;
  const smoke = own.smokes.pop() || chimneySmoke(); // kept for the next house, or its shader would be compiled again
  const at = ([u, y, v], rest) => { const [wx, wz] = out(u, v); return { x: wx, y: floor + y, z: wz, ...rest }; };
  // The renderer keeps its lights 2.5 m apart, so a window beside the lantern would switch it off.
  const windows = model.windows.filter((w) => Math.hypot(w[0] - model.lamp[0], w[2] - model.lamp[2]) > 2.5);
  let cut = false, turned = 0, behind = 0; // seconds that the smoke has stood still
  group.name = `Houses/${MODELS.get(key)?.name || plan.skin}`;
  group.position.set(x, floor, z);
  group.rotation.y = yaw;
  smoke.mesh.position.set(...model.flue);
  group.add(smoke.mesh);
  const handle = keep(r, own.houses, {
    key, plan, model, inside: false, door: 0,
    bounds() { group.updateMatrixWorld(true); return group.children.filter((o) => o !== smoke.mesh).reduce((box, o) => box.expandByObject(o), new THREE.Box3()); },
    /** Called for every frame. Adds its lamps and fires to `fires`. */
    update(seconds, day, camera, fires) {
      const { inside, door } = handle, moved = door !== turned;
      if (moved) model.swing(turned = door);
      if ((inside || cut) && model.view(inside, ...back(camera.position.x, camera.position.z)) || moved) r.gl.shadowMap.needsUpdate = true;
      if (cut !== inside) r.sunShade?.touch(); // an open house has a live shadow
      cut = inside;
      if (isStill(r, x, z)) behind = seconds - smoke.uniforms.seconds.value; else smoke.uniforms.seconds.value = seconds - behind;
      smoke.uniforms.daylight.value = day;
      smoke.mesh.visible = !inside && !pink;
      if (pink) return;
      if (day < 1) fires.push(at(model.lamp, { light: 0.5 * (1 - day) }));
      if (day < 0.9) for (const w of windows) fires.push(at(w, { light: 0.32 * (1 - day) }));
      if (inside) for (const fire of model.hearths) fires.push(at(fire, { flame: 0.4, light: 0.35 + 0.6 * (1 - day) }));
    },
  }, () => { smoke.mesh.removeFromParent(); own.smokes.push(smoke); });
  handle.distant = distant;
  handle.ready = raise(r, model, handle).then(() => model.ready).then(() => !handle.gone);
  return handle;
}

// ------------------------------------------------------------ walls and arcades
const PINK_STONE = Object.fromEntries(Object.values(SURFACE).map((surface) => [surface, MISSING]));
/** The painted stone of walls for a renderer. It takes a moment to paint, so ask for it early; `ready` is a promise for the end. */
export function prepareMasonry(r, way) {
  const own = storeOf(r);
  return (own.masonry ||= masonryMaterials(r, way)).ready;
}
/** The ground that a wall or an arcade will take, as a test (x, z) => boolean, with `room` around it. */
export function masonryFootprint({ x, z, yaw = 0, plan, room = 0.3, ...options }) {
  const own = plan || masonryPlan(options), { back } = placeAt(x, z, yaw), { x: reach, z0, z1 } = masonryReach(own);
  return (wx, wz) => { const [u, v] = back(wx, wz); return Math.abs(u) < reach + room && v > z0 - room && v < z1 + room; };
}
/**
 * A wall or an arcade whose middle is at x, z, with its front towards +z turned by `yaw`. It stands on the lowest ground under it, and its
 * stones reach down into the rest. The handle also has `plan` and `model` (see masonry/build.js).
 */
export function createMasonry(r, { x, z, yaw = 0, plan, ...options }) {
  plan ||= masonryPlan(options);
  const own = storeOf(r), key = `walls:${plan.kind}`, pink = !isReady(key), stone = (own.masonry ||= masonryMaterials(r)), { out } = placeAt(x, z, yaw);
  const { x: reach, z0, z1 } = masonryReach(plan);
  let floor = Infinity;
  for (let i = 0; i <= 12; i++) for (const v of [z0, 0, z1]) floor = Math.min(floor, r.gy(...out(-reach + 2 * reach * i / 12, v)));
  const mine = pink ? null : stone.own(), model = buildMasonry(plan, mine ? mine.materials : PINK_STONE), { group } = model;
  if (mine) {
    // The shade of its joints comes when it is baked, and goes with the model.
    let map = null, gone = false;
    shadeMasonry(model, plan, { x: reach, z0, z1 }, stone.shop).then((baked) => { if (gone) baked?.dispose(); else { map = baked; mine.shade(map); } });
    const free = model.dispose;
    model.dispose = () => { gone = true; free(); map?.dispose(); mine.dispose(); };
  }
  group.name = `Walls/${MODELS.get(key)?.name || plan.kind}`;
  group.position.set(x, floor, z);
  group.rotation.y = yaw;
  const handle = keep(r, own.walls, { key, plan, model, bounds() { group.updateMatrixWorld(true); return new THREE.Box3().setFromObject(group); } });
  handle.ready = (async () => {
    await Promise.all([stone.ready, r.warm(group)]);
    if (!handle.gone) { show(r, group); handle.stands = true; }
    return !handle.gone;
  })();
  return handle;
}

/**
 * Every element that houses are made of, in rows on the ground round x, z. A look at the kit, not a thing of the world, so it is not in
 * MODELS, and only who asks for it loads it: `layOut` is layOutElements of buildings/catalog.js.
 */
export function createHouseParts(r, { x, z }, layOut) {
  prepareHouses(r);
  const own = storeOf(r), model = layOut(own.building.materials);
  model.group.name = 'Houses/Parts';
  model.group.position.set(x, r.gy(x, z) + 0.12, z);
  const handle = keep(r, own.houses, {
    key: 'parts', model,
    bounds: () => { model.group.updateMatrixWorld(true); return new THREE.Box3().setFromObject(model.group); },
    update() {},
  });
  handle.ready = raise(r, model, handle);
  return handle;
}

// ------------------------------------------------------------ trees
/** Lets what grows and lies at the foot of a tree follow the ground there. */
function settle(r, plan, y, { out }, scale) {
  const rise = (u, v) => Math.max(-0.3, Math.min(0.3, (r.gy(...out(u * scale, v * scale)) - y) / scale));
  for (const h of [...plan.herbs, ...plan.tufts, ...plan.stones]) h.at[1] = rise(h.at[0], h.at[2]);
  for (const s of plan.spurs) s.ground = s.points.map((p) => rise(p[0], p[2]));
}

/** The room that a tree takes, from the ground up. */
const treeBox = ({ high, reach }, x, y, z, scale) => new THREE.Box3(new THREE.Vector3(x - reach * scale, y, z - reach * scale), new THREE.Vector3(x + reach * scale, y + high * scale, z + reach * scale));

const landOf = (r) => (r.scenery || levelScenery(r.view.state)).biome?.id;
/** The plan for some options. `plans` has those that were made before: the same options give the same plan. */
function planTree(r, { plan, ...options }, plans) {
  if (plan) return plan;
  const id = JSON.stringify(Object.entries(options).sort());
  if (!plans.has(id)) plans.set(id, treePlan({ biome: landOf(r), ...options }));
  return plans.get(id);
}

/**
 * A wood. Trees with the same plan, or with the same options, share their meshes: a wood of a few plans is much cheaper to draw than one of
 * as many plans as trees. Each entry is { x, z, yaw, scale, tint } with a `plan` or the options of one. Without a `biome` they have the colours of
 * the land they stand on. `how` is { clear }, see plantTrees() in trees/tree.js. The handle also has `model` (see trees/tree.js), `stands` and `distant`.
 */
export function createTrees(r, list, how) {
  prepareTrees(r);
  const own = storeOf(r), plans = new Map(), uses = new Map();
  const places = list.map(({ x, z, yaw = 0, scale = 1, tint, ...options }) => {
    const plan = planTree(r, options, plans);
    uses.set(plan, (uses.get(plan) || 0) + 1);
    return { plan, at: [x, r.gy(x, z), z], yaw, scale, tint };
  });
  for (const { plan, at: [x, y, z], yaw, scale } of places) if (uses.get(plan) === 1) settle(r, plan, y, placeAt(x, z, yaw), scale);
  const model = plantTrees(places, own.wood, how);
  const handle = keep(r, own.woods, {
    key: `tree:${places[0].plan.species}`, model,
    bounds: () => places.reduce((box, { plan, at, scale }) => box.union(treeBox(plan, ...at, scale)), new THREE.Box3()),
  });
  handle.ready = model.ready.then(async (grown) => {
    if (grown && !handle.gone) await r.warm(model.group);
    if (!grown || handle.gone) return false;
    show(r, model.group);
    return handle.stands = true;
  });
  return handle;
}

/** One tree. Those that are asked for one after another, without a pause between them, become one wood, so a loop of calls stays cheap to draw. */
export function createTree(r, { x, z, yaw, scale = 1, tint, ...options }) {
  const own = storeOf(r);
  if (!own.batch) {
    const batch = own.batch = { trees: [], plans: new Map(), wood: null };
    batch.ready = Promise.resolve().then(() => {
      own.batch = null;
      batch.trees = batch.trees.filter((t) => !t.gone);
      if (!batch.trees.length) return false;
      batch.wood = createTrees(r, batch.trees.map((t) => t.place));
      return batch.wood.ready;
    });
  }
  const batch = own.batch, plan = planTree(r, options, batch.plans), tree = { place: { x, z, yaw, scale, tint, plan }, gone: false };
  batch.trees.push(tree);
  return {
    key: `tree:${plan.species}`, plan,
    ready: batch.ready.then((stands) => stands && !tree.gone),
    bounds: () => treeBox(plan, x, r.gy(x, z), z, scale),
    remove() {
      if (tree.gone) return;
      tree.gone = true;
      if (!batch.wood) return; // it has not been planted yet
      if (batch.trees.every((t) => t.gone)) batch.wood.remove(); else batch.wood.model.show(batch.trees.indexOf(tree), false);
      changed(r);
    },
  };
}

// ------------------------------------------------------------ objects, creatures and players
// The renderer draws these from the records of the simulation. A model made here is one more record of that kind which the simulation
// does not know, so it looks the same: with its flames, its light and its place in the shared pools.
function createRecord(r, key, { x, z, ...fields }, base) {
  const own = storeOf(r), [cx, cy] = worldToHex(x, z), id = `model:${++own.serial}`, record = { ...base, ...fields, id, x: cx, y: cy };
  if (Math.hypot(x - hx(cx, cy), z - hz(cx, cy)) > 1e-6) Object.assign(record, { wx: x, wz: z }); // off the middle of its cell, see entPos()
  own.records.set(id, record);
  const redraw = () => { r.lastScan = -Infinity; r.gl.shadowMap.needsUpdate = true; };
  redraw();
  return {
    key, record,
    ready: Promise.resolve().then(() => isGoods(record.type) && r.scene ? prepareGoods(r).then(() => true) : r.growWoods?.() ?? true), // trees have to grow and wood has to be painted, and the next frame has the rest
    bounds() {
      if (STATIC_PROPS[record.type] && record.kind === KIND.OBJECT) return r.stillBounds(record);
      const group = (r.dyn.get(id) || r.creatures.get(id))?.g; // empty before the first frame
      group?.updateMatrixWorld(true);
      return group ? new THREE.Box3().setFromObject(group) : new THREE.Box3();
    },
    remove() { if (own.records.delete(id)) redraw(); },
  };
}
/** `yaw` turns what is built one by one; still objects such as rocks and bushes are turned by their cell. */
export const createObject = (r, type, options) => createRecord(r, `object:${type}`, options, { kind: KIND.OBJECT, type });

/**
 * A barrel, a crate, a chest or a strongbox that is `made` to order: with a `seed`, how worn it is and any of the choices of goods/plan.js. It is an object of the game like any
 * other, which has its seed from its id if none is given.
 */
export const createGoods = (r, kind, made) => createObject(r, kind, made);

/** Stands still where it is put. Players take the gear of their class. */
export function createCreature(r, key, options) {
  const [kind, id] = key.split(':');
  const base = kind === KIND.PLAYER ? { kind, type: KIND.PLAYER, cls: id, eq: Object.fromEntries(Object.entries(CLASSES[id]?.eq || {}).map(([slot, item]) => [slot, { id: item, q: 1 }])) }
    : kind === KIND.NPC ? { kind, type: id === 'villager' ? NPC.MERCHANT : NPC.QUEST_CONTACT } : { kind: KIND.ENEMY, type: id };
  return createRecord(r, key, options, { ...base, st: {} });
}

/** Everything the renderer has to draw from records: what is in the simulation, and what was made here. */
export function recordsOf(r, state) {
  const { records } = storeOf(r), list = Object.values(state.entities);
  return records.size ? [...list, ...records.values()] : list;
}
/** Which way a record looks when nothing has turned it yet. */
export const yawOf = (e, salt, turn) => e.yaw ?? hash(e.x, e.y, salt) * turn;

// ------------------------------------------------------------ all of them
/** Any model by its key. One that nobody knows becomes a pink block. */
export function createModel(r, key, options) {
  const [kind, id] = key.split(':');
  if (kind === 'house' && MODELS.has(key)) return createHouse(r, { ...options, skin: id });
  if (kind === 'tree' && MODELS.has(key)) return createTree(r, { ...options, species: id });
  if (kind === 'walls' && MODELS.has(key)) return createMasonry(r, { ...options, kind: id });
  if (['creature', KIND.NPC, KIND.PLAYER].includes(kind)) return createCreature(r, key, options);
  return createObject(r, kind === KIND.OBJECT ? id : key, options);
}

/** Take away everything that was made for this renderer. The painted textures stay for the next models. */
export function clearModels(r) {
  const own = storeOf(r);
  for (const t of own.batch?.trees || []) t.gone = true;
  for (const model of [...own.houses, ...own.woods, ...own.walls]) model.remove();
  if (own.records.size) { own.records.clear(); r.lastScan = -Infinity; r.gl.shadowMap.needsUpdate = true; }
}

/** Hands the shapes of all houses and trees to `to`, see SkyShade. */
export function blockersOf(r, to) {
  const own = storeOf(r);
  for (const one of [...own.houses, ...own.woods]) if (one.stands) one.model.blockers?.(to);
}

/** Hands everything that casts a baked shadow to `to`, see SunShade. */
export function sunCastersOf(r, to) {
  const own = storeOf(r);
  for (const one of [...own.houses, ...own.woods]) if (one.stands) (one.model.sunCasters || one.model.blockers)?.call(one.model, to);
}

/** The renderer calls this for every frame, once its camera stands. Returns the lamps and fires of the houses as { x, y, z, light, flame }. */
export function updateModels(r, seconds, day) {
  const own = storeOf(r), fires = [];
  detailGoods(r);
  if (own.woods.size) {
    const { sun } = r, at = sun.target.position, back = sun.position.clone().sub(at).normalize(), right = new THREE.Vector3(0, 1, 0).cross(back).normalize();
    const lit = { at, right, up: back.cross(right), reach: sun.shadow.camera.right };
    const focus = { x: r.cam.x, z: r.cam.y };
    for (const wood of own.woods) if (wood.stands) wood.model.look(r.camera, lit, focus);
  }
  if (own.houses.size) {
    const { glow, day: sky } = own.building.materials;
    glow.color.setScalar(1.15 - 0.35 * day); // a small warm accent by day; at night it carries the picture
    sky.color.setRGB(0.1 + 1.5 * day, 0.13 + 1.5 * day, 0.24 + 1.36 * day); // the sky behind the windows
    for (const house of own.houses) if (house.stands) house.update(seconds, day, r.camera, fires);
  }
  return fires;
}
