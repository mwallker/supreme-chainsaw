// The editor of the pointers on the interface page: every pointer with its sign, and controls for the layers, the places and the sizes.
import { TARGETS } from '../../data/targets.js';
import { paintPointer, pointerPicture, POINTER_SIZE, POINTERS, SIGNS, signOf } from '../glass-pointers.js';
import { checkedChoices, keepChoices, LIMITS, readChoices, SIZES } from '../pointer-choices.js';

const make = (tag, props = {}, ...children) => { const el = Object.assign(document.createElement(tag), props); el.append(...children); return el; };
const nameOf = (kind) => TARGETS[kind]?.n ?? (kind === 'plain' ? 'All else' : 'Out of reach');
const button = (textContent, onclick) => make('button', { type: 'button', textContent, onclick });
const LARGE = 192;

function draw(canvas, kind, side, choices) {
  Object.assign(canvas, { width: side, height: side });
  canvas.getContext('2d').putImageData(new ImageData(paintPointer(kind, side, choices).pixels, side, side), 0, 0);
  return canvas;
}
function download(canvas, name) {
  canvas.toBlob((blob) => {
    const link = make('a', { href: URL.createObjectURL(blob), download: name });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });
}

/** Puts the pointers on `stage` and their controls into `panel`. Every change is kept at once. */
export function pointerEditor(stage, panel) {
  let choices = readChoices(), chosen = SIGNS[0], wait = 0;
  const board = make('div', { className: 'gallery pointer-board' }), large = make('canvas', { className: 'pointer-large', width: LARGE, height: LARGE });
  const cards = POINTERS.map((kind) => {
    const picture = make('img', { alt: '' }), card = make('figure', {}, picture, make('figcaption', { textContent: nameOf(kind) }));
    if (SIGNS.includes(kind)) Object.assign(card, { tabIndex: 0, onclick: () => choose(kind), onkeydown: (ev) => { if (ev.key === 'Enter') choose(kind); } });
    board.append(card);
    return { kind, card, picture };
  });
  stage.append(make('div', { className: 'pointer-editor' }, large, board));

  const size = make('select', { onchange: () => change({ size: +size.value }) }, ...SIZES.map((v) => new Option(`${v} px`, v)));
  const which = make('select', { onchange: () => choose(which.value) }, ...SIGNS.map((kind) => new Option(nameOf(kind), kind)));
  const layer = make('select', { onchange: () => changeSign({ over: layer.value === 'over' }) }, new Option('Under the arrow', 'under'), new Option('Over the arrow', 'over'));
  const slider = (title, limits, set) => {
    const input = make('input', { type: 'range', min: limits[0], max: limits[1], step: 1, ariaLabel: title, oninput: () => set(input.valueAsNumber) }), output = make('output');
    return { row: make('label', {}, title, output, input), show(value, unit = '') { input.value = value; output.value = value + unit; } };
  };
  const arrow = slider('Arrow size', LIMITS.arrow, (v) => change({ arrow: v }));
  const x = slider('Move right', LIMITS.x, (v) => changeSign({ x: v })), y = slider('Move down', LIMITS.y, (v) => changeSign({ y: v })), scale = slider('Sign size', LIMITS.size, (v) => changeSign({ size: v }));
  const code = make('textarea', { rows: 8, spellcheck: false, ariaLabel: 'Parameters' }), status = make('p', { role: 'status' });

  /** All pointers side by side in their own size, at twice the dots. */
  function sheet() {
    const side = (choices.size ?? POINTER_SIZE) * 2, canvas = make('canvas', { width: side * POINTERS.length, height: side }), into = canvas.getContext('2d');
    POINTERS.forEach((kind, i) => into.drawImage(draw(make('canvas'), kind, side, choices), i * side, 0));
    return canvas;
  }
  const box = (title, ...children) => make('details', { open: true }, make('summary', { textContent: title }), ...children);
  panel.replaceChildren(
    box('All pointers', make('label', {}, 'Size in the game', size), arrow.row),
    box('Sign', make('label', {}, 'Of', which), make('label', {}, 'Layer', layer), x.row, y.row, scale.row,
      make('div', { className: 'buttons' }, button('Layer and size for all signs', () => {
        const { over, size: s } = signOf(chosen, choices);
        change({ signs: Object.fromEntries(SIGNS.map((kind) => [kind, { ...signOf(kind, choices), over, size: s }])) });
      }), button('Reset this sign', () => { const signs = { ...choices.signs }; delete signs[chosen]; change({ signs }); }))),
    box('Keep', make('div', { className: 'buttons' },
      button('Save this as PNG', () => download(draw(make('canvas'), chosen, 256, choices), `pointer-${chosen}.png`)),
      button('Save all as PNG', () => download(sheet(), 'pointers.png')),
      button('Reset all', () => { choices = {}; keepChoices(choices); show(); })),
    make('h3', { textContent: 'Parameters' }), code,
    make('div', { className: 'buttons' }, button('Apply the text', () => {
      let data;
      try { data = JSON.parse(code.value); } catch { status.textContent = 'This text cannot be read.'; return; }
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
  function later() { showControls(); clearTimeout(wait); wait = setTimeout(show, 60); }
  function showControls() {
    const own = signOf(chosen, choices);
    size.value = choices.size ?? POINTER_SIZE;
    which.value = chosen;
    layer.value = own.over ? 'over' : 'under';
    arrow.show(choices.arrow ?? 100, '%'); x.show(own.x); y.show(own.y); scale.show(own.size, '%');
    code.value = JSON.stringify(choices, null, 1);
    status.textContent = 'Saved in this browser. The game takes it when its page is loaded again.';
  }
  function show() {
    showControls();
    const px = choices.size ?? POINTER_SIZE;
    draw(large, chosen, LARGE * 2, choices);
    for (const { kind, card, picture } of cards) {
      const made = pointerPicture(kind, px, choices);
      Object.assign(picture, { src: made.sharp, width: px, height: px });
      card.style.cursor = made.css('auto');
      card.ariaCurrent = String(kind === chosen);
    }
    stage.style.cursor = pointerPicture('plain', px, choices).css('auto');
  }
  show();
  return { dispose() { clearTimeout(wait); stage.style.cursor = ''; } };
}
