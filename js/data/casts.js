// @ts-check
/** @import { Cast, CastId, EffectId, Flight, SkillId, Windup } from './types.js' */
// How an ability is carried out: the layer between the rules of combat (sim/skills.js, sim/rules.js), which know
// nothing of looks, and the renderer, which knows nothing of rules. An entry only names things:
//
//   windup   what the body of the caster does (render/motions.js) and for how long, in ms
//   release  effects (render/effects.js) at the moment of release, from the caster towards the target
//   flight   an effect that travels, for `ms` and `perMetre` more for each metre. The path belongs to the effect
//   impact   effects where it lands. The rules are applied at this moment
//   hurt     the motion of everyone it hurts, 'hit' if none is named. A miss moves nobody
//   receive  the motion of its target when it lands, for abilities that help
//
// An effect is a name, or { effect, ...changes }. Any number of abilities can share one, and none has to.
// Skills use their own id. The simulation reads the times, so what is seen and what happens cannot drift apart.
import { EFFECT, idsOf, MOTION } from './enums.js';

/** @type {Windup} */
const cast = { anim: MOTION.cast, ms: 300 };
/** @type {Windup} */
const shoot = { anim: MOTION.shoot, ms: 320 };
/** @type {(effect: EffectId) => Flight} */
const flying = (effect) => ({ effect, ms: 120, perMetre: 40 });

const rows = /** @satisfies {Record<string, Cast>} */ ({
  // ---- weapons and things thrown by hand
  strike: { n: 'Melee attack', windup: { anim: MOTION.attack, ms: 240 }, release: [EFFECT.slash] },
  shot: { n: 'Bow shot', windup: shoot, flight: flying(EFFECT.arrow) },
  spark: { n: 'Staff shot', windup: cast, flight: flying(EFFECT.arrow) },
  throw: { n: 'Throw a flask', windup: { anim: MOTION.throw, ms: 240 }, flight: { effect: EFFECT.thrown, ms: 220, perMetre: 45 }, impact: [EFFECT.splash] },
  toss: { n: 'Throw an item', windup: { anim: MOTION.throw, ms: 240 }, flight: { effect: EFFECT.thrown, ms: 220, perMetre: 45 } },

  // ---- skills
  cleave: { windup: { anim: MOTION.cleave, ms: 300 }, release: [EFFECT.slash] },
  slam: { windup: { anim: MOTION.slam, ms: 380 }, hurt: MOTION.stagger },
  shield_bash: { windup: { anim: MOTION.bash, ms: 260 }, hurt: MOTION.stagger },
  aimed_shot: { windup: { anim: MOTION.shoot, ms: 520 }, flight: flying(EFFECT.arrow), hurt: MOTION.stagger },
  flare_shot: { windup: shoot, flight: flying(EFFECT.fire_arrow) },
  rally: { windup: { anim: MOTION.heal, ms: 260 } },
  dash: { windup: { anim: MOTION.dash, ms: 0 } },
  mend: { windup: { anim: MOTION.heal, ms: 300 }, flight: flying(EFFECT.healing_mote), receive: MOTION.heal },
  firebolt: { windup: cast, flight: flying(EFFECT.fire_bolt) },
  acid_splash: { windup: cast, flight: flying(EFFECT.poison_glob) },
  spit: { windup: { anim: MOTION.spit, ms: 280 }, flight: flying(EFFECT.poison_glob) },
  thornvine: { windup: cast, flight: flying(EFFECT.thorn_seed) },
  frost_ray: { windup: cast, release: [EFFECT.frost_ray] },
  lightning: { windup: cast, release: [EFFECT.lightning] },
  gust: { windup: cast, release: [EFFECT.wind_gust] },
  stone_wall: { windup: { anim: MOTION.raise, ms: 380 } },
  frost_nova: { windup: { anim: MOTION.burst, ms: 340 }, impact: [EFFECT.frost_nova] },
  whirlwind: { windup: { anim: MOTION.spin, ms: 340 }, impact: [EFFECT.wind_ring] },
  tremor: { windup: { anim: MOTION.slam, ms: 380 }, impact: [{ effect: EFFECT.earth_burst, c: '#b79d6b' }, { effect: EFFECT.quake, p: 8 }] },
  rockfall: { windup: { anim: MOTION.raise, ms: 380 }, impact: [EFFECT.earth_burst, EFFECT.quake], hurt: MOTION.stagger },
  regrow: { windup: { anim: MOTION.raise, ms: 380 }, impact: [EFFECT.life_ring] },
  rain: { windup: { anim: MOTION.raise, ms: 380 }, impact: [EFFECT.rain] },
  cleansing_rain: { windup: { anim: MOTION.raise, ms: 380 }, impact: [EFFECT.rain] },
});
/** @type {Record<keyof typeof rows, Cast>} */
export const CASTS = rows;
/** The casts that are skills. @type {{ readonly [K in SkillId]: K }} */
export const SKILL = idsOf(CASTS);

/**
 * How long the wind-up and the flight take over a distance, in ms.
 * @param {CastId} id
 * @param {number} metres
 */
export function castTiming(id, metres) {
  const { windup, flight } = CASTS[id];
  return { windup: windup.ms, flight: flight ? flight.ms + flight.perMetre * metres : 0 };
}
