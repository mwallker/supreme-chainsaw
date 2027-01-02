// Rich text as plain data: tips are written with it, kept on a view as a string, and built from views when they are shown. It holds no markup,
// so whatever shows the interface can show it.
import { createView } from '../platform/view.js';

const START = '{"rich":';

/** One element of a kind of ELEMENT with these props. `children` are elements and texts; what is false or empty is left out. */
export const el = (kind, props = {}, ...children) => [kind, props, ...children.flatMap(spread)];
const isElement = (x) => Array.isArray(x) && typeof x[0] === 'string' && !!x[1] && typeof x[1] === 'object' && !Array.isArray(x[1]);
/** A list of children stands for each of them; an element is an array too, and stays whole. */
const spread = (child) => {
  if (isElement(child)) return [child];
  if (Array.isArray(child)) return child.flatMap(spread);
  return child === false || child === 0 || child == null || child === '' ? [] : [child];
};
/** Elements and texts as one string, to keep on a view or to hand over. */
export const pack = (...nodes) => JSON.stringify({ rich: nodes });
/** The views of what pack() made, or null for a text that it did not make. */
export function unpack(text) {
  if (!text.startsWith(START)) return null;
  const build = (node) => (Array.isArray(node) ? createView(node[0], node[1], ...node.slice(2).map(build)) : String(node));
  return JSON.parse(text).rich.map(build);
}
