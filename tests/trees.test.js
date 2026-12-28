// Trees and grass take their colours from one palette for each biome, and cold, drought and fire change a tree without growing another one.
import assert from 'node:assert/strict';
import { biomes } from '../js/render/vfx/biome-profiles.js';
import { crownColours, palettes } from '../js/render/vfx/palettes.js';
import { paintRamp } from '../js/render/vfx/paint.js';
import { closest, detailOf, shareOf } from '../js/render/detail.js';
import { SCENERY } from '../js/data/scenery.js';
import { inMetres } from '../js/data/scale.js';
import { DOOR_TOP, EAVE } from '../js/render/buildings/plan.js';
import { veilOf } from '../js/render/trees/veil.js';
import { growTree } from '../js/render/trees/grow.js';
import { kinds, treePlan } from '../js/render/trees/plan.js';
import { species } from '../js/render/trees/species.js';

const isHex = (c) => /^#[0-9a-f]{6}$/.test(c), each = Object.entries(palettes);
// ---- palettes
for (const b of biomes) if (b.id !== 'empty') assert.equal(b.look, palettes[b.id], `${b.id} has no palette`);
// On snow, sand and ash nothing is bright green: neither the grass nor the plain bushes of the campaign.
for (const id of ['barrow', 'dunes', 'ashlands']) {
  const { grass, foot, bush } = palettes[id], green = (c) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); return g - Math.max(r, b); };
  for (const c of [...grass, ...foot]) assert.ok(isHex(c) && green(c) <= 0, `${id}: the grass is green, ${c}`);
  assert.ok(isHex(bush) && green(bush) <= 20, `${id}: the bushes are too green, ${bush}`);
}
for (const [id, p] of each) {
  for (const key of ['grass', 'foot', 'leaves', 'needles', 'turned']) {
    assert.ok(p[key]?.length === 4 && p[key].every(isHex), `${id}.${key} is not a ramp`);
    const light = p[key].map((c) => [1, 3, 5].reduce((n, i, k) => n + parseInt(c.slice(i, i + 2), 16) * [.3, .59, .11][k], 0));
    assert.ok(light.every((v, i) => !i || v > light[i - 1]), `${id}.${key} does not get lighter`);
    assert.ok(paintRamp(p[key]).flat().every(Number.isFinite), `${id}.${key} has no paint`);
  }
  assert.ok(Object.values(p.ground).flat().every(isHex) && [p.rock, p.petals, p.bark[0], p.dusting[0]].every(isHex), `${id} has a bad colour`);
  for (const kind of kinds) for (const season of Object.keys(species[kind].seasons)) {
    const own = species[kind], { ramp, turned, share } = crownColours(own, season, p, own.evergreen ? own : species.alder);
    assert.ok([...ramp, ...turned].every(isHex) && ramp.length === 4 && turned.length === 4 && share >= 0 && share <= 1, `${kind} in ${season} has no colours in ${id}`);
  }
}
const hue = (c) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); return Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b) * 180 / Math.PI; };
for (const id of ['greenwood', 'marsh', 'city', 'dunes']) for (const i of [1, 2]) {
  const far = Math.abs(hue(palettes[id].grass[i]) - hue(palettes[id].leaves[i]));
  assert.ok(far < 20, `grass and leaves of ${id} are ${far.toFixed(0)} degrees apart`);
}

// ---- trees
const levels = [0, 1, 2, 'shadow'], wood = (p) => JSON.stringify([p.spurs, p.boughs, p.stones, p.high, p.reach, p.trunks.map((t) => [t.feet, t.points.map((q) => q.slice(0, 3))])]);
// A tier of a pine that withers keeps a share of its boughs, and a bare one a few sprigs of needles.
const leavesOf = (p) => p.pads.length + [...p.whorls, ...p.sprigs].reduce((n, w) => n + (w.share ?? 1), 0);
for (const kind of kinds) for (const shape of Object.keys(species[kind].shapes)) for (const seed of [718, 31]) {
  const plan = (biome, burnt = 0) => treePlan({ seed, species: kind, shape, biome, burnt }), plain = plan(), at = `${seed}-${kind}-${shape}`, evergreen = !!species[kind].evergreen;
  for (const [id] of each) for (const burnt of [0, .5, 1]) {
    const p = plan(id, burnt), name = `${at} in ${id}, burnt ${burnt}`;
    assert.equal(p.season, palettes[id].season, `${name} has a season of its own`);
    assert.equal(wood(p), wood(plain), `${name} is another tree`);
    assert.deepEqual(plan(id, burnt), p, `${name} differs the second time`);
  }
  // Only pines keep their leaves in the snow, and nothing keeps them in a fire.
  assert.equal(leavesOf(plan('barrow')), evergreen ? leavesOf(plain) : 0, `${at} has the wrong leaves in the snow`);
  for (const id of ['ashlands', 'dunes']) assert.ok(leavesOf(plan(id)) < leavesOf(plain) * .7, `${at} is too leafy in ${id}`);
  let last = Infinity;
  for (let burnt = 0; burnt <= 1; burnt += .1) { const n = leavesOf(plan('greenwood', burnt)); assert.ok(n <= last + 1e-9, `${at} gets leaves back at ${burnt}`); last = n; }
  assert.equal(last, 0, `${at} has leaves after a fire`);

  if (seed === 718) for (const [id, burnt] of [['greenwood', 0], ['barrow', 0], ['ashlands', 0], ['greenwood', .3], ['greenwood', 1]]) for (const level of levels) {
    const p = plan(id, burnt), m = growTree(p, level), name = `${at} in ${id}, burnt ${burnt}, level ${level}`, count = m.position.length / 3;
    assert.ok(m.triangles > 40 && m.position.every(Number.isFinite) && m.index.every((i) => i < count), `${name} has a broken mesh`);
    for (let i = 0; i < count; i++) if (m.position[i * 3 + 1] > p.high * 1.35 || Math.hypot(m.position[i * 3], m.position[i * 3 + 2]) > p.reach * 1.5 + 1) assert.fail(`${name} grows out of its room`);
    // At a distance a bare tree is its branches: without them only a pole would be left.
    if (level === 2 && burnt === 1) assert.ok(m.triangles > growTree({ ...p, limbs: [] }, 2).triangles, `${name} is a pole`);
    let char = 0, woods = 0;
    for (let i = 0; i < count; i++) if (m.tone[i * 4 + 3] === 0) { woods++; char += m.sway[i * 4 + 3] / 255; }
    assert.ok(burnt === 1 ? char / woods > .85 : id === 'ashlands' ? char > 0 : burnt || char === 0, `${name} is charred by ${(char / woods).toFixed(2)}`);
  }
}

// ---- a bough keeps its place when the level of detail changes
// In a tier thinned out to a few boughs, needles must lie in the same directions at every level. If each level lays out boughs of its own, the
// likeness is about 0. It never gets to 1, because a card is a rectangle with twigs painted on it.
const N = 36, needles = (p, level, [ox, , oz]) => {
  const m = growTree(p, level), out = Array(N).fill(0), at = (i) => [0, 1, 2].map((n) => m.position[i * 3 + n]);
  for (let k = 0; k < m.index.length; k += 3) {
    const corners = [...m.index.slice(k, k + 3)];
    if (!corners.every((i) => m.tone[i * 4 + 3] >= 150)) continue;
    const [a, b, c] = corners.map(at), u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]);
    const area = Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]);
    for (let i = 0; i < 8; i++) for (let j = 0; i + j < 8; j++) {
      const s = (i + .33) / 8, t = (j + .33) / 8, x = a[0] + u[0] * s + w[0] * t - ox, z = a[2] + u[2] * s + w[2] * t - oz;
      out[Math.floor((Math.atan2(z, x) / Math.PI / 2 + 1) * N) % N] += area * Math.hypot(x, z);
    }
  }
  return out;
};
const likeness = (a, b) => {
  const [A, B] = [a, b].map((l) => l.reduce((n, v) => n + v, 0) / N), sum = (f) => a.reduce((n, v, i) => n + f(v - A, b[i] - B), 0);
  return sum((x, y) => x * y) / Math.sqrt(sum((x) => x * x) * sum((x, y) => y * y));
};
const found = levels.slice(1).map(() => []);
for (const shape of Object.keys(species.pine.shapes)) for (const seed of [718, 31]) {
  const p = treePlan({ seed, species: 'pine', shape, biome: 'greenwood' }), tiers = p.whorls.filter((w) => !w.tip);
  for (const w of [tiers[0], tiers[tiers.length >> 1]]) {
    const thin = { ...p, whorls: [{ ...w, wind: [0, 0], scrap: true, share: .4 }], pads: [], herbs: [], tufts: [], fruit: [] }, near = needles(thin, 0, w.at);
    // Thinning may leave a tier without a single bough: then it has none at any level.
    if (!near.some((v) => v)) { for (const level of levels.slice(1)) assert.ok(!needles(thin, level, w.at).some((v) => v), `${shape} ${seed} has boughs at level ${level} only`); continue; }
    levels.slice(1).forEach((level, i) => found[i].push(likeness(near, needles(thin, level, w.at))));
  }
}
assert.ok(found[0].length >= 20, 'too few tiers are left to compare');
found.forEach((list, i) => { const mean = list.reduce((n, v) => n + v, 0) / list.length; assert.ok(mean > .4, `boughs of a pine move at level ${levels[i + 1]}: likeness ${mean.toFixed(2)}`); });
// ---- a tree stays the same tree while the camera turns, and never loses detail as it comes closer
const eyeAt = ({ x, z, yaw, zoom, pitch }) => { const far = 17 / zoom; return { x: x + Math.sin(yaw) * Math.cos(pitch) * far, y: Math.sin(pitch) * far, z: z + Math.cos(yaw) * Math.cos(pitch) * far }; };
const between = (p, q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
let shown = 0;
for (const pitch of [.45, .92, 1.35]) for (let tx = -24; tx <= 24; tx += 3) for (let tz = -24; tz <= 24; tz += 3) {
  const at = { x: tx, y: 2, z: tz }, share = (away) => shareOf(4.8, away, 1 / Math.tan(20 * Math.PI / 180));
  /** Moves the camera and tells at each step the level and the distance. */
  const film = (shots) => { let was = -1, before = 0; return shots.map((cam) => { const eye = eyeAt(cam), away = between(eye, at); was = detailOf(share(closest(eye, at, cam)), was, away < before - 1e-4); before = away; return { was, away }; }); };
  for (const zoom of [.4, .6, 1, 2.2]) {
    const turn = film(Array.from({ length: 73 }, (_, i) => ({ x: 0, z: 0, yaw: i * Math.PI / 36, zoom, pitch })));
    assert.equal(new Set(turn.map((s) => s.was)).size, 1, `a tree at ${tx}, ${tz} changes while the camera turns at zoom ${zoom}`);
    for (const { was, away } of turn) assert.ok(was <= detailOf(share(away), -1, false), 'and has at least the detail of its distance');
  }
  const zoomIn = film(Array.from({ length: 60 }, (_, i) => ({ x: 0, z: 0, yaw: .8, zoom: .3 * 1.05 ** i, pitch }))), walk = film(Array.from({ length: 80 }, (_, i) => ({ x: 0, z: 40 - i, yaw: .8, zoom: .5, pitch })));
  for (const list of [zoomIn, walk]) for (let i = 1; i < list.length; i++) if (list[i].away < list[i - 1].away) { shown++; assert.ok(list[i].was <= list[i - 1].was, `a tree at ${tx}, ${tz} loses detail as the camera comes closer`); }
}
assert.ok(shown > 1000);
assert.equal(shareOf(2, 1, 1), 1, 'a thing that fills the picture');
assert.ok(detailOf(shareOf(6, 20, 2.75), -1) < detailOf(shareOf(3, 20, 2.75), -1), 'a small tree needs less detail than a large one at the same distance');

// ---- the leaves that are left on a withered tree are the same ones near and far
for (const [kind, shape] of [['elm', 'aged'], ['birch', 'multi'], ['alder', 'tall']]) for (const id of ['ashlands', 'dunes', 'void']) for (const seed of [718, 31]) {
  const p = treePlan({ seed, species: kind, shape, biome: id }), leaves = (level) => { const m = growTree(p, level), list = []; for (let i = 0; i < m.tone.length / 4; i++) if (m.tone[i * 4 + 3] >= 150 && m.position[i * 3 + 1] > 1) list.push([0, 1, 2].map((n) => m.position[i * 3 + n].toFixed(3)).join()); return list.sort(); };
  if (p.pads.some((d) => d.scrap)) { assert.ok(leaves(0).length > 0); for (const level of [1, 2]) assert.deepEqual(leaves(level), leaves(0), `${seed}-${kind}-${shape} in ${id} has other leaves at level ${level}`); }
}
// ---- trees are as high as in reality, and seeds differ in height. The scale is that of people and houses, see js/data/scale.js
assert.ok(Math.abs(inMetres(DOOR_TOP) - 2.2) < .1 && Math.abs(inMetres(EAVE) - 2.7) < .1, 'the scale is not that of the houses');
for (const kind of kinds) for (const shape of Object.keys(species[kind].shapes)) {
  const all = Array.from({ length: 60 }, (_, i) => treePlan({ seed: i + 1, species: kind, shape })), high = all.map((p) => inMetres(p.high)), least = Math.min(...high), most = Math.max(...high), [low, top] = species[kind].grown, name = `${kind} ${shape}`;
  assert.ok(least > low * .3 && most < top * 1.15, `${name} is ${least.toFixed(1)} to ${most.toFixed(1)} m high`);
  assert.ok(most / least > 1.5, `${name}: seeds hardly differ in height`);
  if (shape === 'tall') assert.ok(least > low * .9 && most > top * .85, `${name} does not reach its real height`);
  for (const p of all) assert.ok(p.crownFrom >= 0 && p.crownFrom < p.high && p.reach < p.high * 1.1, `${name} ${p.seed} has a crown out of proportion`);
  const small = treePlan({ seed: 718, species: kind, shape, stunted: true });
  assert.ok(small.high < 8, `a stunted ${name} is ${small.high.toFixed(1)} units high`);
}
// ---- the woods of the campaign are as high as those of the playground
for (const [level, { woods = {} }] of Object.entries(SCENERY)) for (const [ground, { scale: [least, most], mix }] of Object.entries(woods)) {
  const high = mix.filter((m) => m.shape === 'tall').flatMap(({ species: kind, shape }) => [1, 2].map((seed) => inMetres(treePlan({ seed, species: kind, shape }).high)));
  for (const h of high) assert.ok(h * least > 8 && h * most < 33, `a tree of ${level}, ${ground} is ${(h * least).toFixed(0)} to ${(h * most).toFixed(0)} m high`);
}
// ---- a crown that hides what the camera looks at gives way, and the others do not
{
  const eye = { x: 0, y: 14, z: 10 }, goal = { x: 0, y: 0, z: 0 }, veil = (x, z) => veilOf(eye, goal, [x, 0, z], 4, 12, 3);
  assert.equal(veil(0, 5), 1, 'a tree in front of the camera');
  assert.equal(veil(0, -8), 0, 'a tree behind what it looks at');
  assert.equal(veil(12, 5), 0, 'a tree to the side');
  assert.equal(veilOf(eye, goal, [6, 0, 3], 4, 12, 3), 0, 'a crown beside the line of sight stays');
  assert.equal(veilOf(eye, goal, [6, 0, 3], 4, 12, 3, 5), 1, 'but not where a whole fight has to be seen, as in the campaign');
  let last = 1;
  for (let x = 0; x <= 12; x += .05) { const v = veil(x, 5); assert.ok(v <= last + 1e-9 && last - v < .2, 'it comes back little by little'); last = v; }
}
console.log(`Tree and palette checks passed (${each.length} biomes)`);
