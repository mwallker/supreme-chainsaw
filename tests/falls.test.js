// The falls of the playground: they run down the hill, go over its edge and reach the river of the biome, whatever the seed.
import assert from 'node:assert/strict';
import { register } from 'node:module';

const three = new URL('../vendor/three.module.min.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(
  `export const resolve = (s, c, next) => s === 'three' ? { url: ${JSON.stringify(three)}, shortCircuit: true } : next(s, c);`));

const { biomes, biomeWater, hill, hillLevel, layoutBiome, SIDE } = await import('../js/render/vfx/biome-profiles.js');
const { stage } = await import('../js/render/vfx/stage.js');
const { HOME, PLOT } = await import('../js/render/vfx/relief.js');
const { FALLS, clearArc, fallsPlan, needed } = await import('../js/render/vfx/falls-plan.js');
const { dressFalls, fallLevel, shapeFalls } = await import('../js/render/vfx/waterfalls.js');
const THREE = await import(three);
const { CATALOG } = await import('../js/render/catalog.js');
const { WorldMap } = await import('../js/gameplay/map.js');
const { CELL, ROW, hx, hz, neighbors, worldToHex } = await import('../js/gameplay/hex.js');
const { T } = await import('../js/data/tiles.js');

const SEEDS = [718, 1, 42, 99, 7, 1234];
const lattice = (seed) => {
  const S = 0.34, NX = 208, NZ = 160, h = new Float32Array(NX * NZ);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) h[j * NX + i] = hillLevel(i * S, j * S, seed) * 0.45;
  return { S, NX, NZ, h };
};

for (const biome of biomes) for (const seed of SEEDS) {
  const name = `${biome.id} ${seed}`, plan = fallsPlan(biome, seed);
  assert.equal(!!plan, hill.stands(biome), `${name}: a fall wherever there is a hill`);
  for (const ground of ['flat', 'slope']) assert.equal(fallsPlan(biome, seed, ground), null, `${name}: no fall without a cliff`);
  if (!plan) continue;
  assert.ok(FALLS[biome.id].name && CATALOG.some((e) => e.key === `scenery:${plan.kind}fall`), `${name}: no card in the catalog`);

  // The stream lies on the hill and ends at its southern edge.
  const lip = plan.stream.at(-1);
  for (const { x, z } of plan.stream) assert.ok(hillLevel(x, z, seed) >= 5, `${name}: the stream leaves the hill`);
  assert.equal(hillLevel(lip.x, lip.z + 0.1, seed), 0, `${name}: the lip is not at the edge`);

  // Its bed always runs downhill and is dug into the ground, and nothing else is touched.
  const lat = lattice(seed), before = lat.h.slice(), { points } = shapeFalls(lat, plan);
  assert.ok(points.length > 40, `${name}: the stream is cut short`);
  for (let i = 1; i < points.length; i++) assert.ok(points[i].bed < points[i - 1].bed, `${name}: the stream runs uphill`);
  assert.ok(points.at(-1).bed > 1.5, `${name}: hardly any height to fall from`);
  lat.h.forEach((h, k) => {
    const x = k % lat.NX * lat.S, z = Math.floor(k / lat.NX) * lat.S, near = Math.min(...points.map((p) => Math.hypot(p.x - x, p.z - z)));
    assert.ok(h === before[k] || (h < before[k] && near < 1.2) || (h > before[k] && plan.heap && Math.hypot(plan.foot.x - x, plan.foot.z - z) < plan.heap.wide), `${name}: the ground changed at ${x}, ${z}`);
  });

  // The pool lies at the foot of the rock, and the brook takes it to the river. The stage stays dry, and heights are as they were.
  const map = new WorldMap(SIDE, SIDE, new Uint8Array(SIDE * SIDE)), plain = new WorldMap(SIDE, SIDE, new Uint8Array(SIDE * SIDE));
  layoutBiome(map, biome, seed, 'hill', false, plan);
  layoutBiome(plain, biome, seed, 'hill');
  assert.deepEqual(map.elev, plain.elev);
  const changed = [...map.tiles.keys()].filter((k) => map.tiles[k] !== plain.tiles[k]);
  for (const k of changed) {
    assert.ok(!map.elev[k], `${name}: water on the hill`);
    assert.ok(map.tiles[k] === T.SHALLOW || (map.tiles[k] === T.DEEP && plain.tiles[k] === T.SHALLOW), `${name}: the brook is too deep to wade`); // only its mouth may be deep, in the river
    assert.ok(Math.hypot(hx(k % SIDE, Math.floor(k / SIDE)) - hx(stage.x, stage.y), hz(k % SIDE, Math.floor(k / SIDE)) - hz(stage.x, stage.y)) > stage.radius + CELL, `${name}: water on the stage`);
  }
  if (plan.heap) { assert.equal(changed.length, 0, `${name}: sand makes no pool`); continue; }
  const start = map.idx(...worldToHex(plan.foot.x, plan.foot.z)), seen = new Set([start]), todo = [start];
  assert.equal(map.tiles[start], T.SHALLOW, `${name}: it does not land in its pool`);
  let river = false;
  while (todo.length && !river) {
    const k = todo.pop(), x = k % SIDE, y = Math.floor(k / SIDE);
    river = biomeWater(biome, hx(x, y) - hx(stage.x, stage.y), y, seed);
    for (const [a, b] of neighbors(x, y)) { const n = map.idx(a, b); if (map.inb(a, b) && [T.SHALLOW, T.DEEP].includes(map.tiles[n]) && !seen.has(n)) { seen.add(n); todo.push(n); } }
  }
  assert.ok(river, `${name}: the brook does not reach the river`);
  assert.ok(plan.mouth < HOME.z + (PLOT * ROW + 0.5) * CELL, `${name}: the brook leaves the plot`);
}
// The map of the river: deeper away from the banks, with a current from the fall to where the water leaves the land. A lake has none.
const { channelMap, courseMap, DEEPEST, FASTEST } = await import('../js/render/vfx/water-maps.js');
const read = (map, x, z) => {
  const { width, height, data } = map.image, k = 4 * (Math.min(height - 1, Math.floor(z / 20 * height)) * width + Math.min(width - 1, Math.floor(x / 20 * width)));
  return { deep: data[k] / 255 * DEEPEST, vx: (data[k + 1] - 128) / 127 * FASTEST, vz: (data[k + 2] - 128) / 127 * FASTEST, foam: data[k + 3] / 255 };
};
const fallsAt = { x: 10, z: 3, half: 0.7 };
const course = channelMap(20, 20, (x, z) => (Math.abs(x - 10) < 1.2 && z > 1.5 && z < 12) || (z > 11 && z < 16), [], fallsAt);
assert.equal(read(course, 3, 3).deep, 0, 'dry land has a depth');
assert.ok(read(course, 5, 13.5).deep > read(course, 5, 11.3).deep, 'it is not deeper away from the bank');
assert.ok(read(course, 10, 8).vz > 0.1 && Math.abs(read(course, 10, 8).vx) < 0.05, 'the brook does not run away from the fall');
assert.ok(read(course, 3, 13.5).vx > 0.02 && read(course, 17, 13.5).vx > 0.02, 'the river does not run on past the brook');
assert.ok(read(course, 10, 4.5).foam > read(course, 10, 9).foam, 'foam does not thin out on its way');
const lake = channelMap(20, 20, (x, z) => Math.hypot(x - 10, z - 10) < 5, [{ x: 10, z: 10, w: 1 }], null);
assert.equal(read(lake, 10, 10).deep, 0, 'a stone in the water is no bank');
for (const [x, z] of [[7, 10], [13, 10], [10, 7]]) { const { vx, vz, foam, deep } = read(lake, x, z); assert.ok(!vx && !vz && !foam && deep > 0.3, 'a lake has a current'); }

// Lava is painted in metres along its course and across it. These go on evenly, also into a pocket at the bank, or the paint would be crushed.
const at = (map, x, z) => { const { width, height, data } = map.image, k = 4 * (Math.floor(z / 20 * height) * width + Math.floor(x / 20 * width)); return { along: data[k], across: data[k + 1], flows: data[k + 2], far: data[k + 3] }; };
const inBed = (x, z) => Math.abs(z - 10) < 1.5 || (x > 6 && x < 6.6 && z > 11.7 && z < 12.2), lava = courseMap(20, 20, inBed, [], null);
for (let x = 2; x < 18; x += 2) {
  const here = at(lava, x, 10), next = at(lava, x + 1, 10), side = at(lava, x, 10.8);
  assert.ok(here.flows === 1 && next.along - here.along > 0.5 && next.along - here.along < 1.7, `the course of the lava does not go on at ${x}`);
  assert.ok(Math.abs(side.across - here.across) > 0.4 && Math.abs(side.along - here.along) < 0.4, `the way across is not across at ${x}`);
}
assert.ok(Math.abs(at(lava, 6.3, 12).along - at(lava, 6.3, 11.3).along) < 1, 'a pocket at the bank has a course of its own');
assert.ok(at(lava, 10, 10).far > 1 && at(lava, 10, 3).far === 0, 'the way to the bank is wrong');
const still = courseMap(20, 20, (x, z) => Math.hypot(x - 10, z - 10) < 5, [], null);
assert.ok(at(still, 10, 10).flows === 0 && Math.abs(at(still, 12, 10).along - at(still, 8, 10).along) > 1.5, 'a lake of lava runs somewhere, or has no paint');

// A ledge below the lip puts the arc off, but what leaves it flies on.
const free = Array.from({ length: 21 }, (_, j) => j / 20), ledge = free.map((_, j) => (j < 6 ? 0.55 : 0)), arc = clearArc(free, ledge);
assert.deepEqual(clearArc(free, free.map(() => -1)), free, 'nothing is in the way, and yet the arc changes');
assert.ok(arc.every((z, j) => z >= ledge[j]), 'the fall goes through the ledge');
for (let j = 7; j < 20; j++) assert.ok(arc[j + 1] - arc[j] > 0.049, `the fall drops straight down behind the ledge, at ${j}`);
// A mesh keeps the rows that give it its shape: none on a straight line, and all that stand out by more than the slack.
const off = ([x, y, z], [ax, ay, az], [bx, by, bz]) => {
  const d = [bx - ax, by - ay, bz - az], t = Math.max(0, Math.min(1, ((x - ax) * d[0] + (y - ay) * d[1] + (z - az) * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2)));
  return Math.hypot(ax + t * d[0] - x, ay + t * d[1] - y, az + t * d[2] - z);
};
const bow = Array.from({ length: 41 }, (_, i) => [i / 10, Math.sin(i / 10), 0, i / 10, Math.sin(i / 10) + (i === 23 ? 0.2 : 0), 1]);
assert.deepEqual(needed(bow.map(([x]) => [x, 2 * x, 0]), 0.001), [0, 40], 'a straight strip needs more than its ends');
assert.deepEqual(needed(bow.slice(0, 1), 0.001), [0], 'a single row does not stay one');
const picks = [0.004, 0.01, 0.03].map((slack) => {
  const kept = needed(bow, slack);
  for (let n = 1; n < kept.length; n++) for (let i = kept[n - 1]; i <= kept[n]; i++) for (const k of [0, 3]) {
    assert.ok(off(bow[i].slice(k, k + 3), bow[kept[n - 1]].slice(k, k + 3), bow[kept[n]].slice(k, k + 3)) <= slack + 1e-9, `row ${i} is missed by more than ${slack}`);
  }
  assert.ok(kept.includes(23), 'a corner that stands out is lost');
  return kept;
});
for (const [fine, coarse] of [[picks[0], picks[1]], [picks[1], picks[2]]]) assert.ok(coarse.length < fine.length && coarse.every((i) => fine.includes(i)), 'a coarser level has rows of its own');

// The nearer a fall the finer it is, and it does not flicker between two levels.
assert.deepEqual([900, 381, 379, 131, 129, 0].map((px) => fallLevel(px)), [0, 0, 1, 1, 2, 2]);
assert.deepEqual([fallLevel(370, 0), fallLevel(385, 1), fallLevel(340, 0)], [0, 0, 1], 'it goes back and forth at the switch');

// What each level may cost at most, in triangles, with the spray. Before there were levels, a fall of water had 6,364 of them at any distance.
const BUDGET = { water: [3400, 1500, 750], lava: [1600, 1000, 360], sand: [3900, 2050, 1000], void: [1750, 820, 400] }, ICE = [4000, 2100, 1150];
const facing = (geo, count) => geo.instanceCount !== undefined && geo.isInstancedBufferGeometry ? 2 * geo.instanceCount : count / 3;
const meshes = (group) => { const list = []; group.traverse((m) => { if (m.isMesh) list.push(m); }); return list; };
for (const biome of biomes) for (const seed of [718, 5]) {
  const plan = fallsPlan(biome, seed);
  if (!plan) continue;
  const lat = lattice(seed), falls = shapeFalls(lat, plan), { S, NX, NZ, h } = lat, land = new THREE.PlaneGeometry(1, 1, NX - 1, NZ - 1), { position } = land.attributes;
  for (let k = 0; k < h.length; k++) position.setXYZ(k, k % NX * S, h[k], Math.floor(k / NX) * S);
  const gy = (x, z) => {
    const u = Math.max(0, Math.min(NX - 1.001, x / S)), v = Math.max(0, Math.min(NZ - 1.001, z / S)), i = Math.floor(u), j = Math.floor(v), k = j * NX + i;
    return (h[k] * (1 - u + i) + h[k + 1] * (u - i)) * (1 - v + j) + (h[k + NX] * (1 - u + i) + h[k + NX + 1] * (u - i)) * (v - j);
  };
  const r = { gy, lowPower: false, scene: new THREE.Scene(), water: { position: { y: 0.12 } }, waterTime: { value: 0 }, terrain: { geometry: land }, gl: { domElement: { height: 850 }, shadowMap: {} } };
  const look = { glow: '#a040ff', cliff: { shade: '#444444', light: '#999999' }, ground: { sand: ['#c8a060', '#d8b070'], crest: ['#e0c080', '#f0d090'] } };
  const fall = dressFalls(r, falls, { look, water: {} }), [flowing, ice] = fall.group.children, camera = new THREE.PerspectiveCamera(30, 1.6, 0.1, 500);
  const seen = [6, 14, 40].map((far) => {
    camera.position.set(plan.foot.x, 1, plan.foot.z + far);
    fall.update({ frozen: 0, camera });
    return [flowing, ice].filter(Boolean).map((part) => meshes(part).reduce((sum, { geometry }) => sum + facing(geometry, geometry.drawRange.count), 0));
  });
  seen.forEach(([wet, icy], level) => {
    assert.ok(wet > 100 && wet <= BUDGET[plan.kind][level], `${biome.id} ${seed}: ${wet} triangles at level ${level}`);
    assert.ok(icy === undefined || (icy > 100 && icy <= ICE[level]), `${biome.id} ${seed}: ${icy} triangles of ice at level ${level}`);
  });
  for (const { geometry } of meshes(fall.group)) if (geometry.userData.levels) {
    const { index, attributes, userData: { levels } } = geometry, [full] = levels, corners = new Set(index.array.slice(0, full.count));
    assert.equal(levels.reduce((sum, { count }) => sum + count, 0), index.count, 'the levels are not the whole index');
    for (const { start, count } of levels) for (let k = start; k < start + count; k++) assert.ok(corners.has(index.getX(k)), `${biome.id} ${seed}: a level has a point without a normal`);
    assert.ok(attributes.position.array.every(Number.isFinite), `${biome.id} ${seed}: a point is nowhere`);
  }
  r.lowPower = true;
  camera.position.set(plan.foot.x, 1, plan.foot.z + 5);
  fall.update({ frozen: 0, camera });
  assert.ok(meshes(flowing).every(({ geometry: { userData, drawRange } }) => !userData.levels || drawRange.start === userData.levels[1].start), `${biome.id}: reduced graphics draw the finest level`);
  fall.dispose();
}
// What is see-through is drawn before the waterfall where it is further from the camera, and after it where it is nearer.
{
  const { FallCut, FALL_CUT, cuttable } = await import('../js/render/fall-cut.js');
  const scene = new THREE.Scene(), cut = new FallCut(scene), material = cuttable(new THREE.ShaderMaterial({ transparent: true, fragmentShader: 'void main() { gl_FragColor = vec4(1.); }' }));
  const puff = new THREE.Mesh(new THREE.PlaneGeometry(), material);
  puff.renderOrder = 5;
  cut.add(puff);
  const [twin] = cut.far.children, side = (mesh) => { mesh.onBeforeRender(null, null, null, null, material); return FALL_CUT.value.x; };
  assert.match(material.fragmentShader, /fallCut[^]*discard/);
  assert.ok(twin.renderOrder > -3.4 && twin.renderOrder < -2.9, 'the far side is not between the ground and the waterfall');
  assert.ok(!cut.far.visible && side(puff) === 0, 'cut without a waterfall in view');
  cut.depth = 7;
  assert.deepEqual([cut.far.visible, side(twin), side(puff), FALL_CUT.value.y], [true, -1, 1, 7]);
  puff.visible = false;
  assert.equal(twin.visible, false, 'the far side shows what is hidden');
  cut.remove(puff);
  assert.equal(cut.far.children.length, 0);
}
console.log(`Checked the falls of ${Object.keys(FALLS).length} biomes with ${SEEDS.length} seeds`);
