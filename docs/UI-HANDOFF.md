# UI refinement handoff

The HUD refinements place every party portrait, including the local player, in a vertically centered stack on the left during exploration and combat. Portrait cards show health and statuses and can center the camera. The previous bottom-left player portrait was removed.

Skill AP costs now use individual circular indicators centered on each skill tile's lower border. The existing cooldown appearance remains in use.

The minimap is circular and follows the local player. Its square canvas crops the level to a nearby area while keeping the world's proportions. Map clicks account for the viewport offset and displayed canvas size when moving the camera. The ring uses a circular CSS mask and a generated dark metal texture. The active portrait frame uses a separately generated dark metal asset. The gold map texture and gold portrait frame are retained alongside them.

Key files are `js/ui/hud.js` and its parts in `js/ui/hud/`, `js/main.js`, `index.html`, `css/combat-hud.css`, `css/style.css`, and `img/ui/hud/`.

Run `python3 -m http.server 3000` from the repository root and open the game in a WebGL-capable browser. Choose New campaign, Solo, and a hero to inspect the exploration HUD. Run `npm test` for the simulation suite. Check the HUD at desktop and compact sizes, in exploration and combat, and verify minimap clicks when changing the map layout.

The current minimap shows a local crop rather than the whole level. A full-level view or map navigation controls would need a separate design decision. Multiplayer portrait placement and click-to-center should be checked with multiple connected players when working on that flow.
