// Generated barrels, crates and chests: a seed always gives the same thing, seeds differ, and all of them fit a cell.
import assert from 'node:assert/strict';
import { register } from 'node:module';

const three = new URL('../vendor/three.module.min.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(
  `export const resolve = (s, c, next) => s === 'three' ? { url: ${JSON.stringify(three)}, shortCircuit: true } : next(s, c);`));
const THREE = await import('three');
const { ROOM, choices, goodsPlan, kinds, seedOf } = await import('../js/render/goods/plan.js');
const { LEVELS, goodsMesh } = await import('../js/render/goods/model.js');
const { planOf } = await import('../js/render/goods/goods.js');
const { closest, detailOf, shareOf, GOODS } = await import('../js/render/detail.js');
const { at } = await import('../js/render/buildings/atlas.js');
const { bakeJoints } = await import('../js/render/buildings/joints.js');

const { stains, woods } = await import('../js/blueprints/woods.js');
const { isWood } = await import('../js/render/buildings/atlas.js');
const { cottagePlan } = await import('../js/blueprints/house.js');

const material = new THREE.MeshBasicMaterial(), seeds = Array.from({ length: 120 }, (_, i) => i * 7919 + 3);
const shapeOf = (plan) => { const { mesh, levels } = goodsMesh(plan, material); return { ...mesh.geometry.attributes, index: mesh.geometry.index.array, levels, mesh }; };
/** The most triangles of each kind for each level of detail. */
const LIMITS = { barrel: [760, 380, 80], crate: [1000, 340, 12], chest: [930, 400, 40], strongbox: [900, 380, 40] };

for (const kind of kinds) {
  // ---- the same seed is the same thing, and other seeds are others
  assert.deepEqual(goodsPlan({ kind, seed: 42 }), goodsPlan({ kind, seed: 42 }), `${kind}: a seed always gives the same plan`);
  assert.equal(new Set(seeds.map((seed) => JSON.stringify({ ...goodsPlan({ kind, seed }), seed: 0 }))).size, seeds.length, `${kind}: no two seeds give the same plan`);
  for (const [id, values] of Object.entries(choices[kind])) {
    const seen = new Set(seeds.map((seed) => goodsPlan({ kind, seed }).look[id]));
    for (const value of values) {
      assert.ok(seen.has(value), `${kind}: some seed gives ${id} ${value}`);
      // A tub is always open.
      if (!(kind === 'barrel' && id === 'top')) assert.equal(goodsPlan({ kind, seed: 5, [id]: value }).look[id], value, `${kind}: ${id} can be chosen`);
    }
    assert.ok(values.includes(goodsPlan({ kind, seed: 5, [id]: 'nonsense' }).look[id]), `${kind}: an unknown ${id} follows the seed`);
  }
  const sizes = seeds.map((seed) => goodsPlan({ kind, seed }).high);
  assert.ok(Math.max(...sizes) / Math.min(...sizes) > 1.2, `${kind}: heights differ`);

  // ---- every one fits its cell, and all its numbers are sound
  for (const [i, seed] of seeds.entries()) {
    const wear = [undefined, 0, 1][i % 3], state = kind === 'barrel' ? { liquid: ['empty', 'water', 'oil', 'poison', 'powder'][i % 5] } : ['chest', 'strongbox'].includes(kind) ? { locked: i % 2 === 0, open: i % 4 === 1 } : {};
    const plan = goodsPlan({ kind, seed, wear, ...state }), { position, normal, uv, index, levels, mesh } = shapeOf(plan), name = `${kind} ${seed}`;
    for (const a of Object.values(mesh.geometry.attributes)) assert.ok(a.array.every(Number.isFinite), `${name}: finite numbers`);
    for (let k = 0; k < uv.count; k++) assert.ok(uv.getX(k) >= 0 && uv.getX(k) <= 1 && uv.getY(k) >= 0 && uv.getY(k) <= 1, `${name}: stays on the painting`);
    let reach = 0, top = 0, low = 0, still = 0;
    for (let k = 0; k < position.count; k++) {
      const y = position.getY(k), d = Math.hypot(position.getX(k), position.getZ(k));
      top = Math.max(top, y); low = Math.min(low, y);
      if (plan.open && position.getZ(k) < -.15) still = Math.max(still, d); else reach = Math.max(reach, d);
    }
    assert.ok(reach <= ROOM.reach && plan.reach <= ROOM.reach, `${name}: reaches ${reach.toFixed(3)} m`);
    assert.ok(still <= ROOM.open, `${name}: its open lid reaches ${still.toFixed(3)} m`);
    assert.ok(top <= plan.top + 1e-6 && top <= ROOM.high, `${name}: is ${top.toFixed(3)} m high, and its plan says ${plan.top.toFixed(3)}`);
    assert.ok(low > -.03, `${name}: goes ${low.toFixed(3)} m below the ground`);
    assert.ok(normal.array.some((v) => v), name);

    // ---- its levels of detail lie one behind the other, each with fewer triangles
    assert.equal(levels.length, LEVELS);
    let from = 0;
    levels.forEach(([first, count], level) => {
      assert.equal(first, from, `${name}: level ${level} begins where the last one ends`); from += count;
      assert.ok(count > 0 && count / 3 <= LIMITS[kind][level], `${name}: ${count / 3} triangles at level ${level}`);
      assert.ok(!level || count < levels[level - 1][1], `${name}: level ${level} is simpler`);
      const box = new THREE.Box3(), p = new THREE.Vector3();
      for (let k = first; k < first + count; k++) box.expandByPoint(p.fromBufferAttribute(position, index[k]));
      if (level) for (const axis of ['x', 'y', 'z']) assert.ok(Math.abs(box.max[axis] - levels.box.max[axis]) < .09, `${name}: level ${level} is as large along ${axis}`); else levels.box = box;
    });
    assert.equal(from, index.length, name);
    assert.deepEqual({ ...mesh.geometry.drawRange }, { start: 0, count: levels[0][1] }, `${name}: begins in full`);
  }
}

// ---- what happens to a thing does not turn it into another one
const same = (a, b, parts, name) => { for (const id of parts) assert.deepEqual(a[id], b[id], `${name}: the same ${id}`); };
for (const seed of seeds) {
  for (const kind of ['chest', 'strongbox']) same(goodsPlan({ kind, seed }), goodsPlan({ kind, seed, open: true, locked: true }), ['look', 'long', 'deep', 'high', 'handles', 'rust'], `${kind} ${seed}`);
  assert.ok(goodsPlan({ kind: 'chest', seed }).lid.ends && !goodsPlan({ kind: 'strongbox', seed }).lid.ends, 'a chest has a round lid and a strongbox a flat one');
  same(goodsPlan({ kind: 'barrel', seed }), goodsPlan({ kind: 'barrel', seed, liquid: 'water' }), ['look', 'staves', 'hoops', 'lid', 'high', 'belly'], `barrel ${seed}`);
  assert.equal(goodsPlan({ kind: 'barrel', seed, liquid: 'powder' }).look.top, 'lid', 'powder is kept under a lid');
}

// ---- an object keeps its look wherever it is pushed, and can say how it is made
assert.deepEqual(planOf({ type: 'barrel', id: 'b1', x: 1, y: 2 }), planOf({ type: 'barrel', id: 'b1', x: 7, y: 3 }));
assert.notEqual(seedOf({ id: 'b1' }), seedOf({ id: 'b2' }));
assert.equal(seedOf({ id: 'b1', seed: 9 }), 9);
assert.equal(planOf({ type: 'quest_cache', id: 'q' }).kind, 'chest');
assert.equal(planOf({ type: 'crate', id: 'c', shape: 'slatted' }).look.shape, 'slatted');

// ---- the level of detail follows the size on the screen, and stays the same while the camera turns
assert.deepEqual([.1, .04, .01].map((share) => detailOf(share, -1, false, GOODS)), [0, 1, 2]);
for (const away of [4, 8, 16, 30]) {
  const levels = new Set(), at = { x: 3, y: .3, z: 1 };
  let was = -1, last = 0;
  for (let a = 0; a < 6.3; a += .1) {
    const eye = { x: Math.cos(a) * away, y: away, z: Math.sin(a) * away }, now = Math.hypot(eye.x - at.x, eye.y - at.y, eye.z - at.z);
    was = detailOf(shareOf(.6, closest(eye, at, { x: 0, z: 0 }), 2.75), was, now < last, GOODS); last = now; levels.add(was);
  }
  assert.equal(levels.size, 1, `no change in a whole turn at ${away} m`);
}

// ---- ambient occlusion: every level has its own, darker near the ground and in the joints than on an open lid
for (const kind of kinds) for (const seed of [3, 718]) {
  const { mesh, occlusion } = goodsMesh(goodsPlan({ kind, seed }), material), { position, level } = mesh.geometry.attributes, { spots, data, width, height } = bakeJoints(occlusion());
  const open = [0, 1, 2].map(() => ({ low: [], high: [] })), tops = [0, 0, 0];
  for (let i = 0; i < position.count; i++) tops[level.getX(i)] = Math.max(tops[level.getX(i)], position.getY(i));
  for (let i = 0; i < position.count; i++) {
    const v = data[(Math.floor(spots[i * 2 + 1] * height) * width + Math.floor(spots[i * 2] * width)) * 2], y = position.getY(i);
    if (y < .03) open[level.getX(i)].low.push(v); else if (y > tops[level.getX(i)] - .04) open[level.getX(i)].high.push(v);
  }
  const mean = (a) => a.reduce((n, v) => n + v, 0) / a.length;
  for (const [i, { low, high }] of open.entries()) assert.ok(mean(low) < mean(high) - 25, `${kind} ${seed}, level ${i}: ${mean(low)} at the foot, ${mean(high)} at the top`);
}
// ---- the wood is oak unless told otherwise, and another one changes nothing but the colour of what shows wood
assert.ok(isWood(...at('timber3', .5, .5)) && isWood(...at('planks', .5, .5)) && !isWood(...at('white', .5, .5)) && !isWood(...at('wall', .5, .5)));
for (const plan of [(given) => cottagePlan({ seed: 7, ...given }), ...kinds.map((kind) => (given) => goodsPlan({ kind, seed: 7, ...given }))]) {
  assert.equal(plan({}).wood, 'oak'); assert.equal(plan({ wood: 'nonsense' }).wood, 'oak');
  for (const wood of woods) assert.deepEqual({ ...plan({ wood }), wood: 'oak' }, plan({}), `${wood} changes nothing else`);
}
assert.equal(new Set(seeds.map((seed) => goodsPlan({ seed, wood: 'auto' }).wood)).size, woods.length, 'auto gives every wood');
for (const kind of kinds) for (const wood of woods.slice(1)) {
  const plain = shapeOf(goodsPlan({ kind, seed: 7 })), dyed = shapeOf(goodsPlan({ kind, seed: 7, wood })), { by } = stains[wood];
  assert.deepEqual(dyed.position.array, plain.position.array);
  let changed = 0, kept = 0;
  for (let i = 0; i < plain.color.array.length; i++) {
    const a = plain.color.array[i], b = dyed.color.array[i];
    if (a === b) kept++; else { changed++; assert.ok(Math.abs(b - a * by[i % 3]) < 1e-5, `${kind} in ${wood}`); }
  }
  assert.ok(changed && kept, `${kind} in ${wood}: its wood changes and its iron does not`);
}
console.log('goods ok');
