// A stone further away has fewer triangles, but it is still the same stone, and it must not flicker between two levels of detail.
import assert from 'node:assert/strict';
import { register } from 'node:module';

// The browser resolves "three" through an import map; do the same here.
const three = new URL('../vendor/three.module.min.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(
  `export const resolve = (s, c, next) => s === 'three' ? { url: ${JSON.stringify(three)}, shortCircuit: true } : next(s, c);`));
const { REACH, stoneGeometry, stoneLevel, stoneLevels } = await import('../js/render/vfx/stones.js');
const { simplify } = await import('../js/render/simplify.js');

const last = stoneLevel(0), largest = []; // how many pixels a stone has at most at each level
assert.equal(stoneLevel(Infinity), 0);
for (let pixels = 120; pixels > 0; pixels -= .01) for (let level = stoneLevel(pixels); largest.length <= level;) largest.push(pixels);
for (let was = -1; was <= last; was++) for (let pixels = .1, coarser = last; pixels < 120; pixels += .05) {
  const level = stoneLevel(pixels, was);
  assert.ok(level >= 0 && level <= coarser, `a larger stone has less detail at ${pixels} px`);
  assert.equal(stoneLevel(pixels, level), level, `the level flickers at ${pixels} px`);
  coarser = level;
}
// A camera that sways a little about the place where a level changes changes it once.
for (let edge = 0; edge < last; edge++) {
  let pixels = 120, changes = 0;
  while (stoneLevel(pixels, edge) <= edge) pixels -= .001;
  for (let i = 0, level = edge; i < 40; i++) { const next = stoneLevel(pixels * (1 + .02 * Math.sin(i)), level); if (next !== level) changes++; level = next; }
  assert.ok(changes <= 1, `level ${edge} changes ${changes} times`);
}

/** How far a shape reaches to all sides above the ground. */
const DIRECTIONS = Array.from({ length: 24 }, (_, i) => [Math.cos(i * .785) * Math.cos((i >> 3) * .5), Math.sin((i >> 3) * .5), Math.sin(i * .785) * Math.cos((i >> 3) * .5)]);
const reach = ({ attributes: { position } }) => DIRECTIONS.map((d) => {
  let far = 0;
  for (let i = 0; i < position.count; i++) far = Math.max(far, d[0] * position.getX(i) + d[1] * position.getY(i) + d[2] * position.getZ(i));
  return far;
});
const triangles = (geo) => geo.index.count / 3;
for (const [seed, large] of [[718, false], [719, true], [720, true], [721, true]]) {
  const levels = stoneLevels({ seed, large }), full = reach(stoneGeometry(seed, large ? 7 : 1, { large })), at = `stone ${seed}`;
  assert.equal(levels.length, last + 1);
  levels.forEach((geo, level) => {
    const { attributes: { position, normal }, index } = geo;
    for (let i = 0; i < position.count; i++) assert.ok(Math.hypot(position.getX(i), position.getY(i), position.getZ(i)) < REACH, `${at} is larger than it is said to be`);
    assert.ok([...position.array, ...normal.array].every(Number.isFinite) && Math.max(...index.array) < position.count, `${at}, level ${level} is broken`);
    assert.ok(triangles(geo) <= (level ? triangles(levels[level - 1]) : 300), `${at} has more triangles at level ${level}`);
    // The outline stays where it is, also in the moment when the level changes: single corners may go, but the rest does not move.
    const miss = reach(geo).map((far, i) => Math.abs(far - full[i]) * largest[level]), mean = miss.reduce((a, b) => a + b) / miss.length;
    assert.ok(mean < 1 && Math.max(...miss) < 8, `the outline of ${at} moves by ${mean.toFixed(1)} pixels, at one place by ${Math.max(...miss).toFixed(1)}, at level ${level}`);
  });
  assert.ok(triangles(levels[last]) <= 8 && triangles(levels[last - 1]) <= 14, `${at} stays fine far away: ${levels.map(triangles)}`);
}

// Simplifying takes from flat places first: a cube cut into small squares keeps its corners, and stays closed.
{
  const cube = { position: [], normal: [], index: [] }, seen = new Map(), N = 6;
  const corner = (p) => {
    const key = p.join();
    if (!seen.has(key)) { seen.set(key, seen.size); cube.position.push(...p); const l = Math.hypot(...p); cube.normal.push(...p.map((v) => v / l)); }
    return seen.get(key);
  };
  for (let axis = 0; axis < 3; axis++) for (const side of [-1, 1]) for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const at = (u, v) => { const p = []; p[axis] = side; p[(axis + 1) % 3] = u / N * 2 - 1; p[(axis + 2) % 3] = v / N * 2 - 1; return corner(p); };
    const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
    cube.index.push(...(side > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]));
  }
  const [less, least] = simplify(cube, [100, 12], { light: 0 });
  assert.ok(less.index.length / 3 <= 100 && least.index.length / 3 === 12, 'the numbers of triangles are not met');
  const corners = []; for (let i = 0; i < least.position.length; i += 3) corners.push(least.position.slice(i, i + 3).join());
  assert.equal(corners.length, 8);
  assert.ok(corners.every((p) => p.split(',').every((v) => Math.abs(v) === 1)), `a corner is gone: ${corners.join(' ')}`);
  for (const { index } of [less, least]) {
    const edges = new Set();
    for (let f = 0; f < index.length; f += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) edges.add(index[f + a] + '>' + index[f + b]);
    assert.ok(edges.size === index.length && [...edges].every((e) => edges.has(e.split('>').reverse().join('>'))), 'the surface has a hole');
  }
}
// What is open below has no triangle less above the ground.
{
  const above = (geo) => { let n = 0; const { index, attributes: { position } } = geo; for (let f = 0; f < index.count; f += 3) if ([0, 1, 2].every((k) => position.getY(index.getX(f + k)) > -.3)) n++; return n; };
  const whole = stoneGeometry(719, 4), open = stoneGeometry(719, 4, { open: true });
  assert.ok(triangles(open) < triangles(whole) && above(open) === above(whole), 'a hole can be seen in a stone');
}
console.log('Stone level of detail checks passed');
