// @ts-check
/** @import { Cast, CastId, EffectId, Flight, Windup } from './types.js' */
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
/** @type {Windup} */
const cast = { anim: 'cast', ms: 300 };
/** @type {Windup} */
const shoot = { anim: 'shoot', ms: 320 };
/** @type {(effect: EffectId) => Flight} */
const flying = (effect) => ({ effect, ms: 120, perMetre: 40 });

const rows = /** @satisfies {Record<string, Cast>} */ ({
  // ---- weapons and things thrown by hand
  strike: { n: 'Melee attack', windup: { anim: 'attack', ms: 240 }, release: ['slash'] },
  shot: { n: 'Bow shot', windup: shoot, flight: flying('arrow') },
  spark: { n: 'Staff shot', windup: cast, flight: flying('arrow') },
  throw: { n: 'Throw a flask', windup: { anim: 'throw', ms: 240 }, flight: { effect: 'thrown', ms: 220, perMetre: 45 }, impact: ['splash'] },
  toss: { n: 'Throw an item', windup: { anim: 'throw', ms: 240 }, flight: { effect: 'thrown', ms: 220, perMetre: 45 } },

  // ---- skills
  cleave: { windup: { anim: 'cleave', ms: 300 }, release: ['slash'] },
  slam: { windup: { anim: 'slam', ms: 380 }, hurt: 'stagger' },
  shield_bash: { windup: { anim: 'bash', ms: 260 }, hurt: 'stagger' },
  aimed_shot: { windup: { anim: 'shoot', ms: 520 }, flight: flying('arrow'), hurt: 'stagger' },
  flare_shot: { windup: shoot, flight: flying('fire-arrow') },
  rally: { windup: { anim: 'heal', ms: 260 } },
  dash: { windup: { anim: 'dash', ms: 0 } },
  mend: { windup: { anim: 'heal', ms: 300 }, flight: flying('healing-mote'), receive: 'heal' },
  firebolt: { windup: cast, flight: flying('fire-bolt') },
  acid_splash: { windup: cast, flight: flying('poison-glob') },
  spit: { windup: { anim: 'spit', ms: 280 }, flight: flying('poison-glob') },
  thornvine: { windup: cast, flight: flying('thorn-seed') },
  frost_ray: { windup: cast, release: ['frost-ray'] },
  lightning: { windup: cast, release: ['lightning'] },
  gust: { windup: cast, release: ['wind-gust'] },
  stone_wall: { windup: { anim: 'raise', ms: 380 } },
  frost_nova: { windup: { anim: 'burst', ms: 340 }, impact: ['frost-nova'] },
  whirlwind: { windup: { anim: 'spin', ms: 340 }, impact: ['wind-ring'] },
  tremor: { windup: { anim: 'slam', ms: 380 }, impact: [{ effect: 'earth-burst', c: '#b79d6b' }, { effect: 'quake', p: 8 }] },
  rockfall: { windup: { anim: 'raise', ms: 380 }, impact: ['earth-burst', 'quake'], hurt: 'stagger' },
  regrow: { windup: { anim: 'raise', ms: 380 }, impact: ['life-ring'] },
  rain: { windup: { anim: 'raise', ms: 380 }, impact: ['rain'] },
  cleansing_rain: { windup: { anim: 'raise', ms: 380 }, impact: ['rain'] },
});
/** @type {Record<keyof typeof rows, Cast>} */
export const CASTS = rows;

/**
 * How long the wind-up and the flight take over a distance, in ms.
 * @param {CastId} id
 * @param {number} metres
 */
export function castTiming(id, metres) {
  const { windup, flight } = CASTS[id];
  return { windup: windup.ms, flight: flight ? flight.ms + flight.perMetre * metres : 0 };
}
