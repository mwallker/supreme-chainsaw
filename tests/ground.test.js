// The mesh of the ground covers all of it, follows the heights exactly and has no gaps, with few triangles where it is level.
import assert from 'node:assert/strict';
import { register } from 'node:module';

const three = new URL('../vendor/three.module.min.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(
  `export const resolve = (s, c, next) => s === 'three' ? { url: ${JSON.stringify(three)}, shortCircuit: true } : next(s, c);`));
const { groundMesh } = await import('../js/render/ground.js');
const { mulberry32 } = await import('../js/rng.js');

const full = (NX, NZ) => (NX - 1) * (NZ - 1) * 2;
const S = 0.5; // a power of two, so that the points can be found again without rounding
function lattice(NX, NZ, height) {
  const h = new Float32Array(NX * NZ);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) h[j * NX + i] = height(i, j);
  return { S, NX, NZ, h };
}
/** Checks the mesh against its lattice and returns the number of triangles. */
function check(name, lat) {
  const { NX, NZ, h } = lat, { position, index } = groundMesh(lat);
  const at = (v) => [position[v * 3] / S, position[v * 3 + 2] / S], edges = new Map();
  let area = 0;
  const seen = new Uint8Array(NX * NZ); // points under a triangle
  for (let t = 0; t < index.length; t += 3) {
    const tri = [index[t], index[t + 1], index[t + 2]], [a, b, c] = tri.map(at);
    const twice = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
    assert.ok(twice > 0, `${name}: a triangle is empty or shows its back`);
    area += twice / 2;
    for (let k = 0; k < 3; k++) {
      const [p, q] = [tri[k], tri[(k + 1) % 3]], key = `${p},${q}`;
      assert.ok(!edges.has(key), `${name}: two triangles lie on the same side of an edge`);
      edges.set(key, [p, q]);
    }
    // every lattice point the triangle covers lies in its plane
    const y = tri.map((v) => position[v * 3 + 1]);
    for (let j = Math.min(a[1], b[1], c[1]); j <= Math.max(a[1], b[1], c[1]); j++)
      for (let i = Math.min(a[0], b[0], c[0]); i <= Math.max(a[0], b[0], c[0]); i++) {
        const part = (p, q) => ((q[1] - p[1]) * (i - p[0]) - (q[0] - p[0]) * (j - p[1])) / twice;
        const w = [part(b, c), part(c, a), part(a, b)];
        if (Math.min(...w) < -1e-9) continue;
        seen[j * NX + i] = 1;
        const plane = w[0] * y[0] + w[1] * y[1] + w[2] * y[2];
        assert.ok(Math.abs(plane - h[j * NX + i]) < 2e-4, `${name}: the mesh leaves the ground at ${i},${j}`);
      }
  }
  assert.equal(area, (NX - 1) * (NZ - 1), `${name}: the mesh covers the ground once`);
  assert.ok(seen.every(Boolean), `${name}: a point is not covered`);
  // An edge without a triangle on its other side is the edge of the map, or there would be a gap.
  for (const [p, q] of edges.values()) if (!edges.has(`${q},${p}`)) {
    const [a, b] = [at(p), at(q)];
    assert.ok((a[0] === b[0] && (a[0] === 0 || a[0] === NX - 1)) || (a[1] === b[1] && (a[1] === 0 || a[1] === NZ - 1)), `${name}: a gap from ${a} to ${b}`);
  }
  return index.length / 3;
}

assert.equal(check('level', lattice(121, 105, () => 0.03)), 2);
const bump = lattice(129, 129, (i, j) => (i === 20 && j === 15 ? 0.2 : 0));
assert.ok(check('one bump', bump) < full(129, 129) / 50, 'one bump needs few triangles');
assert.equal(check('slope', lattice(20, 20, (i) => i * 0.1)), full(20, 20));
check('step', lattice(37, 29, (i, j) => (i > 18 ? 0.45 : 0)));
check('ramp too gentle to see', lattice(400, 5, (i) => i * 5e-5));
check('bowl too gentle to see', lattice(65, 65, (i, j) => ((i - 32) ** 2 + (j - 32) ** 2) * 1e-6));
// Plateaus of any outline: rounded ones with single points and one-cell strips between them.
for (let seed = 1; seed <= 60; seed++) {
  const rand = mulberry32(seed), NX = 3 + Math.floor(rand() * 40), NZ = 3 + Math.floor(rand() * 40), spots = [];
  for (let n = Math.floor(rand() * 9); n--;) spots.push([rand() * NX, rand() * NZ, rand() * 7, rand()]);
  const lat = lattice(NX, NZ, (i, j) => spots.reduce((y, [x, z, r, up]) => (Math.hypot(i - x, j - z) < r ? up : y), 0));
  assert.ok(check(`plateaus ${seed}`, lat) <= full(NX, NZ), `plateaus ${seed}: more triangles than the full lattice`);
}
console.log('Ground mesh checks passed');
