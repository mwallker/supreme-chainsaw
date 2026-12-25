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
// On snow, sand and ash nothing is bright green: neither the grass nor the plain trees and bushes of the campaign.
for (const id of ['barrow', 'dunes', 'ashlands']) {
  const { grass, foot, simple } = palettes[id], green = (c) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); return g - Math.max(r, b); };
  assert.deepEqual(Object.keys(simple).sort(), ['bush', 'pine', 'round'], `${id}: plain trees and bushes`);
  for (const c of [...grass, ...foot]) assert.ok(isHex(c) && green(c) <= 0, `${id}: the grass is green, ${c}`);
  for (const [part, c] of Object.entries(simple)) assert.ok(isHex(c) && green(c) <= 20, `${id}: ${part} is too green, ${c}`);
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
    levels.slice(1).forEach((level, i) => found[i].push(likeness(near, needles(thin, level, w.at))));
  }
}
found.forEach((list, i) => { const mean = list.reduce((n, v) => n + v, 0) / list.length; assert.ok(mean > .4, `boughs of a pine move at level ${levels[i + 1]}: likeness ${mean.toFixed(2)}`); });
console.log(`Tree and palette checks passed (${each.length} biomes)`);
