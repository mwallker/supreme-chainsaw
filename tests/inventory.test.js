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


test('inventory controls update the existing slots and retain original refs', async () => {
  const { Inventory } = await import('../js/ui/inventory.js');
  class Element {
    constructor() { this.children = []; this.value = ''; this.checked = false; this.innerHTML = ''; this.className = ''; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    querySelector(key) { return this.controls[key]; }
  }
  const controls = Object.fromEntries(['input[type=search]', '.inventory-type', '.inventory-sort', 'input[type=checkbox]'].map(key => [key, new Element()]));
  const previous = globalThis.document; let n = 0;
  globalThis.document = { createElement: () => { const el = new Element(); if (n++ === 0) el.controls = controls; return el; } };
  try {
    const me = { inv: [{ id:'wood', q:2 }, { id:'healing_potion', q:4 }, { id:'stone', q:1 }] };
    const host = { me: () => me, slotHtml: (stack, ref) => stack ? '[' + ref + ']' : '[empty]', wireSlots: () => {}, touchMode:false };
    const inventory = new Inventory(host), body = new Element(); inventory.renderInventory(body);
    const contents = body.children[1];
    assert.match(contents.innerHTML, /\[0\]\[1\]\[2\]/);
    controls['.inventory-sort'].value = 'quantity'; controls['.inventory-sort'].onchange();
    assert.match(contents.innerHTML, /\[1\]\[0\]\[2\]/);
    controls['.inventory-type'].value = 'Material'; controls['.inventory-type'].onchange();
    assert.doesNotMatch(contents.innerHTML, /\[1\]/);
    controls['input[type=search]'].value = 'stone'; controls['input[type=search]'].oninput();
    assert.match(contents.innerHTML, /\[2\]/); assert.doesNotMatch(contents.innerHTML, /\[0\]/);
    controls['input[type=checkbox]'].checked = true; controls['input[type=checkbox]'].onchange();
    assert.match(contents.innerHTML, /Material/);
    controls['input[type=search]'].value = 'missing'; controls['input[type=search]'].oninput();
    assert.match(contents.innerHTML, /No items found/);
    assert.equal(inventory.state.group, true);
  } finally { globalThis.document = previous; }
});

test('item menu keeps use, equip, combine and drop actions on original references', async () => {
  const { Inventory } = await import('../js/ui/inventory.js');
  const sent = []; let menu;
  const me = { id:'me', inv:[{id:'healing_potion', q:2}, {id:'iron_sword', q:1}], eq:{}, stats:{} };
  const host = { me:()=>me, S:{entities:{}}, send:a=>sent.push(a), on:{aim:()=>{}}, popups:{showCtx:(_x,_y,_title,options)=>{menu=options;}}, show:()=>{}, toast:()=>{}, touchMode:false };
  const inventory = new Inventory(host);
  inventory.itemMenu('0', 0, 0);
  menu.find(x=>x.label === 'Use' || x.label === 'Drink').fn();
  menu.find(x=>x.label === 'Drop all').fn();
  menu.find(x=>x.label.startsWith('Combine')).fn();
  assert.deepEqual(sent, [{type:'use',ref:0}, {type:'drop',ref:0,all:true}]);
  assert.equal(host.picking, '0');
  inventory.itemMenu('1', 0, 0); menu.find(x=>x.label === 'Equip').fn();
  assert.deepEqual(sent.at(-1), {type:'equip',ref:1});
});

test('dragging between visible slots uses the original inventory indices', async () => {
  const { Inventory } = await import('../js/ui/inventory.js');
  const sent = [], slot = { dataset:{ ref:'2' }, classList:{ remove() {}, add() {}, toggle() {} } };
  const host = { me:()=>({inv:[{id:'wood',q:1},{id:'healing_potion',q:1},{id:'stone',q:1}]}), send:a=>sent.push(a), popups:{} };
  const inventory = new Inventory(host);
  inventory.wireSlots({ querySelectorAll:()=>[slot] });
  slot.ondrop({ preventDefault(){}, dataTransfer:{getData:()=> '0'} });
  assert.deepEqual(sent, [{type:'swap',from:0,to:2}]);
  host.picking = '0'; host.renderPanel = () => {};
  slot.onclick({clientX:0,clientY:0});
  assert.deepEqual(sent.at(-1), {type:'combine',refs:['0','2']});
});
