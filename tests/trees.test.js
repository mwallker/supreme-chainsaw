// Trees and grass take their colours from one palette for each biome, and cold, drought and fire change a tree without growing another one.
import assert from 'node:assert/strict';
import { biomes } from '../js/render/vfx/biome-profiles.js';
import { crownColours, palettes } from '../js/render/vfx/palettes.js';
import { paintRamp } from '../js/render/vfx/paint.js';
import { growTree } from '../js/render/trees/grow.js';
import { kinds, treePlan } from '../js/render/trees/plan.js';
import { species } from '../js/render/trees/species.js';

const isHex = (c) => /^#[0-9a-f]{6}$/.test(c), each = Object.entries(palettes);
// ---- palettes
for (const b of biomes) if (b.id !== 'empty') assert.equal(b.look, palettes[b.id], `${b.id} has no palette`);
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
console.log(`Tree and palette checks passed (${each.length} biomes)`);
