// The adapter between the interface and what shows it: here the DOM of the browser. A component builds and changes views and never touches an
// element or an event of the browser, so another technology takes only another js/platform/.
import { ELEMENT, EVENT } from './enums.js';
import { keyOf } from './keys.js';

const TAGS = {
  [ELEMENT.BOX]: 'div', [ELEMENT.SECTION]: 'section', [ELEMENT.HEADER]: 'header', [ELEMENT.FOOTER]: 'footer', [ELEMENT.DIALOG]: 'dialog',
  [ELEMENT.TITLE]: 'h1', [ELEMENT.SUBTITLE]: 'h2', [ELEMENT.HEADING]: 'h3', [ELEMENT.PARAGRAPH]: 'p', [ELEMENT.TEXT]: 'span', [ELEMENT.NOTE]: 'small',
  [ELEMENT.STRONG]: 'b', [ELEMENT.QUOTE]: 'q', [ELEMENT.KEY]: 'kbd', [ELEMENT.MARK]: 'i', [ELEMENT.BUTTON]: 'button', [ELEMENT.LABEL]: 'label',
  [ELEMENT.TEXT_FIELD]: 'input', [ELEMENT.SEARCH_FIELD]: 'input', [ELEMENT.CHECKBOX]: 'input', [ELEMENT.NUMBER_FIELD]: 'input', [ELEMENT.FILE_FIELD]: 'input', [ELEMENT.TEXT_AREA]: 'textarea', [ELEMENT.DETAILS]: 'details', [ELEMENT.SUMMARY]: 'summary',
  [ELEMENT.FIGURE]: 'figure', [ELEMENT.CAPTION]: 'figcaption', [ELEMENT.PRE]: 'pre', [ELEMENT.RANGE]: 'input', [ELEMENT.SELECT]: 'select', [ELEMENT.OUTPUT]: 'output',
  [ELEMENT.IMAGE]: 'img', [ELEMENT.CANVAS]: 'canvas',
  [ELEMENT.CARD]: 'article', [ELEMENT.MINOR_HEADING]: 'h4', [ELEMENT.BREAK]: 'br', [ELEMENT.RULE]: 'hr', [ELEMENT.LIST]: 'ol', [ELEMENT.ITEM]: 'li', [ELEMENT.STRIKE]: 's', [ELEMENT.EMPHASIS]: 'em', [ELEMENT.LINK]: 'a',
};
const TYPES = { [ELEMENT.BUTTON]: 'button', [ELEMENT.CHECKBOX]: 'checkbox', [ELEMENT.NUMBER_FIELD]: 'number', [ELEMENT.FILE_FIELD]: 'file', [ELEMENT.RANGE]: 'range', [ELEMENT.SEARCH_FIELD]: 'search' };

/** What finds the elements of a kind: inputs differ by their type only, and a page may write strong text with either tag. */
const selectorOf = (kind) => {
  if (kind === ELEMENT.STRONG) return 'b, strong';
  return TAGS[kind] === 'input' && TYPES[kind] ? `input[type=${TYPES[kind]}]` : TAGS[kind];
};

const styleOf = (node, name, value) => { if (name.startsWith('--')) node.style.setProperty(name, value); else node.style[name] = value; };

/** What set() and createView() take, and what each of them does to an element. */
const aria = (name) => (node, value) => { node[name] = value === null ? null : String(value); };
const property = (name) => (node, value) => { node[name] = value; };
const attribute = (name) => (node, value) => node.setAttribute(name, String(value));
const PROPS = {
  classes: property('className'), text: property('textContent'), title: property('title'), id: property('id'), name: property('name'), role: property('role'),
  hidden: property('hidden'), disabled: property('disabled'), autofocus: property('autofocus'), placeholder: property('placeholder'), maxLength: property('maxLength'),
  min: property('min'), max: property('max'), step: property('step'), value: property('value'), on: property('checked'),
  label: aria('ariaLabel'), blocked: aria('ariaDisabled'), pressed: aria('ariaPressed'), current: aria('ariaCurrent'), expanded: aria('ariaExpanded'),
  marked: aria('ariaChecked'), opens: aria('ariaHasPopup'), valueMin: aria('ariaValueMin'), valueMax: aria('ariaValueMax'), valueNow: aria('ariaValueNow'),
  alt: property('alt'), src: property('src'), href: property('href'), draggable: property('draggable'), orientation: aria('ariaOrientation'), controls: attribute('aria-controls'),
  labelledBy: attribute('aria-labelledby'), silent: attribute('aria-hidden'), tabStop: (node, value) => { node.tabIndex = value ? 0 : -1; },
  open: property('open'), rows: property('rows'), initial: property('defaultValue'), required: property('required'), forId: property('htmlFor'),
  verbatim(node, value) { if (value) { node.autocomplete = 'off'; node.spellcheck = false; } },
  css: (node, value) => { node.style.cssText = value; }, // all of the style at once, for the developer tools, which bring no style sheet
  style(node, styles) { for (const [name, value] of Object.entries(styles)) styleOf(node, name, value); },
  data(node, values) { Object.assign(node.dataset, values); },
  options(node, list) { node.replaceChildren(...list.map(([value, name]) => new Option(name, value))); },
};

/** How each event is heard, and what is told of it. */
const HEARD = {
  [EVENT.PRESS]: ['click', (event, node) => ({ x: event.clientX, y: event.clientY, shiftKey: event.shiftKey, onSelf: event.target === node })],
  [EVENT.FOCUS_IN]: ['focusin', (event) => ({ target: new View(event.target) })],
  [EVENT.FOCUS_OUT]: ['focusout'],
  [EVENT.POINT]: ['pointerenter'],
  [EVENT.FOCUS]: ['focus'],
  [EVENT.FOCUS_LEAVE]: ['focusout', (event, node) => (event.relatedTarget && !node.contains(event.relatedTarget) ? {} : null)],
  [EVENT.KEY]: ['keydown', keyOf],
  [EVENT.INPUT]: ['input', (event) => ({ composing: !!event.isComposing })],
  [EVENT.CHANGE]: ['change'],
  [EVENT.SCROLL]: ['scroll'],
  // the menu of the browser stays away
  [EVENT.MENU]: ['contextmenu', (event) => { event.preventDefault(); return { x: event.clientX, y: event.clientY }; }],
};

class View {
  constructor(node) {
    /** The element itself. Only for the adapter and for code that has not moved to views yet: new code does not read it. */
    this.native = node;
  }
  /** Puts views and texts after what is inside; what is false or empty is left out. */
  add(...items) { this.native.append(...items.filter(Boolean).map(nativeOf)); return this; }
  /** The same before what is inside. */
  prepend(...items) { this.native.prepend(...items.filter(Boolean).map(nativeOf)); return this; }
  /** Puts a view right after this one. */
  after(view) { this.native.after(nativeOf(view)); return this; }
  /** Takes everything out. */
  clear() { this.native.replaceChildren(); return this; }
  /** Takes this view off the screen for good. */
  remove() { this.native.remove(); }
  /** Sets what it says and what state it is in, by the names of PROPS. What is `undefined` stays as it is. `disabled` takes no clicks or focus, `blocked` still does. */
  set(props) {
    for (const name in props) if (props[name] !== undefined) PROPS[name](this.native, props[name]);
    return this;
  }
  setText(text) { const value = String(text); if (this.native.textContent !== value) this.native.textContent = value; return this; }
  /** Gives a class of the style sheet. */
  addClass(name) { this.native.classList.add(name); return this; }
  /** Gives a class if `on`, and takes it if not. */
  setClass(name, on) { this.native.classList.toggle(name, !!on); return this; }
  hasClass(name) { return this.native.classList.contains(name); }
  /** Sets a property of the style, by its name in JavaScript or as `--variable`. An empty value takes it back. */
  setStyle(name, value) {
    styleOf(this.native, name, value);
    return this;
  }
  /** Keeps a value on the view, for the style sheet and for whoever looks it up. `undefined` or `null` takes it away. */
  setData(name, value) {
    if (value === undefined || value === null) delete this.native.dataset[name]; else this.native.dataset[name] = value;
    return this;
  }
  data(name) { return this.native.dataset[name]; }

  get hidden() { return this.native.hidden; }
  /** What stands in a field. */
  get value() { return this.native.value; }
  get number() { return this.native.valueAsNumber; }
  /** Whether a box is ticked. */
  get on() { return this.native.checked; }

  /** Calls `run(told)` on an event of EVENT. `capture` hears it before what is inside does. Returns what takes it back. */
  listen(event, run, { capture = false } = {}) {
    const [type, tell] = HEARD[event], node = this.native;
    const heard = (happened) => { const told = tell ? tell(happened, node) : {}; if (told) run(told); };
    node.addEventListener(type, heard, capture);
    return () => node.removeEventListener(type, heard, capture);
  }
  /**
   * Dragging and dropping. What is dragged carries the text `data`: `started()` and `ended()` tell of it where it starts, `over({ x, y })` and `left()` where it
   * is held, and `dropped(data, { x, y })` where it is let go.
   */
  onDrag({ data, started, ended, over, left, dropped }) {
    const node = this.native, at = (event) => ({ x: event.clientX, y: event.clientY });
    if (data !== undefined) node.addEventListener('dragstart', (event) => { event.dataTransfer.setData('text/plain', data); started?.(); });
    node.addEventListener('dragend', () => ended?.());
    node.addEventListener('dragover', (event) => { event.preventDefault(); over?.(at(event)); });
    node.addEventListener('dragleave', (event) => left?.({ within: node.contains(event.relatedTarget) }));
    node.addEventListener('drop', (event) => { event.preventDefault(); dropped?.(event.dataTransfer.getData('text/plain'), at(event)); });
  }
  /**
   * Follows the pointer from where it is pressed until it is let go. `start({ x, y, on, onButton })` is called for a press, where `on(view)` says whether
   * it was on that view. It returns `move({ x, y })`, which is called for the press and for every move after it, or nothing to leave the press alone.
   */
  onPointerDrag(start) {
    const node = this.native, at = (event) => ({ x: event.clientX, y: event.clientY });
    let move = null;
    node.addEventListener('pointerdown', (event) => {
      move = start({ ...at(event), onButton: !!event.target.closest('button'), on: (view) => event.target === view.native }) || null;
      if (!move) return;
      event.preventDefault();
      node.setPointerCapture(event.pointerId);
      move(at(event));
    });
    node.addEventListener('pointermove', (event) => move?.(at(event)));
    for (const type of ['pointerup', 'pointercancel']) node.addEventListener(type, () => { move = null; });
  }
  /**
   * The mouse and fingers on a view that is worked by both, such as the one that shows the world. `move({ x, y })`, `leave()`, `down({ x, y, primary,
   * secondary })` and `wheel(deltaY)` tell of the mouse; `touchStart`, `touchMove` and `touchEnd` are told the fingers that are down, as a list of
   * `{ x, y }`, and `touchCancel()` that they were taken away. Fingers neither scroll nor zoom the page here, and send no clicks; the wheel does not scroll.
   */
  onPointer({ move, leave, down, wheel, touchStart, touchMove, touchEnd, touchCancel }) {
    const node = this.native, at = (event) => ({ x: event.clientX, y: event.clientY });
    const fingers = (run) => (event) => { event.preventDefault(); run(Array.from(event.touches, at)); };
    const own = { passive: false };
    node.addEventListener('mousemove', (event) => move(at(event)));
    node.addEventListener('mouseleave', () => leave());
    node.addEventListener('mousedown', (event) => down({ ...at(event), primary: event.button === 0, secondary: event.button === 2 }));
    node.addEventListener('wheel', (event) => { event.preventDefault(); wheel(event.deltaY); }, own);
    node.addEventListener('touchstart', fingers(touchStart), own);
    node.addEventListener('touchmove', fingers(touchMove), own);
    node.addEventListener('touchend', fingers(touchEnd), own);
    node.addEventListener('touchcancel', () => touchCancel());
  }
  /** Calls `run(deltaY)`, in pixels of the page, as the wheel of the mouse turns over the view, which then does not scroll. */
  onWheel(run) {
    // some browsers count in lines
    this.native.addEventListener('wheel', (event) => { event.preventDefault(); run(event.deltaY * (event.deltaMode ? 33 : 1)); }, { passive: false });
  }
  /** Puts a value into a field and tells those who listen, as if the player had done it. */
  enter(value) { this.native.value = value; this.native.dispatchEvent(new Event('input')); }
  /** Calls `run(dx, dy)` while the wheel of the mouse is held down, as it is moved from where it went down on the view, also when it has left it. */
  onWheelDrag(run) {
    let from = null;
    this.native.addEventListener('mousedown', (event) => { if (event.button === 1) { event.preventDefault(); from = { x: event.clientX, y: event.clientY }; } });
    globalThis.addEventListener('mousemove', (event) => {
      if (!from) return;
      run(event.clientX - from.x, event.clientY - from.y);
      from = { x: event.clientX, y: event.clientY };
    });
    globalThis.addEventListener('mouseup', (event) => { if (event.button === 1) from = null; });
  }
  /** For a button of a tool: a press of the mouse leaves the keyboard where it is, or the space bar would press the button again. */
  leavesFocus() { this.native.onmousedown = (event) => event.preventDefault(); return this; }
  /** Calls `move({ x, y })`, counted from the corner of the view, as the mouse moves over it, and `leave()` when it goes. */
  onHover(move, leave) {
    this.native.addEventListener('mousemove', (event) => move({ x: event.offsetX, y: event.offsetY }));
    this.native.addEventListener('mouseleave', () => leave());
  }
  /** Whether the pointer is over it, and whether it is inside of anything yet. */
  isPointed() { return this.native.matches(':hover'); }
  hasParent() { return !!this.native.parentNode; }
  /** For a list: puts one more choice into it, and changes what the one at `index` reads or whether it can be taken. */
  addOption(value, name) { this.native.add(new Option(name, value)); return this; }
  setOption(index, { text, disabled, hidden }) {
    const option = this.native.options[index];
    if (!option) return;
    if (text !== undefined) option.text = text;
    if (disabled !== undefined) option.disabled = disabled;
    if (hidden !== undefined) option.hidden = hidden;
  }
  /** The choices of a list as `{ value, hidden }`, which of them is chosen, and more of them under a heading of their own. */
  choices() { return Array.from(this.native.options, ({ value, hidden }) => ({ value, hidden })); }
  get chosenIndex() { return this.native.selectedIndex; }
  set chosenIndex(index) { this.native.selectedIndex = index; }
  addGroup(label, list) {
    const group = Object.assign(document.createElement('optgroup'), { label });
    group.append(...list.map(([value, name]) => new Option(name, value)));
    this.native.append(group);
    return this;
  }
  /** Whether what stands in a field is allowed there. What is wrong with it is shown. */
  accepts() { const ok = this.native.checkValidity(); if (!ok) this.native.reportValidity(); return ok; }
  /** As press(): makes `run` the one thing that is done while a field is typed in or turned, and once what was chosen in it stays. */
  whenInput(run) { this.native.oninput = () => run(); return this; }
  whenChanged(run) { this.native.onchange = () => run(); return this; }
  /** What the field held at first, and what a reset of it brings back. */
  get initialValue() { return this.native.defaultValue; }
  get name() { return this.native.name; }
  get text() { return this.native.textContent; }
  /** Whether what stands in a field is allowed there, without a word about it. */
  get valid() { return this.native.checkValidity(); }
  /** The file that was picked in a file field, if any, and forgetting it. */
  get chosenFile() { return this.native.files[0]; }
  forgetFile() { this.native.value = ''; }
  /** The view inside that has this id, or null. */
  find(id) { const node = this.native.querySelector(`#${id}`); return node && new View(node); }
  /** The first view inside with this role, or null. */
  firstWithRole(role) { const node = this.native.querySelector(`[role=${role}]`); return node && new View(node); }
  /** The fields inside: of these kinds of ELEMENT, or all that are typed in or turned. */
  fields(...kinds) { return Array.from(this.native.querySelectorAll(kinds.length ? kinds.map(selectorOf).join() : 'input'), (node) => new View(node)); }
  /** The nearest view of a kind of ELEMENT that holds this one, or null. */
  around(kind) { const node = this.native.closest(selectorOf(kind)); return node && new View(node); }
  /** Whether it takes room on the screen: neither it nor what holds it is taken away. */
  isShown() { return !!this.native.offsetParent; }
  /** Calls `move({ x, y })`, in pixels of the page, while a pointer of any kind is over the view, and `leave()` when it goes. */
  onPointerOver(move, leave) {
    this.native.addEventListener('pointermove', (event) => move({ x: event.clientX, y: event.clientY }));
    this.native.addEventListener('pointerleave', () => leave());
  }
  /** Does what a press of it would do. */
  activate() { this.native.click(); }
  /** Where on the screen it is: `{ left, top, right, bottom, width, height }`, with the border. */
  bounds() { const { left, top, right, bottom, width, height } = this.native.getBoundingClientRect(); return { left, top, right, bottom, width, height }; }
  /** Makes `run` the one thing that a press does, in place of what was before: for an element of the page, which outlives who drives it. */
  press(run) { this.native.onclick = () => run(); }

  /** The first view inside that is of a kind of ELEMENT, or has a class, or null. */
  firstOfKind(kind) { const node = this.native.querySelector(selectorOf(kind)); return node && new View(node); }
  firstWithClass(name) { const node = this.native.getElementsByClassName(name)[0]; return node ? new View(node) : null; }
  hasAnyClass(names) { return names.some((name) => this.hasClass(name)); }
  /** Whether both are the same on the screen. */
  is(other) { return !!other && this.native === other.native; }
  parent() { return new View(this.native.parentElement); }
  isInPage() { return this.native.isConnected; }
  /** Whether it has the focus and shows it, as one does who moves by keys. */
  showsFocus() { return this.native.matches(':focus-visible'); }
  count() { return this.native.children.length; }
  children() { return Array.from(this.native.children, (node) => new View(node)); }
  removeFirst() { this.native.firstElementChild?.remove(); }
  /** Puts a view inside at a place, counted from 0. One that is there already is left alone. */
  insertAt(view, index) { if (this.native.children[index] !== view.native) this.native.insertBefore(view.native, this.native.children[index] ?? null); }
  /** Calls `run({ x, y })` for a click, a tap or the keys that press. */
  onPress(run) { return this.listen(EVENT.PRESS, run); }

  focus(quietly = false) { this.native.focus({ preventScroll: quietly }); }
  hasFocus() { return document.activeElement === this.native; }
  /** Whether the focus is on it or inside of it. */
  holdsFocus() { return this.native.contains(document.activeElement); }
  /** Takes the focus away from whatever of it has it. */
  dropFocus() { if (this.holdsFocus()) document.activeElement.blur(); }

  /** The size of what is inside, without the border, in pixels of the page. */
  get width() { return this.native.clientWidth; }
  get height() { return this.native.clientHeight; }
  /** The size with the border. */
  outerSize() { return { width: this.native.offsetWidth, height: this.native.offsetHeight }; }
  /** How far below the upper edge of what holds it. */
  get top() { return this.native.offsetTop; }
  get scroll() { return this.native.scrollTop; }
  set scroll(to) { this.native.scrollTop = to; }
  get scrollHeight() { return this.native.scrollHeight; }
  /** Calls `run` whenever its size changes, and once at the start. Returns what stops that. */
  onResize(run) {
    const watch = new ResizeObserver(() => run());
    watch.observe(this.native, { box: 'border-box' });
    return () => watch.disconnect();
  }
  /** Whether the style sheet gives it no place of its own, so that what is laid over it would leave it. */
  isUnplaced() { return getComputedStyle(this.native).position === 'static'; }

  /** For a dialog: shows it above everything, and takes it away. */
  open() { if (!this.native.open) this.native.showModal(); }
  close() { this.native.close(); }
}

/** A view of an element that something else made, such as a page; a view is handed back as it is. */
export const wrap = (target) => (target instanceof View ? target : new View(target));
/** The element of a view, and an element or a text as it is: for the code that still needs one. */
export const nativeOf = (target) => (target instanceof View ? target.native : target);

/** A new view of a kind of ELEMENT with these PROPS. `children` are views and texts. */
export function createView(kind, props = {}, ...children) {
  if (kind === ELEMENT.PICTURE) return createPicture(props);
  const view = new View(document.createElement(TAGS[kind]));
  if (TYPES[kind]) view.native.type = TYPES[kind];
  const { classes, ...rest } = props;
  view.set({ classes: classes || undefined, ...rest });
  return children.length ? view.add(...children) : view;
}

/** A view of a drawing that is written as SVG, such as icon() gives. */
export function createDrawing(svg) {
  const box = document.createElement('template');
  box.innerHTML = svg;
  return new View(box.content.firstElementChild);
}

/**
 * A view of a picture from its data: `src` is where it is, `classes` those of the style sheet, and `painted` draws it behind the view, for a picture
 * that fills what it is given. `glyph`, a sign with the classes `glyphClasses`, stands in for a picture that there is none of or that does not load.
 */
export function createPicture({ src = '', classes = '', painted = false, glyph = '', glyphClasses = classes }) {
  const sign = () => createView(ELEMENT.TEXT, { classes: glyphClasses, text: glyph });
  if (!src) return sign();
  if (painted) return createView(ELEMENT.TEXT, { classes, silent: true }).setStyle('background', `url(${src}) center / contain no-repeat`);
  const image = createView(ELEMENT.IMAGE, { classes });
  image.set({ alt: '' });
  if (glyph) image.native.onerror = () => image.native.replaceWith(sign().native);
  image.native.src = src;
  return image;
}
