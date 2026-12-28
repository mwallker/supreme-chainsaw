// @ts-check
// How large things are. One unit of the world stands for 1.5 metres of the real one, and the code calls such a unit a metre almost everywhere.
// People, houses and goods have always been built to this scale; whatever is new should be too. Look up how large the thing is in reality, and
// write it down with real(): real(20) is a birch of 20 m.
//
//                                units    metres
//   a person                     1.18     1.8
//   a doorway                    1.46     2.2
//   a storey, floor to eaves     1.8      2.7
//   a barrel, a tall one         0.6 0.7  0.9 1.05
//   a cell of the walking grid   0.6      0.9
//   a birch, a pine              8 to 16, 11 to 20    12 to 24, 16 to 30

/** Metres of the real world in one unit. */
export const METRES = 1.5;
/** @param {number} metres */
export const real = (metres) => metres / METRES;
/** @param {number} units */
export const inMetres = (units) => units * METRES;
