// The questions of gameplay/walking.js, asked without a game, a fight or a player.
import test from 'node:test';
import assert from 'node:assert/strict';
import { T } from '../js/data/tiles.js';
import { WorldMap, blockedOutline, buildIndex, stampWalls } from '../js/gameplay/map.js';
import { alignToGrid, areaEdge, houseShift, obstacles, outline, tooSteep, walkArea, walkGround, walkRoute, whyBlocked, APART, BLOCKED, BODY, OPEN } from '../js/gameplay/walking.js';
import { cellsRound, doorway, houseAt, houseWalls, indoors } from '../js/gameplay/houses.js';
import { hx, hz, neighbors, worldToHex } from '../js/gameplay/hex.js';
import { mulberry32 } from '../js/rng.js';
import { BEINGS, FIXTURES, blocks } from '../js/data/blocking.js';
import { OBJECTS } from '../js/data/objects.js';
import { TILES } from '../js/data/tiles.js';
import { cottagePlan } from '../js/blueprints/house.js';
import { biomes, layoutBiome, SIDE } from '../js/render/vfx/biome-profiles.js';
import { stage } from '../js/render/vfx/stage.js';
import { WADE, depthAt, fathom } from '../js/render/vfx/water-depth.js';
import { loadParts } from '../js/render/vfx/biome-parts.js';

await loadParts(['halls']); // the caverns are laid out by their own code

const plain = (W = 40, H = 40) => new WorldMap(W, H, new Uint8Array(W * H).fill(T.GRASS));
const world = (map, entities = {}, levelInfo = null) => buildIndex({ entities, surfaces: {}, levelInfo }, map);
const me = { x: 10, y: 20 };

test('water splits the map into what has a way to it and what has none', () => {
  const map = plain();
  for (let y = 0; y < 40; y++) for (const x of [20, 21]) map.tiles[map.idx(x, y)] = T.DEEP;
  const index = world(map), { kind, cliffs } = walkGround(map, index, me);
  assert.equal(kind[map.idx(5, 5)], OPEN);
  assert.equal(kind[map.idx(20, 9)], BLOCKED);
  assert.equal(kind[map.idx(30, 9)], APART);
  assert.equal(cliffs.length, 0);
  assert.equal(whyBlocked(map, index, 20, 9), 'Deep Water');
  assert.deepEqual([...(walkRoute(map, index, me, 30, 20))], [], 'no way');
  assert.equal(walkRoute(map, index, me, 20, 20), null, 'nobody can stand there');
});

test('a cliff parts cells that can both be stood on', () => {
  const map = plain();
  for (let y = 0; y < 40; y++) for (let x = 20; x < 40; x++) map.elev[map.idx(x, y)] = 3;
  const { kind, cliffs } = walkGround(map, world(map), me);
  assert.equal(kind[map.idx(30, 20)], APART);
  assert.ok(cliffs.length > 40);
  for (const [x, y, nx, ny] of cliffs) assert.equal(Math.abs(map.el(x, y) - map.el(nx, ny)), 3);
});

test('objects and bodies are in the way, one\'s own body is not', () => {
  const map = plain(), wolf = { id: 'w', kind: 'enemy', type: 'wolf', x: 15, y: 20 }, self = { id: 'm', kind: 'player', ...me };
  const index = world(map, { w: wolf, m: self, b: { id: 'b', kind: 'object', type: 'crate', x: 10, y: 24 } });
  const { kind } = walkGround(map, index, self), area = walkArea(map, index, self, 12);
  assert.equal(kind[map.idx(15, 20)], BODY);
  assert.equal(kind[map.idx(14, 20)], OPEN, 'a body takes up one cell');
  assert.equal(kind[map.idx(10, 24)], BLOCKED);
  assert.equal(whyBlocked(map, index, 10, 24), 'Crate');
  assert.equal(area.g[map.idx(10, 20)], 0);
  assert.equal(area.g[map.idx(15, 20)], Infinity);
  assert.ok(area.g[map.idx(10, 30)] <= 12 && area.g[map.idx(10, 30)] > 8);
  assert.equal(area.map, map);
  for (let i = 0; i < kind.length; i++) if (kind[i] === BODY) assert.equal(area.g[i], Infinity, 'nobody walks through a body');
  assert.ok(kind.some((k, i) => k === BODY && area.shown[i] < Infinity), 'the area is drawn under the bodies');
  assert.equal(walkArea(map, index, self, 0), null, 'no movement, no area');
});

test('the only way into a house leads through its door', () => {
  const map = plain(80, 80), house = houseAt(hx(40, 40), hz(40, 40), { seed: 718 }), walls = houseWalls(house);
  stampWalls(map, walls);
  const index = world(map, {}, { walls, buildings: [{ house }] }), outside = { x: 5, y: 5 }, { at } = doorway(house);
  const inner = [];
  for (let y = 0; y < 80; y++) for (let x = 0; x < 80; x++) if (indoors(house, hx(x, y), hz(x, y), 0.5)) inner.push([x, y]);
  const open = () => { const { kind } = walkGround(map, index, outside); return inner.filter(([x, y]) => kind[map.idx(x, y)] === OPEN).length; };
  assert.ok(open() > inner.length / 2, 'the room can be reached');
  const [dx, dy] = worldToHex(...at);
  for (let y = dy - 3; y <= dy + 3; y++) for (let x = dx - 3; x <= dx + 3; x++) if (Math.hypot(hx(x, y) - at[0], hz(x, y) - at[1]) < 1.1) map.tiles[map.idx(x, y)] = T.WALL;
  map.invalidateNav();
  world(map, {}, { walls, buildings: [{ house }] });
  assert.equal(open(), 0, 'not with the door walled up');
});

test('the edge of the reach agrees with the cells round a house and in it', () => {
  let before = 0, after = 0;
  for (const seed of [718, 7, 12, 3, 4, 5, 21]) for (const moved of [false, true]) {
    const [dx, dz] = moved ? houseShift(houseAt(0, 0, { seed })) : [0, 0], house = houseAt(hx(25, 25) + dx, hz(25, 25) + dz, { seed }), walls = houseWalls(house), map = plain(50, 50);
    assert.ok(Math.abs(dx) <= 0.31 && Math.abs(dz) <= 0.51);
    stampWalls(map, walls);
    const index = world(map, {}, { walls, buildings: [{ house }] }), { kind } = walkGround(map, index, { x: 3, y: 3 }), { gap } = blockedOutline(map, house.x, house.z, 9);
    for (const [x, y, wx, wz] of cellsRound(house, 6)) {
      const free = map.nav.walk[map.idx(x, y)];
      assert.equal(gap(wx, wz) > 0, !!free, `cell ${x},${y} of house ${seed}`);
      if (!free || !indoors(house, wx, wz, 0.15)) continue;
      if (moved) { after++; assert.equal(kind[map.idx(x, y)], OPEN, 'one gets everywhere in the room'); } else before++;
    }
  }
  assert.ok(after >= before, 'the place on the grid costs no room');
});

test('a river can be waded where it is shallow enough', () => {
  const lake = (half) => { const map = plain(); for (let y = 0; y < 40; y++) for (let x = 20 - half; x <= 20 + half; x++) map.tiles[map.idx(x, y)] = T.SHALLOW; fathom(map); return map; };
  const brook = lake(1), river = lake(5);
  assert.equal(walkGround(brook, world(brook), me).kind[brook.idx(35, 20)], OPEN, 'a brook is no obstacle');
  const { kind } = walkGround(river, world(river), me);
  assert.equal(kind[river.idx(15, 20)], OPEN, 'one can go in at the bank');
  assert.equal(kind[river.idx(20, 20)], BLOCKED, 'but not through the middle');
  assert.equal(kind[river.idx(35, 20)], APART);
  river.depth.forEach((deep, k) => assert.equal(river.tiles[k] === T.DEEP, deep > WADE));
  assert.ok(depthAt(0.5) < WADE && depthAt(2) > WADE);
  const ice = Object.fromEntries([...river.tiles.keys()].filter((k) => river.tiles[k] === T.DEEP).map((k) => [k, { type: 'ice' }]));
  const index = buildIndex({ entities: {}, surfaces: ice }, river);
  assert.equal(walkGround(river, index, me).kind[river.idx(35, 20)], OPEN, 'ice carries');
});

test('the stage stays dry and the rivers of the playground have deep and shallow water', () => {
  for (const biome of biomes) {
    const map = new WorldMap(SIDE, SIDE, new Uint8Array(SIDE * SIDE));
    layoutBiome(map, biome, 718, 'hill');
    const count = (t) => map.tiles.filter((x) => x === t).length;
    assert.equal(count(T.DEEP) > 0, !!biome.river, biome.id);
    assert.equal(map.tile(stage.x, stage.y) === T.DEEP, false);
  }
});

test('boulders and large crystals are in the way, pebbles are not', () => {
  const map = plain(), at = (x, y, w, d = w, yaw = 0) => ({ type: 'boulder', x: hx(x, y), z: hz(x, y), w, d, yaw }), cells = (...solids) => obstacles(map, solids).map(({ x, y }) => [x, y]);
  assert.deepEqual(cells(at(10, 10, 0.2)), []);
  assert.deepEqual(cells(at(10, 10, 0.4)), [[10, 10]]);
  const long = cells(at(20, 20, 1.6, 0.4)), turned = cells(at(20, 20, 1.6, 0.4, Math.PI / 2));
  assert.ok(long.length >= 5 && long.every(([, y]) => y === 20), 'as wide as it is');
  assert.ok(turned.length >= 5 && turned.every(([x]) => Math.abs(x - 20) <= 1), 'and turned as it lies');
  const list = obstacles(map, [at(20, 20, 0.5), { ...at(30, 20, 0.5), type: 'crystal' }, { ...at(35, 20, 2), type: 'grass' }]);
  const index = world(map, Object.fromEntries(list.map((o, i) => [i, { id: String(i), ...o }])));
  assert.equal(whyBlocked(map, index, 20, 20), 'Boulder');
  assert.equal(whyBlocked(map, index, 30, 20), 'Crystal');
  assert.equal(whyBlocked(map, index, 35, 20), '', 'grass is never in the way');
});

test('the edge of the reach follows the cells: it closes no gap and covers nothing that is in the way', () => {
  const map = plain(), roll = mulberry32(7), blocked = {};
  for (let i = 0; i < 420; i++) { const x = 4 + Math.floor(roll() * 32), y = 4 + Math.floor(roll() * 32); if (x !== me.x || y !== me.y) blocked[i] = { id: String(i), kind: 'fixture', type: 'boulder', x, y }; }
  const { nav } = (world(map, blocked), map), { gap } = blockedOutline(map, hx(20, 20), hz(20, 20), 12);
  let gaps = 0;
  for (let y = 5; y < 35; y++) for (let x = 5; x < 35; x++) {
    const free = !!nav.walk[map.idx(x, y)], px = hx(x, y), pz = hz(x, y);
    assert.equal(gap(px, pz) > 0, free, `cell ${x}, ${y}`);
    if (free) neighbors(x, y).forEach(([a, b], d) => { if (nav.moves[map.idx(x, y)] & (1 << d)) { gaps++; assert.ok(gap((px + hx(a, b)) / 2, (pz + hz(a, b)) / 2) > 0, `from ${x}, ${y} to ${a}, ${b}`); } });
  }
  assert.ok(gaps > 500);
});

test('what is in the way stands on the grid, pebbles lie as they fell', () => {
  const things = [{ type: 'boulder', x: 5.13, z: 7.41, w: 0.5, yaw: 0.9 }, { type: 'boulder', x: 5.2, z: 7.4, w: 0.6, yaw: 0.1 }, { type: 'boulder', x: 3.13, z: 3.41, w: 0.1, yaw: 0.9 }], [big, second, pebble] = alignToGrid(structuredClone(things));
  const [x, y] = worldToHex(5.13, 7.41);
  assert.deepEqual([big.x, big.z], [hx(x, y), hz(x, y)]);
  assert.ok(Math.abs(big.yaw - Math.PI / 3) < 1e-9);
  assert.deepEqual([second, pebble], things.slice(1), 'no two on one cell');
  const map = plain();
  assert.equal(obstacles(map, [{ type: 'boulder', x: hx(20, 20), z: hz(20, 20), w: 0.59, d: 0.59, yaw: 0 }]).length, 7, 'a stone as wide as three cells covers the ring round its middle');
});

test('only lava and the rift are pits', () => {
  for (const biome of biomes) {
    const map = new WorldMap(SIDE, SIDE, new Uint8Array(SIDE * SIDE));
    layoutBiome(map, biome, 718, 'hill');
    assert.equal(map.pit?.n, { ashlands: 'Lava', void: 'Rift' }[biome.id]);
    if (map.pit) assert.ok(map.pit.block && map.tiles.includes(T.SHALLOW) && !map.tiles.includes(T.DEEP), 'all of it is the pit');
  }
});

test('every kind of thing on a map says whether it is in the way', () => {
  for (const [name, table] of Object.entries({ TILES, OBJECTS, FIXTURES, BEINGS }))
    for (const [kind, row] of Object.entries(table)) assert.equal(typeof row.block, 'boolean', `${name}: ${row.n || kind}`);
  // What a house is built with. Its chests are objects.
  const kinds = new Set(['chimney']);
  for (const storeys of [1, 2]) for (const wing of ['none', 'low', 'tall']) for (const leanTo of ['none', 'yes']) for (let seed = 0; seed < 150; seed++) {
    const { furniture, props } = cottagePlan({ seed, storeys, wing, leanTo });
    for (const { kind } of [...furniture, ...props]) kinds.add(kind);
  }
  kinds.delete('chest');
  assert.ok(kinds.size > 10);
  for (const kind of kinds) assert.ok(FIXTURES[kind], `data/blocking.js has no row for the ${kind} of a house`);
});

test('the mark alone decides, and the size where there is a limit', () => {
  assert.equal(blocks({ kind: 'object', type: 'crate' }), true);
  assert.equal(blocks({ kind: 'object', type: 'bush' }), false);
  assert.equal(blocks({ kind: 'npc', type: 'merchant' }), true);
  assert.equal(blocks({ kind: 'enemy', type: 'wolf' }), false, 'its body does, but not in its own way');
  assert.equal(blocks({ kind: 'fixture', type: 'table' }), true);
  assert.equal(blocks({ kind: 'fixture', type: 'boulder', half: 0.3 }), false);
  assert.equal(blocks({ kind: 'fixture', type: 'boulder', half: 0.4 }), true);
  assert.equal(blocks({ kind: 'fixture', type: 'grass', half: 3 }), false);
});

test('nobody stands on the wall of a cliff', () => {
  const slope = (rise, wide) => (x) => Math.max(0, Math.min(rise, (x - hx(20, 20)) / wide * rise)); // up from the middle of cell 20, 20 on
  const steep = (top, x) => tooSteep(outline(x, 20).map((p) => top(...p))), wall = slope(3, 0.4), hill = slope(3, 6);
  assert.ok(steep(wall, 20) && steep(wall, 21), 'on the wall and over its edge');
  assert.ok(!steep(wall, 19) && !steep(wall, 22), 'but at its foot and on top');
  assert.ok(tooSteep([3, 3, 3, 3, 3, 2.8, 3], [3, 3, 3, 3, 3, 3, 3]), 'nor where the rock below is hollowed out');
  for (let x = 18; x < 36; x++) assert.ok(!steep(hill, x), 'a hill can be walked up');
  const map = plain();
  for (let y = 0; y < 40; y++) for (let x = 21; x < 40; x++) map.elev[map.idx(x, y)] = 6;
  const list = obstacles(map, Array.from({ length: 40 }, (_, y) => ({ type: 'cliff', x: hx(20, y), z: hz(20, y), w: 0.1, d: 0.1, yaw: 0 })));
  assert.equal(list.length, 40, 'a cell each');
  const index = world(map, Object.fromEntries(list.map((o, i) => [i, { id: String(i), ...o }]))), { kind } = walkGround(map, index, me);
  assert.equal(kind[map.idx(20, 20)], BLOCKED);
  assert.equal(whyBlocked(map, index, 20, 20), 'Cliff');
  assert.equal(kind[map.idx(19, 20)], OPEN);
  assert.equal(kind[map.idx(21, 20)], APART);
});

test('the shortcuts of the edge of the area change nothing in it', () => {
  const roll = mulberry32(11), kinds = { inside: 0, outside: 0, edge: 0 };
  for (const [stones, budget] of [[0, 9], [25, 11], [160, 12]]) {
    const map = plain(), things = {}, walls = stones ? [[hx(20, 20) + 2, hz(20, 20) - 2, hx(20, 20) + 2, hz(20, 20) + 2, 2, 0.2]] : [];
    for (let i = 0; i < stones; i++) { const x = Math.floor(roll() * 40), y = Math.floor(roll() * 40); if (x !== 20 || y !== 20) things[i] = { id: String(i), kind: 'fixture', type: 'boulder', x, y }; }
    stampWalls(map, walls);
    const index = world(map, things, { walls, buildings: [] }), { x, z, radius, value, exact } = areaEdge(walkArea(map, index, { x: 20, y: 20 }, budget));
    for (let a = x - radius; a <= x + radius; a += 0.17) for (let b = z - radius; b <= z + radius; b += 0.17) {
      const v = value(a, b);
      assert.ok(Math.abs(v - exact(a, b)) < 1e-9, `at ${a}, ${b} with ${stones} stones`);
      kinds[v === -99 ? 'outside' : v > 0.95 ? 'inside' : 'edge']++;
    }
  }
  assert.ok(kinds.inside > 1000 && kinds.outside > 1000 && kinds.edge > 1000, JSON.stringify(kinds));
});
