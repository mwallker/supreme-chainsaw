// The list of the performance panel that says where the draw calls come from: groups that open to show what is in them.
// Rows are kept and only their numbers change, so that a refresh takes away neither a click nor the place where one was reading.
import { styled } from './tools/styled.js';
import { ELEMENT } from '../platform/enums.js';

const COLUMNS = 'display:grid;grid-template-columns:1fr 38px 50px 62px;gap:0 2px;text-align:right';
const cells = (row, texts) => texts.map((text, i) => {
  return styled(ELEMENT.TEXT, i ? '' : 'text-align:left;overflow:hidden;text-overflow:ellipsis', row, text);
});

/** `open` is a set with the names of the open groups; it is kept up to date, and `changed` is called when it was. */
export function drawTable(parent, open, changed) {
  const table = styled(ELEMENT.BOX, 'height:min(45vh,280px);width:278px;overflow-y:auto;overscroll-behavior:contain;pointer-events:auto;scrollbar-width:thin;scrollbar-color:#cfe6 transparent;padding-right:6px;margin-bottom:4px;border-bottom:1px solid #cfe6', parent);
  cells(styled(ELEMENT.BOX, COLUMNS + ';position:sticky;top:0;background:#111c', table), ['Drawn', 'calls', 'shadows', 'triangles']);
  const body = styled(ELEMENT.BOX, '', table), rows = new Map(), used = new Set();
  function row(key, tag, style, name) {
    used.add(key);
    if (!rows.has(key)) {
      const el = styled(tag, style + COLUMNS, null);
      rows.set(key, { el, cells: cells(el, [name, '', '', '']) });
    }
    return rows.get(key);
  }
  const fill = ({ cells: [, calls, shadows, triangles] }, sum) => {
    calls.setText(sum.calls); shadows.setText(sum.shadows); triangles.setText(sum.triangles.toLocaleString('en-US'));
  };
  let last = [];
  const show = (groups) => {
    last = groups;
    used.clear();
    const order = [];
    for (const g of groups) {
      const head = row(g.name, ELEMENT.BUTTON, 'width:100%;margin:0;padding:0;border:0;background:none;box-shadow:none;min-width:0;min-height:0;font:inherit;color:inherit;cursor:pointer;', g.name), on = open.has(g.name);
      if (!head.wired) {
        head.wired = true;
        head.el.set({ title: g.name }).leavesFocus().press(() => { if (!open.delete(g.name)) open.add(g.name); changed(); show(last); });
      }
      head.el.set({ expanded: on });
      head.cells[0].setText(`${on ? '▾' : '▸'} ${g.name}`);
      fill(head, g);
      order.push(head.el);
      if (on) for (const thing of g.things) {
        const line = row(`${g.name}/${thing.name}`, ELEMENT.BOX, 'opacity:.75;padding-left:18px;', thing.name);
        line.el.set({ title: thing.name });
        fill(line, thing);
        order.push(line.el);
      }
    }
    for (const [key, { el }] of rows) if (!used.has(key)) { el.remove(); rows.delete(key); }
    // Nothing jumps away from under the pointer: the order is brought up to date when it is elsewhere.
    if (order.some((el) => !el.hasParent()) || !table.isPointed()) order.forEach((el, i) => body.insertAt(el, i));
  };
  return { el: table, show };
}
