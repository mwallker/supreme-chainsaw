// The pointer of the mouse, one for each kind of target (data/targets.js). They are pictures that CSS gives to the browser, so the system draws
// them and they never lag behind the mouse. The plain one is an arrow; the others add a sign to it, and an enemy gets a sword.
import { TARGETS } from '../data/targets.js';

const INK = '#1d1712', BONE = '#f1e4c8', SHADE = '#b79c70';
const line = `stroke="${INK}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"`;
/** The arrow. Its tip is at 2, 2, and that is the point one points with. */
const ARROW = `<path d="M2 2 5 18 9.2 13.8 16.5 13Z" fill="${BONE}" ${line}/><path d="M3.6 4.2 5.9 15 8.6 12.6Z" fill="${SHADE}"/>`;
/** The signs, each in the lower right corner. `c` is the colour of the target. */
const SIGNS = {
  enemy: (c) => `<path d="M2 2 8 4 21.5 17.5 17.5 21.5 4 8Z" fill="#e9edf0" ${line}/><path d="M3.4 3.4 19.5 19.5 17.5 21.2 4.4 7.6Z" fill="#9fabb5"/>
    <path d="M23.5 13.8 25.6 15.9 15.9 25.6 13.8 23.5Z" fill="${c}" ${line}/><path d="M21.6 19.4 27.4 25.2 25.2 27.4 19.4 21.6Z" fill="#7a4a2a" ${line}/><circle cx="27.4" cy="27.4" r="2.6" fill="${c}" ${line}/>`,
  ally: (c) => `${ARROW}<path d="M22 13.5C24 15.2 26.6 15.8 29.5 15.8 29.8 22.5 27.4 27.6 22 30 16.6 27.6 14.2 22.5 14.5 15.8 17.4 15.8 20 15.2 22 13.5Z" fill="${c}" ${line}/><path d="M22 17V26.4M18 20.8H26" fill="none" stroke="${BONE}" stroke-width="2"/>`,
  npc: (c) => `${ARROW}<path d="M17 14.5H28Q30.5 14.5 30.5 17V23Q30.5 25.5 28 25.5H22L17.5 30 18 25.5H17Q14.5 25.5 14.5 23V17Q14.5 14.5 17 14.5Z" fill="${c}" ${line}/><path d="M18.6 20h.1M22.5 20h.1M26.4 20h.1" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`,
  loot: (c) => `${ARROW}<path d="M19.5 18 17.5 14 20.5 15 22.5 13.5 24.5 15 27.5 14 25.5 18C29 20.5 30.5 23.5 30 26.5 29.7 29 27.5 30 22.5 30 17.5 30 15.3 29 15 26.5 14.5 23.5 16 20.5 19.5 18Z" fill="${c}" ${line}/><path d="M19 18.6H26" stroke="#7a4a2a" stroke-width="2.2" stroke-linecap="round"/>`,
  gather: (c) => `${ARROW}<path d="M15.5 29.5C13.5 21 18 14.8 30 14.5 30.2 25 25 30.2 17.8 27.6Z" fill="${c}" ${line}/><path d="M14.5 30.5C17 26 20.5 22 25.5 18.8" fill="none" ${line}/>`,
  use: (c) => `${ARROW}<path d="M20.6 14H23.4L24 16.4 26.1 17.3 28.2 16 30 17.8 28.7 19.9 29.6 22 32 22.6 32 22.6 29.6 24 28.7 26.1 30 28.2 28.2 30 26.1 28.7 24 29.6 23.4 32H20.6L20 29.6 17.9 28.7 15.8 30 14 28.2 15.3 26.1 14.4 24 12.4 23.4V20.6L14.4 20 15.3 17.9 14 15.8Z" transform="translate(1.6 1.6) scale(.92)" fill="${c}" ${line}/><circle cx="21.9" cy="22.4" r="3" fill="${INK}"/>`,
  break: (c) => `${ARROW}<path d="M20.2 20 23 22.2 17 30 14.2 27.8Z" fill="#8a5a34" ${line}/><path d="M17.6 13.6 30.4 23.4 27 27.6 14.2 17.8Z" transform="translate(0 -1)" fill="${c}" ${line}/>`,
  hazard: (c) => `${ARROW}<path d="M22 13.6 30.6 29.4H13.4Z" fill="${c}" ${line}/><path d="M22 19V24M22 26.9v.1" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`,
};
const picture = (drawing) => `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${drawing.replace(/\s+/g, ' ')}</svg>`;
/** While one aims: too far away, or something is in between. A grey arrow with a barred circle, whatever the target is. */
export const OUT_OF_REACH = 'out-of-reach';
const BARRED = `${ARROW.replace(BONE, '#b4b1ab').replace(SHADE, '#85817a')}<circle cx="22.5" cy="22.5" r="6.2" fill="none" stroke="${INK}" stroke-width="5.6"/><path d="M18.2 18.2 26.8 26.8" stroke="${INK}" stroke-width="5.6"/>
    <circle cx="22.5" cy="22.5" r="6.2" fill="none" stroke="#d9d4ca" stroke-width="2.6"/><path d="M18.2 18.2 26.8 26.8" stroke="#d9d4ca" stroke-width="2.6"/>`;
/** The pictures by kind of target, OUT_OF_REACH, and `plain` for all else. */
export const CURSORS = { plain: picture(`<g transform="translate(-.5 -.5) scale(1.25)">${ARROW}</g>`), ...Object.fromEntries(Object.entries(TARGETS).map(([kind, { color }]) => [kind, picture(SIGNS[kind](color))])), [OUT_OF_REACH]: picture(BARRED) };
const css = (kind, otherwise) => `url("data:image/svg+xml,${encodeURIComponent(CURSORS[kind])}") 2 2, ${otherwise}`;

let styled = false;
/** Gives the page its pointers, once. Text fields keep the usual bar. */
export function styleCursors() {
  if (styled) return;
  styled = true;
  const style = document.createElement('style'), plain = css('plain', 'default');
  style.textContent = `:root { --cursor: ${plain}; --cursor-press: ${css('plain', 'pointer')}; cursor: var(--cursor); }
:where(button, select, summary, label, input:is([type=range], [type=checkbox], [type=radio], [type=color])) { cursor: var(--cursor-press); }
${Object.keys(CURSORS).filter((kind) => kind !== 'plain').map((kind) => `canvas[data-target=${kind}] { cursor: ${css(kind, 'pointer')}; }`).join('\n')}`;
  document.head.append(style);
}
/**
 * Returns set(kind), which says what lies under the pointer on `canvas`: one of TARGET, OUT_OF_REACH, or null. Styles written on the canvas itself come
 * first, such as the cross of the road editor.
 */
export function mountCursors(canvas) {
  styleCursors();
  delete canvas.dataset.target;
  let now = null;
  return (kind) => {
    if (kind === now) return;
    now = kind;
    if (kind) canvas.dataset.target = kind; else delete canvas.dataset.target;
  };
}
