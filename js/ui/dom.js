// What the interface, the pages and the developer tools build and find elements with. It imports nothing and touches no page by itself.
// What the campaign has no use for is not here but in tools/.

/** An element with these properties and children. @param {string} tag @param {Record<string, any>} [props] @param {...(Node | string)} children */
export const make = (tag, props = {}, ...children) => {
  const el = Object.assign(document.createElement(tag), props);
  if (children.length) el.append(...children);
  return el;
};
/** Writes a text only if it is another, so that nothing is laid out again for nothing. */
export const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };

/** A drawing of lines of 24 × 24 as HTML. `shapes` is what is inside of the SVG. */
export const icon = (shapes) => `<svg viewBox="0 0 24 24" aria-hidden="true">${shapes}</svg>`;
export const SEARCH_ICON = icon('<circle cx="10" cy="10" r="5.5"/><path d="m14 14 5 5"/>');

/** Runs `run` some time after it was last asked for: `in(ms)` asks, anew each time, and `cancel()` takes it back. */
export function delayed(run) {
  let timer = 0;
  const cancel = () => clearTimeout(timer);
  return { cancel, in(ms) { cancel(); timer = setTimeout(run, ms); } };
}
// Short names for finding elements of the page.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
