// @ts-check
/** @import { Lighting } from './types.js' */
// The light of a location. Every location of levels.js names one of these as its `light`, and keeps it: the time of day does not go on
// while one plays. The rules (gameplay/light.js) and the picture (renderer3d.js) read the same row, so what is drawn in the shade is dim in a
// fight as well. To give a location a light of its own, add a row here and name it there.
//
//   open      how light it is where nothing stands between a place and the sky: LIT, DIM or DARK
//   shadows   whether the sun or the moon casts any. In the shade it is one step darker than in the open
//   phase     what the rules take it for: quests, weather, and how fire and ice behave
//   sun       the side that it shines `from` in degrees, 0 is north and 90 east, its `height` above the horizon in degrees, its colour and how strong it is.
//             All shadows of the picture and of the rules follow it. It is the moon by night
//   fill      the light of the sky, which also reaches into the shade
//   sky       the colour of the distance. A biome can tint all three, see `air` in palettes.js
//   exposure  how bright the finished picture is
//   day       from 0 by night to 1 by day, for what has a look of its own for both: windows, lamps, smoke, ice and water
import { PHASE, WEATHER, idsOf } from './enums.js';

/** How light a place is for whoever aims at someone there. */
export const LIT = 2, DIM = 1, DARK = 0;

/** A late sun: long shadows that show the shape of the land. */
const SUN = { from: 237.26, height: 41.06 };

/** @satisfies {Record<string, Lighting>} */
export const LIGHTING = {
  day: { n: 'Day', i: '☀', phase: PHASE.DAY, open: LIT, shadows: true, day: 1, exposure: 1.05,
    sun: { ...SUN, color: '#fff0d8', power: 2.6 }, fill: { color: '#dfeaff', power: 1.5 }, sky: '#9bb7c9' },
  dawn: { n: 'Dawn', i: '🌅', phase: PHASE.DAWN, open: DIM, shadows: true, day: 0.5, exposure: 1,
    sun: { ...SUN, color: '#ecb9ae', power: 1.52 }, fill: { color: '#adb9d4', power: 1.02 }, sky: '#a98479' },
  dusk: { n: 'Dusk', i: '🌇', phase: PHASE.DUSK, open: DIM, shadows: true, day: 0.44, exposure: 0.99,
    sun: { ...SUN, color: '#eab8b1', power: 1.4 }, fill: { color: '#a7b3cf', power: 0.97 }, sky: '#a78175' },
  night: { n: 'Night', i: '🌙', phase: PHASE.NIGHT, open: DARK, shadows: true, day: 0, exposure: 0.95,
    sun: { ...SUN, color: '#7f98ff', power: 0.45 }, fill: { color: '#5a6c9a', power: 0.55 }, sky: '#0b1220' },
  /** Halls under solid rock: neither sun nor moon, only what glows there. The colours are those of the biome, over the light of day. */
  cave: { n: 'Underground', i: '⛰', phase: PHASE.DAY, open: DIM, shadows: false, day: 1, exposure: 1.05,
    sun: { ...SUN, color: '#fff0d8', power: 2.6 }, fill: { color: '#dfeaff', power: 1.5 }, sky: '#9bb7c9' },
};
export const LIGHT = idsOf(LIGHTING);

/**
 * Weather that hides the sun. For the rules nothing is lighter than DIM under it. In the picture `sun` is how much is left of the sun or the
 * moon, and with it of all shadows, and `fill` how much the clouds make of the light of the sky.
 * @type {Partial<Record<string, { sun: number, fill: number }>>}
 */
export const SUNLESS = {
  [WEATHER.FOG]: { sun: 0.15, fill: 2.5 },
  [WEATHER.STORM]: { sun: 0.12, fill: 2.5 },
  [WEATHER.ASH]: { sun: 0.18, fill: 2.2 },
};

/** Where the light comes from, as [x, y, z] of length 1: x is east, y up and z south. @param {{ from: number, height: number }} sun @returns {[x: number, y: number, z: number]} */
export function sunWay({ from, height }) {
  const a = from * Math.PI / 180, h = height * Math.PI / 180;
  return [Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h)];
}
