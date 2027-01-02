// For the developer tools, which bring no style sheet: elements styled where they are made.

/** An element with this style. It goes into `parent`, if there is one. */
export const styled = (tag, style, parent, text) => {
  const el = document.createElement(tag);
  el.style.cssText = style;
  if (text !== undefined) el.textContent = text;
  parent?.appendChild(el);
  return el;
};
