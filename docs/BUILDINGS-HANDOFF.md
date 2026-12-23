# Buildings handover

State on 23 December 2026. Work is on branch `claude/cool-johnson-36czux`, with no pull request yet. [Buildings](BUILDINGS.md) explains how the generator works and the rules to keep.

## Goal

A procedural generator for hand-painted fantasy buildings that match two reference images from the owner: a sheet of buildings and a thatched cottage. All building types should be walkable. They go into the showroom first, and the cottage is the first type.

## Done

- The cottage is built from a kit of light elements: about 7,600 triangles for a typical shingled house, 12,000 at most.
- Chipped shingles, stones and timber, all made in code: baked ambient occlusion, broken edges and a worn-edge shader. See [Edges and joints](BUILDINGS.md#edges-and-joints).
- Shingles come from the owner's second image sheet (`img/textures/roof-shingles.webp`). Everything else is painted in code.
- The shingle roof no longer repeats: 12 strips and 6 eaves strips, uneven lengths, half of them mirrored, never beside a twin.

## What the owner asked for

- Match the reference style: calm, hand-painted brushwork and worn, uneven edges. Realistic or generic materials were rejected.
- Few triangles: build elements first, then the house from them.
- No visibly repeating patterns.
- Chipped ends on shingles and stones come from code, not from textures.
- Regular screenshots and maps while the work goes on, so the owner can steer it.
- The owner makes textures with an image generator from prompts we write. Sheets of separate pieces work; tileable textures did not.

## Next

1. **Thatch**, now the weakest surface: too yellow, with dark slits between bundles and edges like cut card. The owner has the prompt below and has not sent a sheet yet. The atlas holds 6 thatch pieces of 220 × 250. `atlas.js` throws an error if 12 do not fit; `TALL` sets the height of the sheet. Large thatched houses have almost no triangles to spare.
2. **Boulders**, which look too smooth beside the chipped stones.
3. Then the next building type. The smithy was suggested, not chosen.

Still untested: frame rate on a real graphics card. Painting the sheet takes about 1.5 seconds longer than before the occlusion was added (3.7 against 2.2 seconds here, without a graphics card). The campaign does not use these buildings yet.

## Adding a sheet

Follow [Pieces from an image](BUILDINGS.md#pieces-from-an-image). The shingles were cut with `--count 12 --trim 2`. A sunlit shingle roof averages about RGB (122, 90, 77), against (113, 90, 79) in the reference. The reference images are not in the repository, so ask the owner to attach them again.

## Thatch prompt

Attach the thatched cottage as the style reference and use the highest resolution.

```
Game texture sheet of 12 separate hand-painted bundles of roof thatch, arranged in 3 level rows of 4, with wide empty gaps between them. Use the attached image only for painting style and colour, not for its camera angle.

View: every bundle is seen perfectly flat from the front, with no perspective and no visible thickness. The straw runs vertically, with the loose ends at the bottom. No bundle touches another bundle or the image border.

Shape: broad, flat, combed bundles of straw, slightly taller than wide, all about the same size. The top edge and sides are nearly straight. The bottom edge is ragged, with uneven tufts of different lengths.

Painting: stylized hand-painted fantasy game art, soft opaque gouache brushwork. Broad, flat, overlapping leaf-shaped strokes, not single thin straws. Warm golden ochre and honey brown in the middle, gradually darker brown towards the top, lighter straw yellow at the tips. A few muted olive and rust patches. Only a few bright tips. Low contrast, large calm areas. All twelve belong to the same roof, but each is clearly different.

Light: soft, even light, with no cast shadows and no glossy highlights.

Background: fully transparent, or one completely flat, solid bright green (#00FF00), with no gradient, texture or shadow.
```

Negative prompt:

```
photorealistic, 3D render, perspective, isometric, thickness, assembled roof, overlapping bundles, drop shadow, thin individual straws, hair, fur, broom, rope, string, black outlines, glossy, high contrast, green straw, leaves, flowers, text, labels, watermark, frame
```
