// What the tooltips say about an item and a creature. Text only: popups.js shows it.
import { ITEMS, COAT, itemName, RARITY, rarityOf, itemKind } from '../../data/items.js';
import { ENEMIES } from '../../data/enemies.js';
import { CLASSES } from '../../data/classes.js';
import { STATUS } from '../../data/statuses.js';
import { reachOf, qualName, qualMult } from '../../data/liquids.js';
import { toolName } from '../../gameplay/crafting.js';
import { esc } from '../../util.js';

export function itemTip(s) {
  const d = ITEMS[s.id];
  if (!d) return '';
  const r = rarityOf(s), R = RARITY[r];
  const row = (ic, k, v) => `<div class="tr"><span class="ti">${ic}</span><span class="tk">${k}</span><span class="tv">${v}</span></div>`;
  const L = [`<div class="it it-${r}"><h4 style="color:${R.c}">${esc(itemName(s))}${s.q > 1 ? ' <small>×' + s.q + '</small>' : ''}</h4>`,
    `<div class="rar" style="color:${R.c}">${r !== 'common' ? '<i class="star"></i>' : ''}${R.n}</div>`,
    `<div class="kind">${itemKind(d)}</div>`];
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
  if (rows.length) L.push(`<div class="rows">${rows.join('')}</div>`);
  if (s.d?.coat) {
    const c = COAT[s.d.coat];
    L.push(`<div class="sec">Coating</div><div class="ench"><span class="eg" style="color:${c.c}">◈</span><span style="color:${c.c}">${c.n}: ${s.d.coat} on hit${s.d.ch ? `<br><span class="d">${s.d.ch} hits left</span>` : ''}</span></div>`);
  }
  if (d.coat) L.push(`<div class="sec">Coating</div><div class="d">Combine with a weapon or arrows (${d.coat}).</div>`);
  if (d.d) L.push(`<div class="sec"></div><div class="d">${esc(d.d)}</div>`);
  return L.join('') + '</div>';
}

export function creatureTip(e) {
  const L = [`<h4>${esc(e.name)}</h4>`];
  if (e.kind === 'player') L.push(`Lv ${e.level} ${CLASSES[e.cls].n}`);
  if (e.maxHp != null) L.push(`HP ${e.hp}/${e.maxHp}${e.kind === 'enemy' && ENEMIES[e.type].armor ? ` · Armor ${ENEMIES[e.type].armor}` : ''}`);
  if (e.kind === 'npc' && e.vulnerable) L.push('<span class="d">Can be harmed by area attacks and hazards.</span>');
  if (e.kind === 'enemy') {
    const res = ENEMIES[e.type].res || {};
    const parts = Object.entries(res).map(([k, v]) => (v >= 100 ? `immune to ${k}` : v < 0 ? `weak to ${k}` : `resists ${k}`));
    if (parts.length) L.push(`<span class="d">${parts.join(', ')}</span>`);
  }
  for (const [s, n] of Object.entries(e.st || {})) L.push(`<span style="color:${STATUS[s].c}">${STATUS[s].n}${s === 'poisoned' && e.stp?.poisoned && e.stp.poisoned !== 1 ? ' ×' + e.stp.poisoned.toFixed(1) : ''} (${n})</span> <span class="d">${STATUS[s].d}</span>`);
  return L.join('<br>');
}
