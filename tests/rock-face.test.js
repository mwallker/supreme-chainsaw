// The baked rock of cliffs: a tile that repeats without a seam, neutral from afar, and never flat.
import assert from 'node:assert/strict';
import { SPAN, rockFace } from '../js/render/vfx/rock-face.js';
import { palettes } from '../js/render/vfx/palettes.js';

const N = 512, blocks = new Map([['plain', undefined]]);
for (const [id, { cliff }] of Object.entries(palettes)) if (cliff.block) blocks.set(id, cliff.block);
assert.ok(blocks.size >= 3, 'sandstone and basalt have blocks of their own');
for (const [name, block] of blocks) {
  const data = rockFace({ size: N, block }), at = (x, y, c) => data[(((y + N) % N) * N + ((x + N) % N)) * 4 + c];
  assert.equal(data.length, N * N * 4);
  for (let c = 0; c < 4; c++) {
    let sum = 0, square = 0;
    for (let k = c; k < data.length; k += 4) { sum += data[k]; square += data[k] ** 2; }
    const mean = sum / N / N, spread = Math.sqrt(square / N / N - mean ** 2);
    // From afar only the mean is left, and it must not tint or tilt the wall.
    assert.ok(Math.abs(mean - 128) < 9, `${name}: channel ${c} is not neutral: ${mean}`);
    assert.ok(spread > 12, `${name}: channel ${c} is flat: ${spread}`);
    // The step over the border of the tile is no larger than those inside.
    const step = (x, y, dx, dy) => Math.abs(at(x, y, c) - at(x + dx, y + dy, c));
    let edge = 0, inside = 0;
    for (let i = 0; i < N; i++) {
      edge += step(N - 1, i, 1, 0) + step(i, N - 1, 0, 1);
      for (const p of [60, 150, 240, 330, 420]) inside += (step(p, i, 1, 0) + step(i, p, 0, 1)) / 5;
    }
    assert.ok(edge < inside * 1.8, `${name}: a seam in channel ${c}: ${edge / N} against ${inside / N}`);
  }
}
assert.deepEqual(rockFace({ size: 128 }), rockFace({ size: 128 }), 'the same rock every time');
assert.ok(SPAN > 2 * Math.max(...[...blocks.values()].filter(Boolean).flat()), 'the largest block fits into the tile');
console.log('Rock face checks passed');
