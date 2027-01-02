// The light that a world has and the time of day that goes with it. A module of its own, as both the light and the weather ask for it.
import { LIGHTING } from '../data/lighting.js';
import { LEVELS } from '../data/levels.js';

/** The row of data/lighting.js that a world has: that of its level, unless `state.light` names another (the playground, tests). It stays while one plays. */
export const lightingOf = (state) => LIGHTING[state.light ?? LEVELS[state.level]?.light] || LIGHTING.day;
/** The time of day there, one of PHASE. */
export const phaseOf = (state) => lightingOf(state).phase;
