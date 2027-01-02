// Weather on screen: a light overlay of styled layers, css/weather.css, (rain, snow, fog, heat haze) above the 3D view, and a chip under the minimap
// that says what the sky is doing and which way the wind blows. It only reads the world state; the sim owns the weather.
import { weatherAt, windAt, WX } from '../gameplay/weather.js';
import { lightingOf } from '../gameplay/daytime.js';
import { createView } from '../platform/view.js';
import { findById } from '../platform/page.js';
import { everyFrame } from '../platform/time.js';
import { ELEMENT } from '../platform/enums.js';
import { clamp } from '../util.js';

/** Text for the weather chip and its tooltip. */
export function weatherSummary(state) {
  const kind = weatherAt(state), w = WX[kind], wind = windAt(state), light = lightingOf(state);
  const windText = wind.str ? `${wind.name} from the ${wind.from}` : 'Calm';
  return {
    kind, wind,
    chip: `${w.i} ${light.n} · ${w.n}${wind.str ? ` · 💨 ${wind.from}${wind.str > 1 ? '!' : ''}` : ''}`,
    tip: `${light.n}, ${w.n}. Wind: ${windText}. ${w.d}${wind.str ? ' Wind carries smoke, steam and fire downwind and spoils ranged shots in a gale.' : ''}`,
  };
}

/** How wide a tile of css/weather.css is, and the most that the rain leans, in degrees. */
const TILE = 400, LEAN = 20;

let current = null;
export function initWeather(view, renderer) {
  current?.destroy(); // entering a game again replaces the old overlay
  const chip = createView(ELEMENT.BOX, { id: 'wxchip' });
  findById('topright')?.add(chip);
  const sky = createView(ELEMENT.BOX, { id: 'wxfx' }, ...['wx-wash', 'wx-far', 'wx-near'].map((classes) => createView(ELEMENT.BOX, { classes })));
  findById('view').after(sky);
  let shown = '', moved = '', falling = 'clear'; // what falls stays while it fades away

  const stop = everyFrame(() => {
    const S = view.state;
    if (!S?.levelInfo) return;
    const sum = weatherSummary(S), { kind, wind } = sum;
    if (sum.chip !== shown) { shown = sum.chip; chip.setText(sum.chip).setData('tip', sum.tip); }
    const yaw = renderer.cam?.yaw ?? 0;
    const lean = wind.str * (wind.dx * Math.cos(yaw) - wind.dz * Math.sin(yaw)) * 0.25; // screen-space slant
    const angle = clamp(Math.round(-Math.atan(lean) * 180 / Math.PI), -LEAN, LEAN);
    const speed = (kind === 'dust' ? 300 : 30) * (0.6 + wind.str * 0.5) + lean * 80, drift = (TILE / Math.max(20, Math.abs(speed))).toFixed(1);
    if (kind !== 'clear') falling = kind;
    const next = `${kind} ${falling} ${angle} ${drift} ${speed < 0}`;
    if (next === moved) return; // nothing is written while nothing changes
    moved = next;
    sky.setData('kind', falling).setClass('on', kind !== 'clear').setStyle('--lean', `${angle}deg`).setStyle('--drift', `${drift}s`).setStyle('--way', speed < 0 ? 'reverse' : 'normal');
  });
  return (current = { destroy() { stop(); sky.remove(); chip.remove(); } });
}
