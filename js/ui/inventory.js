import { ITEMS, itemKind, itemName } from '../data/items.js';

// Keep the original indices so a host can attach actions without sorting its inventory.
export function inventoryView(stacks, { query = '', type = '', sort = 'slot', group = false } = {}) {
  const term = query.trim().toLocaleLowerCase();
  const rows = stacks.flatMap((stack, index) => {
    if (!stack || !ITEMS[stack.id]) return [];
    const name = itemName(stack), kind = itemKind(ITEMS[stack.id]);
    return name.toLocaleLowerCase().includes(term) && (!type || kind === type) ? [{ stack, index, name, kind }] : [];
  });
  rows.sort((a, b) => (group ? a.kind.localeCompare(b.kind) : 0) ||
    (sort === 'name' ? a.name.localeCompare(b.name) : sort === 'quantity' ? b.stack.q - a.stack.q : 0) || a.index - b.index);
  return rows;
}

// The host supplies inventory data; no campaign state or HUD is required.
export function mountInventory(root, stacks) {
  const types = [...new Set(inventoryView(stacks).map(row => row.kind))].sort();
  root.innerHTML = `<details><summary>Inventory</summary><div class="inventory-controls">
    <label>Search <input type="search" placeholder="Item name"></label>
    <label>Type <select class="inventory-type"><option value="">All types</option></select></label>
    <label>Sort <select class="inventory-sort"><option value="slot">Slot order</option><option value="name">Name</option><option value="quantity">Quantity</option></select></label>
    <label><input type="checkbox"> Group by type</label></div><div class="inventory-results" aria-live="polite"></div></details>`;
  const search = root.querySelector('input[type=search]'), type = root.querySelector('.inventory-type');
  const sort = root.querySelector('.inventory-sort'), group = root.querySelector('input[type=checkbox]');
  const results = root.querySelector('.inventory-results');
  for (const kind of types) { const option = document.createElement('option'); option.value = kind; option.textContent = kind; type.append(option); }
  function render() {
    const rows = inventoryView(stacks, { query: search.value, type: type.value, sort: sort.value, group: group.checked });
    results.replaceChildren();
    if (!rows.length) { results.textContent = 'No items found.'; return; }
    let last = '';
    for (const row of rows) {
      if (group.checked && row.kind !== last) { const heading = document.createElement('h4'); heading.textContent = row.kind; results.append(heading); last = row.kind; }
      const item = document.createElement('div'); item.className = 'inventory-item'; item.dataset.ref = String(row.index);
      const icon = document.createElement('span'); icon.textContent = ITEMS[row.stack.id].i; icon.style.color = ITEMS[row.stack.id].c;
      const name = document.createElement('span'); name.textContent = row.name;
      const count = document.createElement('span'); count.textContent = `×${row.stack.q}`;
      item.append(icon, name, count); results.append(item);
    }
  }
  for (const control of [search, type, sort, group]) control.addEventListener('input', render);
  render();
  return { refresh: render, destroy: () => root.replaceChildren() };
}
