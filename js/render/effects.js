// The library of effects, by name. An effect is a handler of fx.js with its settings, and knows nothing of skills:
// data/casts.js names the ones an ability uses, and the playground plays each on its own.
import { ELEMENT } from '../data/enums.js';
import { FX, REACTION } from '../gameplay/enums.js';
import { ELEMENT_COLOR as EC } from '../gameplay/elements.js';

export const EFFECTS = {
  // ---- from one place to another
  arrow: { n: 'Arrow', type: FX.PROJ, c: '#ddd' },
  'fire-arrow': { n: 'Fire arrow', type: FX.PROJ, c: EC.fire },
  'fire-bolt': { n: 'Fire bolt', type: FX.PROJ, c: EC.fire, big: true },
  'poison-glob': { n: 'Poison glob', type: FX.PROJ, c: EC.poison },
  'healing-mote': { n: 'Healing mote', type: FX.PROJ, c: '#ff8fb1' },
  'thorn-seed': { n: 'Thorn seed', type: FX.PROJ, c: '#7cc35a' },
  thrown: { n: 'Thrown flask', type: FX.THROW, c: '#b98650' },
  lightning: { n: 'Lightning', type: FX.BOLT, c: '#fff59a' },
  'frost-ray': { n: 'Frost ray', type: FX.BEAM, element: ELEMENT.FROST, c: '#bfefff' },
  'wind-gust': { n: 'Gust of wind', type: FX.BEAM, element: ELEMENT.WIND, c: '#dff1ff' },
  // ---- in one place
  slash: { n: 'Slash', type: FX.SWING },
  hit: { n: 'Hit flash', type: FX.HIT },
  splash: { n: 'Splash', type: FX.SPLASH, c: '#7ab8e8' },
  explosion: { n: 'Explosion', type: FX.BOOM, element: ELEMENT.EXPLOSION, variant: ELEMENT.FIRE, r: 2 },
  'poison-explosion': { n: 'Poison explosion', type: FX.BOOM, element: ELEMENT.EXPLOSION, variant: ELEMENT.POISON, r: 2 },
  'frost-nova': { n: 'Frost nova', type: FX.BOOM, element: ELEMENT.FROST, c: '#bfefff', r: 1 },
  'wind-ring': { n: 'Ring of wind', type: FX.BOOM, element: ELEMENT.WIND, c: '#dff1ff', r: 2 },
  'earth-burst': { n: 'Earth burst', type: FX.BOOM, element: ELEMENT.EARTH, c: EC.earth, r: 1 },
  'life-ring': { n: 'Ring of life', type: FX.BOOM, element: ELEMENT.NATURE, c: EC.poison, r: 2 },
  rain: { n: 'Rain shower', type: FX.RAIN, r: 2 },
  quake: { n: 'Quake', type: FX.SHAKE, p: 5 },
  steam: { n: 'Steam', type: FX.REACT, element: ELEMENT.FIRE, reaction: REACTION.STEAM },
  freeze: { n: 'Freeze', type: FX.REACT, element: ELEMENT.FROST, reaction: REACTION.FREEZE },
  shatter: { n: 'Shatter', type: FX.REACT, element: ELEMENT.EARTH, reaction: REACTION.SHATTER },
  growth: { n: 'Growth', type: FX.REACT, element: ELEMENT.NATURE, reaction: REACTION.GROW },
  flare: { n: 'Flare', type: FX.FLARE },
  puff: { n: 'Puff', type: FX.PUFF },
  chips: { n: 'Chips', type: FX.CHIPS, c: '#8b5a2b' },
  debris: { n: 'Debris', type: FX.DEBRIS },
  sparkle: { n: 'Sparkle', type: FX.CRAFT, c: '#ffd86b' },
  'level-up': { n: 'Level up', type: FX.LEVELUP },
};
const TRAVELS = [FX.PROJ, FX.THROW, FX.BEAM, FX.BOLT];
/** Whether an effect goes from (fx, fy) to (tx, ty) instead of standing at (x, y). */
export const travels = (name) => TRAVELS.includes(EFFECTS[name].type);

/** The event that plays an effect at a place: `at` gives x, y or fx, fy, tx, ty, and may change any setting. */
export function effect(name, at) {
  const f = { ...EFFECTS[name] };
  for (const key in at) if (at[key] !== undefined) f[key] = at[key];
  f.type ||= name; // a name nobody knows is drawn pink
  return f;
}
