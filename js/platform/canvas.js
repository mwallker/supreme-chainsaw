// Pictures of pixels, through the adapter.
import { ELEMENT } from './enums.js';
import { createView } from './view.js';

/** Fills a canvas view with pixels: `{ width, height, data }` with RGBA. Returns the view. */
export function paintPixels(view, { width, height, data }) {
  const canvas = view.native;
  canvas.width = width; canvas.height = height;
  canvas.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0);
  return view;
}
/** The address of a picture made of these pixels. */
export const pixelsUrl = (pixels) => paintPixels(createView(ELEMENT.CANVAS), pixels).native.toDataURL();
/** Gives a canvas view its size in pixels, which empties it. */
export function sizeCanvas(view, { width, height }) { view.native.width = width; view.native.height = height; }
/** What draws on a canvas view. It is the 2D context of the browser: drawing is behind no adapter, see docs/UI-STYLE.md. */
export const painterOf = (view) => view.native.getContext('2d');

/** Pictures stay in memory while the page holds them, so a view that needs one later has it at once. */
const held = [];
/** Loads a picture. The promise is kept for one that is missing too. */
export const preloadPicture = (src) => new Promise((done) => {
  const image = new Image();
  image.onload = image.onerror = () => done();
  image.src = src;
  held.push(image);
});
