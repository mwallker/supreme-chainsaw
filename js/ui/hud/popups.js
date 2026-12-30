// What floats above the rest of the HUD, for all of its parts: tooltips, the context menu and toasts. Knows nothing of the game.
// It also knows whether the player uses touch, because tooltips behave differently then.
import { esc } from '../../util.js';
import { $, $$ } from './dom.js';

export const TIP_DELAY = 2000; // ms the pointer must rest on something before its info tooltip appears

export class Popups {
  /** @param {HTMLCanvasElement} canvas the view of the world. A tooltip over it belongs to a tile, and input.js takes care of that one */
  constructor(canvas) {
    this.canvas = canvas;
    this.touchMode = matchMedia('(pointer: coarse)').matches;
    document.body.classList.toggle('touch', this.touchMode);
    this.bindTips();
  }

  toast(text, cls = '') {
    const d = document.createElement('div');
    d.className = 'toast ' + cls;
    d.textContent = text;
    $('#toasts').appendChild(d);
    setTimeout(() => d.remove(), 3000);
    while ($('#toasts').children.length > 4) $('#toasts').firstChild.remove();
  }

  // ================================================================ tooltips
  bindTips() {
    const tip = $('#tip');
    const anchored = '.slot, .skill-slot, .party-card, .party-status-icon';
    let hoverEl = null, hoverHtml = null, hoverTimer = 0, shown = false;
    const hideHover = () => {
      clearTimeout(hoverTimer);
      hoverEl = hoverHtml = null;
      if (shown) tip.classList.add('hidden');
      shown = false;
    };
    document.addEventListener('touchstart', (ev) => { hideHover(); if (ev.target !== this.canvas) tip.classList.add('hidden'); }, { passive: true });
    $('#party').addEventListener('click', (ev) => {
      const icon = ev.target.closest('.party-status-icon');
      if (this.touchMode && icon) this.showTip(icon.dataset.tip, ev.clientX, ev.clientY, icon);
    });
    document.addEventListener('mousedown', hideHover, true); // clicking dismisses the tip; it comes back after another hover delay
    document.addEventListener('mousemove', (ev) => {
      if (this.touchMode) return; // taps fire emulated mouse events; touch gets info via taps and long-press instead
      const el = ev.target.closest?.('[data-tip]');
      if (!el?.dataset.tip) {
        hideHover();
        if (ev.target !== this.canvas) tip.classList.add('hidden');
        return;
      }
      // still the same item (even if the panel was redrawn under the pointer): leave the tip alone, it never follows the cursor
      if (el === hoverEl || (hoverEl && !hoverEl.isConnected && el.dataset.tip === hoverHtml)) { hoverEl = el; return; }
      hideHover();
      hoverEl = el; hoverHtml = el.dataset.tip;
      const x = ev.clientX, y = ev.clientY;
      hoverTimer = setTimeout(() => {
        if (!hoverEl?.isConnected) return;
        shown = true;
        this.showTip(hoverEl.dataset.tip || hoverHtml, x, y, hoverEl.matches(anchored) ? hoverEl : null);
      }, TIP_DELAY);
    });
    const actions = $('#actions');
    actions.addEventListener('focusin', (ev) => {
      const el = ev.target;
      if (el.matches('.skill-slot[data-tip]:focus-visible')) this.showTip(el.dataset.tip, 0, 0, el);
    });
    actions.addEventListener('focusout', () => { if (tip.classList.contains('skill-tooltip')) tip.classList.add('hidden'); });
    actions.addEventListener('scroll', () => { if (tip.classList.contains('skill-tooltip')) tip.classList.add('hidden'); });
  }
  showTip(html, x, y, anchor = null) {
    const tip = $('#tip');
    const isSkill = anchor?.classList.contains('skill-slot') ?? false;
    if (tip.dataset.html !== html || tip.dataset.skill !== String(isSkill)) {
      tip.innerHTML = html;
      if (!isSkill) {
        const title = tip.querySelector('h4');
        const header = document.createElement('header');
        header.className = 'generic-tip-header';
        if (title) header.appendChild(title);
        else {
          const label = document.createElement('h4');
          label.textContent = 'Information';
          header.appendChild(label);
        }
        const divider = document.createElement('div');
        divider.className = 'generic-tip-divider';
        header.appendChild(divider);
        tip.prepend(header);
      }
      tip.insertAdjacentHTML('beforeend', '<i class="arrow"></i>');
      tip.dataset.html = html;
      tip.dataset.skill = String(isSkill);
    }
    tip.classList.toggle('skill-tooltip', isSkill);
    tip.classList.toggle('item-tooltip', !isSkill && !!tip.querySelector('.it'));
    tip.classList.remove('hidden', 'side-l', 'side-r', 'above');
    const w = tip.offsetWidth, h = tip.offsetHeight;
    if (isSkill) {
      const r = anchor.getBoundingClientRect();
      const dock = anchor.parentElement.getBoundingClientRect();
      const center = (Math.max(r.left, dock.left) + Math.min(r.right, dock.right)) / 2;
      const left = Math.max(8, Math.min(innerWidth - w - 8, center - w / 2));
      const top = r.top - h - 9;
      tip.style.left = left + 'px';
      tip.style.top = Math.max(4, top) + 'px';
      tip.style.setProperty('--tip-arrow-x', Math.max(14, Math.min(w - 14, center - left)) + 'px');
      tip.classList.toggle('above', top >= 4);
      return;
    }
    if (anchor) {
      // pin beside the slot with the pointer arrow, preferring the left (like a backpack tooltip)
      const r = anchor.getBoundingClientRect(), gap = 14;
      const left = r.left - w - gap >= 4;
      const right = r.right + w + gap <= innerWidth - 4;
      if (left || right) {
        const lx = left ? r.left - w - gap : r.right + gap;
        const ty = Math.max(4, Math.min(innerHeight - h - 4, r.top + r.height / 2 - 40));
        tip.classList.add(left ? 'side-l' : 'side-r');
        tip.style.left = lx + 'px';
        tip.style.top = ty + 'px';
        tip.style.setProperty('--ay', Math.max(10, Math.min(h - 28, r.top + r.height / 2 - ty - 9)) + 'px');
        return;
      }
    }
    tip.style.left = Math.max(4, Math.min(innerWidth - w - 8, x + 16)) + 'px';
    tip.style.top = Math.max(4, Math.min(innerHeight - h - 8, y + 16)) + 'px';
  }

  // ================================================================ context menu
  showCtx(x, y, title, opts, info) {
    const c = $('#ctx');
    c.innerHTML = (title ? `<div class="h">${esc(title)}</div>` : '') + (info ? `<div class="info">${info}</div>` : '') + opts.map((o, i) => `<div class="o ${o.dis ? 'dis' : ''}" data-i="${i}"${o.dis ? ` aria-disabled="true" title="${esc(o.reason || 'Out of reach')}"` : ''}><span class="ic" style="color:${o.color || '#eadfcb'}">${o.ic || '•'}</span> ${o.label}</div>`).join('');
    c.classList.remove('hidden');
    const rect = this.canvas.getBoundingClientRect();
    c.style.left = Math.max(0, Math.min(rect.width - c.offsetWidth - 6, x - rect.left)) + 'px';
    c.style.top = Math.max(0, Math.min(rect.height - c.offsetHeight - 6, y - rect.top)) + 'px';
    $$('.o', c).forEach((el) => (el.onclick = (ev) => { const o = opts[+el.dataset.i]; if (o.dis) return; this.hideCtx(); o.fn(ev); }));
  }
  ctxOpen() { return !$('#ctx').classList.contains('hidden'); }
  hideCtx() { $('#ctx').classList.add('hidden'); }
}
