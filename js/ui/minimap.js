// The minimap: the land around the player's character as a picture of its cells, with marks over it. It knows no game: it is shown what it is given.
// The looks are in css/minimap.css; nothing is drawn on a canvas of its own.
import { ELEMENT, EVENT } from '../platform/enums.js';
import { createView } from '../platform/view.js';
import { pixelsUrl } from '../platform/canvas.js';
import { COMPONENT, MARK } from './enums.js';
import { registerComponent } from './registry.js';

const SIZE = 200; // the units of the minimap across, whatever it is on the screen
const DOT = { [MARK.CHECKPOINT]: 4, [MARK.EXIT]: 5, [MARK.ENEMY]: 3, [MARK.BOSS]: 3, [MARK.PERSON]: 3, [MARK.CAMP]: 9, [MARK.LAIR]: 12, [MARK.QUEST]: 7, [MARK.PLAYER]: 5, [MARK.SELF]: 7 };
const percent = (share) => `${(share * 100).toFixed(2)}%`;

/**
 * `pressed({ x, y })` is told the cell that was pressed. Returns `{ view, map, show }`: `map({ width, height, row, color })` takes the land, where `row`
 * is how high a row of cells is to the width of one and `color(i)` is '#rrggbb' of a cell, and `show({ focus, marks, camera })` what is over it:
 * the cell to keep in the middle, marks `{ x, y, kind, color }` of MARK in cells, and the circle the camera looks at `{ x, y, rx, ry }`.
 */
function createMinimap({ pressed } = {}) {
  const ground = createView(ELEMENT.IMAGE, { classes: 'mm-ground', alt: '', draggable: false });
  const camera = createView(ELEMENT.BOX, { classes: 'mm-camera' });
  const world = createView(ELEMENT.BOX, { classes: 'mm-world' }, ground, camera);
  const view = createView(ELEMENT.BOX, { classes: 'minimap', role: 'img', label: 'Map' }, world);
  const dots = []; // kept, so that a picture of the same marks makes nothing new
  let land = null, left = 0, top = 0;

  view.listen(EVENT.PRESS, ({ x, y }) => {
    if (!land) return;
    const at = view.bounds();
    pressed?.({ x: Math.round((((x - at.left) * SIZE) / at.width + left) / land.cell), y: Math.round((((y - at.top) * SIZE) / at.height + top) / (land.cell * land.row)) });
  });

  return {
    view,
    map({ width, height, row, color }) {
      const data = new Uint8ClampedArray(width * height * 4);
      for (let i = 0; i < width * height; i++) {
        const c = parseInt(color(i).slice(1), 16);
        data[i * 4] = (c >> 16) & 255; data[i * 4 + 1] = (c >> 8) & 255; data[i * 4 + 2] = c & 255; data[i * 4 + 3] = 255;
      }
      const cell = Math.max(SIZE / width, SIZE / (height * row));
      land = { width, height, row, cell, across: width * cell, down: height * row * cell };
      ground.set({ src: pixelsUrl({ width, height, data }) });
      world.setStyle('width', percent(land.across / SIZE)).setStyle('height', percent(land.down / SIZE));
    },
    show({ focus, marks, camera: look }) {
      if (!land) return;
      const { width, height, row, cell, across, down } = land;
      left = Math.max(0, Math.min(across - SIZE, focus.x * cell - SIZE / 2));
      top = Math.max(0, Math.min(down - SIZE, focus.y * cell * row - SIZE / 2));
      world.setStyle('left', percent(-left / SIZE)).setStyle('top', percent(-top / SIZE));
      camera.setStyle('left', percent(look.x / width)).setStyle('top', percent(look.y / height)).setStyle('width', percent((2 * look.rx) / width)).setStyle('height', percent((2 * look.ry) / height));
      marks.forEach((mark, i) => {
        let dot = dots[i];
        if (!dot) world.add(dot = dots[i] = createView(ELEMENT.MARK));
        dot.set({ classes: `mm-mark ${mark.kind}` }).setStyle('left', percent(mark.x / width)).setStyle('top', percent(mark.y / height))
          .setStyle('width', percent(DOT[mark.kind] / across)).setStyle('--mark', mark.color || '');
      });
      for (const dot of dots.splice(marks.length)) dot.remove();
    },
  };
}

registerComponent(COMPONENT.MINIMAP, createMinimap);
