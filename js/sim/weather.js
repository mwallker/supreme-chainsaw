// Weather and wind (Phase D). Pure functions of (state): the host and every client compute the same answer from
// the level's seed, the minutes spent in the level, its light and its weather list, so nothing extra has to be replicated.
//   weatherAt(state) -> 'clear' | 'rain' | 'storm' | 'snow' | 'fog' | 'heat'
//   windAt(state)    -> { dx, dz, str (0 calm, 1 breeze, 2 gale), name, from }
// The first entry of a level's list is the weather it opens with (for its first 90 minutes). Tests (and debugging) can pin either with `state.wx = 'rain'` or `state.wx = { kind: 'rain', wind: {...} }`.
import { PHASE, WEATHER } from '../data/enums.js';
import { hash } from '../rng.js';
import { phaseOf } from './light.js';

export const WX = {
  clear: { n: 'Clear', i: '☀', d: 'Fine weather.' },
  rain: { n: 'Rain', i: '🌧', d: 'Rain douses fire, soaks everyone and fills the hollows with puddles.' },
  storm: { n: 'Thunderstorm', i: '⛈', d: 'Rain and a gale. Lightning picks out the metal-clad, the wet and the tall.' },
  snow: { n: 'Snow', i: '❄', d: 'Snow freezes puddles and smothers fire.' },
  fog: { n: 'Fog', i: '🌫', d: 'Mist limits how far anyone can see.' },
  heat: { n: 'Dry heat', i: '🔥', d: 'Parched grass: fire spreads faster and puddles dry up.' },
  ash: { n: 'Ashfall', i: '🌋', d: 'Grey ash drifts down and blinds anyone caught in the open.' },
  dust: { n: 'Sandstorm', i: '🏜', d: 'Wind-driven sand blinds anyone in the open, buries puddles and dries everything out.' },
};
export const WIND_NAMES = ['Calm', 'Breeze', 'Gale'];
const COMPASS = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE']; // +x is east, +z is south
export const WEATHER_BLOCK = 180; // game minutes a spell of weather lasts
const WIND_BLOCK = 120;
/** `state.time` at the start of a level. It counts the minutes from there on, for spells of weather and wind and for quests. How light it is does not depend on it. */
export const START_TIME = 9 * 60;
const minuteOf = (state) => state.time ?? START_TIME;

export function weatherAt(state) {
  if (state.wx) return state.wx.kind ?? state.wx;
  const list = state.levelInfo?.weather;
  if (!list?.length) return WEATHER.CLEAR;
  const time = minuteOf(state), open = state.levelInfo?.wxOpen;
  if (open && time >= open[1] && time < open[1] + WEATHER_BLOCK / 2) return open[0]; // the level opens under the sky its author chose
  let kind = list[Math.floor(hash(Math.floor(time / WEATHER_BLOCK) * 7919 + 13, (state.seed | 0) * 31 + 5, 7) * list.length)];
  const ph = phaseOf(state);
  if (kind === WEATHER.CLEAR && ph === PHASE.DAWN) kind = WEATHER.FOG; // dew and morning mist
  if ((kind === WEATHER.HEAT || kind === WEATHER.DUST) && (ph === PHASE.NIGHT || ph === PHASE.DAWN)) kind = WEATHER.CLEAR; // the heat breaks after dark
  return kind;
}

const CALM = { dx: 0, dz: 0, str: 0, name: WIND_NAMES[0], from: '' };
export function windAt(state) {
  if (state.gust && (state.round ?? 0) <= state.gust.r) return { dx: state.gust.dx, dz: state.gust.dz, str: 2, name: WIND_NAMES[2], from: state.gust.from || '' }; // a Gust skill turns the wind for a few rounds
  if (state.wx) return state.wx.wind || CALM; // pinned weather has the wind it says, or none
  const kind = weatherAt(state), blk = Math.floor(minuteOf(state) / WIND_BLOCK), seed = state.seed | 0;
  const r = hash(blk * 7919 + 29, seed * 31 + 3, 13);
  let str = r < 0.35 ? 0 : hash(blk * 7919 + 41, seed * 31 + 7, 31) < 0.78 ? 1 : 2;
  if (kind === WEATHER.STORM) str = 2;
  else if (kind === WEATHER.RAIN || kind === WEATHER.ASH) str = Math.max(str, 1);
  else if (kind === WEATHER.DUST) str = Math.max(str, 2);
  else if (kind === WEATHER.FOG) str = 0;
  else if (kind === WEATHER.SNOW) str = Math.min(str, 1);
  const i = Math.floor(hash(blk * 7919 + 53, seed * 31 + 11, 17) * 8), a = (i * Math.PI) / 4;
  return str ? { dx: Math.cos(a), dz: Math.sin(a), str, name: WIND_NAMES[str], from: COMPASS[(i + 4) % 8] } : CALM;
}

/** What the time of day of the location changes: fire runs hotter by day, frost lingers at night, dawn dew damps the grass. */
export function dayFactors(state) {
  if (state.wx && !state.wx.day) return { fire: 1, ice: 1, dry: 1 }; // pinned weather is time-neutral unless it asks for `day: true`
  const ph = phaseOf(state);
  return ph === PHASE.DAY ? { fire: 1.25, ice: 1.2, dry: 1.15 }
    : ph === PHASE.DAWN ? { fire: 0.6, ice: 1, dry: 0.8 }
    : ph === PHASE.DUSK ? { fire: 1, ice: 1, dry: 1 }
    : { fire: 0.8, ice: 0.7, dry: 0.85 };
}
const FIRE_BY_WEATHER = { clear: 1, rain: 0.3, storm: 0.25, snow: 0.5, fog: 0.8, heat: 1.5, ash: 1, dust: 1.2 };
const DRY_BY_WEATHER = { clear: 1, rain: 0.5, storm: 0.5, snow: 0.4, fog: 0.8, heat: 1.6, ash: 1.2, dust: 1.8 };
const ICE_BY_WEATHER = { clear: 1, rain: 1.3, storm: 1.3, snow: 0.5, fog: 1, heat: 1.6, ash: 1, dust: 1.5 };
/** Multipliers applied to fire spread, evaporation and ice melt right now (weather x time of day). */
export function climate(state) {
  const w = weatherAt(state), d = dayFactors(state);
  return { weather: w, fire: FIRE_BY_WEATHER[w] * d.fire, dry: DRY_BY_WEATHER[w] * d.dry, ice: ICE_BY_WEATHER[w] * d.ice };
}
/** Fire spreads further downwind and less upwind: factor for flames moving along (dx, dz). */
export function windBias(wind, dx, dz) {
  if (!wind.str) return 1;
  const len = Math.hypot(dx, dz) || 1;
  return Math.max(0.3, 1 + 0.6 * wind.str * ((wind.dx * dx + wind.dz * dz) / len));
}
/** Does this weather blot out the sun (so the ambient light is capped at dim)? */
export const darkensDay = (kind) => kind === WEATHER.FOG || kind === WEATHER.STORM || kind === WEATHER.ASH;
