# Interface guide

The baseline for all interface work: how it looks, how it behaves, and how to build and show it. Read it before making or changing anything the player
clicks or reads.

![A tall menu in a frame of pale opal glass with blue corners. The selected option has a smaller frame of the same kind.](ui-style/menu.jpg)

**The look is stained glass in daylight: a white field to read on, a frame of milky opal glass in pale lead, and a little deep blue where the eye should
go.** The frame carries the ornament. The content stays plain.

[Which look goes where](#which-look-goes-where) · [Rules in short](#rules-in-short) · [Color](#color) · [Type](#type) · [Frames](#frames) ·
[Layout](#layout) · [States](#states) · [Behavior](#behavior) · [Words](#words) · [How to build one](#how-to-build-one) · [Speed](#speed) ·
[Rejected](#rejected-and-what-replaced-it) · [How the backpack was chosen](#how-the-backpack-was-chosen) · [Before showing it](#before-showing-it) · [Not decided yet](#not-decided-yet)

## Which look goes where

The repository holds three looks. Do not mix them inside one element.

| Look | Where | What to do |
|---|---|---|
| **Opal glass**: white field, pale lead, blue | `js/ui/glass/`, `css/glass-menu.css`, `ui-components.html`, and in the campaign the main menu, the loading screen, the backpack and the skill bar | Everything new |
| Dark plum and bronze | The rest of the HUD of the campaign (`css/combat-hud.css`), settings window | Leave it as it is until the user asks to move an element over |
| Parchment | Older panels in `css/style.css` | The same |

The painted pictures of items and skills belong to every look. [ITEM-ART-STYLE.md](ITEM-ART-STYLE.md) says how to paint them. The 3D world has a guide of its own,
[VISUAL-STYLE.md](VISUAL-STYLE.md).

## Rules in short

- **Slots come in dark and in light glass,** for items and for skills. The user decided to make both: build, check and show every change in both, and do not ask which one stays.
1. Text stands on the white field, never on the ornament.
2. One frame per level. A window has a frame and so has the one thing selected in it. Rows, fields and groups inside have none.
3. Deep blue means *selected* or *look here*. It is never the color of ordinary text or of a large area.
4. The smaller or busier an element, the fewer lines in its frame.
5. Everything works by mouse, keyboard and touch.
6. Nothing says something by color alone.
7. Frames come from `dressInGlass()`. Do not draw glass in CSS, in SVG or as an image file. Keep the layers apart: the settings of an element's look are in
   `js/data/glass.js`, the drawing in `js/ui/glass/`, and the module that puts the element together takes the first and calls the second.
8. Every element is on `ui-components.html`, with its states and its settings.

## Color

Contrast is measured against the white field. Text needs at least 4.5, signs and edges that mean something at least 3.

| Role | Color | Contrast | From |
|---|---|---|---|
| Field | `#fefdfe` | | `COLORS.field` in `js/data/glass.js` |
| Text, headings | `#26345f` | 11.9; 10.4 on opal glass | `css/glass-menu.css` |
| Secondary text | `#5d6680` | 5.6 | `ui-components.html` |
| Selected, links, focus ring | `#1f45cf` | 7.4; 5.9 on the blue wash | `css/glass-menu.css` |
| Not available | `#8d94ab` | 3.0, so never for something that must be read | `css/glass-menu.css` |
| Danger, loss | `#b0382a` | 6.0 | panels of the game |
| Gain, healing | `#2e7d32` | 5.1 | panels of the game |
| Gold, price | `#8f6408` | 5.2 | panels of the game |
| Glow under what is selected | `#3f7df066` | | `css/glass-menu.css` |
| Shadow under a window | `#0008` | | `css/glass-menu.css` |

Dark glass (`dark: true`) has these instead, measured against its own field:

| Role | Color | Contrast | From |
|---|---|---|---|
| Field | `#171b2b` | | `NIGHT.field` in `js/data/glass.js` |
| Text | `#e8ecfb` | 14.5 | `css/slot.css` |
| Selected, focus ring | `#8fb4ff` | 8.3 | `css/slot.css` |

- Light and dark are not mixed inside one window.
- The colors of glass and lead are `COLORS` in `js/data/glass.js`. Change them there or with the option `colors`, not with CSS filters.
- Colors of game things have one home each: targets in `js/data/targets.js`, statuses in `js/data/statuses.js`, rarity in `js/data/items.js`. Take them from there. They
  were chosen for dark ground, so on the white field use them for a sign or an edge and not for text.
- When a second style sheet needs one of these values, move it into a CSS variable that both use. Do not copy it a third time.

## Type

| Use | Font | State |
|---|---|---|
| Title and words of the loading screen | Bellwake (`vendor/fonts/bellwake.woff2`), small capitals. It has Latin, Cyrillic, figures and signs | in use |
| Title of the game | Bellwake, small capitals, 50 px, letter spacing .04em | in use |
| Title of a window | Bellwake, small capitals, 28 px | to start from |
| Heading in a window | Bellwake, 19 px | to start from |
| Menu option, button | Bellwake, 24 px in a menu, 17 px elsewhere | menu in use |
| Running text, labels, numbers | `14px/1.35 'Segoe UI', system-ui, sans-serif` | in use |
| Notes, captions | The same at 12 px. Nothing is smaller | in use |

- Always give a fallback: `Bellwake, Georgia, serif`. It has one weight, 400: do not ask for bold, which the browser would only smear. Crimson Text 700 stays in the older looks, plum and parchment.
- Bellwake has Latin with the letters of central Europe and Turkey, Cyrillic, figures and arrows, and no Greek. Names that players type may hold anything: set those in the system font.
- Its digits differ in width. Set numbers that change or stand in columns in the system font with `font-variant-numeric: tabular-nums`.
- Text is dark on light, so it needs no shadow and no outline.

## Frames

[STAINED-GLASS.md](STAINED-GLASS.md) lists every option. This is what to choose.

![Five frames: a tall panel with many lines, a wide window with fewer, a small box, and two buttons.](ui-style/frames.jpg)

| Element | Preset | `detail` | Smallest size |
|---|---|---|---|
| Main menu, title screen, at the left edge and as high as the screen | `MENU_PANEL` | 1 | 300 × 440 |
| Window, dialog | `MENU_PANEL` | .5 | 360 × 260 |
| Small box, tooltip that stays | `MENU_PANEL` | .25 | 260 × 110 |
| Selected option, main button | `MENU_OPTION` | 1 in the menu, else .25 | 180 × 44 |
| Bar, very small button | `MENU_OPTION` | 0 | 120 × 28 |
| Item slot | `ITEM_SLOT` | | 40 × 40; 50 × 50 is usual |
| Skill slot | `SKILL_SLOT` | | 44 × 44; 62 × 62 is usual |
| Title of a smoked window | `TITLE_GLASS` | | 240 × 40; 60 high is usual |
| Progress bar | `part` of `BAR` | | 3 high, its gem 16 × 16; see `js/ui/dawn-screen.js` |
| Portrait, any other square under 200 px | none | | see [Not decided yet](#not-decided-yet) |

![The backpack in dark and in light glass, below with more in it than fits.](ui-style/slots.jpg)

- **Slots are glass all over**, cut into Voronoi cells, and hold a picture, never running text. A key stands on a small plate of the color of the field, a count is plain digits with a halo of that color. Build them with `createSlot()` in
  `js/ui/slot.js`. The tint is the rarity (`RARITY`) or the element (`ELEMENT_COLOR`), and all slots of a kind share one seed.
- **The glass of an item stays behind the item.** The pictures are small and full of detail, and there are many of them: muted color, panes of similar tone, and fine
  grooves instead of bright lead. A groove is no flat line: it goes from dark to a bright lip, lit from the upper left, as in the painted slots. The picture has to be the strongest contrast in the slot.
- **Item glass is cut into flat planes**, so its tone changes in steps, and has a fine grain (`facets`, `grain`). In dark glass it is of middling depth, warm and edged in bronze
  (`BRONZE_GLASS`), so that the slots stand out from the dark field. Empty slots are darker, in the same warm grey.
- **Skill slots keep bright lead and strong color.** Their pictures are bold and few, so they carry it. The difference from item slots is wanted.
- **The backpack is a window of light glass**, `DARK_WINDOW` or `LIGHT_WINDOW` with `css/glass-window.css`: a thin edge that dips to a small star, and a curve in each corner. It has no title: what it is can be seen.
  Build it with `createBackpack()` in `js/ui/backpack.js`, which runs the inventory of the campaign inside: kinds, search, order, scrolling and dragging. What is chosen in it is blue.
- **Content must clear the frame.** `dressInGlass()` gives the element `--glass-x` and `--glass-y`, how far the lead reaches in. Use them as its padding, with a fallback
  for the moment before they are set: `padding: calc(var(--glass-y, 40px) + 12px) var(--glass-x, 40px)`.
- **A wide frame costs width.** Its stars are at the sides: at 720 × 480 and `detail: .5` they take 100 px on the left and on the right, and 27 px at the top. With
  `upright: true` it is the other way round. That suits a large window with a centered title, and leaves too little height in a small one.
- **The seed is part of the design.** Give each kind of element one seed and keep it. A frame that changes on every visit looks like a mistake.
- **Fewer lines before thinner lines.** If a frame looks crowded, lower `detail`. Leave `lead` alone, or the frames on a screen no longer look like one set.
- Leave `smooth` at its default: arches cross the straight lines and sweep on.
- Keep `field` at 1 where there is text. A clear middle is for windows that frame a picture.

## Layout

- Distances are multiples of 4 px: 4 inside a group, 8 between rows, 16 between groups, 24 between blocks.
- **One grid for a whole window.** Its columns are as wide as a slot. In the backpack the slots fill the window from side to side, and rows of buttons
  above and below them end where they do. On top stand a field for the search, always open, and the order; under them the kinds as words; then the slots. Tools are signs in one line style and of one size, on plates of glass. What is on glows like a chosen slot.
- **The cross is a round boss on the upper right corner of the window**, half over its edge, and a piece of the frame: the same opal glass and lead, and the cross of lead too, dark on pale glass. Build it with `createCloseButton()` in `js/ui/close-button.js`. Farther in it does not read as what closes the window.
- **Buttons that do different things stand apart.** What picks the content and what orders it are in different rows, or on different sides of a gap.
- Menus are centered. Running text, forms and lists are aligned to the left, with numbers to the right. Lines of running text stay under about 70 characters.
- Boxes have square corners, as the lead does. Round shapes come from the arches.
- One main action per window. It is at the bottom, and the way out is beside it.
- Set a width such as `min(460px, 94vw)` and a `max-height`, and let the body scroll, not the frame.
- **A list that scrolls fades out where it goes on,** over about 32 px, and has a clear edge where it ends. The fade is a mask, so it suits any glass behind it: see `.inventory-scroll` in `css/backpack.css`.
- The page is narrow or low from `@media (max-width: 760px), (max-height: 500px)`. Use this line, which the HUD uses too. Lower `detail` there before you shrink text.
- Windows are `<dialog>` elements opened with `showModal()`, so they need no `z-index`. For the rest, the campaign has: HUD 5, panels 8, context menu 15, screens 20,
  tooltip 30, loading screen 900.

## States

Every element that can be used has all of these before it is shown.

| State | How it looks |
|---|---|
| Usual | Text `#26345f`, no frame |
| Pointed at | In a menu the same as selected. Elsewhere a light blue ground, `#d2e6ff80` |
| Selected | Text `#1f45cf`, a glass frame with `wash: 1`, a soft blue glow |
| Chosen in a window: a kind, an open list, a field one types in | A plate of glass with the glow of a chosen slot, a little weaker inside for the text. `dressPlate()`, `dressField()` and `createDropMenu()` in `js/ui/glass-plate.js` |
| Selected slot | A glow round it and in the glass from its edge, and a rim of 1 px under that light: blue. No ornament |
| Focused by keyboard | In a menu the same as selected. On a plate or the cross a bright edge with a little light, on a slot `outline: 2px solid #1f45cf; outline-offset: 2px`, all on `:focus-visible` |
| Pressed | 1 px lower, without the glow |
| Not available | Text `#8d94ab`, `disabled` set, and a note that says why |
| Working, empty, failed | A sentence in the place of the content, and what the player can do |

Selection is `aria-current="true"` for the current one of a list, `aria-pressed` for a switch, `checked` for a box. The styles follow these attributes, not a class that
says the same.

## Behavior

- **Keyboard.** Arrows move in a menu and go round at its ends, Enter chooses, Esc closes. Tab reaches everything else in the order in which it is read.
- **Focus** goes into a window when it opens and back to where it was when it closes. `showModal()` does both.
- **Keys of the game rest** while a window is open or someone types: stop `keydown` at the window, as `js/ui/settings-menu.js` does.
- **Touch.** What one taps is at least 44 × 44 px. Nothing may need hovering.
- **Pointer.** Use `cursor: var(--cursor-press, pointer)` and `var(--cursor, default)`. `js/ui/cursors.js` sets them to the pointers of the game, which `js/ui/glass-pointers.js` paints.
- **The right button** belongs to the game. Every page loads `js/ui/no-browser-menu.js` in its head before the title.
- **Motion** answers the player and is short: up to .16 s for a state, .25 s for a window. Animate `opacity` and `transform` only. Turn it off under
  `@media (prefers-reduced-motion: reduce)`.
- **Choices are kept** in `localStorage` under `emberwake.<name>.v1`. Read and write inside `try`, and check what was read: it can be missing, old or broken.

## Words

- Plain words in sentence case: "New campaign", not "NEW CAMPAIGN" or "New Campaign". No full stop on buttons and labels.
- A button says what it does: "Leave the game", not "OK" or "Yes".
- A question says what will be lost: "Leave the game? What happened since the last save is lost."
- An error says what happened and what to do next. No codes, and no blame.
- One name for one thing, the one that `js/data/` uses.

## How to build one

Build it through the adapter in `js/platform/`, never with the DOM or an API of the browser; see "The browser stays behind
the adapter" in `AGENTS.md`. Styles stay in CSS files, by class. Draw on no canvas: what moves over the scene is views that CSS
animates with transforms, as `css/weather.css` does for the weather.

Reuse the helpers that exist, and make a new shared one rather than a copy: `js/platform/view.js` for views, `js/util.js` for `clamp` and
`esc`, and the registered components for anything one clicks. See AGENTS.md.

| Part | Where |
|---|---|
| Element | `js/ui/<name>.js`, or a folder if it has parts. It may use `ui`, `render`, `gameplay` and `data`, but not `net` (`tests/layers.test.js`) |
| Registration | `registerComponent()` of `js/ui/registry.js` at the end of the module, and a line in `js/ui/components.js`. The page and the campaign get it with `createComponent(id, options)` |
| Styles | `css/<name>.css`, all under one class or id of the element |
| Card | An entry in `ELEMENTS` in `js/ui/components/showroom.js`, and the style sheet in the head of `ui-components.html` |
| Settings | A group in `CONTROLS` in the same file, for whatever can be changed |

An element is a function that builds itself, tells what happened through callbacks and cleans up after itself. It knows neither the page nor the network.

```js
// js/ui/question.js
import { MENU_PANEL } from '../data/glass.js';
import { dressInGlass } from './glass/glass.js';

import { ELEMENT, EVENT } from '../platform/enums.js';
import { screenRoot } from '../platform/page.js';
import { createView } from '../platform/view.js';

/** A window with a question. `answers` are { id, title }, and `answered(id)` is called with the one chosen, or with '' after Esc. */
export function askQuestion({ title, text, answers, answered }) {
  const dialog = createView(ELEMENT.DIALOG, { classes: 'question', labelledBy: 'questionTitle' });
  const choose = (id) => { frame.dispose(); dialog.close(); dialog.remove(); answered(id); };
  const button = ({ id, title }) => { const b = createView(ELEMENT.BUTTON, { text: title }); b.onPress(() => choose(id)); return b; };
  dialog.add(createView(ELEMENT.SUBTITLE, { text: title, id: 'questionTitle' }), createView(ELEMENT.PARAGRAPH, { text }),
    createView(ELEMENT.BOX, { classes: 'answers' }, ...answers.map(button)));
  dialog.listen(EVENT.KEY, (key) => {
    key.stop(); // the keys of the game rest meanwhile
    if (key.key === 'Escape') { key.consume(); choose(''); }
  });
  screenRoot().add(dialog);
  dialog.open();
  const frame = dressInGlass(dialog, { ...MENU_PANEL, seed: 4, detail: .5 });
}
```

```css
/* css/question.css */
.question { box-sizing: border-box; width: min(460px, 94vw); min-height: 260px; border: 0; overflow: visible;
  background: linear-gradient(#fefdfe, #fefdfe) center / calc(100% - 4px) calc(100% - 4px) no-repeat; /* until the glass is there */
  padding: calc(var(--glass-y, 40px) + 12px) var(--glass-x, 40px); color: #26345f; font: 14px/1.35 'Segoe UI', system-ui, sans-serif; text-align: center; }
.question[open] { display: flex; flex-direction: column; justify-content: center; gap: 16px; }
.question::backdrop { background: #0006; }
.question h2 { margin: 0; font: small-caps 28px/1.1 Bellwake, Georgia, serif; }
.question p { margin: 0; }
.question .answers { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
.question button { min-height: 44px; padding: 0 16px; border: 0; background: none; color: inherit; font: 17px/1 Bellwake, Georgia, serif; cursor: var(--cursor-press, pointer); }
.question button:hover { background: #d2e6ff80; }
.question button:active { transform: translateY(1px); }
.question button:focus-visible { outline: 2px solid #1f45cf; outline-offset: 2px; }
```

```js
// in ELEMENTS
question: {
  title: 'Question', kind: 'Stained glass', note: 'Asks before something is lost.',
  mount(stage) {
    const ask = () => askQuestion({ title: 'Leave the game?', text: 'What happened since the last save is lost.',
      answers: [{ id: 'stay', title: 'Keep playing' }, { id: 'leave', title: 'Leave the game' }], answered: () => {} });
    stage.append(make('button', { type: 'button', textContent: 'Open the window', onclick: ask }));
  },
},
```

`mount()` may return `{ update(), dispose() }`: the first runs when a setting changes, the second when another element is chosen.

Mind these:

- `dressInGlass()` puts a canvas into the element. `replaceChildren()` or `innerHTML` on that element removes it, so keep changing content in a child.
- The glass comes a moment later than the text. Give the element the color of the field as a ground, a little smaller than itself, as in the example. Otherwise dark text
  stands on whatever is behind.
- An element that is hidden has no size and gets its picture when it is shown.
- An element that is thrown away without `dispose()` leaves its observer behind.

## Speed

[PERFORMANCE.md](PERFORMANCE.md) is about the 3D scene. For the interface:

- A frame is painted once, in a worker. At two pixels per CSS pixel a menu of 460 × 700 takes about .8 s, a window of 420 × 260 about .4 s and a button under .1 s. Make a
  window before it is needed, and do not let the player wait for the glass: the text is there at once.
- Every new size is a new picture, so never animate the width or height of a framed element. Scale it with `transform`.
- Give elements of one kind the same size and options. Small frames that are alike share one picture.
- Use `glassCanvas()` only for a picture to save. It paints on the main thread and stops the page.
- Nothing runs every frame while nothing changes. Write to the page only what is new.
- Images are WebP at twice the size they are shown at, at most.

## Rejected, and what replaced it

Add a line whenever the user turns a look down. Where several variants were weighed, tell the reasons too, as in [How the backpack was chosen](#how-the-backpack-was-chosen).

| Rejected | Instead |
|---|---|
| With few lines, the frame kept the room of the missing ones and stood far from the edge | The rail and the corners draw in as `detail` goes down |
| Straight and curved lines met with a visible break and a lump of lead | One line goes on in the direction of the other. Only points are sharp |
| Arches that bend softly into the straight line, as the default | They cross it and sweep on. The soft way is the option `smooth` |
| Slots cut into triangles (Delaunay), which compete with small pictures | Cells (Voronoi) with one large pane behind the picture. Triangles stay as the option `cut` |
| Item slots with bright lead lines, strong color, panes of different tone and a boxed count: noisy, and the background fought with the picture | Fine grooves, muted and even glass, plain digits: `ITEM_SLOT` |
| Item slots with separators in one flat color: too calm | Grooves that go from dark to a bright lip, and a little more difference between panes |
| The backpack in a decorated opal panel (`MENU_PANEL`) | A thin edge and a plain field: `js/ui/glass/window.js` |
| Dark item slots that were darker than before, smooth and in cold silver: too plain | Lighter, warm glass in bronze, with steps in tone and a fine grain |
| A chosen slot with a plain colored outline: too simple. Then a metal frame with pointed corners and gems: too much | A glow outside and inside, over a rim of 1 px. A white rim of 2 px on top of the glow was too thick |
| Windows with a mosaic of amber cells, rays or a ribbon of panes round them, and a title on a solid band: heavy, thick edges, no fine ornament, nothing like the airy main menu | A thin edge, a few long curves, stars, and the name on the field: `js/ui/glass/window.js` |
| Filters in a column at the side, search and order in a row of their own, slots and the cross each in a place and style of their own | One grid for all, as wide as a slot: see [Layout](#layout) |
| Kinds and tools of the backpack in one row of like buttons: no telling which does what | Kinds and tools in rows of their own |
| An ornament under the name of a window, a help text and a count of slots under the list | No ornament, no help text, no count |
| The kinds as a column inside the window, which pushed the slots to the right, and rows of unlike height | Kinds in a row over or under the slots |
| The kinds on a panel that hangs outside at the edge of the window | The same, inside the frame |
| Blue triangles in the corners of a window, and the gold alone in its lower right corner, or in the title at the left | Pale glass in the corners, blue only in the star; the gold as coins in their slot |
| The cross inside the window, in line with the other buttons | A round boss on the corner |
| A cross on a flat round button drawn in CSS | The same in glass and lead, `planClose()` |
| A scrolling list cut off by a hard line, which makes the items look sliced | It fades out at an edge beyond which there is more |
| Parts of the browser in a window of glass: a line under the chosen kind, a bare field, the `<select>` with its own list, blue outlines | Plates in the glass and lead of the frame, with the glow of a chosen slot: `js/ui/glass-plate.js`. Nothing in a window may look like plain HTML |
| A bar of the loading screen 6 px high | 3 px, with a gem of 16 |
| A backpack without its filters, search and order | The whole inventory. A new look keeps everything a window can do |
| Frames that filled whatever was around their element, so that the whole menu was drawn over on pointing: `dressInGlass()` on an element not yet in the page | The canvas keeps inside its element, and pointing changes only that option |
| The panel of the main menu as a box that floats at the left, with room above and below | A column at the left edge over the whole height, painted at its real size and never stretched |
| Pointers with even triangles of glass, smooth silver and shapes drawn from memory: unlike the reference | Lines traced from `docs/ui-style/pointers.webp`, colors measured in it: `node tools/pointers/fit.mjs` |

## How the backpack was chosen

What was shown on 31 December 2026, in order, what became of it and why. It is here so that the next window starts from the reasons and not from the same mistakes. "User" is what the user said, "ours" is what we concluded and may be wrong.

![Seven earlier forms of the backpack: the smoked window, three light frames, kinds in a column, kinds outside, and signs above.](ui-style/backpack-history.jpg)

**The frame**

| Shown | Outcome | Why |
|---|---|---|
| Smoked window with a glass title | Replaced | User: title and frame do not match the new style |
| Four frames of mosaic: amber cells, rays, a ribbon of panes, filled bands (not in the picture) | Turned down | User: very heavy, thick borders, no fine ornament, a heavy title, while the main menu feels light |
| Crest: two arches that meet under a star | Taken, but lighter | User: likes it most of the three, make it lighter still, between Crest and Thread |
| Wings: a star on either side of the name | Passed over | No reason given |
| Thread: only corners, and a line under the name | Half taken | User: no ornament under the name. Its calm corners went into the frame of today |
| Blue triangles in the corners | Taken out | User: stopped liking them. Ours: they are the strongest color and stand where there is nothing to do |

**Where things stand**

| Shown | Outcome | Why |
|---|---|---|
| Kinds in a column, search and order in a row, slots and cross each by themselves | Turned down | User: scattered, no common grid, the cross in another style and place; it feels like bad UX |
| Kinds and tools as eight like buttons in one row | Turned down | User: no divider, hard to tell what each does. Ours: a grid alone is not enough, groups need a gap or a row of their own |
| Kinds in a column inside, tools above | Turned down | User: the slots fill only half and are pushed to the right, and the kinds do not line up with the rows. Ours: the column took its width from one side only, and a narrow window left a hole beside it |
| Kinds on a panel outside at the edge | Turned down | User: looks awful. Ours: it lined up to the pixel, and still was a second box stuck to the frame |
| A: kinds as signs above, gold and tools below | Passed over | No reason given. Ours: signs without names have to be learned |
| B: search above, kinds with names below | Passed over | User weighed it against C, and gave no reason. Its open field for the search went into C |
| C1: kinds as words above, tools at the left, gold at the right | Passed over | Ours: three small signs and a sum leave a hole between them |
| **C2: the search as an open field, order at its right, kinds as words under it** | **Taken** | User: liked C more, then agreed to C2. Ours: words need no learning, and the top row is full from side to side |

**Smaller parts**

| Part | Tried | Why not, and what now |
|---|---|---|
| Name "Backpack" | In the title | User: perhaps leave it out. Ours: the slots say it already, and its row is free for tools |
| Gold | Lower right; upper left; in the middle under the star | User: does not look good at the lower right, nor at the upper left; from the middle it may go to where the cross was, or go away. Now only as coins in their slot, where the number stood already. The price: the sum is not seen when the coins are scrolled away |
| Marks of the chosen kind, field for the search, list for the order | A line under the word, a field without a frame, a `<select>` | User: standard CSS, elements without styling; they have to glow as the items do and stay in the style of the window. Now plates of glass |
| Button for groups | Beside the order | Out, as the user agreed to. No reason given. Ours: the kinds do nearly the same |
| Help text and "21 / 32 slots" | Under the slots | User: take them out |
| Cross | In line with the buttons, inside | User: too far from the corner, does not read as closing. Now on the corner, in a round button |
| Round button | Flat, in CSS | User: it should have the noise, the edges and the thin lines of the frame. Now generated |

**What to take from it**

1. Hold a new window beside the main menu first. Thin lines, few curves and an empty field are the measure, not how much ornament there is.
2. Lay out the grid before the ornament: slots fill the width and stand in the middle, and all else ends where they do.
3. Then group by what a button does. Like buttons in one row read as one group.
4. Anything beside the slots needs its equal on the other side, or it pushes them away. Rows over and under them do not.
5. Put a control where people look for it, before where the grid has room: the cross belongs on the corner.
6. What the content shows already needs no label, count or help.
7. Every part comes from the same workshop. One flat CSS button beside generated glass is seen at once.
8. Go through every state before showing: chosen, open, typed in, focused, scrolled. At rest a plain `<select>` looks finished.
9. Show two to four variants that differ in one question, live, in both glasses, and with the scrolling list, the search and a narrow window. The hole beside the column showed only when narrow.

## Before showing it

1. Look at it on `ui-components.html` behind each choice of **Behind it**. Night and Light show most mistakes.
2. Try the longest text and the shortest, no entries and a hundred.
3. Go through every state in the table above, by mouse and then by keyboard alone.
4. Check a window of 400 × 800 and one of 1360 × 860, and the picture at 1:1. A reduced picture hides blur and crowded lines.
5. Put it beside the main menu. It should look like the same workshop made both.
6. Run `npm test`, `npx oxlint` and `npx tsc`, and look at the console of the page.
7. Show the user the views before and after, at the same size. New tests come after the user has approved the look.

Do all of this on `ui-components.html`. The campaign is not started for it.

## Not decided yet

Ask the user before settling one of these in passing.

- **Portraits** have no frame yet.
- **Marks of items.** Legendary ones have a star in the corner, and a coating shines up from the lower edge inside the glass. The user asked for the marks but has not judged this look yet.
- **Check boxes and sliders** in opal glass. The settings window has them in plum and bronze.
- **The rest of the HUD.** The skill bar and the backpack are in dark glass (`HUD_DARK` in `js/ui/registry.js`). Portraits, turn order, action points, menu bar and the other panels are as before.
- **Sounds.** The game has none yet.
- **Other languages.** Headings in Bellwake can be Cyrillic. Crimson Text in the older looks cannot.
