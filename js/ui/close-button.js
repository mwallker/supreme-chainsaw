// The round button that closes a window in light glass. It is a piece of the frame: rim, ring and cross are lead over the same opal glass, planned by planClose() in glass/window.js.
// In a `.glass-window` it stands on the upper right corner. Styles are in css/glass-window.css.
import { DARK_WINDOW, LIGHT_WINDOW } from '../data/glass.js';
import { dressInGlass } from './glass/glass.js';
import { registerComponent } from './registry.js';
import { COMPONENT } from './enums.js';
import { createView } from '../platform/view.js';
import { ELEMENT } from '../platform/enums.js';

/** `frame` replaces options of the glass, as for the window itself. */
export function createCloseButton({ dark = true, closed, frame = {} } = {}) {
  const view = createView(ELEMENT.BUTTON, { classes: 'glass-close', label: 'Close', title: 'Close' });
  view.onPress(() => closed?.());
  const glass = dressInGlass(view, { ...(dark ? DARK_WINDOW : LIGHT_WINDOW), close: true, ...frame });
  return { view, update: glass.update, dispose() { glass.dispose(); view.remove(); } };
}

registerComponent(COMPONENT.CLOSE_BUTTON, createCloseButton);
