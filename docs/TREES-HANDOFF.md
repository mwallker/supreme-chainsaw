# Trees handover

State on 25 December 2026, branch `claude/beautiful-cannon-cm7d09`. [Trees](TREES.md) explains the generator and its rules; this page holds only what the next session needs besides it.

## Where it stands

The work is committed on this branch, together with this page. The owner wants to be asked before every commit and push, and has not agreed to a push yet. Compare with origin before you rely on it elsewhere: `60a82dd` (Grow painted trees from a seed) and the commit after it were only local when this was written.

`docs/BUILDINGS-PERFORMANCE.md` was modified before this work began and does not belong to the trees, so it was left out of the commit.

**Done:** round trunks for all species, new foliage, roots and forks, wood no longer drawn from inside (it showed as a dotted line along trunks), and limbs and roots that go on with the bark and light of the trunk. The owner has not commented on that last fix yet.

**The bark in the project is the old one, which the owner rejected** as "not hand-painted enough". It stays until a new one is accepted.

## Open: the bark

The last question to the owner has no answer yet: does bark B suit the elm, so that pine, birch and alder can be painted in the same spirit?

[This picture](trees/drafts/elm-options.jpg) shows, from left to right, the sheet, the old bark, A, B and the wood of the house. Both drafts paint only the elm, and both take the relief made from the paint out of `textures.js`:

- **A**, [patch](trees/drafts/elm-bark-A.patch): broad flat patches in the dark tones of the old bark. They still lie at random.
- **B**, [patch](trees/drafts/elm-bark-B.patch), recommended: `slabs.js` paints long slabs side by side, warm ones next to grey ones, with brown pockets between them and broad strokes that stay inside their slab. Its slabs still stand out less than on the sheet. Painting takes about 0.35 s instead of 0.1 to 0.15 s, in a worker.

The patches were made before the crowns were rebuilt and apply to commit `c44d02d`, not to later ones. To try one: check out `c44d02d` in a separate worktree, run `git apply docs/trees/drafts/elm-bark-B.patch` there, then open `vfx-showroom.html?biome=greenwood&effect=tree&tree=718-elm-broad-summer`. When a bark is chosen, delete `docs/trees/drafts/`.

## What the owner said about the bark

1. The old bark: "мне не нравится текстура коры, выглядит не достаточно handpainted". It has fine hairs, dark slits, blurred layers and relief.
2. Three new looks for all species (gouache, flat brush, brush with outlines): "нет, стало хуже". My reading, not their words: the trunks were bleached and brighter than the meadow, the birch had lost its marks, and the patches looked like camouflage. The colours had been matched to a sheet on pale paper and judged only in close-ups.
3. After seeing A and B: "там где ветки переходят в ствол цвет сильно отличается". This led to the fix of the joints in `grow.js` (`leaves` and `join`).

What helped since: working on one species, looking at the whole tree in the meadow before the close-up, and measuring the trunk against the old bark. Mean luminance of the same piece of trunk: old 43, A 41, B 44; an elm at 64 already looked bleached. The owner has accepted the wood of the house, and B comes closest to it.

## Checks

- After the joints: `sim`, `transitions` and `buildings` tests pass, and 1,000 seeds give valid meshes, the same twice. Trees have no tests of their own.
- Over 60 trees of each species, the difference in tone at a joint fell from 24 to 10 (elm), 15 to 7 (pine), 34 to 15 (birch) and 16 to 7 (alder).
- `node tools/shoot-tree.mjs OUT_DIR view,view tree,tree --plain` takes pictures, `--sheet elm` the painted sheet, and `--measure` the speed. Run `--measure` alone. The tool has no view of the forks: `{zoom:4.2,pitch:.3,up:.33}` in `VIEWS`, with `yaw` 1.6, -1.6 and 3.14 for the other sides, shows them.
- `tools/shoot-cottage.mjs` does not run on this computer, because Playwright is not installed.
- B has only been looked at on the broad and the aged elm by day. Not checked: its other shapes, `&reduced=1`, `&work=page`, night, and the margins of its sheet.
