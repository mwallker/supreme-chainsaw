// The names that the adapter of the platform takes. A member is called like its value, in upper case. This file imports nothing.

/** What there is to build an interface of. What each of them is on the screen is up to the adapter, see view.js. */
export const ELEMENT = Object.freeze({
  BOX: 'box', SECTION: 'section', HEADER: 'header', FOOTER: 'footer', DIALOG: 'dialog',
  TITLE: 'title', SUBTITLE: 'subtitle', HEADING: 'heading', PARAGRAPH: 'paragraph', TEXT: 'text', NOTE: 'note', STRONG: 'strong', QUOTE: 'quote', KEY: 'key', MARK: 'mark',
  BUTTON: 'button', LABEL: 'label', TEXT_FIELD: 'text-field', SEARCH_FIELD: 'search-field', CHECKBOX: 'checkbox', NUMBER_FIELD: 'number-field', FILE_FIELD: 'file-field', TEXT_AREA: 'text-area', DETAILS: 'details', SUMMARY: 'summary', FIGURE: 'figure', CAPTION: 'caption', PRE: 'pre', RANGE: 'range', SELECT: 'select', OUTPUT: 'output',
  IMAGE: 'image', PICTURE: 'picture', CANVAS: 'canvas', CARD: 'card', MINOR_HEADING: 'minor-heading', BREAK: 'break', RULE: 'rule', LIST: 'list', ITEM: 'item', STRIKE: 'strike', EMPHASIS: 'emphasis', LINK: 'link',
});
/** What a view tells of. */
export const EVENT = Object.freeze({ PRESS: 'press', POINT: 'point', FOCUS: 'focus', FOCUS_LEAVE: 'focus-leave', KEY: 'key', INPUT: 'input', CHANGE: 'change', MENU: 'menu', SCROLL: 'scroll', FOCUS_IN: 'focus-in', FOCUS_OUT: 'focus-out' });
