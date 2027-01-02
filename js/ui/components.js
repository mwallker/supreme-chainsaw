// Every component of the HUD and the menus. A page imports createComponent() from here, so that all of them are registered.
import './backpack.js';
import './close-button.js';
import './dawn-screen.js';
import './main-menu.js';
import './minimap.js';
import './settings-menu.js';
import './skill-bar.js';
import './slot.js';

export { createComponent, HUD_DARK } from './registry.js';
