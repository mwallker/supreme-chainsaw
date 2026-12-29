// What the parts of the HUD have in common: the player's seat in the game, and the popups that all of them use. A part knows
// nothing of the others. What it wants from them it asks for in its constructor, and hud.js connects them.
export class Part {
  /**
   * @param {any} view { state, map, index, myEid, send(action), … }. All of it can change, so read it anew each time
   * @param {import('./popups.js').Popups} popups
   */
  constructor(view, popups) {
    this.v = view;
    this.popups = popups;
  }
  get S() { return this.v.state; }
  me() { return this.S?.entities[this.v.myEid]; }
  inCombat() { const c = this.S.combat; return !!(c && c.order.includes(this.v.myEid)); }
  myTurn() { return this.S.combat?.active === this.v.myEid; }
  canAct() { return !this.inCombat() || this.myTurn(); }
  /** On the way somewhere in a fight. Until the character stands, nothing can be ordered. */
  walking() { return this.inCombat() && !!this.me()?.route; }
  send(a) { this.v.send(a); }
  toast(text, cls) { this.popups.toast(text, cls); }
  get touchMode() { return this.popups.touchMode; }
  usableStacks() {
    const me = this.me();
    const seen = new Set(), out = [];
    me.inv.forEach((s, i) => { const k = s.id + (s.d ? JSON.stringify(s.d) : ''); if (!seen.has(k)) { seen.add(k); out.push({ ref: String(i), s }); } });
    for (const slot of ['weapon', 'offhand']) if (me.eq[slot] && !seen.has(me.eq[slot].id)) out.push({ ref: 'eq:' + slot, s: me.eq[slot] });
    return out;
  }
}
