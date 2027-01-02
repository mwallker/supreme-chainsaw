// What floats above the rest of the HUD, for all of its parts: tooltips, the context menu and toasts. Knows nothing of the game.
// It also knows whether the player uses touch, because tooltips behave differently then.
import { createPicture, createView, wrap } from '../../platform/view.js';
import { coarsePointer, findById, onPointerDown, onPointerMove, onTouchStart, pageSize, screenRoot } from '../../platform/page.js';
import { after } from '../../platform/time.js';
import { ELEMENT, EVENT } from '../../platform/enums.js';
import { unpack } from '../rich.js';

export const TIP_DELAY = 2000; // ms the pointer must rest on something before its info tooltip appears
/** A tooltip of one of these stands beside it, and not where the pointer is. */
const ANCHORED = ['slot', 'skill-slot', 'party-card', 'party-status-icon'];

/** Fills a view with a tip: the data of rich.js, or markup of the panels that have not moved yet. */
function fill(view, tip) {
  const views = unpack(tip);
  if (views) view.clear().add(...views); else view.setMarkup(tip);
  return view;
}

export class Popups {
  /** @param {any} canvas the view of the world. A tooltip over it belongs to a tile, and input.js takes care of that one */
  constructor(canvas) {
    this.canvas = canvas;
    this.world = wrap(canvas);
    this.touchMode = coarsePointer();
    screenRoot().setClass('touch', this.touchMode);
    this.bindTips();
  }

  toast(text, cls = '') {
    const toasts = findById('toasts'), one = createView(ELEMENT.BOX, { classes: 'toast ' + cls, text });
    toasts.add(one);
    after(3000, () => one.remove());
    while (toasts.count() > 4) toasts.removeFirst();
  }

  // ================================================================ tooltips
  bindTips() {
    const tip = findById('tip');
    let hover = null, said = null, cancel = null, shown = false;
    const hide = () => tip.addClass('hidden');
    const hideHover = () => {
      cancel?.();
      hover = said = null;
      if (shown) hide();
      shown = false;
    };
    onTouchStart((at) => { hideHover(); if (!at.on(this.world)) hide(); });
    onPointerDown(hideHover); // clicking dismisses the tip; it comes back after another hover delay
    onPointerMove((at) => {
      if (this.touchMode) return; // taps fire emulated mouse events; touch gets info via taps and long-press instead
      const over = at.nearest('tip');
      if (!over?.data('tip')) {
        hideHover();
        if (!at.on(this.world)) hide();
        return;
      }
      // still the same item (even if the panel was redrawn under the pointer): leave the tip alone, it never follows the cursor
      if (over.is(hover) || (hover && !hover.isInPage() && over.data('tip') === said)) { hover = over; return; }
      hideHover();
      hover = over; said = over.data('tip');
      const { x, y } = at;
      cancel = after(TIP_DELAY, () => {
        if (!hover?.isInPage()) return;
        shown = true;
        this.showTip(hover.data('tip') || said, x, y, hover.hasAnyClass(ANCHORED) ? hover : null);
      });
    });
    const actions = findById('actions');
    const hideSkill = () => { if (tip.hasClass('skill-tooltip')) hide(); };
    actions.listen(EVENT.FOCUS_IN, ({ target }) => {
      if (target.hasClass('skill-slot') && target.data('tip') && target.showsFocus()) this.showTip(target.data('tip'), 0, 0, target);
    });
    actions.listen(EVENT.FOCUS_OUT, hideSkill);
    actions.listen(EVENT.SCROLL, hideSkill);
  }
  /** `content` is the data of rich.js or markup; `anchor` is the view that the tooltip belongs to. */
  showTip(content, x, y, anchor = null) {
    const tip = findById('tip');
    const isSkill = anchor?.hasClass('skill-slot') ?? false;
    if (tip.data('html') !== content || tip.data('skill') !== String(isSkill)) {
      fill(tip, content);
      if (!isSkill) {
        const title = tip.firstOfKind(ELEMENT.MINOR_HEADING) ?? createView(ELEMENT.MINOR_HEADING, { text: 'Information' });
        tip.prepend(createView(ELEMENT.HEADER, { classes: 'generic-tip-header' }, title, createView(ELEMENT.BOX, { classes: 'generic-tip-divider' })));
      }
      tip.add(createView(ELEMENT.MARK, { classes: 'arrow' }));
      tip.setData('html', content).setData('skill', String(isSkill));
    }
    tip.setClass('skill-tooltip', isSkill);
    tip.setClass('item-tooltip', !isSkill && !!tip.firstWithClass('it'));
    for (const name of ['hidden', 'side-l', 'side-r', 'above']) tip.setClass(name, false);
    const { width: w, height: h } = tip.outerSize(), page = pageSize();
    const place = (left, top) => tip.setStyle('left', `${left}px`).setStyle('top', `${top}px`);
    if (isSkill) {
      const r = anchor.bounds(), dock = anchor.parent().bounds();
      const center = (Math.max(r.left, dock.left) + Math.min(r.right, dock.right)) / 2;
      const left = Math.max(8, Math.min(page.width - w - 8, center - w / 2));
      const top = r.top - h - 9;
      place(left, Math.max(4, top)).setStyle('--tip-arrow-x', `${Math.max(14, Math.min(w - 14, center - left))}px`);
      tip.setClass('above', top >= 4);
      return;
    }
    if (anchor) {
      // pin beside the slot with the pointer arrow, preferring the left (like a backpack tooltip)
      const r = anchor.bounds(), gap = 14;
      const left = r.left - w - gap >= 4;
      const right = r.right + w + gap <= page.width - 4;
      if (left || right) {
        const lx = left ? r.left - w - gap : r.right + gap;
        const ty = Math.max(4, Math.min(page.height - h - 4, r.top + r.height / 2 - 40));
        tip.addClass(left ? 'side-l' : 'side-r');
        place(lx, ty).setStyle('--ay', `${Math.max(10, Math.min(h - 28, r.top + r.height / 2 - ty - 9))}px`);
        return;
      }
    }
    place(Math.max(4, Math.min(page.width - w - 8, x + 16)), Math.max(4, Math.min(page.height - h - 8, y + 16)));
  }

  // ================================================================ context menu
  /**
   * `opts` are { text, note, art, glyph, color, dis, reason, fn(press) }: `note` stands faint after the text, and `art` is a picture for createPicture().
   * Code that has not moved yet gives `label` and `ic` as markup instead.
   */
  showCtx(x, y, title, opts, info) {
    const menu = findById('ctx').clear();
    menu.add(title && createView(ELEMENT.BOX, { classes: 'h', text: title }), info && fill(createView(ELEMENT.BOX, { classes: 'info' }), info), ...opts.map((o) => {
      const row = createView(ELEMENT.BOX, { classes: `o${o.dis ? ' dis' : ''}`, blocked: o.dis ? true : undefined, title: o.dis ? o.reason || 'Out of reach' : undefined });
      const sign = createView(ELEMENT.TEXT, { classes: 'ic', style: { color: o.color || '#eadfcb' } });
      if (o.art) sign.add(createPicture(o.art)); else if (o.ic) sign.setMarkup(o.ic); else sign.setText(o.glyph || '•');
      if (o.text === undefined) row.setMarkup(' ' + o.label).prepend(sign);
      else row.add(sign, ' ', o.text, o.note && ' ', o.note && createView(ELEMENT.TEXT, { classes: 'subtle', text: o.note }));
      row.onPress((press) => { if (o.dis) return; this.hideCtx(); o.fn(press); });
      return row;
    }));
    menu.setClass('hidden', false);
    const rect = this.world.bounds(), { width, height } = menu.outerSize();
    menu.setStyle('left', `${Math.max(0, Math.min(rect.width - width - 6, x - rect.left))}px`);
    menu.setStyle('top', `${Math.max(0, Math.min(rect.height - height - 6, y - rect.top))}px`);
  }
  ctxOpen() { return !findById('ctx').hasClass('hidden'); }
  hideCtx() { findById('ctx').addClass('hidden'); }
}
