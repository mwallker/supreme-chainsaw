// The pale limestone of cathedrals and castles: its colours, and the brush that lays one dressed stone. Painted with the hand of
// the fieldstone of the cottages (hewnStone in buildings/painter.js), only cut square, in level courses and in the tones of the references
// docs/buildings/reference-gothic-ruin.jpg and reference-white-city.jpg. Nothing here imports three, so workers can paint.
import { hewnStone } from '../../buildings/painter.js';
import { mix, noise } from '../../buildings/brush.js';

/** Painted units in one unit of the world, as on the sheet of the houses. */
export const UNIT = 400;

/**
 * Face, light, shade and cracks. Paler than the stone of the pictures, because the warm sun of the game makes it darker and redder,
 * and the shade goes to violet as on the cottages.
 */
export const LIMESTONE = Object.freeze({ base: [224, 216, 202], light: [252, 248, 238], shade: [166, 158, 172], gap: [130, 120, 120] });
/** The stones of one wall differ a little in tone and warmth, and seldom more. */
export const TONES = [[238, 231, 217], [232, 226, 214], [242, 235, 220], [228, 223, 214], [236, 228, 212], [231, 226, 217]];
export const WARMTH = [230, 216, 192];
/** The joints: a darker tone of the stone, never black. */
export const MORTAR = [[166, 156, 148], [188, 178, 166]];
/** Where the joints are deepest. */
export const HOLLOW = [120, 110, 122];

/** Fill a painting with the joint between stones, nearly level with them in most places, washed out in others. Height 0. */
export function joints(p) {
  const cols = Math.max(1, Math.round(p.w / 70));
  return p.fill((x, y) => {
    const full = noise(x / p.w * cols, y / 60, 41, p.wraps ? cols : 0), fine = noise(x / p.w * cols * 4, y / 17, 42, p.wraps ? cols * 4 : 0) - .5;
    return [...mix(MORTAR[0], MORTAR[1], Math.min(1, Math.max(0, full + fine * .4))), 0];
  });
}

/**
 * One dressed stone between `x0` and `x1` and `y0` and `y1`, the middles of its joints. Its corners are a little off, as no mason
 * cuts quite square, and its worn edge is that of the fieldstone. `rand` decides everything about it.
 */
export function dressedStone(p, rand, x0, y0, x1, y1, { gap = 4, off = 2.5, tones = TONES } = {}) {
  const o = () => (rand() - .5) * 2 * off, tone = tones[Math.floor(rand() * tones.length)];
  hewnStone(p, rand, [[x0 + o(), y0 + o()], [x1 + o(), y0 + o()], [x1 + o(), y1 + o()], [x0 + o(), y1 + o()]], gap, tone, LIMESTONE, WARMTH);
  return p;
}

/**
 * Stones in one course from `y0` to `y1`, as long as `short` to `long`, beginning at `from`. The course runs round a painting that
 * joins itself sideways, and ends at its right edge in one that doesn't.
 */
export function course(p, rand, y0, y1, short, long, from = 0) {
  const lengths = [];
  for (let sum = 0; sum < p.w - short * .5;) { const l = short + (long - short) * rand(); lengths.push(l); sum += l; }
  const k = p.wraps ? p.w / lengths.reduce((a, b) => a + b, 0) : 1;
  let x = from;
  for (const l of lengths) { dressedStone(p, rand, x, y0, x + l * k, y1); x += l * k; }
  return p;
}
