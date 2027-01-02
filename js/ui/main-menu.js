// The main menu in stained glass: a panel with the name of the game and its options, of which the one pointed at has a frame. It knows nothing
// of campaigns: whoever makes it says what the options are and what they do. Styles are in css/glass-menu.css.
import { dressInGlass, MENU_OPTION, MENU_PANEL } from './glass/glass.js';
import { dressPlate } from './glass-plate.js';
import { registerComponent } from './registry.js';
import { COMPONENT } from './enums.js';

const make = (tag, props = {}, ...children) => { const el = Object.assign(document.createElement(tag), props); el.append(...children); return el; };

export const optionButton = (title, props = {}) => make('button', { type: 'button', className: 'glass-option', ...props }, make('span', { textContent: title }));

/**
 * `options` are { id, title, note, hidden, chosen() }; the button of one has the id `btn-<id>`. `join` is { label, placeholder, button, submit(code) } and adds a field
 * for a code under the options. `panel` and `option` replace options of the glass. Returns { element, buttons, option(id, changes), code(value), update(), dispose() }.
 */
export function createMainMenu({ title = 'Emberwake', options, join, panel = MENU_PANEL, option = MENU_OPTION }) {
  const byId = new Map(options.map((one) => [one.id, { ...one }]));
  const buttons = options.map(({ id, title }) => {
    const button = optionButton(title, { id: `btn-${id}` });
    button.append(make('small'));
    return button;
  });
  const select = (button) => { for (const b of buttons) b.ariaCurrent = String(b === button); };
  const show = () => buttons.forEach((button, i) => {
    const { note = '', hidden = false } = byId.get(options[i].id);
    button.hidden = hidden;
    button.querySelector('small').textContent = note;
  });
  buttons.forEach((button, i) => {
    button.onpointerenter = button.onfocus = () => select(button);
    button.onclick = () => { select(button); byId.get(options[i].id).chosen?.(); };
  });
  const list = make('div', { className: 'options' }, ...buttons);
  const element = make('div', { className: 'glass-menu' }, make('h1', { textContent: title }), list);
  let input = null, plates = [];
  if (join) {
    input = make('input', { id: 'join-code', placeholder: join.placeholder, maxLength: 8, autocomplete: 'off', spellcheck: false, ariaLabel: join.label });
    const field = make('div', { className: 'glass-field' }, input), go = make('button', { type: 'button', id: 'btn-join', textContent: join.button });
    const submit = () => { const code = input.value.trim().toUpperCase(); if (code) join.submit?.(code); else input.focus(); };
    go.onclick = submit;
    input.onkeydown = (ev) => { if (ev.key === 'Enter') submit(); };
    element.append(make('h2', { textContent: join.label }), make('div', { className: 'join' }, field, go));
    plates = [dressPlate(field, { dark: false }), dressPlate(go, { dark: false })];
  }
  list.onkeydown = (ev) => {
    const way = { ArrowDown: 1, ArrowUp: -1 }[ev.key], seen = buttons.filter((b) => !b.hidden);
    if (way) { ev.preventDefault(); seen[(seen.findIndex((b) => b.ariaCurrent === 'true') + way + seen.length) % seen.length].focus(); }
  };
  show();
  select(buttons.find((b) => !b.hidden));
  const frames = [dressInGlass(element, panel), ...buttons.map((button) => dressInGlass(button, option))];
  return {
    element,
    buttons,
    /** Changes the title, note, visibility or action of one option. */
    option(id, changes) { Object.assign(byId.get(id), changes); show(); },
    code(value) { input.value = value; },
    /** Other glass for the panel and for the options. */
    update(panelGlass, optionGlass) { frames.forEach((frame, i) => frame.update(i ? optionGlass : panelGlass)); },
    dispose() { for (const one of [...frames, ...plates]) one.dispose(); element.remove(); },
  };
}

registerComponent(COMPONENT.MAIN_MENU, createMainMenu);
