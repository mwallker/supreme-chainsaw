// The bar of the attack and the skills, on the slots of slot.js. It shows what it is told and knows nothing of turns: whoever makes it says
// what stands in it. Styles are in css/skill-bar.css.
import { createSlot, SLOT } from './slot.js';
import { registerComponent } from './registry.js';
import { COMPONENT } from './enums.js';
import { make } from './dom.js';

/**
 * `element` takes the slots, or a new one does. `dark` takes dark glass, and `size` is how many places there are at least.
 * `show(actions)` takes { picture, title, tint, cost, key, type, wait, missing, off, selected, tip, pressed() }. `pressed` is called for a slot that
 * looks unusable too, so that whoever owns it can say why. `glass(options, size)` is another look of the slots, and their width in pixels.
 */
export function createSkillBar({ element = make('div'), dark = true, size = 0 } = {}) {
  element.classList.add('skill-bar');
  const slots = [];
  let list = [], glass = {}, wide = 0;
  const add = () => {
    const slot = createSlot({ kind: SLOT.SKILL, dark });
    const at = slots.length;
    slot.element.addEventListener('click', () => list[at]?.pressed?.());
    slots.push(slot);
    element.append(slot.element);
    return slot;
  };
  const draw = () => {
    const length = Math.max(size, list.length);
    while (slots.length > length) slots.pop().dispose();
    while (slots.length < length) add();
    slots.forEach((slot, i) => {
      const { picture = '', title = '', tint, cost = 0, key = '', type, wait = 0, missing = 0, off = false, selected = false, tip } = list[i] ?? {};
      const el = slot.element, filled = !!picture;
      el.style.width = el.style.height = wide ? `${wide}px` : '';
      el.classList.toggle('skill-slot', filled); // the tooltips find a skill by this
      if (type) el.dataset.actionType = type; else delete el.dataset.actionType;
      if (tip) el.dataset.tip = tip; else delete el.dataset.tip;
      slot.update({ picture, title, tint, cost, key, wait, missing, off, selected, glass });
    });
  };
  return {
    element,
    show(actions) { list = actions; draw(); },
    glass(options, width = 0) { glass = options; wide = width; draw(); },
    dispose() { for (const slot of slots.splice(0)) slot.dispose(); element.replaceChildren(); },
  };
}

registerComponent(COMPONENT.SKILL_BAR, createSkillBar);
