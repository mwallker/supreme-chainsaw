// For the panels of the playground: their rows and headings.
import { make } from '../dom.js';

/** `row()` puts a control under its title, with what says its value, and hands the control back; `heading()` names what follows. */
export const panelRows = (panel) => ({
  row(title, control, output) {
    panel.append(make('label', {}, title, ...(output ? [output] : []), control));
    return control;
  },
  heading(text) { panel.append(make('h3', { textContent: text })); },
});
