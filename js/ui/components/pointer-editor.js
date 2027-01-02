// The editor of the pointers on the interface page: every pointer with its sign, and controls for the layers, the places and the sizes.
import { TARGETS } from '../../data/targets.js';
import { paintPointer, pointerPicture, POINTER_SIZE, POINTERS, SIGNS, signOf } from '../glass-pointers.js';
import { checkedChoices, keepChoices, LIMITS, readChoices, SIZES } from '../pointer-choices.js';
import { delayed } from '../../platform/time.js';
import { ELEMENT, EVENT } from '../../platform/enums.js';
import { createView, wrap } from '../../platform/view.js';
import { canvasBlob, canvasRow, paintPixels } from '../../platform/canvas.js';
import { download } from '../tools/download.js';

const nameOf = (kind) => TARGETS[kind]?.n ?? (kind === 'plain' ? 'All else' : 'Out of reach');
const box = (classes, ...children) => createView(ELEMENT.BOX, { classes }, ...children);
const label = (...children) => createView(ELEMENT.LABEL, {}, ...children);
function button(text, press) {
  const view = createView(ELEMENT.BUTTON, { text });
  view.onPress(press);
  return view;
}
function list(options, changed) {
  const view = createView(ELEMENT.SELECT, { options });
  view.listen(EVENT.CHANGE, () => changed(view.value));
  return view;
}
const LARGE = 192;

const draw = (canvas, kind, side, choices) => paintPixels(canvas, { width: side, height: side, data: paintPointer(kind, side, choices).pixels });
const newCanvas = () => createView(ELEMENT.CANVAS);
const savePicture = async (canvas, name) => download(await canvasBlob(canvas), name);

/** Puts the pointers on `stage` and their controls into `panel`. Every change is kept at once. */
export function pointerEditor(stage, panel) {
  let choices = readChoices(), chosen = SIGNS[0];
  const soon = delayed(() => show()), room = wrap(stage);
  const board = box('gallery pointer-board'), large = createView(ELEMENT.CANVAS, { classes: 'pointer-large' });
  const cards = POINTERS.map((kind) => {
    const picture = createView(ELEMENT.IMAGE, { alt: '' }), card = createView(ELEMENT.FIGURE, {}, picture, createView(ELEMENT.CAPTION, { text: nameOf(kind) }));
    if (SIGNS.includes(kind)) {
      card.set({ tabStop: true });
      card.onPress(() => choose(kind));
      card.listen(EVENT.KEY, (key) => { if (key.key === 'Enter') choose(kind); });
    }
    board.add(card);
    return { kind, card, picture };
  });
  room.add(box('pointer-editor', large, board));

  const size = list(SIZES.map((v) => [v, `${v} px`]), (value) => change({ size: +value }));
  const which = list(SIGNS.map((kind) => [kind, nameOf(kind)]), (value) => choose(value));
  const layer = list([['under', 'Under the arrow'], ['over', 'Over the arrow']], (value) => changeSign({ over: value === 'over' }));
  const slider = (title, limits, set) => {
    const input = createView(ELEMENT.RANGE, { min: limits[0], max: limits[1], step: 1, label: title }), output = createView(ELEMENT.OUTPUT);
    input.listen(EVENT.INPUT, () => set(input.number));
    return { row: label(title, output, input), show(value, unit = '') { input.set({ value }); output.set({ value: value + unit }); } };
  };
  const arrow = slider('Arrow size', LIMITS.arrow, (v) => change({ arrow: v }));
  const x = slider('Move right', LIMITS.x, (v) => changeSign({ x: v })), y = slider('Move down', LIMITS.y, (v) => changeSign({ y: v })), scale = slider('Sign size', LIMITS.size, (v) => changeSign({ size: v }));
  const code = createView(ELEMENT.TEXT_AREA, { rows: 8, verbatim: true, label: 'Parameters' }), status = createView(ELEMENT.PARAGRAPH, { role: 'status' });

  /** All pointers side by side in their own size, at twice the dots. */
  function sheet() {
    const side = (choices.size ?? POINTER_SIZE) * 2;
    return canvasRow(POINTERS.map((kind) => draw(newCanvas(), kind, side, choices)), side);
  }
  const group = (title, ...children) => createView(ELEMENT.DETAILS, { open: true }, createView(ELEMENT.SUMMARY, { text: title }), ...children);
  wrap(panel).clear().add(
    group('All pointers', label('Size in the game', size), arrow.row),
    group('Sign', label('Of', which), label('Layer', layer), x.row, y.row, scale.row,
      box('buttons', button('Layer and size for all signs', () => {
        const { over, size: s } = signOf(chosen, choices);
        change({ signs: Object.fromEntries(SIGNS.map((kind) => [kind, { ...signOf(kind, choices), over, size: s }])) });
      }), button('Reset this sign', () => { const signs = { ...choices.signs }; delete signs[chosen]; change({ signs }); }))),
    group('Keep', box('buttons',
      button('Save this as PNG', () => savePicture(draw(newCanvas(), chosen, 256, choices), `pointer-${chosen}.png`)),
      button('Save all as PNG', () => savePicture(sheet(), 'pointers.png')),
      button('Reset all', () => { choices = {}; keepChoices(choices); show(); })),
    createView(ELEMENT.HEADING, { text: 'Parameters' }), code,
    box('buttons', button('Apply the text', () => {
      let data;
      try { data = JSON.parse(code.value); } catch { status.setText('This text cannot be read.'); return; }
      choices = checkedChoices(data);
      keepChoices(choices);
      show();
    })), status));

  function change(part) {
    choices = checkedChoices({ ...choices, size: choices.size ?? POINTER_SIZE, ...part });
    keepChoices(choices);
    later();
  }
  function changeSign(part) { change({ signs: { ...choices.signs, [chosen]: { ...signOf(chosen, choices), ...part } } }); }
  function choose(kind) { chosen = kind; show(); }
  /** Painting takes a moment, so a dragged slider is followed once it pauses. */
  function later() { showControls(); soon.in(60); }
  function showControls() {
    const own = signOf(chosen, choices);
    size.set({ value: choices.size ?? POINTER_SIZE });
    which.set({ value: chosen });
    layer.set({ value: own.over ? 'over' : 'under' });
    arrow.show(choices.arrow ?? 100, '%'); x.show(own.x); y.show(own.y); scale.show(own.size, '%');
    code.set({ value: JSON.stringify(choices, null, 1) });
    status.setText('Saved in this browser. The game takes it when its page is loaded again.');
  }
  function show() {
    showControls();
    const px = choices.size ?? POINTER_SIZE;
    draw(large, chosen, LARGE * 2, choices);
    for (const { kind, card, picture } of cards) {
      const made = pointerPicture(kind, px, choices);
      picture.set({ src: made.sharp }).setStyle('width', `${px}px`).setStyle('height', `${px}px`);
      card.setStyle('cursor', made.css('auto')).set({ current: kind === chosen });
    }
    room.setStyle('cursor', pointerPicture('plain', px, choices).css('auto'));
  }
  show();
  return { dispose() { soon.cancel(); room.setStyle('cursor', ''); } };
}
