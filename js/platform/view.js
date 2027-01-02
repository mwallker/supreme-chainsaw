// The adapter between the interface and what shows it: here the DOM of the browser. A component builds and changes views and never touches an
// element, so another technology takes only another file like this one. Nothing else in js/platform/ or above may be asked for an element.
import { ELEMENT } from './enums.js';

const TAGS = { [ELEMENT.BOX]: 'div', [ELEMENT.TEXT]: 'span', [ELEMENT.BUTTON]: 'button', [ELEMENT.MARK]: 'i' };

class View {
  constructor(node) {
    /** The element itself. Only for the adapter and for code that has not moved to views yet: new code does not read it. */
    this.native = node;
  }
  /** Puts views after what is inside. */
  add(...views) { this.native.append(...views.map(nativeOf)); return this; }
  /** Puts views before what is inside. */
  prepend(...views) { this.native.prepend(...views.map(nativeOf)); return this; }
  /** Takes everything out. */
  clear() { this.native.replaceChildren(); return this; }
  /** Takes this view off the screen for good. */
  remove() { this.native.remove(); }
  setText(text) { const value = String(text); if (this.native.textContent !== value) this.native.textContent = value; return this; }
  /** Replaces what is inside with rich text that is already written as markup, such as a picture of skillIcon(). The caller escapes it. */
  setMarkup(markup) { this.native.innerHTML = markup; return this; }
  /** Gives or takes a class of the style sheet. */
  setClass(name, on = true) { this.native.classList.toggle(name, !!on); return this; }
  /** Sets a property of the style, by its name in JavaScript or as `--variable`. An empty value takes it back. */
  setStyle(name, value) {
    if (name.startsWith('--')) this.native.style.setProperty(name, value); else this.native.style[name] = value;
    return this;
  }
  /** Keeps a value on the view, for the style sheet and for whoever looks it up. An empty one takes it away. */
  setData(name, value) {
    if (value) this.native.dataset[name] = value; else delete this.native.dataset[name];
    return this;
  }
  /** Says what state it is in. Only what is named changes. `disabled` takes no clicks or focus, `blocked` still does, so that one can read why. */
  setState({ disabled, blocked, pressed, label }) {
    const node = this.native;
    if (disabled !== undefined) node.disabled = disabled;
    if (blocked !== undefined) node.ariaDisabled = String(blocked);
    if (pressed !== undefined) node.ariaPressed = String(pressed);
    if (label !== undefined) node.ariaLabel = label;
    return this;
  }
  /** Calls `run` for a click, a tap or the keys that press. Returns what takes it back. */
  onPress(run) {
    this.native.addEventListener('click', run);
    return () => this.native.removeEventListener('click', run);
  }
}

/** A view of an element that something else made, such as a page; a view is handed back as it is. */
export const wrap = (target) => (target instanceof View ? target : new View(target));
/** The element of a view, and an element as it is: for the code that still needs one. */
export const nativeOf = (target) => (target instanceof View ? target.native : target);

/** A new view of a kind of ELEMENT. `classes` are those of the style sheet, and `children` are views. */
export function createView(kind, { classes = '', text } = {}, ...children) {
  const node = document.createElement(TAGS[kind]);
  if (kind === ELEMENT.BUTTON) node.type = 'button';
  if (classes) node.className = classes;
  if (text !== undefined) node.textContent = text;
  const view = new View(node);
  return children.length ? view.add(...children) : view;
}
