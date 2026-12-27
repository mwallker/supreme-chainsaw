// The library of effects, by name. An effect is a handler of fx.js with its settings, and knows nothing of skills:
// data/casts.js names the ones an ability uses, and the playground plays each on its own.
import { ELEMENT_COLOR as EC } from '../sim/elements.js';

export const EFFECTS = {
  // ---- from one place to another
  arrow: { n: 'Arrow', type: 'proj', c: '#ddd' },
  'fire-arrow': { n: 'Fire arrow', type: 'proj', c: EC.fire },
  'fire-bolt': { n: 'Fire bolt', type: 'proj', c: EC.fire, big: true },
  'poison-glob': { n: 'Poison glob', type: 'proj', c: EC.poison },
  'healing-mote': { n: 'Healing mote', type: 'proj', c: '#ff8fb1' },
  'thorn-seed': { n: 'Thorn seed', type: 'proj', c: '#7cc35a' },
  thrown: { n: 'Thrown flask', type: 'throw', c: '#b98650' },
  lightning: { n: 'Lightning', type: 'bolt', c: '#fff59a' },
  'frost-ray': { n: 'Frost ray', type: 'beam', element: 'frost', c: '#bfefff' },
  'wind-gust': { n: 'Gust of wind', type: 'beam', element: 'wind', c: '#dff1ff' },
  // ---- in one place
  slash: { n: 'Slash', type: 'swing' },
  hit: { n: 'Hit flash', type: 'hit' },
  splash: { n: 'Splash', type: 'splash', c: '#7ab8e8' },
  explosion: { n: 'Explosion', type: 'boom', element: 'explosion', variant: 'fire', r: 2 },
  'poison-explosion': { n: 'Poison explosion', type: 'boom', element: 'explosion', variant: 'poison', r: 2 },
  'frost-nova': { n: 'Frost nova', type: 'boom', element: 'frost', c: '#bfefff', r: 1 },
  'wind-ring': { n: 'Ring of wind', type: 'boom', element: 'wind', c: '#dff1ff', r: 2 },
  'earth-burst': { n: 'Earth burst', type: 'boom', element: 'earth', c: EC.earth, r: 1 },
  'life-ring': { n: 'Ring of life', type: 'boom', element: 'nature', c: EC.poison, r: 2 },
  rain: { n: 'Rain shower', type: 'rain', r: 2 },
  quake: { n: 'Quake', type: 'shake', p: 5 },
  steam: { n: 'Steam', type: 'react', element: 'fire', reaction: 'steam' },
  freeze: { n: 'Freeze', type: 'react', element: 'frost', reaction: 'freeze' },
  shatter: { n: 'Shatter', type: 'react', element: 'earth', reaction: 'shatter' },
  growth: { n: 'Growth', type: 'react', element: 'nature', reaction: 'grow' },
  flare: { n: 'Flare', type: 'flare' },
  puff: { n: 'Puff', type: 'puff' },
  chips: { n: 'Chips', type: 'chips', c: '#8b5a2b' },
  debris: { n: 'Debris', type: 'debris' },
  sparkle: { n: 'Sparkle', type: 'craft', c: '#ffd86b' },
  'level-up': { n: 'Level up', type: 'levelup' },
};
const TRAVELS = ['proj', 'throw', 'beam', 'bolt'];
/** Whether an effect goes from (fx, fy) to (tx, ty) instead of standing at (x, y). */
export const travels = (name) => TRAVELS.includes(EFFECTS[name].type);

/** The event that plays an effect at a place: `at` gives x, y or fx, fy, tx, ty, and may change any setting. */
export function effect(name, at) {
  const f = { ...EFFECTS[name] };
  for (const key in at) if (at[key] !== undefined) f[key] = at[key];
  f.type ||= name; // a name nobody knows is drawn pink
  return f;
}
