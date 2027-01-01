import assert from 'node:assert/strict';
import { test } from 'node:test';
import { T } from '../js/data/tiles.js';
import { WorldMap } from '../js/gameplay/map.js';

test('new map encoding preserves every tile and elevation through JSON', () => {
  const tiles = Uint8Array.from(Object.values(T));
  const elev = Uint8Array.from(tiles, (_, i) => i * 20);
  const map = new WorldMap(tiles.length, 1, tiles, elev);
  const encoded = JSON.parse(JSON.stringify(map.encode()));
  const decoded = WorldMap.decode(map.W, map.H, encoded);
  assert.deepEqual(decoded.tiles, tiles);
  assert.deepEqual(decoded.elev, elev);
});

test('legacy saves decode with the original base-ten format', () => {
  const legacy = String.fromCharCode(48 + T.FOREST + 10 * 3, 48 + T.WALL + 10 * 5);
  const decoded = WorldMap.decode(2, 1, legacy);
  assert.deepEqual([...decoded.tiles], [T.FOREST, T.WALL]);
  assert.deepEqual([...decoded.elev], [3, 5]);
  assert.throws(() => WorldMap.decode(2, 1, 'short'));
});
