// @ts-check
// How fast a fight and a walk go, in milliseconds. The simulation moves creatures and waits by these times, and the renderer draws them
// at the same speed, so there is one place to change either.

/** The time to walk one unit of the world (1.5 m, see scale.js). In a fight people run at about 5.4 m/s: no faster than their legs can be drawn. */
export const WALK = Object.freeze({ free: 136, fight: 280 });

/** The pauses of creatures that the computer plays. */
export const PAUSE = Object.freeze({
  begin: 900, // from the start of its turn to the first thing it does: the camera comes over meanwhile
  arrive: 300, // after a walk, before a blow
  blow: 650, // after a blow has landed, before the next thing
  end: 450, // from the last thing it does to the end of its turn
});
