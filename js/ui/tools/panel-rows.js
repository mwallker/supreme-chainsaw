// For the panels of the playground: their rows and headings.
import { ELEMENT, EVENT } from '../../platform/enums.js';
import { createView, wrap } from '../../platform/view.js';

/** A list of `[value, name]`, which may be filled later. `changed(value)` is told what is chosen. */
export function choiceList(id, values = [], changed) {
  const list = createView(ELEMENT.SELECT, { id, options: values });
  if (changed) list.listen(EVENT.CHANGE, () => changed(list.value));
  return list;
}
export const numberField = (id, max) => createView(ELEMENT.NUMBER_FIELD, { id, min: 0, max, required: true });
export const tickBox = (props = {}) => createView(ELEMENT.CHECKBOX, props);
/** A slider with what says its value: `[input, output, show]`. `show()` writes the value anew, and `changed()` is told when it is let go. */
export function slider(id, min, max, changed, unit = '%') {
  const input = createView(ELEMENT.RANGE, { id, min, max }), output = createView(ELEMENT.OUTPUT, { forId: id });
  const show = () => output.set({ value: input.value + unit });
  input.listen(EVENT.INPUT, show);
  input.listen(EVENT.CHANGE, () => changed());
  return [input, output, show];
}
export function pushButton(text, press) {
  const button = createView(ELEMENT.BUTTON, { text });
  button.onPress(press);
  return button;
}

/** `row()` puts a control under its title, with what says its value, and hands the control back; `heading()` names what follows, and `add()` takes the rest. */
export const panelRows = (panel) => {
  const into = wrap(panel);
  return {
    row(title, control, output) {
      into.add(createView(ELEMENT.LABEL, {}, title, output, control));
      return control;
    },
    heading(text) { into.add(createView(ELEMENT.HEADING, { text })); },
    add(view) { into.add(view); return view; },
  };
};
