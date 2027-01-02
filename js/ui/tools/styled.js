// For the developer tools, which bring no style sheet: views styled where they are made.
import { createView } from '../../platform/view.js';

/** A view of a kind of ELEMENT with this style, written as CSS. It goes into `parent`, if there is one. */
export const styled = (kind, css, parent, text) => {
  const view = createView(kind, { css, text });
  parent?.add(view);
  return view;
};
