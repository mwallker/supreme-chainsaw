# Task numbers

Next free number: **T10**

Each task takes the next number here, and its branch is named after it (see `AGENTS.md`,
"Branch names and task numbers"). Numbers are never reused.

| Task | Branch | Description | Status |
|------|--------|-------------|--------|
| T1 | `feature/T1-use-new-loading-screen-everywhere` | Use the stained-glass loading screen in the campaign and all playgrounds, and remove the old one | Done |
| T2 | `feature/T1-use-new-loading-screen-everywhere` | Make the branch naming convention hold for the harness too | Done |
| T1 | `feature/T1-register-hud-components` | Move the stained-glass components into the campaign as registered modules | Done, not tested |
| T3 | `fix/T3-deploy-only-dist-from-main` | Deploy only `dist/` to Cloudflare, and describe building from `main` only | Done |
| T4 | `feature/T4-rename-emberwake` | Replace the temporary name Emberwake everywhere once the new name is chosen, including the relay Worker `emberwake-relay` and the `RELAY` address that holds it | To do |
| T1 | `feature/T1-use-enums-for-names` | Rules that names are enums and helpers are reused; enums for the HUD components, shared helpers for the interface | Done, not tested |
| T5 | `fix/T5-smooth-full-width-main-menu` | Stop the main menu from jumping on pointing, make its changes smooth, and stand its panel at the left edge over the whole height, as on the user's mockup | Done, not tested |
| T6 | `feature/T6-separate-glass-settings` | Keep the settings of how the stained glass looks apart from the modules that draw it, starting with the main menu | Done |
| T7 | `fix/T7-clean-up-dependency-map` | Clean up the dependency map: a layer for `js/blueprints/`, English text, arrows of one width, as few crossings as possible | Done, not tested |
| T8 | `fix/T8-check-import-cycles` | Check import cycles in `npm run lint`, with dependency-cruiser for those through `import()` too, and break the cycles found | Done, not tested |
| T9 | `fix/T9-type-editor-level-state` | Give `GameState` the two fields of a played draft of the level editor, so that the type check passes | Done |
| T5 | `feature/T5-add-prettier` | Add Prettier to the project: dev dependency, `format` and `format:check` scripts, `.prettierrc.json` and `.prettierignore`; the code is not reformatted yet | Done |
