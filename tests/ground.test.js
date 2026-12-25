// The mesh of the ground covers all of it, follows the heights and has no gaps, with few triangles where it is level or slopes evenly.
import assert from 'node:assert/strict';
import { register } from 'node:module';

const three = new URL('../vendor/three.module.min.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(
  `export const resolve = (s, c, next) => s === 'three' ? { url: ${JSON.stringify(three)}, shortCircuit: true } : next(s, c);`));
const { easeSteps, groundMesh, roundWalls } = await import('../js/render/ground.js');
const { wallRelief } = await import('../js/render/vfx/cliffs.js');
const { mulberry32 } = await import('../js/rng.js');

const full = (NX, NZ) => (NX - 1) * (NZ - 1) * 2;
const S = 0.5; // a power of two, so that the points can be found again without rounding
function lattice(NX, NZ, height) {
  const h = new Float32Array(NX * NZ);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) h[j * NX + i] = height(i, j);
  return { S, NX, NZ, h };
}
/** Checks the mesh against its lattice and returns the number of triangles. `walls` may cut cells into parts, but not move their points. */
function check(name, lat, walls = null) {
  // Points inside of large triangles are laid onto them, by no more than one can see. After that the lattice and the mesh are one.
  const { NX, NZ, h } = lat, before = h.slice(), { position, index, normal } = groundMesh(lat, walls);
  for (let k = 0; k < h.length; k++) assert.ok(Math.abs(h[k] - before[k]) < (before[k] < 0 ? 2e-4 : 0.025), `${name}: a point was moved too far`);
  for (let k = 0; k < normal.length; k += 3) assert.ok(normal[k + 1] > 0 || walls, `${name}: a point without a normal`);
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
    for (let j = Math.ceil(Math.min(a[1], b[1], c[1])); j <= Math.max(a[1], b[1], c[1]); j++)
      for (let i = Math.ceil(Math.min(a[0], b[0], c[0])); i <= Math.max(a[0], b[0], c[0]); i++) {
        const part = (p, q) => ((q[1] - p[1]) * (i - p[0]) - (q[0] - p[0]) * (j - p[1])) / twice;
        const w = [part(b, c), part(c, a), part(a, b)];
        if (Math.min(...w) < -1e-9) continue;
        seen[j * NX + i] = 1;
        const plane = w[0] * y[0] + w[1] * y[1] + w[2] * y[2];
        assert.ok(Math.abs(plane - h[j * NX + i]) < 2e-4, `${name}: the mesh leaves the ground at ${i},${j}`);
      }
  }
  assert.ok(Math.abs(area - (NX - 1) * (NZ - 1)) < 1e-3, `${name}: the mesh covers the ground once`);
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
assert.ok(check('slope', lattice(20, 20, (i) => i * 0.1)) < full(20, 20) / 4, 'an even slope needs few triangles');
assert.equal(check('slope under water', lattice(17, 17, (i) => -3 + i * 0.1 + (i % 2) * 0.01)), full(17, 17), 'the bed of the water stays as it is');
const hills = lattice(90, 70, (i, j) => 1 + Math.sin(i * 0.09) * Math.cos(j * 0.07));
assert.ok(check('hills', hills) < full(90, 70) * 0.6, 'gentle hills need fewer triangles');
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

// Walls: steep cells are cut into parts, of any number next to any other, and the mesh stays whole.
const still = (lat) => ({ ...wallRelief(lat), carve() {} });
let cut = 0;
for (let seed = 1; seed <= 40; seed++) {
  const rand = mulberry32(seed + 100), NX = 5 + Math.floor(rand() * 20), NZ = 5 + Math.floor(rand() * 20), spots = [];
  for (let n = 1 + Math.floor(rand() * 6); n--;) spots.push([rand() * NX, rand() * NZ, 1 + rand() * 7, rand() * 3.5]);
  const lat = lattice(NX, NZ, (i, j) => spots.reduce((y, [x, z, r, up]) => Math.max(y, up * Math.min(1, Math.max(0, r - Math.hypot(i - x, j - z)))), 0));
  cut += check(`walls ${seed}`, lat, still(lat)) > groundMesh(lat).index.length / 3;
}
assert.ok(cut > 30, 'steep cells are cut into parts');

// Carving moves the points of a wall by less than a cell, and nothing else. Where one climbs, the wall stays.
{
  const wall = lattice(41, 41, (i, j) => (i > 20 ? 3 : 0)), aid = { x: 10.25, z: 5 }, walls = wallRelief(wall, {}, { aids: [aid] });
  const { position, spots, index } = groundMesh(wall, walls);
  assert.equal(spots.length / 2, position.length / 3);
  let moved = 0;
  for (let p = 0; p < spots.length / 2; p++) {
    const x = spots[p * 2], z = spots[p * 2 + 1], far = Math.hypot(position[p * 3] - x, position[p * 3 + 2] - z);
    moved = Math.max(moved, far);
    assert.ok(far < 0.35, 'a point of the wall lies too far from where one bumps into it');
    if (Math.abs(x - 10.25) > 1 || Math.hypot(x - aid.x, z - aid.z) < 0.6) assert.equal(far, 0, `the point at ${x},${z} must stay`);
  }
  assert.ok(moved > 0.1, 'the wall has a relief');
  assert.ok(index.length / 3 < 41 * 41 * 6, 'only the wall gets more triangles');
  assert.ok(walls.facing(10.25, 10)[1] < 0.4 && walls.facing(5, 10)[1] === 1, 'the paint can tell the wall from the plain');
}

// A wall whose edge jumps from one row of the lattice to the next is one face, not a row of pleats: all its triangles look out of the hill.
{
  for (const [name, edge] of [['with steps', (i) => 14 + Math.floor(i / 6)], ['at an angle', (i) => 6 + i * 0.7], ['with a bay', (i) => (i > 14 && i < 22 ? 12 : 17)]]) {
    const wall = lattice(36, 36, (i, j) => (j < edge(i) ? 3 : 0)), { position, index } = groundMesh(wall, wallRelief(wall));
    let pleats = 0, faces = 0;
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((d) => position[index[t + k] * 3 + d])), high = (a[1] + b[1] + c[1]) / 3;
      if (high < 0.4 || high > 2.6) continue;
      const [u, v] = [b, c].map((p) => p.map((q, d) => q - a[d])), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      // The way out is down the hill, measured over a metre.
      const x = Math.round((a[0] + b[0] + c[0]) / 3 / S), z = Math.round((a[2] + b[2] + c[2]) / 3 / S), out = [0, 0];
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const h = wall.h[Math.min(35, Math.max(0, z + j)) * 36 + Math.min(35, Math.max(0, x + i))]; out[0] -= i * h; out[1] -= j * h; }
      faces++;
      if ((n[0] * out[0] + n[2] * out[1]) / Math.hypot(...n) / Math.hypot(...out) < 0.25) pleats++;
    }
    assert.ok(faces > 100 && pleats < faces * 0.02, `the wall ${name} has pleats: ${pleats} of ${faces}`);
  }
}

// Steps of one level become a slope, everything else keeps its height.
{
  const W = 60, H = 24, field = (level) => Uint8Array.from({ length: W * H }, (_, k) => level(k % W, Math.floor(k / W)));
  const eased = (elev, held) => { const up = easeSteps({ W, H, elev }, held); return Array.from(elev, (e, k) => e + up[k]); };
  const stairs = field((x) => Math.min(9, Math.max(0, Math.floor((x - 10) / 4)))), row = eased(stairs).slice(12 * W, 13 * W);
  for (let x = 18; x < 44; x++) assert.ok(Math.abs(row[x + 1] - row[x] - 0.25) < 0.06, `the stairs show at ${x}: ${row[x + 1] - row[x]}`);
  assert.ok(row.slice(0, 2).every((h) => h === 0), 'level ground stays exactly as it is');
  eased(stairs).forEach((h, k) => assert.ok(Math.abs(h - stairs[k]) <= 0.5 + 1e-6, 'a cell leaves its level'));
  const wall = field((x) => (x < 30 ? 0 : 2));
  assert.deepEqual(eased(wall), Array.from(wall), 'a wall of two levels stays a wall');
  const held = field((x) => +(x > 20 && x < 27)), kept = eased(stairs, held);
  assert.ok(kept.every((h, k) => !held[k] || h === stairs[k]), 'what is held stays');
}

// The teeth of a cliff's edge go, its steepness and the size of a rock stay.
{
  const edge = ({ h, NX }, j) => { let i = 1; while (h[j * NX + i] < 1.5) i++; return i - (h[j * NX + i] - 1.5) / (h[j * NX + i] - h[j * NX + i - 1]); };
  const spread = (lat) => { const at = Array.from({ length: 20 }, (_, n) => edge(lat, 15 + n)); return Math.max(...at) - Math.min(...at); };
  const toothed = lattice(40, 50, (i, j) => 3 * Math.min(1, Math.max(0, (i - 20 - (j % 3 ? 0 : 1)) / 2))), was = spread(toothed);
  const start = toothed.h.slice();
  roundWalls(toothed);
  toothed.h.forEach((v, k) => assert.ok(Math.abs(v - start[k]) < 0.2001, 'a point of the edge moves too far for those who stand there'));
  assert.ok(spread(toothed) < was * 0.85, `the teeth are still there: ${spread(toothed)} of ${was}`);
  assert.ok(toothed.h[25 * 40 + 18] < 0.1 && toothed.h[25 * 40 + 24] > 2.9, 'the wall became a slope');
  const rock = lattice(41, 41, (i, j) => 3 * Math.min(1, Math.max(0, 7 - Math.hypot(i - 20, j - 20)))), sum = (l) => l.h.reduce((a, b) => a + b, 0), size = sum(rock);
  roundWalls(rock);
  assert.ok(Math.abs(sum(rock) / size - 1) < 0.12, `a small rock changed its size: ${sum(rock) / size}`);
  const gentle = lattice(30, 30, (i, j) => 1 + Math.sin(i * 0.3) * 0.3 + j * 0.05), same = gentle.h.slice();
  roundWalls(gentle);
  assert.deepEqual(gentle.h, same, 'only walls are rounded');
  const kept = lattice(40, 50, (i, j) => 3 * Math.min(1, Math.max(0, (i - 20 - (j % 3 ? 0 : 1)) / 2))), held = kept.h.slice();
  roundWalls(kept, () => 0);
  assert.deepEqual(kept.h, held, 'a wall that is held stays');
}
console.log('Ground mesh checks passed');
