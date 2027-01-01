// What every painting of the masonry goes through at the end: the brush gathers it into flat dabs, the joints take the shade of
// the sky they do not see, and the relief becomes a normal map. A finished piece is a picture with a margin, ready to be laid
// into its sheet. No three here.
import { clamp } from '../../buildings/brush.js';
import { dented } from '../../buildings/painter.js';
import { HOLLOW } from './limestone.js';

/**
 * Finish painting `p` and frame it with `pad` pixels that repeat its edge, so that distant views do not mix neighbours.
 * `alpha(q, j)` may give each pixel an alpha, as glass does for the light that it lets through. Returns {w, h, color, normal}, in pixels.
 */
export function finish(p, { dabs = 1, shade = [11, .6, 1], relief = 4, pad = 0, alpha } = {}) {
  if (dabs) p.gather(dabs);
  if (p.z && shade) p.occlude(...shade, p.h, HOLLOW);
  const { pw, ph, wraps } = p, w = pw + pad * 2, h = ph + pad * 2, color = new Uint8Array(w * h * 4), normal = new Uint8Array(w * h * 4);
  const at = (q, j) => clamp(j - pad, 0, ph - 1) * pw + (wraps ? (q - pad + pw) % pw : clamp(q - pad, 0, pw - 1));
  if (p.z) dented(p, relief);
  const z = p.relief, s = p.k / 2;
  const height = (q, j) => z[clamp(j, 0, ph - 1) * pw + (wraps ? (q + pw) % pw : clamp(q, 0, pw - 1))];
  for (let j = 0, i = 0; j < h; j++) for (let q = 0; q < w; q++, i += 4) {
    const o = at(q, j);
    color[i] = p.d[o * 3]; color[i + 1] = p.d[o * 3 + 1]; color[i + 2] = p.d[o * 3 + 2]; color[i + 3] = alpha ? alpha(o % pw, Math.floor(o / pw)) : 255;
    if (!z) { normal[i] = normal[i + 1] = 128; normal[i + 2] = normal[i + 3] = 255; continue; }
    const a = o % pw, b = Math.floor(o / pw);
    let u = (height(a - 1, b) - height(a + 1, b)) * s, v = (height(a, b - 1) - height(a, b + 1)) * s;
    const over = Math.max(1, Math.hypot(u, v) / .58); u /= over; v /= over;
    const l = 127.5 / Math.hypot(u, v, 1);
    normal[i] = 127.5 + u * l; normal[i + 1] = 127.5 + v * l; normal[i + 2] = 127.5 + l; normal[i + 3] = 255 * clamp(p.height[o]);
  }
  return { w, h, color, normal };
}
