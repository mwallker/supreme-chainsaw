// What the interface, the pages and the developer tools build and find elements with. It imports nothing and touches no page by itself.

/** An element with these properties and children. @param {string} tag @param {Record<string, any>} [props] @param {...(Node | string)} children */
export const make = (tag, props = {}, ...children) => {
  const el = Object.assign(document.createElement(tag), props);
  if (children.length) el.append(...children);
  return el;
};
/** An element styled where it is made, for the tools that bring no style sheet. It goes into `parent`, if there is one. */
export const styled = (tag, style, parent, text) => {
  const el = document.createElement(tag);
  el.style.cssText = style;
  if (text !== undefined) el.textContent = text;
  parent?.appendChild(el);
  return el;
};
/** Writes a text only if it is another, so that nothing is laid out again for nothing. */
export const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };

// Short names for finding elements of the page.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
