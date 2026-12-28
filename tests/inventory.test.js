import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inventoryView } from '../js/ui/inventory.js';

test('inventory filtering and sorting preserve source references', () => {
  const stacks = [{ id: 'wood', q: 2 }, { id: 'healing_potion', q: 4 }, { id: 'stone', q: 1 }];
  assert.deepEqual(inventoryView(stacks, { query: ' POTION ' }).map(x => x.index), [1]);
  assert.deepEqual(inventoryView(stacks, { type: 'Material', sort: 'name' }).map(x => x.index), [0, 2]);
  assert.deepEqual(inventoryView(stacks, { sort: 'quantity' }).map(x => x.index), [1, 0, 2]);
  assert.deepEqual(inventoryView(stacks, { query: 'missing' }), []);
  assert.deepEqual(inventoryView(stacks, { group: true }).map(x => x.kind), ['Consumable', 'Material', 'Material']);
});

test('inventory controls update the window and refresh keeps their state', async () => {
  const { mountInventory } = await import('../js/ui/inventory.js');
  class Element {
    constructor() { this.children = []; this.dataset = {}; this.style = {}; this.listeners = {}; this.value = ''; this.checked = false; this.textContent = ''; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; this.textContent = ''; }
    addEventListener(event, fn) { this.listeners[event] = fn; }
    input() { this.listeners.input(); }
  }
  const controls = Object.fromEntries(['input[type=search]', '.inventory-type', '.inventory-sort', 'input[type=checkbox]', '.inventory-results'].map(key => [key, new Element()]));
  const root = new Element(); root.querySelector = key => controls[key];
  const previous = globalThis.document; globalThis.document = { createElement: () => new Element() };
  try {
    const stacks = [{ id: 'wood', q: 2 }, { id: 'healing_potion', q: 4 }, { id: 'stone', q: 1 }];
    const window = mountInventory(root, stacks), results = controls['.inventory-results'];
    assert.deepEqual(results.children.map(el => el.dataset.ref), ['0', '1', '2']);
    controls['.inventory-sort'].value = 'quantity'; controls['.inventory-sort'].input();
    assert.deepEqual(results.children.map(el => el.dataset.ref), ['1', '0', '2']);
    controls['.inventory-type'].value = 'Material'; controls['.inventory-type'].input();
    assert.deepEqual(results.children.map(el => el.dataset.ref), ['0', '2']);
    controls['input[type=search]'].value = 'stone'; controls['input[type=search]'].input();
    assert.deepEqual(results.children.map(el => el.dataset.ref), ['2']);
    stacks[2].q = 7; window.refresh();
    assert.equal(results.children[0].children[2].textContent, '×7');
    controls['input[type=search]'].value = 'nothing'; controls['input[type=search]'].input();
    assert.equal(results.textContent, 'No items found.');
    window.destroy(); assert.deepEqual(root.children, []);
  } finally { globalThis.document = previous; }
});
