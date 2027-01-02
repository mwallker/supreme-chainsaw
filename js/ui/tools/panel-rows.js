// For the panels of the playground: their rows and headings.
import { ELEMENT } from '../../platform/enums.js';
import { createView, wrap } from '../../platform/view.js';

/** `row()` puts a control under its title, with what says its value, and hands the control back; `heading()` names what follows. */
export const panelRows = (panel) => {
  const into = wrap(panel);
  return {
    row(title, control, output) {
      into.add(createView(ELEMENT.LABEL, {}, title, output, control));
      return control;
    },
    heading(text) { into.add(createView(ELEMENT.HEADING, { text })); },
  };
};
