// A square of glass with a picture in it, for an item or a skill. It knows nothing of the game: whoever asks for one says what color the glass has and what stands on it.
// Styles are in css/slot.css, and the glass comes from glass/tile.js.
import { BRONZE_GLASS, dressInGlass, ITEM_SLOT, SKILL_SLOT } from './glass/glass.js';
import { registerComponent } from './registry.js';
import { COMPONENT } from './enums.js';
import { make } from './dom.js';

export const SLOT = Object.freeze({ ITEM: 'item', SKILL: 'skill' });
/** What an empty slot asks of the glass: quiet panes that are all alike. */
const EMPTY = Object.freeze({ tint: '#c9ccd8', tone: -.12, relief: .3 });

/** The same for items in light glass: warm, like the glass of common items. */
const EMPTY_ITEM = Object.freeze({ ...EMPTY, tint: '#d6c9b4' });

/** The same in dark glass: a shade lighter than the field around it. */
const EMPTY_DARK = Object.freeze({ ...EMPTY, tint: '#d8cdbd', lift: .1, vivid: .7, facets: .7, grain: .7 });

/**
 * `picture` is HTML from itemIcon() or skillIcon(), and without one the slot is empty. `tint` is the color of the glass, `#rrggbb`, and `dark` takes smoked glass in pewter
 * instead of the pale kind; for items that is lighter, warm and edged in bronze. `count`, `key`, `cost` (gems on the lower edge) and `wait` (turns until it can be used) are left out where they say nothing. `missing` is how many gems of the cost one
 * does not have, `star` puts a star in the corner, `coat` is the color of what an item is coated with, which shines up from the lower edge, `off` that it cannot be used now, and `selected` that it is chosen. `glass` replaces options of the glass, see planTile(), and `pressed()` is called for a click.
 */
export function createSlot({ kind = SLOT.ITEM, pressed, ...first }) {
  const element = make('button', { className: `glass-slot ${kind}` }), content = make('span', { className: 'content' });
  element.type = 'button';
  element.append(content);
  let now = {}, frame = null;
  const api = {
    element,
    update(changes = {}) {
      now = { ...now, ...changes };
      const empty = !now.picture, { picture = '', title = '', tint, dark = false, count = 1, key = '', cost = 0, missing = 0, wait = 0, star = false, coat = '', off = false, selected = false, glass = {} } = empty ? { dark: now.dark, glass: now.glass } : now, blocked = off || wait > 0 || missing > 0;
      element.classList.toggle('dark', dark);
      element.classList.toggle('empty', empty);
      element.disabled = empty;
      element.ariaDisabled = String(blocked); // it still takes the focus, so that one can read why
      element.ariaPressed = String(selected);
      element.ariaLabel = empty ? 'Empty slot' : [title, count > 1 && `${count} of them`, cost && `${cost} AP`, wait && `ready in ${wait}`, missing && `${missing} AP missing`].filter(Boolean).join(', ');
      content.innerHTML = picture;
      if (coat) { const shine = make('span', { className: 'coat' }); shine.style.setProperty('--coat', coat); content.prepend(shine); }
      if (star) content.append(make('span', { className: 'star' }));
      if (count > 1) content.append(make('span', { className: 'count', textContent: count }));
      if (wait) content.append(make('span', { className: 'wait', textContent: wait }));
      if (key) content.append(make('span', { className: 'key', textContent: key }));
      if (cost) { const gems = make('span', { className: 'cost' }); for (let i = 0; i < cost; i++) gems.append(make('i', { className: i < cost - missing ? '' : 'out' })); content.append(gems); }
      const item = kind === SLOT.ITEM, options = { tone: 0, relief: 1, lift: undefined, vivid: undefined, colors: undefined, ...(item ? ITEM_SLOT : SKILL_SLOT), ...(item && dark && BRONZE_GLASS), dark, tint, lit: selected, ...glass, ...(empty && (!item ? EMPTY : dark ? EMPTY_DARK : EMPTY_ITEM)) };
      if (frame) frame.update(options); else frame = dressInGlass(element, options);
      return api;
    },
    dispose() { frame?.dispose(); element.remove(); },
  };
  element.onclick = () => { if (element.ariaDisabled !== 'true') pressed?.(); };
  return api.update(first);
}

registerComponent(COMPONENT.SLOT, createSlot);
