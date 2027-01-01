// @ts-check
// Liquids that spill: how much there is (volume), how potent it is (quality) and where it can flow.
// Pure data + formulas, shared by the simulation (gameplay/rules.js), the UI and the tests.
//
//   volume   1 = one flask. A full barrel is worth VOL.barrel (10) flasks; a half-empty one less.
//   quality  tiers 1-5. 3 (Standard) is what every flask and puddle was before quality existed.
//            It scales the *effect* (damage, status length), the *speed* a spill spreads at, how far it
//            stays dangerous (reach) and how long it lasts.
//
// A spill covers its splash area at once, then keeps creeping outwards one hex cell at a time, a few
// cells per round, until its reach (in cells) is used up. Every cell it enters costs reach: cheap in a
// medium that carries the liquid (poison and oil in water), dear on dry ground (it stays put). The
// further a spill creeps, the weaker (more diluted) it is.

/** By tier, 1 to 5: there is no tier 0. @type {{ n: string, m: number }[]} */
export const QUALITY = [
  /** @type {any} */ (null),
  { n: 'Weak', m: 0.6 },
  { n: 'Crude', m: 0.8 },
  { n: 'Standard', m: 1 },
  { n: 'Potent', m: 1.3 },
  { n: 'Virulent', m: 1.7 },
];
export const DEFAULT_QL = 3;
/** @param {number} [q] */
export const clampQl = (q) => Math.max(1, Math.min(5, Math.round(q ?? DEFAULT_QL)));
/** @param {number} [q] */
export const qualName = (q) => QUALITY[clampQl(q)].n;
/** Potency multiplier of a quality tier (1 = standard). @param {number} [q] */
export const qualMult = (q) => QUALITY[clampQl(q)].m;
/** The tier whose potency is closest to `pw` (a possibly diluted multiplier). @param {number} pw */
export function tierOfPotency(pw) {
  let best = DEFAULT_QL, bd = 9;
  for (let q = 1; q <= 5; q++) { const d = Math.abs(QUALITY[q].m - pw); if (d < bd) { bd = d; best = q; } }
  return best;
}

/** Neat poison burns and explodes only where it is strong enough: the thin, diluted edge of a spreading cloud does not. */
export const BURN_MIN = 0.55;

export const VOL = { flask: 1, barrel: 10 };
/** Volume left in a barrel (it holds `uses` flasks' worth; a new one holds 6). */
export const barrelVolume = (uses = 6) => (VOL.barrel * Math.max(0, uses)) / 6;

/** Cells a standard flask creeps through open water beyond its splash (2-3 depending on quality). A barrel (x10 volume) goes x10 as far. */
export const BASE_REACH = 2.5;
/** Cells a spill can still creep once its splash has landed: proportional to volume, a little more for strong stuff. @param {number} vol */
export const reachOf = (vol, ql = DEFAULT_QL) => BASE_REACH * vol * (0.5 + 0.5 * qualMult(ql));
/** Cells per round it creeps at (fractions carry over between rounds): sqrt of volume, times quality. @param {number} vol */
export const spreadRate = (vol, ql = DEFAULT_QL) => Math.sqrt(vol) * qualMult(ql);
/** Bigger spills last longer: +15% per doubling of volume. */
export const durScale = (vol = 1) => 1 + 0.15 * Math.log2(Math.max(1, vol));

/**
 * Reach it costs to enter a cell, by what the cell is: `water` (a pool, shallows or a puddle) or `ground`.
 * A liquid not listed for a medium never enters it. A standard flask has 2.5 reach (2 cells), a barrel 25.
 * @type {Record<string, { water?: number, ground: number }>}
 */
export const FLOW = {
  poison: { water: 1, ground: 10 }, // dissolves through a pool; on dry ground it hardly moves
  oil: { water: 1, ground: 10 }, // floats out across the water in a slick
  water: { ground: 5 }, // a burst water barrel floods the ground a little
};

/**
 * Terrain. Liquids run downhill and will not climb. For each step on dry ground the local slope is measured (levels per
 * cell, fitted over about a metre and a half) and compared with the direction of the step: straight down the fall line
 * costs only SLOPE.downhill of the usual reach (a barrel poured on a slope runs a long way down it as a stream, a flask a
 * cell or two), across it costs the usual, and straight up it SLOPE.uphill times as much (so nothing climbs). The slope
 * counts in full from `gentle` levels per cell (about one level in three cells) upwards. A step of two or more levels up
 * is a wall; pools are level, so water cells are unaffected.
 */
export const SLOPE = { gentle: 0.3, downhill: 0.2, uphill: 3, minCost: 1.5, across: 4 };
/**
 * Reach it costs to enter a ground cell: `base` cost; `along` = how steeply the step goes down (levels per cell, negative = uphill); `cross` 0..1 = how sideways the step runs on a steep slope.
 * @param {number} base
 * @param {string} medium
 * @param {number} along
 */
export function slopeCost(base, medium, along, cross = 0) {
  if (medium === 'water') return base;
  const t = Math.max(-1, Math.min(1, along / SLOPE.gentle));
  let f = t > 0 ? 1 - (1 - SLOPE.downhill) * t : 1 + (SLOPE.uphill - 1) * -t;
  f *= 1 + SLOPE.across * cross; // a stream hugs the fall line: going sideways along a steep slope is hard
  return Math.max(SLOPE.minCost, base * f);
}

/**
 * Drying: liquid evaporates faster the higher up it lies (drier, windier, further from the water table). Level 0 is
 * water level; the rate rises 8% per level, up to double.
 * @param {number} level
 */
export const dryRate = (level) => Math.min(2, 1 + 0.08 * Math.max(0, level));

/** Fire spreading along oil: cells per round (x the oil's potency). Faster than a slick creeps, slower than a blast. */
export const BURN_RATE = 4;
