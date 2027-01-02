// The bar of the attack and the skills, on the slots of slot.js. It shows what it is told and knows nothing of turns: whoever makes it says
// what stands in it. Styles are in css/skill-bar.css.
import { createSlot, SLOT } from './slot.js';
import { registerComponent } from './registry.js';
import { COMPONENT } from './enums.js';
import { createView, wrap } from '../platform/view.js';
import { ELEMENT } from '../platform/enums.js';

/**
 * `element`, an element or a view, takes the slots, or a new view does. `dark` takes dark glass, and `size` is how many places there are at least.
 * `show(actions)` takes { picture, title, tint, cost, key, type, wait, missing, off, selected, tip, pressed() }. `pressed` is called for a slot that
 * looks unusable too, so that whoever owns it can say why. `glass(options, size)` is another look of the slots, and their width in pixels.
 */
export function createSkillBar({ element, dark = true, size = 0 } = {}) {
  const view = element ? wrap(element) : createView(ELEMENT.BOX);
  view.setClass('skill-bar');
  const slots = [];
  let list = [], glass = {}, wide = 0;
  const add = () => {
    const slot = createSlot({ kind: SLOT.SKILL, dark });
    const at = slots.length;
    slot.view.onPress(() => list[at]?.pressed?.());
    slots.push(slot);
    view.add(slot.view);
    return slot;
  };
  const draw = () => {
    const length = Math.max(size, list.length);
    while (slots.length > length) slots.pop().dispose();
    while (slots.length < length) add();
    slots.forEach((slot, i) => {
      const { picture = '', title = '', tint, cost = 0, key = '', type, wait = 0, missing = 0, off = false, selected = false, tip } = list[i] ?? {};
      const side = wide ? `${wide}px` : '';
      slot.view.setStyle('width', side).setStyle('height', side)
        .setClass('skill-slot', !!picture) // the tooltips find a skill by this
        .setData('actionType', type).setData('tip', tip);
      slot.update({ picture, title, tint, cost, key, wait, missing, off, selected, glass });
    });
  };
  return {
    view,
    /** The element, for those who have not moved to views yet. */
    element: view.native,
    show(actions) { list = actions; draw(); },
    glass(options, width = 0) { glass = options; wide = width; draw(); },
    dispose() { for (const slot of slots.splice(0)) slot.dispose(); view.clear(); },
  };
}

registerComponent(COMPONENT.SKILL_BAR, createSkillBar);
