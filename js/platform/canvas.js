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
 * `lines` of `{ color, width, parts }`, where each part is a list of `[x, y]` that is drawn in one stroke,
 * and `dots` of `{ x, y, radius, color, edge }` on top.
 */
export function drawGraph(view, { width, height, bars = [], lines = [], dots = [] }) {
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
  for (const dot of dots) {
    pen.beginPath(); pen.arc(dot.x, dot.y, dot.radius, 0, Math.PI * 2);
    pen.fillStyle = dot.color; pen.fill(); pen.strokeStyle = dot.edge; pen.lineWidth = 2; pen.stroke();
  }
}
/** The picture in a file that the player has picked. `close()` lets it go. */
export const readPicture = (file) => createImageBitmap(file);
/** The pixels of a picture as `{ width, height, data }`. */
export function pixelsOf(picture) {
  const { width, height } = picture, pen = new OffscreenCanvas(width, height).getContext('2d');
  pen.drawImage(picture, 0, 0);
  return pen.getImageData(0, 0, width, height);
}
/** The picture on a canvas view as a file, for saveFile(). The promise gives a blob. */
export const canvasBlob = (view) => new Promise((done) => view.native.toBlob(done));
/** The address of the picture on a canvas view as it is now: read it right after drawing on a canvas that does not keep its picture. */
export const canvasUrl = (view, type, quality) => view.native.toDataURL(type, quality);
/** A canvas view with the pictures of `views`, all of `side` × `side` pixels, in a row. */
export function canvasRow(views, side) {
  const row = createView(ELEMENT.CANVAS);
  row.native.width = side * views.length; row.native.height = side;
  const pen = row.native.getContext('2d');
  views.forEach((view, i) => pen.drawImage(view.native, i * side, 0));
  return row;
}
