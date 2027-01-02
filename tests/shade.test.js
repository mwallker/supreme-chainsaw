// Where it is dim: the shade of real things under the light of the location, see js/gameplay/shade.js and js/data/lighting.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DARK, DIM, LIGHT, LIGHTING, LIT, SUNLESS, sunWay } from '../js/data/lighting.js';
import { LEVELS } from '../js/data/levels.js';
import { T } from '../js/data/tiles.js';
import { treePlan } from '../js/blueprints/tree.js';
import { houseAt, indoors } from '../js/gameplay/houses.js';
import { hx, hz } from '../js/gameplay/hex.js';
import { Game } from '../js/gameplay/game.js';
import { lightAt, lightMap } from '../js/gameplay/light.js';
import { lightingOf } from '../js/gameplay/daytime.js';
import { ELEV, WorldMap } from '../js/gameplay/map.js';
import { placeAt } from '../js/util.js';

const W = 90, H = 90, MID = 45;
const world = (stands, light = LIGHT.DAY) => {
  const map = Object.assign(new WorldMap(W, H, new Uint8Array(W * H).fill(T.FOREST)), { stands });
  return { map, state: { entities: {}, surfaces: {}, light, wx: 'clear' }, at: (x, y) => lightAt({ entities: {}, surfaces: {}, light, wx: 'clear' }, map, x, y) };
};
const plan = treePlan({ species: 'elm', shape: 'broad', seed: 3 }), x = hx(MID, MID), z = hz(MID, MID);
const dimCells = ({ map, state }, of = DIM) => [...lightMap(state, map)].flatMap((l, i) => l === of ? [[hx(i % W, Math.floor(i / W)), hz(i % W, Math.floor(i / W))]] : []);

test('every location names a light, and each light is complete', () => {
  for (const level of LEVELS) assert.ok(LIGHTING[level.light], `${level.id}: ${level.light}`);
  for (const [id, l] of Object.entries(LIGHTING)) {
    assert.ok([DARK, DIM, LIT].includes(l.open), id);
    assert.ok(sunWay(l.sun)[1] > 0.3, `${id}: the sun stands high enough for shadows that end on the map`);
    assert.ok(l.day >= 0 && l.day <= 1, id);
  }
  assert.equal(lightingOf({ level: 2 }).phase, 'night');
  assert.equal(lightingOf({ level: 2, time: 12 * 60 }).phase, 'night', 'the minutes that pass do not change it');
});

test('a wood without trees is lit, and a tree makes it dim on the side away from the sun', () => {
  assert.equal(dimCells(world(null)).length, 0);
  const shade = dimCells(world({ trees: [{ x, z, yaw: 1, scale: 1, plan }] })), [sx, , sz] = sunWay(LIGHTING.day.sun);
  assert.ok(shade.length > 60, `${shade.length} cells`);
  const side = shade.reduce((n, [a, b]) => n + (a - x) * sx + (b - z) * sz, 0) / shade.length;
  assert.ok(side < -2, 'the shade lies behind the tree');
});

test('a house is lit inside by its hearth, day and night, and dim behind', () => {
  const house = houseAt(x, z, { seed: 5 }), own = world({ houses: [house] }), night = world({ houses: [house] }, LIGHT.NIGHT), shade = dimCells(own).length;
  let inside = 0;
  for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) if (indoors(house, hx(i, y), hz(i, y), 0.4)) { inside++; assert.ok(own.at(i, y) === LIT && night.at(i, y) === LIT, `${i}, ${y}`); }
  assert.ok(inside > 20 && shade > 20, `${inside} cells inside, ${shade} in the shade`);
});

test('the hall of the village has no hearth and is dim under its roof', () => {
  const G = new Game({ level: 0 }), { state, map } = G, halls = state.levelInfo.buildings.filter((b) => !b.house);
  state.light = LIGHT.DAY; state.wx = 'clear';
  assert.ok(halls.length);
  for (const id in state.entities) if (state.entities[id].kind === 'object') delete state.entities[id]; // no fires
  for (const b of halls) for (let y = 0; y < map.H; y++) for (let i = 0; i < map.W; i++) {
    const [u, v] = placeAt((b.ax + b.bx) / 2, (b.az + b.bz) / 2, -b.rot).back(hx(i, y), hz(i, y));
    if (Math.abs(u) < (b.bx - b.ax) / 2 - 0.4 && Math.abs(v) < (b.bz - b.az) / 2 - 0.4) assert.equal(lightAt(state, map, i, y), DIM, `${i}, ${y}`);
  }
});

test('cliffs cast a shade, slopes do not', () => {
  const steps = (each) => { const own = world(null); for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) own.map.elev[i + y * W] = Math.max(0, Math.min(6, Math.floor((MID - i) / each))) ; return own; };
  assert.equal(dimCells(steps(2)).length, 0, `a level of ${ELEV} on every other cell`);
  const cliff = world(null);
  for (let y = 0; y < H; y++) for (let i = 0; i < MID; i++) cliff.map.elev[i + y * W] = 6;
  assert.ok(dimCells(cliff).length > H, 'the foot of a cliff that the sun stands behind');
});

test('shade is one step darker than the open, and under clouds nothing is lit', () => {
  const stands = { trees: [{ x, z, yaw: 1, scale: 1, plan }] }, dusk = world(stands, LIGHT.DUSK), night = world(stands, LIGHT.NIGHT), foggy = world(stands);
  assert.ok(dimCells(dusk, DARK).length > 60 && dimCells(dusk, LIT).length === 0);
  assert.equal(dimCells(night, DARK).length, W * H);
  foggy.state.wx = 'fog';
  assert.equal(dimCells(foggy).length, W * H);
  const murky = world(stands, LIGHT.DUSK);
  murky.state.wx = 'fog';
  assert.equal(dimCells(murky, DARK).length, dimCells(dusk, DARK).length, 'clouds never make a place lighter');
  const cave = world({ ...stands, lit: [{ x, z, wide: 3 }] }, LIGHT.CAVE);
  assert.ok(cave.at(MID, MID) === LIT && cave.at(5, 5) === DIM, 'underground it is light only where daylight falls in');
});

test('weather that hides the sun does so in the rules and in the picture', () => {
  assert.deepEqual(Object.keys(SUNLESS).sort(), ['ash', 'fog', 'storm']);
  for (const [kind, { sun }] of Object.entries(SUNLESS)) {
    const under = world(null);
    under.state.wx = kind;
    assert.ok(sun < 0.5 && dimCells(under, LIT).length === 0, kind);
  }
});

test('the lantern beside the door of a house shines when it is not day', () => {
  const lit = (light) => dimCells(world({ houses: [houseAt(x, z, { seed: 5 })] }, light), LIT).length;
  assert.ok(lit(LIGHT.NIGHT) > 5);
});
