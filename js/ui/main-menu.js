// The main menu in stained glass: a panel with the name of the game and its options, of which the one pointed at has a frame. It knows nothing
// of campaigns: whoever makes it says what the options are and what they do. Styles are in css/glass-menu.css.
import { MENU_OPTION, MENU_PANEL } from '../data/glass.js';
import { dressInGlass } from './glass/glass.js';
import { dressPlate } from './glass-plate.js';
import { registerComponent } from './registry.js';
import { COMPONENT } from './enums.js';
import { createView } from '../platform/view.js';
import { ELEMENT, EVENT } from '../platform/enums.js';

export const optionButton = (title, props = {}) => createView(ELEMENT.BUTTON, { classes: 'glass-option', ...props }, createView(ELEMENT.TEXT, { text: title }));

/**
 * `options` are { id, title, note, hidden, chosen() }; the button of one has the id `btn-<id>`. `join` is { label, placeholder, button, submit(code) } and adds a field
 * for a code under the options. `panel` and `option` replace options of the glass. Returns { view, buttons, option(id, changes), code(value), update(), dispose() }.
 */
export function createMainMenu({ title = 'Emberwake', options, join, panel = MENU_PANEL, option = MENU_OPTION }) {
  const byId = new Map(options.map((one) => [one.id, { ...one }]));
  const notes = options.map(() => createView(ELEMENT.NOTE));
  const buttons = options.map(({ id, title }, i) => optionButton(title, { id: `btn-${id}` }).add(notes[i]));
  let current = null;
  const select = (button) => { current = button; for (const b of buttons) b.set({ current: b === button }); };
  const show = () => buttons.forEach((button, i) => {
    const { note = '', hidden = false } = byId.get(options[i].id);
    button.set({ hidden });
    notes[i].setText(note);
  });
  buttons.forEach((button, i) => {
    button.listen(EVENT.POINT, () => select(button));
    button.listen(EVENT.FOCUS, () => select(button));
    button.onPress(() => { select(button); byId.get(options[i].id).chosen?.(); });
  });
  const list = createView(ELEMENT.BOX, { classes: 'options' }, ...buttons);
  const view = createView(ELEMENT.BOX, { classes: 'glass-menu' }, createView(ELEMENT.TITLE, { text: title }), list);
  let input = null, plates = [];
  if (join) {
    input = createView(ELEMENT.TEXT_FIELD, { id: 'join-code', placeholder: join.placeholder, maxLength: 8, verbatim: true, label: join.label });
    const field = createView(ELEMENT.BOX, { classes: 'glass-field' }, input), go = createView(ELEMENT.BUTTON, { id: 'btn-join', text: join.button });
    const submit = () => { const code = input.value.trim().toUpperCase(); if (code) join.submit?.(code); else input.focus(); };
    go.onPress(submit);
    input.listen(EVENT.KEY, (key) => { if (key.key === 'Enter') submit(); });
    view.add(createView(ELEMENT.SUBTITLE, { text: join.label }), createView(ELEMENT.BOX, { classes: 'join' }, field, go));
    plates = [dressPlate(field, { dark: false }), dressPlate(go, { dark: false })];
  }
  list.listen(EVENT.KEY, (key) => {
    const way = { ArrowDown: 1, ArrowUp: -1 }[key.key], seen = buttons.filter((b) => !b.hidden);
    if (way) { key.consume(); seen[(seen.indexOf(current) + way + seen.length) % seen.length].focus(); }
  });
  show();
  select(buttons.find((b) => !b.hidden));
  const frames = [dressInGlass(view, panel), ...buttons.map((button) => dressInGlass(button, option))];
  return {
    view,
    buttons,
    /** Changes the title, note, visibility or action of one option. */
    option(id, changes) { Object.assign(byId.get(id), changes); show(); },
    code(value) { input.set({ value }); },
    /** Other glass for the panel and for the options. */
    update(panelGlass, optionGlass) { frames.forEach((frame, i) => frame.update(i ? optionGlass : panelGlass)); },
    dispose() { for (const one of [...frames, ...plates]) one.dispose(); view.remove(); },
  };
}

registerComponent(COMPONENT.MAIN_MENU, createMainMenu);
