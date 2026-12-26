# Repository instructions

## Commit and push on your own

After each iteration that changes repository files, run the relevant checks and
report the result. When they pass, commit and push without asking first. If a
check fails, fix it before pushing, or report what is still broken.

Push to the working branch, and use origin if it has no upstream. Keep unrelated
user changes out of the commit. Verify that the remote branch contains the commit
and include the commit hash and branch in your reply. If a push is blocked,
preserve the local commit and report the blocker. Never force-push to bypass a
rejection.

## One renderer for the campaign and the playground

Effects, surfaces, ground states, biomes, scenery, objects, creatures and
statuses are drawn by shared modules under `js/render/`. `index.html` and
`vfx-showroom.html` both use them; do not add drawing code to one page only.

The ground and environment have one painter: `js/render/vfx/land.js`, which the
renderer calls whenever it builds the world. Campaign levels and playground
biomes differ only in the map and scenery it is given.

To add something renderable, add its handler to the shared table the renderer
dispatches through (`models/creatures.js`, `models/objects.js`, `fx.js`,
`surfaces.js`, `vfx/statuses.js`, `vfx/meadow.js`). `js/render/catalog.js`
lists what those tables cover.

Pages put 3D models into the world with the functions of
`js/render/models/world-models.js` (`createHouse`, `createTree`, `createObject`,
`createCreature`), never by calling a builder themselves. A new kind of generated
model gets its function and an entry in `MODELS` there, and so a catalog card.

Anything without a proper handler must be drawn with the pink material from
`js/render/missing.js`, never with a stand-in that looks finished. A handler the
user rejects in `render-catalog.html` goes into `NOT_READY` in
`js/render/status.js`, which draws it pink until it is approved.

Run `npm test` after renderer changes: `tests/catalog.test.js` fails when
something the simulation emits is missing from the catalog.
