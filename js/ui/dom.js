// Drawings of lines that the interface makes views of with createDrawing(). It imports nothing.

/** A drawing of lines of 24 × 24 as SVG. `shapes` is what is inside of it. */
export const icon = (shapes) => `<svg viewBox="0 0 24 24" aria-hidden="true">${shapes}</svg>`;
export const SEARCH_ICON = icon('<circle cx="10" cy="10" r="5.5"/><path d="m14 14 5 5"/>');
