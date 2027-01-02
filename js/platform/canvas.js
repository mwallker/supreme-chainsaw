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
/** Pictures stay in memory while the page holds them, so a view that needs one later has it at once. */
const held = [];
/** Loads a picture. The promise is kept for one that is missing too. */
export const preloadPicture = (src) => new Promise((done) => {
  const image = new Image();
  image.onload = image.onerror = () => done();
  image.src = src;
  held.push(image);
});
/**
 * Draws a graph on a canvas view of `width` × `height` units of the page, sharp on any screen: `bars` of `{ x, y, width, height, color }`, and over them
 * `lines` of `{ color, width, parts }`, where each part is a list of `[x, y]` that is drawn in one stroke.
 */
export function drawGraph(view, { width, height, bars = [], lines = [] }) {
  const canvas = view.native, pen = canvas.getContext?.('2d');
  if (!pen) return;
  const scale = globalThis.devicePixelRatio || 1;
  if (canvas.width !== Math.round(width * scale)) { canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale); }
  pen.setTransform(scale, 0, 0, scale, 0, 0);
  pen.clearRect(0, 0, width, height);
  for (const bar of bars) { pen.fillStyle = bar.color; pen.fillRect(bar.x, bar.y, bar.width, bar.height); }
  for (const line of lines) {
    pen.strokeStyle = line.color; pen.lineWidth = line.width;
    pen.beginPath();
    for (const points of line.parts) points.forEach(([x, y], i) => { if (i) pen.lineTo(x, y); else pen.moveTo(x, y); });
    pen.stroke();
  }
}
