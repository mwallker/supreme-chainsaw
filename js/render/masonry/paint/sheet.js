// The sheet of dressed stones: where each painted piece of the masonry lies, and how it is painted. The ashlar of the walls has a
// texture of its own, see ashlar.js. Pure layout and painting, so that geometry can be made before the sheet is, and workers can paint.
import { mulberry32 } from '../../../rng.js';
import { Canvas } from '../../buildings/painter.js';
import { finish } from './finish.js';
import { BLOCK, paintBlock } from './capitals.js';
import { COPPER, paintCopper } from './copper.js';
import { DRUMS, paintDrums } from './drums.js';
import { GLASS, paintGlass } from './glass.js';
import { MOULDING, paintMoulding } from './mouldings.js';
import { VOUSSOIRS, paintVoussoirs } from './voussoirs.js';

/** The pieces of the sheet, each with its place and size in painted units, whether it joins itself sideways, and its painter. */
export const PIECE = Object.freeze({ VOUSSOIRS: 'voussoirs', MOULDING: 'moulding', DRUMS: 'drums', BLOCK: 'block', GLASS: 'glass', CLEAR: 'clear', COPPER: 'copper' });
export const SIDE = 2048, PAD = 8;
const at = (x, y, [w, h]) => ({ x, y, w, h });
export const layout = {
  [PIECE.VOUSSOIRS]: { ...at(PAD, PAD, VOUSSOIRS), paint: paintVoussoirs },
  [PIECE.MOULDING]: { ...at(PAD, 212, MOULDING), paint: paintMoulding },
  [PIECE.DRUMS]: { ...at(PAD, 356, DRUMS), wraps: true, paint: paintDrums, shade: [9, .5, 1] },
  [PIECE.BLOCK]: { ...at(672, 356, BLOCK), paint: paintBlock },
  [PIECE.GLASS + 0]: { ...at(PAD, 780, GLASS), paint: (p, rand) => paintGlass(p, rand, 0), glass: true },
  [PIECE.GLASS + 1]: { ...at(392, 780, GLASS), paint: (p, rand) => paintGlass(p, rand, 1), glass: true },
  [PIECE.COPPER]: { ...at(776, 780, COPPER), wraps: true, paint: paintCopper, shade: [6, .3, 1] },
};
for (const [id, { x, y, w, h }] of Object.entries(layout)) if (x + w + PAD > SIDE || y + h + PAD > SIDE) throw new Error(`The masonry piece ${id} does not fit`);

/** Texture coordinates of a point in a piece: `s` from left to right, `t` from top to bottom, both 0 to 1. */
export function spot(id, s, t) {
  const r = layout[id];
  return [(r.x + s * r.w) / SIDE, (r.y + t * r.h) / SIDE];
}

/** Paint one piece at `size` pixels to the side of the sheet: {id, x, y, w, h, color, normal} in pixels, with its margin. */
export function paintPiece(id, size = SIDE) {
  const r = layout[id], k = size / SIDE, pad = Math.floor(PAD * k), p = new Canvas(r.w, r.h, k, !!r.wraps);
  const rand = mulberry32([...id].reduce((n, c) => n * 31 + c.charCodeAt(0) | 0, 23) >>> 0), alpha = r.paint(p, rand);
  const done = finish(p, r.glass ? { dabs: 0, shade: null, pad, alpha: (q, j) => alpha[j * p.pw + q] } : { shade: r.shade, pad });
  return { id, x: Math.round(r.x * k) - pad, y: Math.round(r.y * k) - pad, ...done };
}
export const pieces = Object.keys(layout);
