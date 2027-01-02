// Rules of style that are written while the page runs, through the adapter.
import { wrap } from './view.js';

/** A new style sheet of the page that begins with `text`. Returns add(rule). */
export function createStyleSheet(text = '') {
  const style = document.createElement('style');
  style.textContent = text;
  wrap(document.head).add(wrap(style));
  return (rule) => style.sheet.insertRule(rule, style.sheet.cssRules.length);
}
/** Whether the style sheet takes this value. */
export const canStyle = (name, value) => CSS.supports(name, value);
