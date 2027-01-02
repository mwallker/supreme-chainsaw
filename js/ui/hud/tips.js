// What the tooltips say about an item and a creature, as the data of rich.js: popups.js shows it.
import { ITEMS, COAT, itemName, RARITY, rarityOf, itemKind } from '../../data/items.js';
import { ENEMIES } from '../../data/enemies.js';
import { CLASSES } from '../../data/classes.js';
import { STATUS } from '../../data/statuses.js';
import { reachOf, qualName, qualMult } from '../../data/liquids.js';
import { toolName } from '../../gameplay/crafting.js';
import { el, pack } from '../rich.js';
import { ELEMENT } from '../../platform/enums.js';

const box = (classes, ...children) => el(ELEMENT.BOX, { classes }, ...children);
const span = (classes, ...children) => el(ELEMENT.TEXT, { classes }, ...children);
const colored = (kind, color, ...children) => el(kind, { style: { color } }, ...children);

export function itemTip(s) {
  const d = ITEMS[s.id];
  if (!d) return '';
  const r = rarityOf(s), R = RARITY[r];
  const row = (ic, k, v) => box('tr', span('ti', ic), span('tk', k), span('tv', String(v)));
  const rows = [];
  if (d.weapon) {
    const w = d.weapon;
    rows.push(row('⚔', 'Damage', `${w.dmg[0]}–${w.dmg[1]} ${w.type}${w.el && w.el !== w.type ? ' +' + w.el : ''}`));
    rows.push(row('➹', 'Range', w.range), row('◆', 'Cost', `${w.ap} AP`), row('✦', 'Scales', w.stat));
    if (w.crit) rows.push(row('✶', 'Crit', `+${w.crit}%`));
  }
  if (d.armor) rows.push(row('⛨', 'Armor', `+${d.armor}`));
  if (d.use) {
    if (d.use.heal) rows.push(row('✚', 'Heals', `${d.use.heal[0]}–${d.use.heal[1]}`));
    if (d.use.cure) rows.push(row('❖', 'Cures', d.use.cure.join(', ')));
    if (d.use.status) rows.push(row('✧', 'Grants', `${STATUS[d.use.status[0]].n}, ${d.use.status[1]} rounds`));
  }
  if (d.throw) { const t = d.throw; rows.push(row('➚', 'Throw', `${[t.liquid && t.liquid + ' surface', t.el && t.el, t.dmg && `${t.dmg[0]}–${t.dmg[1]} ${t.type}`, t.heal && 'heals'].filter(Boolean).join(', ')}${t.r ? ` (r${t.r})` : ''}`)); }
  if (d.liquid && d.liquid !== 'water') {
    const ql = s.d?.ql;
    if (ql != null) rows.push(row('◈', 'Quality', `${qualName(ql)} (×${qualMult(ql)} strength — effects, speed and duration)`));
    rows.push(row('≈', 'Spreads', `~${Math.floor(reachOf(1, ql))} cells through water; a barrel ten times as far`));
  }
  if (d.light) rows.push(row('☀', 'Light', `bright ${d.light[0]}, dim ${d.light[1]}`));
  if (d.tools.length) rows.push(row('⚒', 'Tool', d.tools.map(toolName).join(', ')));
  const coat = s.d?.coat && COAT[s.d.coat];
  return pack(box(`it it-${r}`,
    colored(ELEMENT.MINOR_HEADING, R.c, itemName(s), s.q > 1 && ' ', s.q > 1 && el(ELEMENT.NOTE, {}, '×' + s.q)),
    el(ELEMENT.BOX, { classes: 'rar', style: { color: R.c } }, r !== 'common' && el(ELEMENT.MARK, { classes: 'star' }), R.n),
    box('kind', itemKind(d)),
    rows.length > 0 && box('rows', rows),
    coat && box('sec', 'Coating'),
    coat && box('ench', el(ELEMENT.TEXT, { classes: 'eg', style: { color: coat.c } }, '◈'),
      colored(ELEMENT.TEXT, coat.c, `${coat.n}: ${s.d.coat} on hit`, s.d.ch > 0 && el(ELEMENT.BREAK), s.d.ch > 0 && span('d', `${s.d.ch} hits left`))),
    d.coat && box('sec', 'Coating'),
    d.coat && box('d', `Combine with a weapon or arrows (${d.coat}).`),
    d.d && box('sec'),
    d.d && box('d', d.d)));
}

export const creatureTip = (e) => pack(...creatureLines(e));
/** The same as elements and texts, for a tooltip that says more besides. */
export function creatureLines(e) {
  const L = [[el(ELEMENT.MINOR_HEADING, {}, e.name)]];
  if (e.kind === 'player') L.push([`Lv ${e.level} ${CLASSES[e.cls].n}`]);
  if (e.maxHp != null) L.push([`HP ${e.hp}/${e.maxHp}${e.kind === 'enemy' && ENEMIES[e.type].armor ? ` · Armor ${ENEMIES[e.type].armor}` : ''}`]);
  if (e.kind === 'npc' && e.vulnerable) L.push([span('d', 'Can be harmed by area attacks and hazards.')]);
  if (e.kind === 'enemy') {
    const res = ENEMIES[e.type].res || {};
    const parts = Object.entries(res).map(([k, v]) => (v >= 100 ? `immune to ${k}` : v < 0 ? `weak to ${k}` : `resists ${k}`));
    if (parts.length) L.push([span('d', parts.join(', '))]);
  }
  for (const [s, n] of Object.entries(e.st || {})) L.push([colored(ELEMENT.TEXT, STATUS[s].c, `${STATUS[s].n}${s === 'poisoned' && e.stp?.poisoned && e.stp.poisoned !== 1 ? ' ×' + e.stp.poisoned.toFixed(1) : ''} (${n})`), ' ', span('d', STATUS[s].d)]);
  return L.flatMap((line, i) => (i ? [el(ELEMENT.BREAK), ...line] : line));
}
