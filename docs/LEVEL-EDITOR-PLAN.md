# Level editor plan

## Goal

Build a separate page for designing playable campaign locations. Designers start with a generated map and can change terrain, water, roads, scenery, buildings, NPCs, encounters and gameplay landmarks. The editor uses the existing generator and renderer, with placement logic in a separate module. A visual graph editor supports quests and dialogue. A Play mode lets designers control a character in the current draft. Exported levels can be registered in the campaign.

## Editor

The page has World, Quests and Play modes. World mode has a 3D viewport, a tool palette, a world list, layers and an inspector. Use the existing interface components and showroom camera controls. Expose new interface elements in the component catalog and show the shared placement system in the playground.

Designers choose the biome, seed, dimensions, terrain distribution, vegetation, lighting and weather, then generate a starting map. They can select, move, rotate, duplicate, delete and configure generated or newly placed content. Provide undo and redo, selection and search, placement previews, footprints, collision feedback, and overlays for walkability, elevation, collision and quest regions. Snap actors and blocking objects to the hex grid and allow continuous positioning of buildings. Warn about invalid terrain, collisions, inaccessible doors and other placement conflicts. Regeneration is explicit, shows conflicts before applying, and can be canceled or undone.

World tools cover the following.

- Raise, lower, flatten, smooth and paint terrain, including shallow and deep water. Brush radius is adjustable.
- Draw, reshape and remove roads using control points.
- Place procedural houses and configure their seeds, shape, materials, interiors and storage.
- Place trees individually or in groups and configure species, age and scale.
- Place containers, resources, crafting stations, lights, hazards and decorations.
- Place NPCs with names, appearance, roles, merchant settings, dialogue and quest assignments.
- Configure enemy encounters, their position, composition, difficulty, bosses and party scaling.
- Place named regions, triggers, spawn points, checkpoints, camps and exits.

The asset palette uses campaign-compatible models and generators. Playground-only models need simulation support before use in authored levels. Dedicated flowing rivers, waterfalls, adjustable water levels and currents are outside the current water tool.

## Quest and dialogue graphs

Quests mode provides a visual graph with a node palette, canvas and inspector. Designers can pan and zoom, connect and disconnect nodes, edit their properties and select map targets. Selecting a target highlights it in the world. The inspector for a placed entity lists the quests that reference it.

Support offers, prerequisites, dialogue, player choices, objectives, triggers, conditions, actions, rewards, completion and failure. Cover the existing engine's declarative capabilities, including regions, items, encounters, NPC death, flags and quest status. A compiler translates graph stages into the existing quest nodes and ordered edges, and dialogue choices into quest actions. Dialogue, quest rules and simulation remain separate. The first release has no scripting language.

## Play mode

Play starts an isolated local simulation from the current unsaved draft. Reuse existing character controls, HUD, combat, inventory, dialogue and quest journal. The designer can choose an existing hero preset, start at the configured spawn or use Play Here at a valid selected location, restart from a fresh draft snapshot, and stop to return to the editor with its camera, selection and undo history intact.

Gameplay changes, including consumed items, destroyed objects and quest progress, stay in the play session. Campaign saves, networking and campaign transitions are disabled during playtesting. Reaching the exit reports successful level completion.

## Architecture and persistence

The editor application owns its controls, history and selection. A headless placement module owns positioning, snapping, footprints, collision checks, terrain edits, object replacement and structured validation. It has no DOM or Three.js dependency. Extract and reuse placement rules from world generation, house planning, blocking and navigation.

Allow the world generator to accept an explicit level definition while preserving the existing indexed API. Separate generated world data from mutable simulation state. Provide injectable level, quest and dialogue content to the simulation, with existing campaign data as the default. Pass the active level's environment settings to the shared renderer. Extract reusable gameplay initialization and cleanup for Play mode. During pointer movement show lightweight previews and rebuild affected terrain, navigation, geometry and shadows after committed changes.

Use a versioned JSON document per level. Save metadata and stable level ID, generation settings and version, environment, resolved terrain and elevation, roads, placements and procedural parameters, gameplay landmarks, regions, quest and dialogue graphs, and editor graph layout. Generated placements have persistent IDs. Save the resolved editable world alongside its generation settings so generator changes do not silently move authored content. Exclude runtime state, meshes and caches. Support import, export, IndexedDB autosave, draft recovery, version validation and migrations.

An exported file is added by a developer to an ordered campaign manifest. The same loader assembles the editor playtest and the registered campaign level. Preserve existing campaign definitions and numeric save references, resolve authored references by stable ID, and append levels by default. Keep authoring tools out of the production campaign bundle.

The current gameplay map codec does not round-trip ash and lava. Fix the codec for new saves and multiplayer sessions while retaining legacy decoding. Old saves with ambiguous encoded cells cannot always recover the original tile.

## Validation and tests

Provide a validation panel whose entries focus the affected map item or graph node. Detect missing spawn or exit, duplicate IDs, broken quest or dialogue references, invalid transitions, inaccessible required locations and overlapping buildings. Warn about disconnected nodes, inaccessible optional content, unused regions, unsupported models and excessive object density. Allow incomplete drafts to be saved and require structural validation for export.

Test deterministic generation and unedited campaign compatibility, placement rules, water painting, building access and navigation. Round-trip a level through serialization and campaign loading and compare terrain, placements and quest links. Exercise branching quest outcomes, dialogue and rewards. Verify Play and Restart use fresh copies and Stop preserves the draft and history. Cover save and network map encoding, including legacy data. Run repository checks and the production build. Review interface views at the sizes required by the interface guide and measure rendering performance in the playground without launching the campaign.

## Delivery milestones

1. Level document, serialization, content injection and shared loader.
2. Headless placement module and generator integration.
3. Editor shell, viewport, selection, inspector and history.
4. Terrain, roads, buildings, vegetation and objects, with save and reopen.
5. NPCs, encounters, regions, spawn points and exits.
6. Play mode with character control, combat and interactions.
7. Visual quest and dialogue graphs, compilation and map references.
8. Campaign registration, production loading and compatibility.
9. Validation, autosave, performance, documentation and visual review.

The first release targets single-player playtesting and existing gameplay mechanics. Collaborative editing, external asset imports and direct campaign publishing are outside its scope. Commit checked work at meaningful milestones on `feature/level-editor`.
