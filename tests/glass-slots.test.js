// The squares of stained glass behind items and skills: js/ui/glass/tile.js and its colors in paint.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CUT } from '../js/data/enums.js';
import { BRONZE_GLASS, ITEM_SLOT, SKILL_SLOT } from '../js/data/glass.js';
import { depthsOf } from '../js/ui/glass/paint.js';
import { PANE } from '../js/ui/glass/plan.js';
import { edgeOf, planTile } from '../js/ui/glass/tile.js';
import { perform } from '../js/ui/glass/work.js';

const PRESETS = { item: { ...ITEM_SLOT, width: 50, height: 50 }, skill: { ...SKILL_SLOT, width: 62, height: 62 } };
const tinted = (plan) => plan.panes.filter((p) => p.kind === PANE.TINT);

test('slots are cut into cells, with the largest pane in the middle for the picture', () => {
  for (const [name, preset] of Object.entries(PRESETS)) {
    assert.equal(preset.cut, CUT.CELLS, name);
    const panes = tinted(planTile(preset)), middle = panes.toSorted((a, b) => Math.hypot(a.x - preset.width / 2, a.y - preset.height / 2) - Math.hypot(b.x - preset.width / 2, b.y - preset.height / 2))[0];
    assert.ok(panes.length >= 6, `${name} has ${panes.length} panes`);
    assert.equal(middle.size, Math.max(...panes.map((p) => p.size)), name);
  }
});

test('any seed gives whole panes inside of the square, and the same ones at every size', () => {
  for (const preset of Object.values(PRESETS)) for (const cut of Object.values(CUT)) for (let seed = 1; seed <= 12; seed++) {
    const plan = planTile({ ...preset, cut, seed }), says = `${cut} ${seed}`;
    assert.ok(tinted(plan).length > 3, says);
    for (const { points } of plan.lines) for (const [x, y] of points) assert.ok(x >= 0 && y >= 0 && x <= preset.width && y <= preset.height, says);
    for (const { tone, size } of tinted(plan)) assert.ok(tone >= 0 && tone <= 1 && size > 0, says);
    assert.deepEqual(plan, planTile({ ...preset, cut, seed }), says);
  }
});

test('the room for the content is known without a plan', () => {
  for (const preset of Object.values(PRESETS)) assert.deepEqual(edgeOf(preset).content, planTile(preset).content);
});

test('a color gives five depths from dark to light, darker ones in dark glass', () => {
  const light = (hex) => [1, 3, 5].reduce((sum, i, k) => sum + parseInt(hex.slice(i, i + 2), 16) * [.21, .72, .07][k], 0);
  for (const tint of ['#ffffff', '#000000', '#ff7a2e', '#f5e663', '#4aa3df']) {
    const day = depthsOf(tint, false), night = depthsOf(tint, true);
    for (const list of [day, night]) { assert.ok(list.every((c) => /^#[0-9a-f]{6}$/.test(c)), tint); assert.deepEqual(list.map(light), list.map(light).toSorted((a, b) => a - b), tint); }
    day.forEach((c, i) => assert.ok(light(night[i]) < light(c), tint));
  }
});

test('a painted slot has no holes', () => {
  for (const dark of [false, true]) {
    const { width, height, data } = perform({ ...PRESETS.skill, tint: '#4aa3df', dark }).result;
    assert.deepEqual([width, height], [62, 62]);
    for (let y = 2; y < height - 2; y++) for (let x = 2; x < width - 2; x++) { const i = (y * width + x) * 4; assert.ok(data[i + 3] > 250 && data[i] + data[i + 1] + data[i + 2] > 0, `${x}, ${y}`); }
  }
});

test('the glass of an item is about as calm as the painted slots of the campaign', () => {
  const spread = (task) => { // of the brightness in the middle, where the picture is. The painted slots of the campaign have 9 to 17, and 12 on average
    const { width, height, data } = perform({ ...task, tint: '#7fb6ff' }).result, seen = [];
    for (let y = height * .2 | 0; y < height * .8; y++) for (let x = width * .2 | 0; x < width * .8; x++) { const i = (y * width + x) * 4; seen.push(data[i] * .21 + data[i + 1] * .72 + data[i + 2] * .07); }
    const mean = seen.reduce((a, b) => a + b) / seen.length;
    return Math.sqrt(seen.reduce((sum, v) => sum + (v - mean) ** 2, 0) / seen.length);
  };
  for (const dark of [false, true]) {
    const look = { ...PRESETS.item, ...(dark && BRONZE_GLASS), dark }; // as createSlot() asks for it
    const calm = spread(look), loud = spread({ ...look, sunk: 0, relief: 1, texture: 1, vivid: 1, tone: 0 });
    assert.ok(calm < 17 && calm < loud * .65, `${dark ? 'dark' : 'light'}: ${calm.toFixed(1)} against ${loud.toFixed(1)}`);
  }
});
