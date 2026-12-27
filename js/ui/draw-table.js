// The list of the performance panel that says where the draw calls come from: groups that open to show what is in them.
// Rows are kept and only their numbers change, so that a refresh takes away neither a click nor the place where one was reading.

const COLUMNS = 'display:grid;grid-template-columns:1fr 38px 50px 62px;gap:0 2px;text-align:right';
const make = (tag, style, parent) => { const el = document.createElement(tag); el.style.cssText = style; parent?.appendChild(el); return el; };
const cells = (row, texts) => texts.map((text, i) => {
  const cell = make('span', i ? '' : 'text-align:left;overflow:hidden;text-overflow:ellipsis', row);
  cell.textContent = text;
  return cell;
});
const write = (cell, text) => { if (cell.textContent !== text) cell.textContent = text; };

/** `open` is a set with the names of the open groups; it is kept up to date, and `changed` is called when it was. */
export function drawTable(parent, open, changed) {
  const table = make('div', 'height:min(45vh,280px);width:278px;overflow-y:auto;overscroll-behavior:contain;pointer-events:auto;scrollbar-width:thin;scrollbar-color:#cfe6 transparent;padding-right:6px;margin-bottom:4px;border-bottom:1px solid #cfe6', parent);
  cells(make('div', COLUMNS + ';position:sticky;top:0;background:#111c', table), ['Drawn', 'calls', 'shadows', 'triangles']);
  const body = make('div', '', table), rows = new Map(), used = new Set();
  function row(key, tag, style, name) {
    used.add(key);
    if (!rows.has(key)) {
      const el = make(tag, style + COLUMNS, null);
      rows.set(key, { el, cells: cells(el, [name, '', '', '']) });
    }
    return rows.get(key);
  }
  const fill = ({ cells: [, calls, shadows, triangles] }, sum) => {
    write(calls, String(sum.calls)); write(shadows, String(sum.shadows)); write(triangles, sum.triangles.toLocaleString('en-US'));
  };
  let last = [];
  const show = (groups) => {
    last = groups;
    used.clear();
    const order = [];
    for (const g of groups) {
      const head = row(g.name, 'button', 'width:100%;margin:0;padding:0;border:0;background:none;box-shadow:none;min-width:0;min-height:0;font:inherit;color:inherit;cursor:pointer;', g.name), on = open.has(g.name);
      if (!head.el.onclick) {
        head.el.type = 'button';
        head.el.title = g.name;
        head.el.onmousedown = (e) => e.preventDefault(); // or it would keep the keyboard, and the space bar press it again
        head.el.onclick = () => { if (!open.delete(g.name)) open.add(g.name); changed(); show(last); };
      }
      head.el.setAttribute('aria-expanded', String(on));
      write(head.cells[0], `${on ? '▾' : '▸'} ${g.name}`);
      fill(head, g);
      order.push(head.el);
      if (on) for (const thing of g.things) {
        const line = row(`${g.name}/${thing.name}`, 'div', 'opacity:.75;padding-left:18px;', thing.name);
        line.el.title = thing.name;
        fill(line, thing);
        order.push(line.el);
      }
    }
    for (const [key, { el }] of rows) if (!used.has(key)) { el.remove(); rows.delete(key); }
    // Nothing jumps away from under the pointer: the order is brought up to date when it is elsewhere.
    if (order.some((el) => !el.parentNode) || !table.matches(':hover')) order.forEach((el, i) => { if (body.children[i] !== el) body.insertBefore(el, body.children[i] || null); });
  };
  return { el: table, show };
}
