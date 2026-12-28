import { mountInventory } from './inventory.js';
import { ITEMS } from '../data/items.js';
const host = document.createElement('div');
host.className = 'panel';
document.getElementById('effectList').prepend(host);
mountInventory(host, Object.keys(ITEMS).slice(0, 32).map((id, i) => ({ id, q: i % 5 + 1 })));
