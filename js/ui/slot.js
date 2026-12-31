// A square of glass with a picture in it, for an item or a skill. It knows nothing of the game: whoever asks for one says what color the glass has and what stands on it.
// Styles are in css/slot.css, and the glass comes from glass/tile.js.
import { BRONZE_GLASS, dressInGlass, ITEM_SLOT, SKILL_SLOT } from './glass/glass.js';

export const SLOT = Object.freeze({ ITEM: 'item', SKILL: 'skill' });
/** What an empty slot asks of the glass: quiet panes that are all alike. */
const EMPTY = Object.freeze({ tint: '#c9ccd8', tone: -.12, relief: .3 });

/** The same in dark glass: a shade lighter than the field around it. */
const EMPTY_DARK = Object.freeze({ ...EMPTY, tint: '#d8cdbd', lift: .1, vivid: .7, facets: .7, grain: .7 });

const make = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });

let frames = 0;
/**
 * What goes round a chosen slot, in hundredths of its side: a band of bright metal that flares out into pointed corners, a cut gem at the left and at the right as on the frame of a menu option, and light that
 * falls into the glass from the edge. Its colors are those of css/slot.css.
 */
function chosenFrame() {
  const id = `chosen${++frames}`;
  /** A line round the square: `tip` is how far its corners reach out, `off` how far its sides are away. */
  const round = (tip, off) => `M${-tip} ${-tip}${[[1, 0, 0, 0], [0, 1, 100, 0], [-1, 0, 100, 100], [0, -1, 0, 100]].map(([x, y, ox, oy]) => { // along each side, with its left hand outwards
    const at = (along, out) => `${ox + x * along + y * out} ${oy + y * along - x * out}`;
    return `Q${at(1, off + .4)} ${at(18, off)}L${at(82, off)}Q${at(99, off + .4)} ${at(100 + tip, tip)}`;
  }).join('')}Z`;
  const gem = (x) => `<g transform="translate(${x} 50)"><path class="rim" d="M0-15Q1.6-5.4 7.4 0 1.6 5.4 0 15-1.6 5.4-7.4 0-1.6-5.4 0-15Z"/><path fill="url(#${id}g)" d="M0-10.4Q1.2-3.7 4.7 0 1.2 3.7 0 10.4-1.2 3.7-4.7 0-1.2-3.7 0-10.4Z"/><path class="spark" d="M0-5.4.8-.8 3 0 .8.8 0 5.4-.8.8-3 0-.8-.8Z"/></g>`;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'chosen'); svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `<defs><linearGradient id="${id}m" gradientUnits="userSpaceOnUse" x1="0" y1="-8" x2="20" y2="108"><stop class="m1" offset="0"/><stop class="m2" offset=".38"/><stop class="m3" offset=".62"/><stop class="m2" offset="1"/></linearGradient>
    <radialGradient id="${id}g"><stop class="g1" offset="0"/><stop class="g2" offset="1"/></radialGradient><radialGradient id="${id}l" r=".74"><stop class="l1" offset=".56"/><stop class="l2" offset="1"/></radialGradient></defs>
    <rect class="light" x="1" y="1" width="98" height="98" fill="url(#${id}l)"/><path class="band" fill="url(#${id}m)" fill-rule="evenodd" d="${round(9.5, 3.6)}M1.8 1.8H98.2V98.2H1.8Z"/><path class="shine" d="${round(6.6, 1.5)}"/>${gem(-2.4)}${gem(102.4)}`;
  return svg;
}

/**
 * `picture` is HTML from itemIcon() or skillIcon(), and without one the slot is empty. `tint` is the color of the glass, `#rrggbb`, and `dark` takes smoked glass in pewter
 * instead of the pale kind; for items that is lighter, warm and edged in bronze. `count`, `key`, `cost` (gems on the lower edge) and `wait` (turns until it can be used) are left out where they say nothing. `missing` is how many gems of the cost one
 * does not have, `off` that it cannot be used now, and `selected` that it is chosen. `glass` replaces options of the glass, see planTile(), and `pressed()` is called for a click.
 */
export function createSlot({ kind = SLOT.ITEM, pressed, ...first }) {
  const element = make('button', `glass-slot ${kind}`), content = make('span', 'content');
  element.type = 'button';
  element.append(content);
  let now = {}, frame = null, chosen = null;
  const api = {
    element,
    update(changes = {}) {
      now = { ...now, ...changes };
      const empty = !now.picture, { picture = '', title = '', tint, dark = false, count = 1, key = '', cost = 0, missing = 0, wait = 0, off = false, selected = false, glass = {} } = empty ? { dark: now.dark, glass: now.glass } : now, blocked = off || wait > 0 || missing > 0;
      element.classList.toggle('dark', dark);
      element.classList.toggle('empty', empty);
      element.disabled = empty;
      element.ariaDisabled = String(blocked); // it still takes the focus, so that one can read why
      element.ariaPressed = String(selected);
      element.ariaLabel = empty ? 'Empty slot' : [title, count > 1 && `${count} of them`, cost && `${cost} AP`, wait && `ready in ${wait}`, missing && `${missing} AP missing`].filter(Boolean).join(', ');
      if (selected && !chosen) content.before(chosen = chosenFrame()); else if (!selected && chosen) { chosen.remove(); chosen = null; }
      content.innerHTML = picture;
      if (count > 1) content.append(make('span', 'count', count));
      if (wait) content.append(make('span', 'wait', wait));
      if (key) content.append(make('span', 'key', key));
      if (cost) { const gems = make('span', 'cost'); for (let i = 0; i < cost; i++) gems.append(make('i', i < cost - missing ? '' : 'out')); content.append(gems); }
      const item = kind === SLOT.ITEM, options = { tone: 0, relief: 1, lift: undefined, vivid: undefined, colors: undefined, ...(item ? ITEM_SLOT : SKILL_SLOT), ...(item && dark && BRONZE_GLASS), dark, tint, lit: selected, ...glass, ...(empty && (item && dark ? EMPTY_DARK : EMPTY)) };
      if (frame) frame.update(options); else frame = dressInGlass(element, options);
      return api;
    },
    dispose() { frame?.dispose(); element.remove(); },
  };
  element.onclick = () => { if (element.ariaDisabled !== 'true') pressed?.(); };
  return api.update(first);
}
