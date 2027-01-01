// data/levels.js is edited by hand: whatever it names must exist and find its place, and the woods must stay where the encounters were tuned.
import assert from 'node:assert/strict';
import { LEVELS } from '../js/data/levels.js';
import { AUTHORED_LEVELS } from '../js/data/authored-levels.js';
import { T } from '../js/data/tiles.js';
import { species } from '../js/blueprints/tree-species.js';
import { choices } from '../js/blueprints/house.js';
import { ITEMS } from '../js/data/items.js';
import { generateLevel } from '../js/gameplay/worldgen.js';
import { Game } from '../js/gameplay/game.js';
import { blastTerrain } from '../js/gameplay/rules.js';
import { findPath, wallClearance } from '../js/gameplay/map.js';
import { cellsRound, doorway, housePlan, housesOf, houseRect, indoors } from '../js/gameplay/houses.js';
import { hx, hz } from '../js/gameplay/hex.js';

const warnings = [];
console.warn = (text) => warnings.push(text);
const known = (o, keys, at) => { for (const key of Object.keys(o)) assert.ok(keys.includes(key), `${at}: nothing is called "${key}"`); };
const isTree = ({ species: kind, shape, leaves, age }, at) => {
  assert.ok(species[kind], `${at}: there is no species "${kind}"`);
  assert.ok(shape === undefined || species[kind].shapes[shape], `${at}: a ${kind} has no shape "${shape}", only ${Object.keys(species[kind].shapes).join(', ')}`);
  for (const v of [leaves, age]) assert.ok(v === undefined || v >= 0 && v <= 1, `${at}: leaves and age run from 0 to 1`);
};
const once = (ids, what) => assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], `two ${what} are called the same`);
once(LEVELS.map((l) => l.id), 'locations');
once(LEVELS.flatMap((l) => l.encounters.flatMap((e) => e.id ?? [])), 'fights'); // gameplay/worldgen.js looks them up among all levels
LEVELS.forEach((def, i) => {
  if (AUTHORED_LEVELS.some((document) => document.definition.id === def.id)) return; // edited snapshots need not match the generator settings
  const { id, woods = {}, trees = [], houses = [] } = def;
  known(def, ['id', 'biome', 'name', 'seed', 'W', 'H', 'light', 'weather', 'blurb', 'terrain', 'palette', 'village', 'supplies', 'encounters', 'woods', 'trees', 'houses'], id);
  known(woods, ['forest', 'meadow', 'ash', 'other'], `${id}.woods`);
  for (const [ground, wood] of Object.entries(woods)) {
    const at = `${id}.woods.${ground}`, { density, scale: [least, most], mix } = wood;
    known(wood, ['density', 'scale', 'mix'], at);
    assert.ok(density >= 0 && density <= 0.9 && least > 0 && most >= least, `${at}: density from 0 to 0.9, and scale from small to large`);
    for (const m of mix) { known(m, ['share', 'species', 'shape', 'leaves', 'age'], at); isTree(m, at); assert.ok(m.share > 0, `${at}: every tree of the mix needs a share`); }
  }
  for (const t of trees) { known(t, ['near', 'x', 'z', 'species', 'shape', 'leaves', 'age', 'scale', 'seed', 'yaw'], `${id}.trees`); isTree(t, `${id}.trees`); }
  for (const { near, x, z, facing, turn, stores = [], ...options } of houses) {
    const at = `${id}.houses`;
    known(options, ['seed', 'size', 'wear', 'ivy', ...Object.keys(choices)], at);
    assert.ok([undefined, 'north', 'east', 'south', 'west'].includes(facing), `${at}: a door cannot look "${facing}"`);
    for (const [key, value] of Object.entries(options)) assert.ok(choices[key] ? choices[key].includes(String(value)) : key === 'seed' || value >= 0 && value <= 1, `${at}: ${key} cannot be "${value}"`);
    for (const { type, items } of stores) { assert.ok(['chest', 'crate'].includes(type), `${at}: nothing is kept in a "${type}"`); for (const [item, n] of items) assert.ok(ITEMS[item] && n > 0, `${at}: there is no item "${item}"`); }
  }
  const level = generateLevel(i), placed = level.entities.filter((e) => e.look), on = {};
  assert.deepEqual(warnings, [], `${id} has things without a place`);
  assert.equal(placed.length, trees.length, `${id}: every single tree stands`);
  assert.equal(new Set(level.entities.filter((e) => e.kind === 'object').map((e) => `${e.x},${e.y}`)).size, level.entities.filter((e) => e.kind === 'object').length, `${id}: two objects share a cell`);
  const homes = housesOf(level.info);
  assert.equal(homes.length, houses.length, `${id}: every house stands`);
  assert.equal(level.info.walls.filter((w) => w[6]).length, homes.reduce((n, house) => n + housePlan(house).walls.length, 0), `${id}: the walls are those of the plans`);
  // Every ground that carries trees has a mix for them.
  for (const e of level.entities) if (/tree$/.test(e.type) && !e.look) on[level.tiles[e.x + e.y * level.W]] = true;
  if (Object.keys(on).length) assert.ok(Object.keys(woods).length, `${id} has trees but no woods`);
  if (on[T.FOREST]) assert.ok(woods.forest, `${id} needs a forest`);
});

// One can walk into every house, up to everything that is kept there, and nowhere through a wall.
{
  const G = new Game({ level: 0, headless: true }), S = G.state, index = G.index, { spawn, levelInfo } = S, blocked = new Set(G.map.extra);
  const way = (x, y, range = 0) => findPath(G.map, index, spawn.x, spawn.y, x, y, { range, maxNodes: 60000 });
  const kept = Object.values(S.entities).filter((e) => ['chest', 'crate'].includes(e.type));
  let stored = 0;
  for (const house of housesOf(levelInfo)) {
    const room = cellsRound(house).filter(([x, y, wx, wz]) => indoors(house, wx, wz, 0.5) && !blocked.has(G.map.idx(x, y)));
    assert.ok(room.length > 10, 'there is room to stand');
    assert.equal(new Set(cellsRound(house).filter(([, , wx, wz]) => indoors(house, wx, wz)).map(([x, y]) => G.map.el(x, y))).size, 1, 'a floor is level');
    const reached = room.filter(([x, y]) => way(x, y)?.length);
    assert.ok(reached.length > room.length * 0.9, `only ${reached.length} of ${room.length} places in a house can be reached`);
    const { at: [dx, dz] } = doorway(house), path = way(reached[0][0], reached[0][1]);
    assert.ok(wallClearance(G.map, dx, dz) > 0.3, 'the doorway is open');
    // the way is a line with few corners, so measure how close it comes to the middle of the doorway
    const line = [[spawn.x, spawn.y], ...path].map(([x, y]) => [hx(x, y), hz(x, y)]);
    const off = Math.min(...line.slice(1).map(([bx, bz], i) => { const [ax, az] = line[i], l = (bx - ax) ** 2 + (bz - az) ** 2, t = l && Math.max(0, Math.min(1, ((dx - ax) * (bx - ax) + (dz - az) * (bz - az)) / l)); return Math.hypot(ax + (bx - ax) * t - dx, az + (bz - az) * t - dz); }));
    assert.ok(off < 0.6, `the way in leads through the door, not ${off.toFixed(2)} m beside it`);
    for (const e of kept) if (indoors(house, hx(e.x, e.y), hz(e.x, e.y))) { stored++; assert.ok(way(e.x, e.y, 1), `a ${e.type} can be reached`); }
  }
  assert.equal(stored, LEVELS[0].houses.reduce((n, h) => n + (h.stores?.length || 0), 0), 'everything that is kept in a house is there');
  // Houses outlast a blast, and a save.
  const walls = levelInfo.walls.filter((w) => w[6]).length, [x, y] = cellsRound(housesOf(levelInfo)[0]).find(([, , wx, wz]) => indoors(housesOf(levelInfo)[0], wx, wz, 0.5));
  blastTerrain(G, x, y, 4);
  assert.equal(levelInfo.walls.filter((w) => w[6]).length, walls, 'a blast leaves the walls of a house');
  assert.deepEqual(JSON.parse(JSON.stringify(housesOf(levelInfo))), housesOf(levelInfo), 'a house is plain data');
  for (const yaw of [0, 0.1, 1.5, 1.7, Math.PI, -1.5, -3]) { const { ax, bx, rot } = houseRect({ x: 5, z: 5, yaw, options: { seed: 1 } }); assert.ok(Math.abs(rot) <= Math.PI / 4 + 1e-9 && bx > ax); }
}

// A house changes nothing but the ground around it: whoever moves one must not move the ledges of the whole level. (Beside an encounter it may:
// the rock that overlooks the site has to find another place.)
{
  const [greenwood] = LEVELS, { houses } = greenwood, bare = (greenwood.houses = [], generateLevel(0));
  const woods = bare.entities.filter((e) => e.type === 'tree' && !e.look && hx(e.x, e.y) > 30);
  let stood = 0;
  for (let k = 0; k < woods.length && stood < 8; k++) {
    const x = hx(woods[k].x, woods[k].y), z = hz(woods[k].x, woods[k].y), far = (l) => l.entities.filter((e) => Math.hypot(hx(e.x, e.y) - x, hz(e.x, e.y) - z) > 12).map((e) => [e.type, e.x, e.y].join());
    if (bare.info.encounters.some((en) => Math.hypot(hx(en.x, en.y) - x, hz(en.x, en.y) - z) < 12)) continue;
    greenwood.houses = [{ x, z, seed: 1, stores: [{ type: 'chest', items: [['gold', 1]] }] }];
    const level = generateLevel(0);
    if (!housesOf(level.info).length) continue; // no room there
    stood++;
    assert.deepEqual(far(level), far(bare), `a house at ${x}, ${z.toFixed(1)} changes what is far away`);
  }
  assert.equal(stood, 8, 'houses in the woods');
  greenwood.houses = houses;
  warnings.length = 0;
}

// Something that cannot stand is left out and says why; the level still loads.
LEVELS[0].trees.push({ near: 'nowhere', x: 0, z: 0, species: 'elm' }, { near: 'start', x: 0.5, z: -0.87, species: 'elm' }, { x: -5, z: 3, species: 'elm' });
LEVELS[0].houses.push({ near: 'nowhere', x: 0, z: 0, seed: 1 }, { near: 'start', x: 0, z: 0, seed: 1 }, { near: 'start', x: -7, z: -4.5, seed: 1 }, { x: 1, z: 1, seed: 1 });
const [nowhere, onRoad, taken, off] = (generateLevel(0), warnings.splice(0, 4));
assert.ok(/house.*no "nowhere"/.test(nowhere) && /the road|in the way/.test(onRoad) && /another house/.test(taken) && /off the map|below it/.test(off), [nowhere, onRoad, taken, off].join('\n'));
assert.equal(warnings.length, 3, warnings.join('\n'));
assert.ok(/no "nowhere"/.test(warnings[0]) && /campfire/.test(warnings[1]) && /off the map/.test(warnings[2]), warnings.join('\n'));
console.log('Scenery checks passed');
