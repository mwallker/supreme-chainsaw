// The names that the interface passes around. A member is called like its value, in upper case. This file imports nothing.

/** The components of the HUD and the menus, see registry.js. */
export const COMPONENT = Object.freeze({
  BACKPACK: 'backpack', CLOSE_BUTTON: 'close-button', LOADING_SCREEN: 'loading-screen', MAIN_MENU: 'main-menu', SETTINGS: 'settings',
  MINIMAP: 'minimap', SKILL_BAR: 'skill-bar', SLOT: 'slot',
});
/** What a mark on the minimap stands for. */
export const MARK = Object.freeze({
  CHECKPOINT: 'checkpoint', EXIT: 'exit', ENEMY: 'enemy', BOSS: 'boss', PERSON: 'person', CAMP: 'camp', LAIR: 'lair', QUEST: 'quest', PLAYER: 'player', SELF: 'self',
});
/** The options of the title screen. */
export const TITLE_OPTION = Object.freeze({ NEW: 'new', CONTINUE: 'continue', SETTINGS: 'settings' });
/** The look of a skill that deals no damage and has no effect of an element. */
export const SKILL_LOOK = Object.freeze({ UTILITY: 'utility' });
