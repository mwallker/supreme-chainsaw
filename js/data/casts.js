// @ts-check
/** @import { Cast, CastId, EffectId, Flight, SkillId, Windup } from './types.js' */
// How an ability is carried out: the layer between the rules of combat (gameplay/skills.js, gameplay/rules.js), which know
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
const cast = { anim: MOTION.CAST, ms: 300 };
/** @type {Windup} */
const shoot = { anim: MOTION.SHOOT, ms: 320 };
/** @type {(effect: EffectId) => Flight} */
const flying = (effect) => ({ effect, ms: 120, perMetre: 40 });

const rows = /** @satisfies {Record<string, Cast>} */ ({
  // ---- weapons and things thrown by hand
  strike: { n: 'Melee attack', windup: { anim: MOTION.ATTACK, ms: 240 }, release: [EFFECT.SLASH] },
  shot: { n: 'Bow shot', windup: shoot, flight: flying(EFFECT.ARROW) },
  spark: { n: 'Staff shot', windup: cast, flight: flying(EFFECT.ARROW) },
  throw: { n: 'Throw a flask', windup: { anim: MOTION.THROW, ms: 240 }, flight: { effect: EFFECT.THROWN, ms: 220, perMetre: 45 }, impact: [EFFECT.SPLASH] },
  toss: { n: 'Throw an item', windup: { anim: MOTION.THROW, ms: 240 }, flight: { effect: EFFECT.THROWN, ms: 220, perMetre: 45 } },

  // ---- skills
  cleave: { windup: { anim: MOTION.CLEAVE, ms: 300 }, release: [EFFECT.SLASH] },
  slam: { windup: { anim: MOTION.SLAM, ms: 380 }, hurt: MOTION.STAGGER },
  shield_bash: { windup: { anim: MOTION.BASH, ms: 260 }, hurt: MOTION.STAGGER },
  aimed_shot: { windup: { anim: MOTION.SHOOT, ms: 520 }, flight: flying(EFFECT.ARROW), hurt: MOTION.STAGGER },
  flare_shot: { windup: shoot, flight: flying(EFFECT.FIRE_ARROW) },
  rally: { windup: { anim: MOTION.HEAL, ms: 260 } },
  dash: { windup: { anim: MOTION.DASH, ms: 0 } },
  mend: { windup: { anim: MOTION.HEAL, ms: 300 }, flight: flying(EFFECT.HEALING_MOTE), receive: MOTION.HEAL },
  firebolt: { windup: cast, flight: flying(EFFECT.FIRE_BOLT) },
  acid_splash: { windup: cast, flight: flying(EFFECT.POISON_GLOB) },
  spit: { windup: { anim: MOTION.SPIT, ms: 280 }, flight: flying(EFFECT.POISON_GLOB) },
  thornvine: { windup: cast, flight: flying(EFFECT.THORN_SEED) },
  frost_ray: { windup: cast, release: [EFFECT.FROST_RAY] },
  lightning: { windup: cast, release: [EFFECT.LIGHTNING] },
  gust: { windup: cast, release: [EFFECT.WIND_GUST] },
  stone_wall: { windup: { anim: MOTION.RAISE, ms: 380 } },
  frost_nova: { windup: { anim: MOTION.BURST, ms: 340 }, impact: [EFFECT.FROST_NOVA] },
  whirlwind: { windup: { anim: MOTION.SPIN, ms: 340 }, impact: [EFFECT.WIND_RING] },
  tremor: { windup: { anim: MOTION.SLAM, ms: 380 }, impact: [{ effect: EFFECT.EARTH_BURST, c: '#b79d6b' }, { effect: EFFECT.QUAKE, p: 8 }] },
  rockfall: { windup: { anim: MOTION.RAISE, ms: 380 }, impact: [EFFECT.EARTH_BURST, EFFECT.QUAKE], hurt: MOTION.STAGGER },
  regrow: { windup: { anim: MOTION.RAISE, ms: 380 }, impact: [EFFECT.LIFE_RING] },
  rain: { windup: { anim: MOTION.RAISE, ms: 380 }, impact: [EFFECT.RAIN] },
  cleansing_rain: { windup: { anim: MOTION.RAISE, ms: 380 }, impact: [EFFECT.RAIN] },
});
/** @type {Record<keyof typeof rows, Cast>} */
export const CASTS = rows;
/** The casts that are skills. @type {{ readonly [K in SkillId as Uppercase<K>]: K }} */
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
