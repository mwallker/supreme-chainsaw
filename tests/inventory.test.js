import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inventoryView, inventoryCategory } from '../js/ui/inventory.js';

test('inventory filtering and sorting preserve source references', () => {
  const stacks = [{ id: 'wood', q: 2 }, { id: 'healing_potion', q: 4 }, { id: 'stone', q: 1 }];
  assert.deepEqual(inventoryView(stacks, { query: ' POTION ' }).map(x => x.index), [1]);
  assert.deepEqual(inventoryView(stacks, { type: 'materials', sort: 'name' }).map(x => x.index), [0, 2]);
  assert.deepEqual(inventoryView(stacks, { sort: 'quantity' }).map(x => x.index), [1, 0, 2]);
  assert.deepEqual(inventoryView(stacks, { query: 'missing' }), []);
  assert.equal(inventoryCategory({ id:'iron_sword' }), 'equipment');
  assert.equal(inventoryCategory({ id:'healing_potion' }), 'consumables');
  assert.equal(inventoryCategory({ id:'wood' }), 'materials');
  assert.equal(inventoryCategory({ id:'mortar' }), 'other');
  assert.deepEqual(inventoryView(stacks, { group: true }).map(x => x.kind), ['Consumable', 'Material', 'Material']);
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
