#!/usr/bin/env python3
"""Cut a painted sheet of separate pieces on flat green, white or nothing into the grid that js/render/buildings/textures.js loads.

    python3 tools/cut-pieces.py sheet.png img/textures/roof-shingles.webp --count 12 --cell 192x256 --gap 3e302b

The pieces must stand in level rows without touching. Each is trimmed, freed of the background and stretched to fill
its cell over the gap colour, so its wobbly outline stays visible as a dark joint. They are stored from the
narrowest to the widest; the printed proportions (width / height) help to match them to boards.
Needs Pillow and numpy.
"""
import argparse
import numpy as np
from PIL import Image

pair = lambda s: tuple(int(v) for v in s.split('x'))
p = argparse.ArgumentParser()
p.add_argument('source'); p.add_argument('target')
p.add_argument('--count', type=int, default=12); p.add_argument('--cols', type=int, default=4)
p.add_argument('--cell', type=pair, default=(192, 256))
p.add_argument('--gap', default='3e302b'); p.add_argument('--trim', type=int, default=2, help='pixels to take off all round')
o = p.parse_args()

image = Image.open(o.source)
clear = np.asarray(image.convert('RGBA')).astype(np.float32)[..., 3] / 255
art = np.asarray(image.convert('RGB')).astype(np.float32)
def spread(mask, n):
    for _ in range(n):
        m = np.pad(mask, 1, mode='edge')
        mask = m[1:-1, 1:-1] | m[:-2, 1:-1] | m[2:, 1:-1] | m[1:-1, :-2] | m[1:-1, 2:]
    return mask

if clear.min() < .1:                                               # already cut out
    cover = clear
elif art[:8, :8].mean((0, 1)).min() > 200:                        # white: whatever is clearly darker is paint
    cover = np.clip((250 - art.min(2)) / 60, 0, 1)
else:
    cover = 1 - np.clip((art[..., 1] - np.maximum(art[..., 0], art[..., 2]) - 14) / 70, 0, 1)
    # Green light bleeds a few pixels into the paint.
    rim = spread(cover < .98, 5)
    art[..., 1] = np.where(rim, np.minimum(art[..., 1], art[..., 0] * .5 + art[..., 2] * .5), art[..., 1])
cover = np.where(spread(cover < .5, o.trim), 0, cover)             # drop the blended or outlined border
gap = np.array([int(o.gap[i:i + 2], 16) for i in (0, 2, 4)], np.float32)
art = art * cover[..., None] + gap * (1 - cover[..., None])

def bands(filled, least):
    """Runs of True at least `least` long: the rows of the sheet, or the pieces in one row."""
    edge = np.flatnonzero(np.diff(np.r_[0, filled.astype(int), 0]))
    return [(a, b) for a, b in zip(edge[::2], edge[1::2]) if b - a >= least]

solid, pieces, cols = cover > .9, [], o.cols
for y0, y1 in bands(solid.sum(1) > 8, 40):
    for x0, x1 in bands(solid[y0:y1].sum(0) > 8, 40):
        ys = np.flatnonzero(solid[y0:y1, x0:x1].sum(1) > (x1 - x0) * .1)   # its own height within the row
        box = art[y0 + ys[0]:y0 + ys[-1] + 1, x0:x1]
        pieces.append((box.shape[1] / box.shape[0], Image.fromarray(box.round().astype(np.uint8)).resize(o.cell, Image.LANCZOS)))
if len(pieces) != o.count:
    raise SystemExit(f'Found {len(pieces)} pieces instead of {o.count}. They must be apart, in level rows, on flat green (#00FF00), white or a clear ground')

pieces.sort(key=lambda q: q[0])
sheet = Image.new('RGB', (cols * o.cell[0], -(-len(pieces) // cols) * o.cell[1]))
for k, (_, piece) in enumerate(pieces):
    sheet.paste(piece, (k % cols * o.cell[0], k // cols * o.cell[1]))
sheet.save(o.target, quality=92, method=6) if o.target.endswith('.webp') else sheet.save(o.target)
print('width / height:', ' '.join(f'{q:.2f}' for q, _ in pieces))
