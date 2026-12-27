// The showroom samples a pose from its playback clock. No simulation turns,
// timers or accumulated rotations, even when changing clips while paused.
import { SKILLS } from '../../sim/skills.js';

export const actions = {
  idle: 'Idle', walk: 'Walk', jump: 'Jump', attack: 'Melee attack', shoot: 'Shoot',
  throw: 'Throw', drink: 'Drink potion', push: 'Push', drag: 'Drag', craft: 'Craft',
  hit: 'Take damage', knockback: 'Knockback', downed: 'Downed', revive: 'Revive',
};

// Skills with the same delivery share a motion. Keep the actual names and
// colours in the skill table, and use the same event types as the game.
export const skills = {
  cleave: 'cleave', slam: 'slam', shield_bash: 'bash', frost_nova: 'burst',
  rally: 'heal', aimed_shot: 'shoot', flare_shot: 'shoot', dash: 'dash',
  mend: 'heal', acid_splash: 'cast', firebolt: 'cast', frost_ray: 'cast',
  lightning: 'cast', rain: 'raise', spit: 'spit', gust: 'cast', whirlwind: 'spin',
  stone_wall: 'raise', rockfall: 'slam', tremor: 'slam', thornvine: 'cast',
  cleansing_rain: 'raise', regrow: 'burst',
};

const TAU = Math.PI * 2;
const { sin, cos, max, min } = Math;
function ease(a, b, t) {
  const x = max(0, min(1, (t-a)/(b-a)));
  return x*x*(3-2*x);
}

// Positions in metres, angles in radians. Arms are indexed by local X,
// from negative (shield hand) to positive (weapon hand).
export function poseAt(action, st, time) {
  const clip = skills[action] || action;
  const phase = time % 2;
  const p = {
    lift: 0, depth: 0, bend: 0, twist: 0, tilt: 0, fall: 0,
    nod: 0, look: 0, stride: 0, step: 0, gear: '', draw: 0,
    arms: [0, 0].map(() => ({ raise: 0, spread: .15, elbow: .28, cross: 0 })),
  };
  const [l, r] = p.arms;
  const both = (raise, spread, elbow) => {
    for (const arm of p.arms) Object.assign(arm, { raise, spread, elbow });
  };
  if (st.frozen) {
    both(.45, .32, .58);
    p.nod = -.18;
    p.twist = .18;
    return p;
  }
  if (st.stunned) {
    p.tilt = .22*sin(4*time);
    p.bend = .23+.09*cos(4*time);
    p.nod = .27;
    p.look = .35*cos(4*time);
    both(-.12, .18, .07);
    return p;
  }

  const breath = sin(time*Math.PI);
  p.lift = -.009+.009*breath;
  p.nod = .04*breath;
  p.look = .12*sin(time*1.6);
  both(.04*breath, .15+.025*breath, .3);
  const wind = ease(0,.48,phase) - ease(.48,.75,phase);
  const strike = ease(.48,.75,phase) - ease(.91,1.52,phase);
  const hold = wind + strike;
  const planted = st.rooted && ['walk','dash','jump','knockback','drag','spin'].includes(clip);
  if (!planted) switch (clip) {
    case 'walk': case 'dash': case 'drag': {
      const dash = clip === 'dash', drag = clip === 'drag';
      const speed = st.oiled || st.mired ? .5 : 1;
      const a = TAU*time*speed*(dash ? 2 : 1);
      p.stride = (drag ? -.12 : dash ? .21 : .155)*cos(a);
      p.step = sin(a)*(dash ? .16 : .085);
      p.lift = -.056 + (dash ? .095 : .045)*sin(a)**2;
      p.bend = drag ? -.25 : dash ? .34 : .09;
      p.twist = .15*cos(a);
      l.raise = -cos(a)*.58;
      r.raise = -l.raise;
      if (dash) l.elbow = r.elbow = 1.15;
      if (drag) both(1.35,.15,.4);
      break;
    }
    case 'jump':
      p.lift = .43*sin(Math.PI*ease(.43,1.13,phase)) - .13*(wind+ease(.98,1.18,phase)-ease(1.18,1.5,phase));
      p.bend = .48*wind+.2*strike;
      both(-.7*wind+2.35*strike, .22+.32*strike, .35);
      p.step = .12*strike;
      break;
    case 'attack': case 'cleave': case 'slam': {
      const high = clip === 'slam';
      if (action !== 'rockfall' && action !== 'tremor') p.gear = 'sword';
      p.twist = (high ? .28 : .95)*wind - (clip === 'cleave' ? 1.25 : .65)*strike;
      p.lift -= .1*strike;
      p.bend = -.13*wind + (high ? .65 : .26)*strike;
      r.raise = (high ? 2.45 : .78)*wind + 1.25*strike;
      r.spread += high ? 0 : .95*wind;
      r.cross = .42*strike;
      r.elbow += .62*wind;
      l.raise = high ? r.raise : .58*wind-.4*strike;
      break;
    }
    case 'push': case 'bash':
      if (clip === 'bash') p.gear = 'shield';
      both(.45*wind+1.6*strike,.12, .25+1.55*wind);
      if (clip === 'bash') { r.raise *= -.36; p.twist = .45*(strike-wind); }
      p.bend = .28*strike-.16*wind;
      p.lift -= .08*hold;
      break;
    case 'shoot':
      p.gear = 'bow';
      p.twist = .72*hold;
      p.draw = ease(.18,.48,phase)-ease(.65,.75,phase);
      l.raise = 1.55*hold;
      l.cross = -.15*hold;
      l.elbow *= 1-hold;
      r.raise = .42*wind + 1.28*strike;
      r.spread += 1.22*wind;
      r.elbow += 1.6*wind;
      r.cross = 1.22*hold;
      p.look = -.72*hold;
      break;
    case 'throw': case 'cast':
      p.twist = .68*wind-.42*strike;
      p.bend = .2*strike;
      r.raise = (clip === 'throw' ? 2.95 : .35)*wind + 1.62*strike;
      r.elbow = .15+1.32*wind;
      r.cross = .33*strike;
      l.spread += .62*hold;
      if (clip === 'throw' && phase < .75) p.gear = 'flask';
      break;
    case 'drink':
      p.gear = 'flask';
      r.raise = 1.55*hold;
      r.spread -= .12*hold;
      r.elbow += .76*hold;
      r.cross = .7*hold;
      p.nod = -.22*hold;
      break;
    case 'craft':
      both(.55,.14,.95);
      r.raise += .67*Math.abs(sin(2*TAU*time));
      l.cross = r.cross = .65;
      p.nod = .35;
      p.bend = .2;
      break;
    case 'spit':
      p.bend = -.3*wind + .49*strike;
      p.nod = -.23*strike;
      break;
    case 'burst': case 'spin': case 'raise': case 'heal':
      both(.4*wind+(clip === 'raise' ? 2.65 : .55)*strike,
        .15+(clip === 'heal' ? .54 : 1.28)*strike, .32+1.35*wind);
      p.lift -= .1*wind;
      p.nod = .3*wind-.38*strike;
      if (clip === 'spin') p.twist = TAU*ease(.26,1.25,phase);
      break;
    case 'hit': case 'knockback':
      p.bend = -.56*strike+.18*ease(.9,1.13,phase)*(1-ease(1.13,1.6,phase));
      p.nod = -.44*strike;
      p.twist = -.32*strike;
      both(.66*strike,.16+.49*strike,.38);
      if (clip === 'knockback') {
        p.depth = -.53*strike;
        p.lift += .21*sin(Math.PI*ease(.52,.98,phase));
      }
      break;
    case 'downed': case 'revive':
      p.fall = clip === 'downed' ? ease(.18,.88,phase) : 1-ease(.34,1.28,phase);
      p.bend = .45*sin(p.fall*Math.PI);
      both(.23*p.fall, .18+.32*p.fall, .22);
      return p;
  }

  // Layer small reactions over the current action. Larger reactions own
  // the idle stance, leaving the hands free for a selected attack.
  const idle = clip === 'idle' || planted;
  if (st.wet) { p.look += .32*sin(time*22)*max(0,breath); p.nod += .14; }
  if (st.singed) { p.tilt += .1; r.raise += .26+.18*sin(time*6); }
  if (st.static) { l.spread += .18+.1*sin(time*9); r.elbow += .3; }
  if (st.nightsight) { p.look += .56*sin(time*2); p.nod -= .15; }
  if (st.resolute) { p.bend -= .14; l.elbow += .6; r.elbow += .6; }
  if (st.corroded) { p.look -= .52; p.nod += .32; l.raise += .65; l.elbow += .55; }
  if (st.blinded) { p.look += .28*sin(time*5); l.raise += 1.1; l.elbow += 1.18; l.cross += .76; }
  if (st.rooted) { p.twist += .33*sin(time*5); p.lift -= .045; l.spread += .35; r.spread += .35; }
  if (st.mired) { p.lift -= .07; p.bend += .22; if (idle && !st.rooted) p.step = .13*sin(time*3); }
  if (st.oiled) { p.tilt += .12*sin(time*3); r.spread += .35; l.spread += .35; }
  if (st.slippery) {
    p.tilt += .34*sin(time*5);
    if (!st.rooted) p.stride += .16*cos(time*5);
    if (idle) both(.12,1.3+.24*cos(time*5),.22);
  }
  if (st.poisoned) {
    p.bend += .32+.33*max(0,sin(time*5));
    p.nod += .31;
    if (idle) { r.cross = 1; r.elbow = 1.35; }
  }
  if (st.chilled) {
    p.tilt += .055*sin(time*37);
    p.nod += .22;
    if (idle) { both(.85,.08,1.65); r.cross = l.cross = 1.08; }
  }
  if (st.burning) {
    p.twist += .27*sin(time*10);
    p.nod -= .3;
    if (idle) {
      both(1.9,.68,.62);
      l.raise += .87*sin(time*11);
      r.raise -= .87*sin(time*11);
      if (!st.rooted) p.step = .1*sin(time*11);
    }
  }
  if (st.shocked) {
    const jolt = sin(time*39)*max(0,sin(time*9));
    p.tilt += .17*jolt;
    p.bend -= .23*jolt;
    if (idle) both(.54,.65+.44*jolt,1.3);
  }
  return p;
}

// Visual cue at the point of contact. The preview never executes a skill.
export function releaseFx(action, {x,y}) {
  const skill = SKILLS[action];
  const c = skill?.c || '#ffdfa0';
  const aimed = { fx:x, fy:y, tx:x, ty:y+6, c };
  switch (action) {
    case 'attack': case 'cleave': case 'slam': case 'shield_bash':
      return { type:'swing', x,y, tx:x, ty:y+2 };
    case 'hit': case 'knockback': return { type:'hit', x,y };
    case 'throw': return { type:'throw', ...aimed, ms:680 };
    case 'shoot': case 'aimed_shot': case 'flare_shot': case 'thornvine':
    case 'spit': case 'acid_splash': case 'firebolt':
      return { type:'proj', ...aimed, big:action === 'firebolt', ms:420 };
    case 'lightning': return { type:'bolt', ...aimed };
    case 'frost_ray': return { type:'beam', element:'frost', ...aimed };
    case 'gust': return { type:'beam', ...aimed };
    case 'frost_nova': case 'whirlwind': case 'tremor': case 'rockfall':
      return { type:'boom', element:skill.effectType || skill.damageType, x,y,c,r:1 };
    case 'stone_wall': return { type:'debris', x,y:y+2 };
    case 'craft': return { type:'craft', x,y,c };
    case 'drink': case 'rally': case 'mend': case 'revive': case 'regrow':
    case 'rain': case 'cleansing_rain':
      return { type:'splash', x,y,c:skill?.c || '#77ffb4',r:.65 };
  }
}
