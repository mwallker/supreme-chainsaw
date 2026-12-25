// Review decisions for the render catalog (see catalog.js and render-catalog.html). A key listed here is "not
// ready": it is drawn with the pink missing material in the campaign and in the playground alike.
export const NOT_READY = new Set([
]);

export const isReady = (key) => !NOT_READY.has(key);
