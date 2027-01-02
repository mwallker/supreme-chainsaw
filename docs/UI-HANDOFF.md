# UI handoff

## The campaign took over the glass, 2027-01-02

The main menu, loading screen, backpack, skill bar, slots and close button are registered components (`js/ui/registry.js`) that the campaign and the interface page share. What the section below says of the campaign is out of date. Nothing of this has been run or looked at in a browser. The old browser test of the backpack (`tests/inventory-ui.playwright.mjs` and its harness) was removed with the old backpack's styles.

## Where we stopped: backpack and slots in stained glass, 2026-12-31

Work began on branch `claude/clever-bohr-795ah7` and goes on in `claude/dazzling-thompson-eyveze`, which holds all of it. There is no pull request. It is on the interface page only, `ui-components.html`: **Backpack** and **Skill bar** show the slots in use, each in dark and in light glass (the user asked for two entries instead of one), **Title of a window**, **Item slot** and
**Skill slot** the parts with sliders. The campaign still has its painted slots and window.

![The backpack with dark slots and with light ones. The dagger with poison on it is chosen.](ui-style/slots.jpg)

### What the user asked for, and what there is

| Part | State |
|---|---|
| Slots cut into Voronoi cells, in light and dark glass | Voronoi was chosen over triangles |
| Item slots | Fine grooves from dark to a bright lip, flat planes with steps in tone, a light grain. The dark ones are warm and edged in bronze |
| Skill slots | Keep bright lead and strong color. The user decided that they differ from item slots |
| Window of the backpack | Light glass after the main menu, between two of three ideas the user saw, without a title and without blue in the corners. All parts keep to the grid of the slots. A field for the search and the order stand on top, the kinds as words under them, then the slots. The gold is only in its slot, and there are no groups. The cross is a round boss on the corner, `js/ui/close-button.js`, generated in the glass and lead of the frame. No help text, no count of slots |
| Title glass | Generated in place of the painted picture, in the colors of seven windows |
| Kinds, search, order, scrolling, dragging | All there. The list fades out at an edge beyond which there is more. The user took groups out. `js/ui/backpack.js` runs `js/ui/inventory.js` of the campaign inside |
| Chosen slot or skill | A glow over a rim of 1 px, blue. The user turned down a plain outline, a metal frame with gems, and a rim of 2 px |

The last change, the thinner rim under the glow (`f415fe3`), was sent to the user, who has not commented on it yet. The same goes for the glass of the title and the steps and grain of the slots: no complaint, no express approval.

Which variants of the backpack were shown, turned down and why: [How the backpack was chosen](UI-STYLE.md#how-the-backpack-was-chosen).

### What is open

1. **Marks on items.** Legendary items have the star, and a coating shines from the lower edge: `star` and `coat` of `createSlot()`. The user asked for them and has yet to judge the look.
2. **Light and dark glass:** decided. Both are made, for the backpack and for the bar of skills. Do not ask which one stays.
3. **Not working on the page:** a click on an item only chooses it, without the menu of actions, and dragging one onto another marks whether they combine but does not combine them. `createBackpack()` hands both on, through `chosen()` and `send()`.
4. **Tests for the new looks** (`planSheet()`, `facets`, `grain`, `lift`, the backpack) wait until the user approves them, as `UI-STYLE.md` asks. `tests/glass-slots.test.js` covers the slots themselves.
5. **The smoked window** (`css/smoked-window.css`, `TITLE_GLASS`) is now used only by **Title of a window**. Whether other windows take the new frame is not decided.
6. **Taking any of this into the campaign** has not been asked for.

### Where things are

| File | What |
|---|---|
| `js/data/glass.js` | Presets: `ITEM_SLOT`, `BRONZE_GLASS`, `SKILL_SLOT`, `TITLE_GLASS`, `DARK_WINDOW`, `LIGHT_WINDOW` |
| `js/ui/glass/tile.js`, `paint.js` | Plans of squares (`planTile`) and sheets (`planSheet`), and how they are painted |
| `js/ui/slot.js`, `css/slot.css` | A slot and its states. The glow of a chosen one is in the CSS |
| `js/ui/glass-plate.js`, `css/glass-plate.css` | Buttons, search field and the list for the order, with the glow of `css/slot.css` |
| `js/ui/backpack.js`, `css/backpack.css`, `js/ui/glass/window.js`, `css/glass-window.css` | The window |
| `js/ui/components/showroom.js` | The entries and sliders of the page |

To see it, run `node tools/dev-server.mjs 8123` and open `http://localhost:8123/ui-components.html?show=backpack` or `?show=skillbar`. Read [UI-STYLE.md](UI-STYLE.md) first, above all its table of rejected looks, and [STAINED-GLASS.md](STAINED-GLASS.md)
for the options of the glass.

One test keeps item glass calm: the brightness behind the picture may not spread by more than 17, as in the painted slots. Dark glass is close to that, at 16 to 17, so more relief, grain or brighter lines need something else to give way.

## The HUD of the campaign, earlier

The HUD refinements place every party portrait, including the local player, in a vertically centered stack on the left during exploration and combat. Portrait cards show health and statuses and can center the camera. The previous bottom-left player portrait was removed.

Skill AP costs now use individual circular indicators centered on each skill tile's lower border. The existing cooldown appearance remains in use.

The minimap is circular and follows the local player. Its square canvas crops the level to a nearby area while keeping the world's proportions. Map clicks account for the viewport offset and displayed canvas size when moving the camera. The ring uses a circular CSS mask and a generated dark metal texture. The active portrait frame uses a separately generated dark metal asset. The gold map texture and gold portrait frame are retained alongside them.

Key files are `js/ui/hud.js` and its parts in `js/ui/hud/`, `js/main.js`, `index.html`, `css/combat-hud.css`, `css/style.css`, and `img/ui/hud/`.

Run `python3 -m http.server 3000` from the repository root and open the game in a WebGL-capable browser. Choose New campaign, Solo, and a hero to inspect the exploration HUD. Run `npm test` for the simulation suite. Check the HUD at desktop and compact sizes, in exploration and combat, and verify minimap clicks when changing the map layout.

The current minimap shows a local crop rather than the whole level. A full-level view or map navigation controls would need a separate design decision. Multiplayer portrait placement and click-to-center should be checked with multiple connected players when working on that flow.
