# Repository instructions

## Run nothing unless asked

Do not run tests, builds, linters, the game or the playground, screenshots, measurements, or any
other command that is not needed to read, edit, commit or push files, unless the user explicitly
asks for it in the current request. Reading and editing code is allowed without asking. A check
that you think would be useful is a suggestion for your reply, not a reason to run it.

## Work on the playground and the interface page only

Only the content of the campaign will be rewritten: its map, quests, lines and other data. Its
systems (the HUD, the simulation, the network, the renderer, talks) stay. So audits, dependency
maps and other reading of the code cover `index.html` and everything it pulls in. A new system
may be connected to the campaign: make it a module that knows no content, and show it in the
playground (`vfx-showroom.html`) too. Everything else that is new goes to the playground only,
and new parts of the interface to the interface page (`ui-components.html`) only: give each an
entry in `ELEMENTS` in `js/ui/components/showroom.js`.
Do not launch the campaign, and do not check, photograph or measure anything in the running
game. This goes before whatever is said about the campaign below and in `docs/`. Drawing code
still belongs in the shared modules under `js/render/`.

## The browser stays behind the adapter

Components and pages build and drive the interface through `js/platform/` only. They never touch the DOM or an API of the
browser: no elements, events, selectors, styles, timers, frames, storage or address of the page. The campaign may move to
another technology, and then only `js/platform/` is to be written anew.

- Views come from `createView()`, `createPicture()` and `createDrawing()` of `js/platform/view.js`, never from markup in a
  string. Their kinds and events are the enums of `js/platform/enums.js`. Keep a view you need later; do not look it up.
- The page, time, canvases, styles and storage are in `page.js`, `time.js`, `canvas.js`, `styles.js` and `storage.js`.
- What is missing is added to the adapter, in words of the interface: it hands out views and plain data, never an element
  or an event of the browser. `view.native` and `nativeOf()` are for the adapter and for code not moved yet.
- Outside the rule: the 3D renderer on three.js (with the canvases that it draws textures on), the CSS files,
  `js/net/transports/`, which are the adapters of the network, and `js/ui/no-browser-menu.js`, which every page loads as
  a plain script before all else. The interface draws on no canvas of its own: what moves over the scene is styled views,
  as in `js/ui/weather.js`. What every JavaScript runtime has, such as `performance.now()` and `URL`, is not the browser.
- The code of the pages keeps to the rule too. The one other exception is the plain script of `vfx-showroom.html` that reports
  failures, which has to work when no module loads.
- `tests/platform.test.js` fails on the browser anywhere else.

## HUD components are registered modules

Every component of the HUD and the menus is its own module in `js/ui/`, which knows no page. It registers itself with
`registerComponent()` of `js/ui/registry.js`, and is listed in `js/ui/components.js`. The preview (`ui-components.html`) and
the campaign both get it with `createComponent(id, options)`: never build a second copy for one page, and remove the old one
when a new component takes its place. This holds over "interface page only" above: a registered component is plugged into both.

## Reuse helpers, or make one

Before writing a helper in the interface, look for one: the adapter in `js/platform/`, `js/util.js` (`clamp`, `esc`) and the
components of `js/ui/components.js`. `js/ui/dom.js` (`make`, `$`) is only for code that has not moved to the adapter. Use what is there. If nothing fits, add the helper to the module
where the next one will look for it, not to the file that needs it first. Never copy a helper into a second file: move it to a
shared module and import it from both.

A helper that the campaign has no use for, such as the rows of a playground panel, is not put into those modules: it gets a
module of its own in `js/ui/tools/`, which only the pages and developer tools import. `tests/layers.test.js` checks that.

## Names are enums, not strings

A name that code passes around or compares, such as a component, an option, an action or a kind, is a member of a frozen enum,
never a string written out where it is used: `createComponent(COMPONENT.LOADING_SCREEN)`, not `createComponent('loading-screen')`.
Enums and their members are written in capitals, and a member is called like its value: `SKILL_BAR: 'skill-bar'`. Use the enum
that exists, or add it to the `enums.js` of its layer (`js/data/`, `js/gameplay/`, `js/render/`, `js/ui/`), and import it from
there, so that `tests/enums.test.js` finds a misspelt member. Text that people read, CSS classes and DOM names are not names of
this kind.

## Keep settings, drawing and assembly apart

What decides how something looks (colors, seeds, sizes, proportions, presets) never lives in the module that draws it. There are
three layers, and each does its own part only:

- **Settings:** the values, in a module of data that draws nothing and touches no page. Those of the stained glass are in `js/data/glass.js`.
- **Drawing:** turns the values it is given into a picture. It holds no presets or palettes of elements; `js/ui/glass/` is the example.
- **Assembly:** the module that puts an element together takes its settings from the first and calls the second, such as `js/ui/main-menu.js`.

This holds for all new code and for what is moved or rewritten. Some older modules still mix the layers, above all those of `js/render/`:
change them only when the task asks for it, and point out what you see.

## Show interface changes

When changing an interface, show the user how it looked before the agents changed it
and how it looks afterwards. When the user asks for this, capture comparable screenshots,
and report any reason a before or after view could not be reproduced.

## Branch names and task numbers

Every task gets a number from the list in `docs/TASKS.md`: T1, T2, T3 and so on. Take the next
free number, write the task into the list with its branch name, and commit that list together
with the first change of the task.

A branch for new work is named `<prefix>/T<number>-<short-description>`:

- prefix: `feature` for a feature, `fix` for a fix, `research` for research, `plan` for a plan,
  or another one-word kind of task the user names;
- number: the task's number from `docs/TASKS.md`, such as `T27`;
- description: what the task is, in lowercase words joined by hyphens, at most 50 characters.

Example: `feature/T27-implement-procedural-cursor`.

The naming convention always applies, to the harness too. If the harness or the session names
another branch, such as `claude/keen-ramanujan-f3htu7`, do not commit or push to it: create the
branch named as above and work there. This rule is the permission to create and push that branch.

## Commit and push each chunk of work at once

Split the work into chunks that make sense on their own: one finished function, one data
change, one fix. As soon as a chunk changes repository files, commit it and push it, without
asking first, before starting the next chunk. Do not leave finished changes uncommitted, and
do not pile several chunks into one commit at the end.

Push to the working branch, and use origin if it has no upstream. Keep unrelated
user changes out of the commit. After each push, verify that the remote branch contains
the commit, and include the commit hash and branch in your reply. Never force-push to
bypass a rejection.

If a commit or push cannot be done (a hook refuses it, a push is rejected, access is denied,
or a network error persists after retries with backoff), stop working at once. Do not make
further changes, do not keep working without committing, and do not try other ways around
the problem. Keep the local commit if there is one, and report the blocker to the user in
your reply: the exact error, the branch, and the local commit hash. Then wait for the user.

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

When the user asks for tests, run `npm test`. After renderer changes it matters that
`tests/catalog.test.js` passes: it fails when something the simulation emits is missing from the catalog.

## Keep the layers of an ability apart

- **Rules**, `js/gameplay/skills.js` and `rules.js`: cost, hit, damage, statuses. A skill
  never launches an effect or a motion.
- **Stages**, `js/data/casts.js`: wind-up, release, flight and impact of each ability,
  with their times and the names of what they use. The rules apply at the impact.
- **Effects**, `js/render/effects.js`, and **motions**, `js/render/motions.js`: named,
  shared, and unaware of skills. The playground plays every effect on its own, and
  every ability with all its stages.

`tests/casts.test.js` checks that every name exists and that nothing changes before an
ability lands.

## Talks know nothing of quests

- **Engine**, `js/gameplay/dialogue.js`: who speaks, listens, votes and gets the word, and what was said.
- **Lines**, `js/data/dialogues.js`: what people say. A reply `does` an action of a quest by its id;
  what that costs and changes stays in `js/data/quests.js`. Give a reply a `note` only where it is really needed.
- **Window**, `js/ui/dialogue.js`: shows the model it is given. `js/ui/hud/talk.js` makes that of the campaign.

`js/gameplay/talks.js` is the only place that puts engine, lines and quests together.
`tests/dialogue.test.js` checks the rules, and that every line fits a quest.

## Walking knows nothing of combat

`js/gameplay/walking.js` says which cells can be walked on, how far a creature gets and
which way it takes. Turns, movement points and players stay with whoever asks: the
campaign's HUD and the "Walking grid" panel of the playground. Both hand the answers
to the renderer as `overlay`.

Every kind of thing on a map says with `block` in its row of data whether it is in the
way: ground in `js/data/tiles.js`, objects in `js/data/objects.js`, all else in
`js/data/blocking.js`. Give a new kind its row, and ask `blocks()`; never test for a
kind by its name.

What is in the way stands on the hexagonal grid: put stones, crystals, trees and walls of
a biome on the middle of a cell, turned along its rows, with `alignToGrid()`. The edge of
the reach must agree with the cells; `tests/walking.test.js` checks that.

## Light belongs to the location

`light` in `js/data/levels.js` names a row of `js/data/lighting.js`: sun, sky, and how light it is for the rules. It does not
change while one plays. What stands still casts a baked shadow (`js/render/vfx/sun-shade.js`), and `js/gameplay/shade.js` works
out from the same plans which cells it makes dim. Something new that casts a shadow goes into both.

## Build things in their real size

One unit of the world is 1.5 m of the real one. Look up how large a new thing is in reality and
write it down with `real()` from `js/data/scale.js`, which lists the sizes of people, doors and trees.

## Match the look of the game

Read `docs/VISUAL-STYLE.md` before working on graphics. Its section "Textures,
contrast and light" lists looks that were rejected, and the checks to make before
showing new work. When the user rejects another look, add it to that table.

## Follow the interface guide

Read `docs/UI-STYLE.md` before making or changing anything the player clicks or reads. It is the
baseline for all interface work: colors, type, frames, states, behavior, words, and how to build an
element and show it. When the user turns a look down, add it to its table of rejected looks. Ask
before settling anything listed there as not decided yet.

## Keep it fast

Read `docs/PERFORMANCE.md` before adding or changing anything that is drawn. In
short:

- Draw repeated things in one call for each shape and level of detail, with
  `sharedMesh` or `stoneField`. Bake models made of parts with `mergeParts`.
- Draw only what is in view, and choose its detail by its size in pixels.
- Bake the light and shadows of what never moves. Add no lights to the scene;
  fires and lamps share the renderer's pool.
- While nothing changes, do no work. Create no objects in code that runs every
  frame, and animate in the shader.
- Give patched materials a full `customProgramCacheKey`, warm shaders with
  `r.warm()`, and make `r.lowPower` cheaper.
- Free everything in `dispose()`. Name meshes `Group/thing` with `named()`, so
  that nothing is listed under "Other" in the performance panel (F3).

When the user asks for performance work to be measured, measure draw calls and triangles before and after in
the showroom, and report both. Compare pictures too: a faster scene that looks worse is not done.

## Tooling and token efficiency

Use TOON (Token-Oriented Object Notation) as the default output format when
implementing and using tools intended for LLM consumption.

- Prefer TOON for test reports, diagnostics, execution results, and structured data.
- Return concise summaries and actionable details instead of full dumps.
- Omit successful test details, redundant fields, and repetitive messages.
- Group recurring errors and use tabular structures for homogeneous records.
- Store full reports and logs separately, returning their paths for on-demand inspection.
- Request only the data necessary to complete the current task.
- Use JSON only when required by external APIs, protocols, or tool schemas.
- Preserve data accuracy and machine readability when optimizing token usage.

All TOON output must comply with the [official specification](https://github.com/toon-format/spec).
