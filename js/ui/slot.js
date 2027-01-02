// A square of glass with a picture in it, for an item or a skill. It knows nothing of the game: whoever asks for one says what color the glass has and what stands on it.
// Styles are in css/slot.css, and the glass comes from glass/tile.js.
import { BRONZE_GLASS, EMPTY, EMPTY_DARK, EMPTY_ITEM, ITEM_SLOT, SKILL_SLOT } from '../data/glass.js';
import { dressInGlass } from './glass/glass.js';
import { registerComponent } from './registry.js';
import { COMPONENT } from './enums.js';
import { createPicture, createView } from '../platform/view.js';
import { ELEMENT } from '../platform/enums.js';

export const SLOT = Object.freeze({ ITEM: 'item', SKILL: 'skill' });

/**
 * `picture` is what createPicture() of the platform takes, such as itemArt() or skillArt() give, and without one the slot is empty. `tint` is the color of the glass, `#rrggbb`, and `dark` takes smoked glass in pewter
 * instead of the pale kind; for items that is lighter, warm and edged in bronze. `count`, `key`, `cost` (gems on the lower edge) and `wait` (turns until it can be used) are left out where they say nothing. `missing` is how many gems of the cost one
 * does not have, `star` puts a star in the corner, `coat` is the color of what an item is coated with, which shines up from the lower edge, `off` that it cannot be used now, and `selected` that it is chosen. `glass` replaces options of the glass, see planTile(), and `pressed()` is called for a click.
 */
export function createSlot({ kind = SLOT.ITEM, pressed, ...first }) {
  const content = createView(ELEMENT.TEXT, { classes: 'content' }), view = createView(ELEMENT.BUTTON, { classes: `glass-slot ${kind}` }, content);
  const mark = (classes, text) => createView(ELEMENT.TEXT, { classes, text: text && String(text) });
  let now = {}, frame = null, blocked = false;
  const api = {
    view,
    update(changes = {}) {
      now = { ...now, ...changes };
      const empty = !now.picture, { picture = '', title = '', tint, dark = false, count = 1, key = '', cost = 0, missing = 0, wait = 0, star = false, coat = '', off = false, selected = false, glass = {} } = empty ? { dark: now.dark, glass: now.glass } : now;
      blocked = off || wait > 0 || missing > 0;
      view.setClass('dark', dark).setClass('empty', empty).set({
        disabled: empty,
        blocked, // it still takes the focus, so that one can read why
        pressed: selected,
        label: empty ? 'Empty slot' : [title, count > 1 && `${count} of them`, cost && `${cost} AP`, wait && `ready in ${wait}`, missing && `${missing} AP missing`].filter(Boolean).join(', '),
      });
      content.clear();
      if (coat) content.add(mark('coat').setStyle('--coat', coat));
      if (picture) content.add(createPicture(picture));
      if (star) content.add(mark('star'));
      if (count > 1) content.add(mark('count', count));
      if (wait) content.add(mark('wait', wait));
      if (key) content.add(mark('key', key));
      if (cost) content.add(createView(ELEMENT.TEXT, { classes: 'cost' }, ...Array.from({ length: cost }, (_, i) => createView(ELEMENT.MARK, { classes: i < cost - missing ? '' : 'out' }))));
      const item = kind === SLOT.ITEM, options = { tone: 0, relief: 1, lift: undefined, vivid: undefined, colors: undefined, ...(item ? ITEM_SLOT : SKILL_SLOT), ...(item && dark && BRONZE_GLASS), dark, tint, lit: selected, ...glass, ...(empty && (!item ? EMPTY : dark ? EMPTY_DARK : EMPTY_ITEM)) };
      if (frame) frame.update(options); else frame = dressInGlass(view, options);
      return api;
    },
    dispose() { frame?.dispose(); view.remove(); },
  };
  view.onPress(() => { if (!blocked) pressed?.(); });
  return api.update(first);
}

registerComponent(COMPONENT.SLOT, createSlot);
