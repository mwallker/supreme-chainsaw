// Walking in a fight, from the click to the last step: the rules and the HUD's input are the real ones, the page and the renderer are not.
// While the character walks there is no area, no click counts, and nothing is worked out; where he stops, the area is worked out once.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../js/gameplay/game.js';
import { hx, hz } from '../js/gameplay/hex.js';

const element = () => Object.assign(new EventTarget(), { classList: { add() {}, remove() {}, contains: () => true }, dataset: {}, style: {}, remove() {}, appendChild() {} });
const canvas = element(), page = element();
globalThis.document = Object.assign(page, { querySelector: () => element(), getElementById: () => element(), createElement: element, elementFromPoint: () => over, body: element() });
globalThis.addEventListener = () => {};
let over = canvas;
const { Input } = await import('../js/ui/hud/input.js');

test('in a fight the area goes while the character walks and clicks do nothing until he stands', () => {
  const G = new Game({ level: 0 });
  let clock = 1e6;
  G.now = () => clock;
  const { eid } = G.addPlayer('p', { name: 'Walker', cls: 'sellsword' });
  const me = G.ent(eid);
  G.startCombat([Object.values(G.state.entities).find((e) => e.kind === 'enemy' && !e.dead).id], me.id);
  G.state.combat.active = me.id;
  G.state.combat.order = [me.id, ...G.state.combat.order.filter((id) => id !== me.id)];
  me.mp = 12;

  const sent = [];
  const view = { myEid: me.id, get state() { return G.state; }, get map() { return G.map; }, get index() { return G.index; }, send: (a) => { sent.push(a.type); G.handleAction('p', a); } };
  const areas = new Set();
  let shown = null, cell = [me.x, me.y], late = false;
  const renderer = { cv: canvas, cam: { zoom: 1 }, hover: null, target: null, screenToTile: () => cell, targetAt: () => ({ id: 'thing', kind: 'loot' }), isWalking: () => late, prepareArea() {}, get overlay() { return shown; }, set overlay(o) { shown = o; if (o?.area) areas.add(o.area); } };
  let pointer = null;
  const popups = { hideCtx() {}, toast() {}, showTip() {}, showCtx() {}, touchMode: false };
  const input = new Input(view, popups, renderer, { panels: { stopPicking() {} }, bar: { renderActions() {} }, talk: { speaks: () => false }, cursor: (kind) => { pointer = kind; } });
  const press = (button = 0) => canvas.dispatchEvent(Object.assign(new Event('mousedown'), { button, clientX: 5, clientY: 5 }));
  canvas.dispatchEvent(Object.assign(new Event('mousemove'), { clientX: 5, clientY: 5 }));

  const settle = () => { for (let i = 0; i < 200; i++) input.frame(); }; // the area is worked out over several frames
  settle();
  assert.ok(shown?.area, 'the area is there before he walks');
  assert.deepEqual([renderer.target, pointer], ['thing', 'loot'], 'what one points at has its ring and its pointer');
  const near = cell;
  input.targeting = { kind: 'throw', ref: 'none' };
  input.frame();
  assert.equal(pointer, 'loot', 'within reach the pointer shows the target');
  cell = [me.x > 60 ? me.x - 60 : me.x + 60, me.y];
  input.frame();
  assert.equal(pointer, 'out-of-reach', 'and beyond it that one cannot get there');
  assert.equal(renderer.target, 'thing', 'the ring stays');
  input.cancelTargeting();
  input.frame();
  assert.equal(pointer, 'loot', 'without an aim there is no reach');
  cell = near;
  settle();
  const { g } = shown.area, W = G.map.W, start = [me.x, me.y];
  const far = [...g.keys()].filter((i) => g[i] > 6 && g[i] < 9 && !G.index.at.get(i))[0];
  assert.ok(far != null, 'there is somewhere to go');
  cell = [far % W, (far / W) | 0];
  press();
  assert.deepEqual(sent, ['move']);
  assert.ok(me.route, 'the route is known at once, before the first step');

  let steps = 0;
  while (me.route) {
    input.frame();
    assert.equal(shown, null, 'no area and no path while he walks');
    assert.deepEqual([renderer.hover, renderer.target, pointer], [null, null, null]);
    press(); press(2); input.tap(5, 5); input.longPress(5, 5); input.startTargeting({ kind: 'attack' });
    clock += 50; G.tick(clock);
    assert.ok(steps++ < 200, 'he arrives');
  }
  assert.ok(steps > 5 && (me.x !== start[0] || me.y !== start[1]));
  assert.deepEqual(sent, ['move'], 'no click has counted');
  assert.equal(input.targeting, null);
  assert.equal(areas.size, 1, 'nothing was worked out on the way');

  late = true; // the drawn figure is a moment behind
  input.frame();
  assert.equal(shown, null);
  late = false;
  over = null; // and the pointer rests on a panel
  settle();
  assert.ok(shown?.area, 'it shows there too');
  over = canvas;
  settle();
  assert.equal(areas.size, 2, 'worked out once where he stands');
  assert.deepEqual([shown.area.x, shown.area.y], [me.x, me.y]);
  const [ax, az] = shown.from;
  assert.ok(Math.hypot(ax - hx(me.x, me.y), az - hz(me.x, me.y)) < 0.6);
});
