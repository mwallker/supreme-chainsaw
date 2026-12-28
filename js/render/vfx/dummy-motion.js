// The showroom samples a pose from its playback clock. No simulation turns,
// timers or accumulated rotations, even when changing clips while paused.

import { CLIP, GEAR, POSE } from '../enums.js';

export const actions = {
  idle: 'Idle', walk: 'Walk', run: 'Run', jump: 'Jump', attack: 'One-handed attack', heavy: 'Two-handed attack', shoot: 'Shoot',
  throw: 'Throw', drink: 'Drink potion', push: 'Push', drag: 'Drag', craft: 'Craft',
  hit: 'Take damage', knockback: 'Knockback', downed: 'Downed', revive: 'Revive',
};

// One skill for each motion. Others share it, with another name and colour, and
// the effects have a list of their own.
export const skills = {
  cleave: POSE.CLEAVE, slam: POSE.SLAM, shield_bash: POSE.BASH, firebolt: POSE.CAST, lightning: POSE.CAST,
  frost_nova: POSE.BURST, mend: POSE.HEAL, rain: POSE.RAISE, whirlwind: POSE.SPIN,
};

const TAU = Math.PI * 2;
export const HIP=.537; // height of the hips on nearly straight legs
const { sin, cos, max, min } = Math;
function ease(a, b, t) {
  const x = max(0, min(1, (t-a)/(b-a)));
  return x*x*(3-2*x);
}

// A soft attack and a separately timed recovery. Overlap the envelopes
// instead of stopping the entire body on every key pose.
const beat = (t,a,b,c,d=b) => ease(a,b,t)-ease(d,c,t);
const mix = (a,b,w) => a+(b-a)*w;
const hand = (h,w,x,y,z,out=.8) => {
  h.x=mix(h.x,x,w); h.y=mix(h.y,y,w); h.z=mix(h.z,z,w); h.out=mix(h.out,out,w);
};
// A curve through [time, value, time, value, ...]. It passes the keys without
// stopping, rests at the first, the last and every turning point, and never
// overshoots, so a key is exactly as far as a limb goes.
const rise=(k,j)=>j<0||j>=k.length-2 ? 0 : (k[j+3]-k[j+1])/(k[j+2]-k[j]);
const slope=(a,b)=>a*b>0 ? 2*a*b/(a+b) : 0;
function track(t,k) {
  const end=k.length-2;
  if (t<=k[0]) return k[1];
  if (t>=k[end]) return k[end+1];
  let i=0;
  while (t>k[i+2]) i+=2;
  const here=rise(k,i), w=k[i+2]-k[i], x=(t-k[i])/w;
  const from=slope(rise(k,i-2),here)*w, to=slope(here,rise(k,i+2))*w, step=k[i+3]-k[i+1];
  return k[i+1]+x*(from+x*(3*step-2*from-to+x*(from+to-2*step)));
}
// Tip a planted boot over its toe (up at the heel) or its heel. The point
// that touches the ground stays where it is, and the ankle travels round it.
function tipFoot(f,pitch) {
  const edge=pitch>0 ? .13 : -.07;
  f.pitch=pitch;
  f.y+=edge*sin(pitch)+.065*(cos(pitch)-1);
  f.z+=edge*(1-cos(pitch))+.065*sin(pitch);
}
const contact = { attack:.72, heavy:.78, cleave:.76, slam:.87, shield_bash:.63, hit:.31,
  knockback:.31, shoot:.91, craft:.64, drink:1, frost_nova:.82, lightning:.65, revive:1.06 };
export const releaseAt = id => contact[id] ?? .75;

// Everything that differs between the gaits. `front` and `back` are where a
// boot lands and leaves the ground, `stance` the part of a cycle it stands.
// Two boots overlap on the ground in a walk. In a run neither is there for a
// moment, and the body is lowest over the standing leg instead of highest.
const gaits = {
  walk: { rate:1, stance:.6, front:.2, back:-.2, clear:.05, lift:-.017, bob:.011, top:.3,
    bend:.045, twist:.15, sway:.024, wide:.075, flutter:.3,
    pitch:[0,-.3,.09,0,.34,0,.6,.56,.68,.62,.88,-.2,1,-.3] },
  run: { rate:1.5, stance:.36, front:.15, back:-.3, clear:.17, lift:-.036, bob:.026, top:.43,
    bend:.2, twist:.2, sway:.011, wide:.06, flutter:.72,
    pitch:[0,-.1,.06,0,.15,0,.36,.76,.5,1.02,.86,-.06,1,-.1] },
};
// Pull a load backwards: the walk in reverse, low and leaning away from it.
gaits.drag={ ...gaits.walk, front:.13, back:-.15, clear:.035, lift:-.066, bend:-.19 };

function gait(p,clip,st,time) {
  const g=gaits[clip], running=g.stance<.5, back=clip===CLIP.DRAG;
  const cycle=time*g.rate*(st.oiled || st.mired ? .5 : 1)*(back ? -1 : 1);
  const a=TAU*cycle, over=sin(a-TAU*(g.stance/2-.25)); // which leg carries the body
  p.lift=g.lift+g.bob*cos(2*(a-TAU*g.top));
  p.sway=g.sway*over;
  p.roll=.05*over;
  p.tilt=-.045*over;
  p.pelvis=-.17*cos(a);
  p.twist=g.twist*cos(a-.2);
  p.bend=g.bend+.02*cos(2*(a-TAU*g.top)+2.4);
  p.look=-p.twist*.9;
  p.cant=.03*over;
  p.nod=-.03-p.bend*.72;
  p.flutter+=g.flutter+.07*sin(2*a);
  for (let i=0;i<2;i++) {
    const u=((cycle+(i===0 ? .5 : 0))%1+1)%1, f=p.feet[i], h=p.arms[i];
    const long=g.back-g.front, swing=max(0,(u-g.stance)/(1-g.stance));
    f.x=(i===0 ? -1 : 1)*g.wide;
    f.yaw*=running ? .3 : .6;
    f.y=0;
    if (!swing) f.z=g.front+long*u/g.stance;
    else {
      // Leave and meet the ground at its own speed, so the boot doesn't skid.
      const pace=long*(1-g.stance)/g.stance*(running ? .6 : 1), rest=1-swing;
      f.z=mix(g.back,g.front,swing*swing*(3-2*swing))+pace*swing*rest*(rest-swing);
      f.y=g.clear*sin(Math.PI*swing**(running ? .8 : 1))**(running ? 1.3 : 2);
    }
    tipFoot(f,track(u,g.pitch));
    // Each arm goes with the opposite leg.
    const arm=-cos(TAU*u-.2);
    if (back) hand(h,1,-.022,-.096,.345+.032*arm);
    else if (running) {
      // Elbows stay bent: the fist goes from the hip to the chest.
      const k=.5+.5*arm;
      hand(h,1,.055-.11*k,-.262-.03*k+.205*k*k,-.105+.38*k,.42);
    } else {
      const turn=.09+.44*arm, length=.404-.026*max(0,arm);
      hand(h,1,.045-.03*max(0,arm),-length*cos(turn),length*sin(turn),.5);
    }
  }
}

function lunge(p,t,at,rooted) {
  const coil=beat(t,.01,at-.31,at-.02);
  const drive=beat(t,at-.31,at+.05,1.61,at+.18);
  p.sway+=.061*coil-.056*drive;
  p.lift-=.052*coil+.087*drive;
  p.shift+=-.052*coil+.106*drive;
  p.pelvis+=.43*coil-.34*drive;
  p.roll+=.059*(drive-coil);
  if (!rooted) {
    const [lead,rear]=p.feet;
    lead.z+=.158*beat(t,at-.43,at-.08,1.62,1.23);
    lead.x-=.038*beat(t,at-.43,at-.08,1.62,1.23);
    lead.y+=.052*beat(t,at-.43,at-.28,at-.08)+.04*beat(t,1.23,1.42,1.62);
    rear.pitch=.42*drive;
    rear.y=.055*drive;
  }
}

// Sword strokes, timed from the contact. The hips start, then the chest, the
// arm and last the wrist, so the tip is fastest just before it lands. The blade is
// not aimed by itself: it lies in the plane of the stroke and trails the
// forearm by `cock`, which keeps an edge in front all the way. `plane` goes
// from 0, straight down, to a quarter turn, level from the sword side.
const strokes = {
  attack: {
    pelvis:[-.72,0,-.3,.5,.03,-.34,.3,-.36,1.1,0],
    twist:[-.72,.12,-.27,.86,-.13,.5,0,-.2,.15,-.7,.36,-.72,1.12,.12],
    bend:[-.72,0,-.28,-.13,0,.17,.17,.31,.38,.29,1.1,0],
    tilt:[-.72,0,-.28,-.1,.05,.1,.2,.14,1.1,0],
    x:[-.72,.05,-.27,.17,-.13,.15,0,-.03,.13,-.19,.26,-.21,.42,-.2,1.12,.05],
    y:[-.72,-.2,-.27,.12,-.13,.1,0,-.06,.13,-.18,.26,-.22,.42,-.22,1.12,-.2],
    z:[-.72,.27,-.27,.02,-.13,.17,0,.375,.13,.31,.26,.26,.42,.26,1.12,.27],
    cock:[-.72,1.65,-.25,1.85,-.12,1.8,.05,.82,.2,.72,.42,.8,1.12,1.65],
    plane:[-.72,.5,-.3,.85,.36,.85,1.1,.5],
  },
  cleave: {
    pelvis:[-.76,0,-.3,.62,.04,-.42,.32,-.46,1.14,0],
    twist:[-.76,.12,-.27,1.12,-.13,.72,0,-.12,.17,-.98,.38,-1.02,1.16,.12],
    bend:[-.76,0,-.28,-.05,0,.14,.17,.2,.38,.19,1.14,0],
    tilt:[-.76,0,-.28,.05,.05,-.05,.2,-.06,1.14,0],
    x:[-.76,.05,-.27,.24,-.13,.21,0,.02,.14,-.19,.28,-.23,.44,-.22,1.16,.05],
    y:[-.76,-.2,-.27,-.03,-.13,-.05,0,-.09,.14,-.1,.28,-.12,.44,-.14,1.16,-.2],
    z:[-.76,.27,-.27,.06,-.13,.2,0,.385,.14,.32,.28,.26,.44,.26,1.16,.27],
    cock:[-.76,1.65,-.25,1.8,-.12,1.75,.05,.82,.2,.72,.44,.8,1.16,1.65],
    plane:[-.76,.5,-.3,1.38,.4,1.38,1.14,.5],
  },
  // Both hands on the handle: they stay close together before the chest.
  heavy: {
    pelvis:[-.72,0,-.3,.5,.03,-.34,.3,-.36,1.1,0],
    twist:[-.72,.12,-.27,.86,-.13,.5,0,-.2,.15,-.7,.36,-.72,1.12,.12],
    bend:[-.72,0,-.28,-.13,0,.17,.17,.31,.38,.29,1.1,0],
    tilt:[-.72,0,-.28,-.1,.05,.1,.2,.14,1.1,0],
    x:[-.72,-.16,-.27,-.07,-.13,-.09,0,-.16,.13,-.21,.26,-.22,.42,-.22,1.12,-.16],
    y:[-.72,-.14,-.27,-.06,-.13,-.05,0,-.13,.13,-.18,.26,-.2,.42,-.2,1.12,-.14],
    z:[-.72,.27,-.27,.25,-.13,.28,0,.335,.13,.3,.26,.27,.42,.27,1.12,.27],
    cock:[-.72,1.65,-.25,1.85,-.12,1.8,.05,1.08,.2,1.02,.42,1.1,1.12,1.65],
    plane:[-.72,.5,-.3,.85,.36,.85,1.1,.5],
  },
  slam: {
    pelvis:[-.87,0,-.36,.2,-.04,-.16,.34,-.16,1.05,0],
    twist:[-.87,.12,-.34,.34,-.18,.24,0,-.06,.12,-.22,.4,-.22,1.07,.12],
    bend:[-.87,0,-.34,-.24,-.18,-.14,0,.42,.12,.6,.4,.58,1.05,0],
    tilt:[-.87,0,-.34,-.05,.05,.03,1.05,0],
    x:[-.87,-.16,-.58,-.05,-.34,-.15,-.18,-.17,0,-.18,.42,-.19,1.07,-.16],
    y:[-.87,-.14,-.58,.08,-.34,.32,-.2,.31,-.1,.18,0,-.12,.12,-.19,.42,-.19,1.07,-.14],
    z:[-.87,.27,-.58,.27,-.34,.16,-.2,.19,-.1,.3,0,.34,.12,.31,.42,.3,1.07,.27],
    cock:[-.87,1.65,-.31,1.95,-.18,1.9,.01,1.1,.14,1.02,.42,1.1,1.07,1.65],
    plane:[-.87,.5,-.44,-.02,-.15,-.05,-.03,-.13,.4,-.13,1.05,.5],
  },
};

function melee(p,id,t,st) {
  const [l,r]=p.arms;
  const at=releaseAt(id), u=t-at, s=strokes[id];
  lunge(p,t,at,st.rooted);
  p.gear=GEAR.SWORD;
  p.both=id===CLIP.HEAVY||id===CLIP.SLAM;
  p.pelvis=track(u,s.pelvis);
  p.twist=track(u,s.twist);
  p.bend+=track(u,s.bend);
  p.tilt+=track(u,s.tilt);
  p.look-=.86*p.twist;
  p.nod-=.64*p.bend;
  p.drift-=.36*p.twist;
  p.flutter+=.52*beat(u,-.19,.084,.88,.17);
  hand(r,1,track(u,s.x),track(u,s.y),track(u,s.z),1.1);
  r.reach=.03*beat(u,-.14,.02,.25);
  r.shrug=.04*beat(u,-at,-.27,.1,-.12);
  p.cock=track(u,s.cock);
  p.plane=track(u,s.plane);
  l.reach=.035;
  if (p.both) return; // the rig puts the second hand on the handle
  // The shield covers the front of the wind-up, and draws aside for the cut.
  p.shield=true;
  hand(l,1,.02,-.15,.25);
  hand(l,beat(u,-at,-.27,.06,-.17),-.03,-.05,.34);
  hand(l,beat(u,-.17,.08,1.05,.42),.15,-.12,.15);
}

// A fist on the hip, with the elbow out.
const onHip=(h,w)=>hand(h,w,.018,-.283,.03,3);

// From the back to the feet: sit up onto one hand, plant the opposite boot,
// lift the hips off the ground between the two and sweep the other leg back
// to a knee, then push up from the front knee. Heights are of the hips.
const rising = {
  high:[0,.17,.14,.168,.5,.125,.64,.14,.8,.205,.89,.278,1.04,.3,1.24,.297,1.66,.525],
  shift:[0,-.45,.5,-.37,.64,-.35,.86,-.23,1.06,-.14,1.3,-.07,1.68,0],
  bend:[0,-1.55,.12,-1.5,.55,-.5,.86,.12,1.06,.36,1.26,.5,1.7,.05],
  hips:[0,-1.55,.12,-1.5,.55,-.75,.86,-.1,1.06,.08,1.7,.01],
  twist:[0,0,.35,.34,.62,.5,.86,.45,1.14,-.05,1.6,0],
  tilt:[0,0,.35,-.18,.6,-.24,.82,-.72,1.14,-.04,1.6,0],
  nod:[0,0,.2,.5,.6,.3,1,-.12,1.3,-.34,1.7,-.05],
  look:[0,0,.35,.3,.7,-.3,1,-.1,1.4,0],
  front:{ z:[0,0,.12,0,.44,.03], pitch:[0,-1.35,.12,-1.3,.44,0], y:[.1,0,.28,.06,.44,0] },
  rear:{ z:[0,0,.2,0,.56,-.2,.72,-.24,1,-.51,1.26,-.51,1.6,-.03],
    pitch:[0,-1.35,.22,-1.25,.54,0,.74,.15,1,1.1,1.26,1.1,1.6,0],
    y:[.18,0,.36,.04,.55,0,.68,0,.86,.05,1,0,1.26,0,1.44,.05,1.6,0], x:[0,.112,.56,.17,1,.1,1.6,.112] },
};
function getUp(p,time) {
  const [l,r]=p.arms, [front,rear]=p.feet, s=rising, w=1-ease(1.6,1.95,time);
  const set=(k,v)=>{ p[k]=mix(p[k],v,w); };
  set('lift',track(time,s.high)-HIP);
  for (const k of ['shift','bend','twist','tilt','nod','look']) set(k,track(time,s[k]));
  set('sway',.045*beat(time,.4,.86,1.2));
  p.pelvis*=1-w;
  p.roll*=1-w;
  p.seat=w*track(time,s.hips);
  p.seated=w;
  p.blink=max(p.blink,1-ease(.02,.16,time));
  for (const [f,k] of [[front,s.front],[rear,s.rear]]) {
    f.z=mix(f.z,track(time,k.z),w);
    f.y=track(time,k.y);
    tipFoot(f,track(time,k.pitch));
  }
  rear.x=track(time,s.rear.x);
  // One palm on the ground behind, until the knee is down.
  hand(r,1-ease(1.1,1.65,time),mix(.13,.08,ease(.6,.95,time)),mix(-.34,-.24,ease(.6,.95,time)),mix(.04,.17,ease(.6,.95,time)));
  r.pin=beat(time,.14,.36,1.16,.8);
  r.px=.29; r.py=.02; r.pz=-.44;
  // The other arm swings forward, then leans on the front knee.
  hand(l,1-ease(.2,.45,time),.265,-.292,.01);
  hand(l,beat(time,.15,.42,.8),.02,-.13,.33);
  l.knee=true;
  l.pin=beat(time,.46,.7,1.62,1.34);
}

const jumpArms = {
  x:[0,.05,.34,.1,.56,.1,.84,.24,1.07,.2,1.22,.14,1.8,.05],
  y:[0,-.385,.34,-.27,.4,-.34,.5,-.27,.57,-.07,.66,.1,.84,-.02,1.07,-.12,1.22,-.27,1.45,-.33,1.8,-.385],
  z:[0,.045,.34,-.24,.4,-.15,.5,.17,.57,.29,.66,.31,.84,.18,1.07,.23,1.22,.2,1.8,.045],
  lead:[.4,0,.52,.72,.6,.8,.82,.12,1,.2,1.07,.28,1.14,0],
  trail:[.4,0,.52,.72,.62,.9,.84,.62,1,.32,1.07,.28,1.14,0],
};

function perform(p,action,st,time) {
  const t=time%2, clip=skills[action]||action, at=releaseAt(action), u=t-at;
  const [l,r]=p.arms;
  const charge=beat(t,0,at-.23,at+.025);
  const thrust=beat(u,-.21,.028,.75,.19);
  const settle=beat(u,-.08,.17,.94,.36);
  const focus=beat(t,0,at-.21,1.67,at+.21);
  const locked=st.rooted && [CLIP.WALK,CLIP.RUN,CLIP.JUMP,CLIP.KNOCKBACK,CLIP.DRAG,POSE.SPIN].includes(clip);
  if (locked) return;
  switch (clip) {
    case CLIP.WALK: case CLIP.RUN: case CLIP.DRAG: gait(p,clip,st,time); break;
    case CLIP.JUMP: {
      // The feet leave the ground at .52 and are back at 1.07. The legs push
      // off to the speed of the flight, and give way at the speed of the fall.
      const flight=max(0,min(1,(t-.52)/.55)), speed=4*.364/.55, after=max(0,t-1.07);
      const load=ease(.03,.36,t), push=max(0,t-.369)/.151;
      p.air=4*.364*flight*(1-flight);
      const crouch=t<.52 ? .17*load-.2*push*push : -.03*(1-ease(.52,.68,t));
      const give=speed*after*Math.exp(-after/.16)*(1-ease(.45,.88,after));
      const deep=crouch+give;
      p.lift-=deep;
      p.bend+=3.7*max(0,deep)-.1*beat(t,.45,.56,.74)+.13*beat(t,.8,1.07,1.5);
      p.shift-=.62*max(0,deep);
      p.nod-=.6*p.bend-.12*beat(t,.72,1,1.3);
      for (const [i,h] of p.arms.entries()) {
        // Back with the crouch, up with the push, wide in the air, down with the landing.
        hand(h,1,track(t,jumpArms.x),track(t,jumpArms.y)+(i ? .03 : 0)*beat(t,.5,.7,1),track(t,jumpArms.z),.9);
        const f=p.feet[i], tuck=beat(t,.6,i ? .8 : .76,1.05);
        f.y+=(i ? .15 : .1)*tuck;
        f.z+=(i ? .1 : -.06)*tuck;
        tipFoot(f,track(t,i ? jumpArms.lead : jumpArms.trail));
      }
      p.flutter+=.75*beat(t,.7,1.02,1.45)-.12*beat(t,.4,.56,.75);
      break;
    }
    case CLIP.ATTACK: case CLIP.HEAVY: case POSE.CLEAVE: case POSE.SLAM: melee(p,action,t,st); break;
    case CLIP.PUSH: case POSE.BASH:
      lunge(p,t,at,st.rooted);
      if (clip===POSE.BASH) p.gear=GEAR.SHIELD;
      p.twist+=clip===POSE.BASH ? .62*(thrust-charge) : .1*thrust;
      p.bend+=.31*thrust-.14*charge;
      p.look-=p.twist*.76;
      for (const h of p.arms) {
        hand(h,focus,-.043,-.055,.215);
        hand(h,thrust,0,.048,.411);
      }
      // The second palm goes behind the shield and drives it on.
      if (clip===POSE.BASH) {
        hand(r,focus,-.2,-.07,.18);
        hand(r,thrust,-.24,.02,.31);
      }
      break;
    case CLIP.SHOOT: {
      const aim=beat(t,.03,.5,1.89,at+.245);
      const draw=beat(t,.28,.52,at+.054,at);
      const loose=beat(u,0,.162,.65);
      p.gear=GEAR.BOW;
      p.draw=draw;
      p.twist+=1.17*aim;
      p.pelvis+=.51*aim;
      p.look-=1.1*aim;
      p.tilt-=.08*aim;
      p.sway+=.04*draw;
      hand(l,1,.084,-.18,.26);
      hand(l,aim,.336,.054,.21);
      hand(r,aim,-.309,.116,.184,1.5);
      hand(r,beat(t,.29,at-.13,at+.45,at),-.234,.124,.125,1.9);
      hand(r,loose,-.122,.138,.222,2.1);
      // Bring the hand back in front of the chest, not through it.
      hand(r,beat(t,1.12,1.42,1.95),-.02,-.12,.29,1.4);
      l.reach=.04*aim;
      break;
    }
    case CLIP.THROW: case POSE.CAST: {
      const lob=clip===CLIP.THROW, lash=action===CLIP.LIGHTNING;
      const whip=beat(u,-.15,.02,.51,.1);
      lunge(p,t,at,st.rooted);
      p.twist+=lob ? .73*charge-.61*thrust : lash ? .3*charge-.12*thrust : .62*charge-.2*thrust;
      p.bend+=.25*settle-.14*charge;
      p.look-=.83*p.twist;
      p.nod-=.6*p.bend;
      const wind=beat(u,-at,-.21,.16,-.14);
      if (lob) {
        hand(r,wind,.23,.25,-.101,1.4);
        hand(r,thrust,-.085,-.081,.33);
        hand(r,whip,-.096,.173,.378);
        // Take aim along the other arm, then fold it to the chest.
        hand(l,charge,-.06,.02,.37);
        hand(l,settle,-.1,-.17,.17);
      } else {
        // Gather the spell between the palms, beside the hip or overhead for
        // lightning, and send it off with both.
        hand(r,wind,lash ? -.06 : -.08,lash ? .29 : -.2,lash ? .17 : .2,1.4);
        hand(l,wind,lash ? -.06 : -.21,lash ? .29 : -.15,lash ? .17 : .25,1.4);
        for (const h of p.arms) {
          hand(h,thrust,-.1,-.04,.35);
          hand(h,whip,-.11,.03,.385);
        }
        l.reach=.04*whip;
      }
      r.reach=.045*whip;
      if (lob && t<at) p.gear=GEAR.FLASK;
      p.flutter+=.46*settle;
      break;
    }
    case CLIP.DRINK: {
      hand(r,1,.046,-.25,.236);
      const sip=beat(t,.37,.93,1.67,1.16);
      p.gear=GEAR.FLASK;
      p.sip=true;
      onHip(l,1);
      p.tip=.28*(1-focus)-1.24*sip;
      hand(r,focus,-.038,-.051,.28);
      hand(r,sip,-.151,.113,.231,1.3);
      p.nod+=.26*charge-.27*sip;
      p.look+=.21*charge;
      p.sway+=.03*sip;
      break;
    }
    case CLIP.CRAFT: {
      const tap=beat(t,.16,.47,.66)+.68*beat(t,.66,.9,1.05)+.43*beat(t,1.05,1.2,1.34);
      // Hold the piece still for a blow, turn it over between two.
      const turn=beat(t,.52,.68,.86)-beat(t,1.02,1.12,1.24);
      hand(l,1,-.15+.035*turn,-.194+.03*Math.abs(turn),.291);
      hand(r,1,-.144,-.118+.242*tap,.28-.095*tap);
      p.nod+=.39-.11*tap;
      p.bend+=.22-.08*tap;
      p.twist+=.12*tap;
      break;
    }
    case POSE.BURST: case POSE.SPIN: case POSE.RAISE: case POSE.HEAL: {
      const raise=clip===POSE.RAISE, heal=clip===POSE.HEAL;
      const sweep=beat(u,-.26,.15,.96,.29);
      p.lift-=.099*charge+.037*settle;
      p.bend+=.38*charge-.26*thrust;
      p.nod+=.16*charge-.23*sweep;
      p.twist+=.26*(charge-sweep);
      for (const [i,h] of p.arms.entries()) {
        hand(h,charge,-.117,-.097,.21);
        const open=i ? sweep : beat(u,-.16,.22,1.13,.37);
        hand(h,open,raise ? .164 : heal ? .078 : .35,raise ? .325 : heal ? -.022 : .052,heal ? .303 : .14);
      }
      if (clip===POSE.SPIN) {
        p.turn=TAU*ease(.24,1.28,t);
        p.feet[0].y+=.09*beat(t,.29,.5,.75);
        p.feet[1].y+=.09*beat(t,.75,1,1.28);
      }
      break;
    }
    case CLIP.HIT: case CLIP.KNOCKBACK: {
      const recoil=beat(u,-.022,.123,.56), slump=beat(u,.09,.46,1.31);
      p.bend+=-.51*recoil+.44*slump;
      p.twist-=.42*recoil-.18*slump;
      p.nod-=.37*beat(u,0,.16,.49)-.29*slump;
      p.lift-=.083*slump;
      p.shift-=.083*recoil;
      // Thrown wide by the blow, then both go to where it hurts.
      hand(l,recoil,.175,-.114,.187);
      hand(r,recoil,.16,-.17,.13);
      hand(r,slump,-.167,-.121,.177);
      hand(l,slump,-.15,-.2,.2);
      if (clip===CLIP.KNOCKBACK) {
        p.depth=-.46*beat(u,0,.37,1.37,.68);
        p.air=.132*max(0,1-((u-.17)/.17)**2);
        p.feet[1].z-=.11*slump;
      }
      break;
    }
    case CLIP.DOWNED: {
      // Hold the destination after the first cycle until Replay.
      const a=min(time,1.51), buckle=beat(a,.05,.54,1.07);
      p.fall=ease(.37,1.04,a);
      p.lift-=.217*buckle;
      p.bend+=.59*buckle-.12*beat(a,.65,.95,1.22);
      p.twist+=.37*buckle;
      p.shift-=.105*buckle;
      p.nod+=.48*buckle;
      // Clutch the chest on the way down.
      hand(l,buckle,-.15,-.1,.18);
      hand(r,buckle,-.05,-.3,.22);
      hand(l,p.fall,.265,-.292,.01);
      hand(r,p.fall,.15,-.34,.04);
      break;
    }
    case CLIP.REVIVE: getUp(p,time); break;
  }
}

// Strong reactions take over the resting pose. During an action retain
// its hand targets and use smaller accents, so stacked effects don't add
// a second swing to the weapon or drag a planted foot off the ground.
function react(p,st,t,idle) {
  const [l,r]=p.arms;
  const w=idle ? 1 : .27;
  const pulse=(a,b,c)=>beat(t,a,b,c)*w;
  if (st.wet) {
    const shake=pulse(.03,.46,1.15);
    p.nod+=.21*shake;
    p.look+=.41*sin(t*21)*shake;
    r.shrug+=.036*shake;
    if (idle) {
      // Wipe the face, and flick the water off the other hand.
      hand(l,shake,-.12+.03*sin(t*9),.13,.21,1.4);
      hand(r,shake,.12,-.2,.2+.035*sin(t*23));
    }
  }
  if (st.nightsight) {
    p.look+=w*(.57*beat(t,.12,.58,1.33,.79)-.26*beat(t,1.18,1.52,1.96));
    p.nod-=.13*w;
    // Shade the eyes, and keep the hand there as the head turns.
    if (idle) hand(l,1,-.09-.16*sin(p.look),.26,.03+.225*cos(p.look),3.5);
  }
  if (st.resolute) {
    p.bend-=.11*w;
    if (idle) { hand(l,1,-.04,-.167,.25); hand(r,1,.061,-.237,.266); }
  }
  if (st.corroded||st.singed||st.static) {
    const examine=pulse(.04,.65,1.85);
    p.look+=(st.corroded ? -.46 : .4)*examine;
    p.nod+=.26*examine;
    if (idle) {
      const flinch=st.static ? sin(24*t)*pulse(.47,.66,.97) : 0;
      hand(st.corroded ? l : r,examine,-.065,.024+.057*flinch,.32);
      // The other hand rubs the spot, or pokes at the sparks.
      hand(st.corroded ? r : l,examine,-.225+.05*Math.abs(flinch),-.045+.022*sin(t*11),.29+.02*sin(t*11));
      p.tilt+=.058*flinch;
    }
  }
  if (st.blinded) {
    p.look+=.25*w*sin(t*TAU);
    p.nod+=.18*w;
    if (idle) { hand(l,1,-.15,.122,.21); hand(r,.84,.093,-.035,.356); }
  }
  if (st.rooted) {
    const tug=pulse(.11,.5,.89)-pulse(.82,1.27,1.77);
    p.twist+=.41*tug;
    p.lift-=.046*w;
    p.nod+=.27*w;
    if (idle) { hand(l,1,.109,-.24,.138+.12*tug); hand(r,1,.085,-.24,.138-.12*tug); }
  }
  if (st.mired) {
    const pull=pulse(.17,.79,1.26);
    p.lift-=.043*w;
    p.bend+=.22*w;
    if (idle&&!st.rooted) {
      p.feet[1].y=.146*pull;
      p.sway-=.07*pull;
      // Haul at the stuck leg with both hands, then spread them for balance.
      for (const h of p.arms) hand(h,1,.16,-.27,.12);
      const haul=beat(t,.02,.28,1.2,.95);
      hand(r,haul,-.05,-.27+.07*pull,.22);
      hand(l,haul,-.22,-.23+.07*pull,.22);
    }
  }
  if (st.oiled||st.slippery) {
    const slip=pulse(.1,.45,1.04)-.46*pulse(.62,.95,1.65);
    p.tilt+=(st.slippery ? .35 : .18)*slip;
    p.lift-=.071*Math.abs(slip);
    if (idle) {
      if (!st.rooted) p.feet[0].z+=.185*slip;
      hand(l,1,.257,-.19+.23*slip,.096);
      hand(r,1,.245,-.15-.19*slip,-.084);
    }
  }
  if (st.poisoned) {
    const cough=pulse(.22,.45,1.03)+.68*pulse(.69,.86,1.32);
    p.bend+=.29*w+.34*cough;
    p.nod+=.24*w;
    p.sway-=.026*cough;
    if (idle) {
      // One arm across the belly, the other fist before the mouth to cough.
      hand(r,1,-.169,-.155,.17);
      hand(l,1,-.1,-.27,.17);
      hand(l,min(1,1.2*cough),-.14,.09,.2);
    }
  }
  if (st.chilled) {
    const shiver=sin(38*t)*pulse(.05,.4,1.4);
    p.tilt+=.036*shiver;
    p.nod+=.19*w;
    if (idle) {
      hand(l,1,-.258,-.075,.184);
      hand(r,1,-.228,-.159,.216);
      r.shrug=l.shrug=.028+.011*shiver;
    }
  }
  if (st.burning) {
    const flail=sin(TAU*t), wave=sin(2*TAU*t);
    p.twist+=w*.29*flail;
    p.sway+=.04*flail*w;
    p.nod-=.24*w;
    if (idle) {
      hand(l,1,.188,.107+.183*flail,.119+.116*wave);
      hand(r,1,.138,.093-.213*flail,.15-.119*wave);
      if (!st.rooted) p.feet[flail>0 ? 0 : 1].y=.118*flail**2;
    }
  }
  if (st.shocked) {
    const zap=(pulse(.17,.24,.55)+.71*pulse(.61,.66,.97)+pulse(1.33,1.4,1.75));
    p.tilt+=.138*zap*sin(47*t);
    p.bend-=.27*zap;
    if (idle) { hand(l,zap,.213,.09,.221); hand(r,zap,.16,-.02,.252); }
  }
}

/** Hands that hold something come up before the body, so that it is carried and not dragged. */
export function carry(p,left,right) {
  const [l,r]=p.arms;
  if (/torch/i.test(left)) hand(l,.95,.27,-.12,.26,1.4); // the flame stays clear of the face
  else if (left) hand(l,.85,.06,-.19,.24);
  if (right) hand(r,.85,.05,-.2,.26);
  p.cock=1.65;
  p.plane=.5;
}

// Curl runs from an extended hand to a wrapped grip. Small differences
// across the fingers keep resting hands relaxed and lead a release with
// the index finger. Roll rotates the forearm, flex bends at the wrist.
function gesture(p,action,st,t) {
  const [l,r]=p.arms;
  const clip=skills[action]||action;
  const u=t-releaseAt(action);
  for (const [i,h] of p.arms.entries()) {
    const swing=sin(TAU*t+i*Math.PI);
    h.curl=.26+.042*swing;
    h.splay=.22;
    h.roll=-.26;
    h.flex=.04+.05*swing;
    h.hook=0;
    if (st.frozen||st.stunned) {
      h.curl=st.frozen ? .46 : .16;
      h.flex=st.frozen ? .15 : -.24;
      continue;
    }
    if (gaits[clip]) {
      h.curl=clip===CLIP.WALK ? .34 : .74;
      h.flex=.09+(clip===CLIP.RUN ? 0 : .115*swing);
    }
    if (clip===CLIP.PUSH||clip===POSE.CAST||clip===POSE.BURST||clip===POSE.RAISE||clip===POSE.HEAL||clip===POSE.SPIN) {
      const open=beat(u,-.24,.04,.86,.27);
      const gather=beat(t,.04,releaseAt(action)-.22,releaseAt(action));
      h.curl+=.37*gather-.24*open;
      h.splay+=.76*open;
      h.roll+=((clip===POSE.HEAL || clip===POSE.RAISE) ? -1 : 1.33)*open;
      h.flex+=((clip===POSE.CAST || clip===CLIP.PUSH) ? 1.04 : .47)*open;
    }
    if (clip===CLIP.HIT||clip===CLIP.KNOCKBACK||clip===CLIP.JUMP||st.burning||st.shocked) {
      h.splay=.8;
      h.curl=.12;
    }
    if (st.chilled||st.resolute||clip===POSE.BASH) h.curl=.78;
    if (clip===CLIP.CRAFT) h.curl=i ? .9 : .35;
  }
  if (st.frozen||st.stunned) return;
  for (const h of p.arms) h.curl=mix(h.curl,h.knee ? .3 : .04,h.pin); // a palm that carries weight
  if (action===CLIP.IDLE||clip===CLIP.DRINK) l.curl=.8;
  if (st.nightsight) { l.curl=.06; l.splay=.1; }
  if (p.gear===GEAR.SWORD) {
    r.curl=1;
    l.curl=1;
  }
  if (p.gear===GEAR.SHIELD) l.curl=1;
  if (p.gear===GEAR.BOW) {
    l.curl=.98;
    r.hook=beat(t,.06,.36,releaseAt(action)+.11,releaseAt(action));
    r.curl*=1-beat(u,-.075,.061,.55);
    r.splay+=.49*beat(u,0,.14,.53);
  }
  if (clip===CLIP.THROW||clip===CLIP.DRINK) {
    const toss=clip===CLIP.THROW ? ease(-.065,.07,u) : 0;
    r.curl=.81*(1-toss)+.24*ease(.24,.83,u);
    r.splay=.18+.61*toss*(1-ease(.14,.72,u));
    r.flex+=.36*beat(u,0,.14,.67)*toss;
  }
}

// Standing at ease. Slower than the two seconds of the actions, and in three
// rhythms that don't meet: the breath, the weight from one leg to the other,
// and now and then a look around.
function rest(p,time) {
  const breath=sin(time*TAU/3.1-.6*sin(time*TAU/3.1)), lag=sin(time*TAU/3.1-.9);
  const turn=sin(time*TAU/8.3), side=turn*(1.5-.5*turn*turn);
  const late=sin(time*TAU/8.3-.5);
  const glance=sin(time*TAU/11.7)**3;
  p.lift=-.014+.006*breath-.005*side*side;
  p.sway=.03*side;
  p.roll=.075*side;
  p.pelvis=.09*side;
  p.tilt=-.05*side;
  p.twist=-.07*late;
  p.bend=.035-.032*breath;
  p.nod=-.03+.03*lag+.05*glance*glance;
  p.look=.42*glance-.6*p.twist;
  p.cant=.045*late;
  p.drift=.07*lag;
  p.flutter=.05+.04*lag;
  for (const [i,h] of p.arms.entries()) {
    const s=i ? 1 : -1;
    h.shrug=.009*breath;
    h.x=.05+.012*breath-.012*s*side;
    h.y=-.387+.006*breath;
    h.z=.045+.014*lag+.022*s*late;
  }
  onHip(p.arms[0],1);
  p.arms[0].y+=.006*breath;
}

// +Z is forward. Hands are offsets from the moving shoulder girdle, feet
// are independent floor anchors. All tracks can be sampled out of order.
export function poseAt(action,st,time) {
  const t=st.frozen ? 0 : time%2;
  const breath=sin(t*Math.PI), weight=sin(t*Math.PI-.65);
  const p={
    lift:-.014+.005*breath, sway:.012*weight, shift:0, air:0, depth:0, turn:0, fall:0,
    bend:.04-.023*breath, twist:.052*weight, tilt:.03*weight, pelvis:-.046*weight, roll:.03*weight,
    nod:-.055+.045*cos(t*Math.PI), look:.106*sin(t*Math.PI+.4), cant:-.025*weight,
    blink:beat(t,1.48,1.54,1.65), drift:.074*sin(t*Math.PI), flutter:.07*weight,
    seat:0, seated:0, gear:'', both:false, shield:false, cock:0, plane:0, tip:0, draw:0,
    feet:[-1,1].map(s=>({x:s*.112,y:0,z:-s*.03,yaw:s*.24,pitch:0})),
    arms:[-1,1].map(s=>({x:.05,y:-.385,z:.045+s*.02*weight,shrug:.006*breath,reach:0,out:.59,pin:0,knee:false,px:0,py:0,pz:0})),
  };
  if (st.frozen) {
    hand(p.arms[0],1,.11,.015,.29);
    hand(p.arms[1],1,.13,-.22,.154);
    p.twist=.23;
  } else if (st.stunned) {
    p.sway=.057*sin(Math.PI*t);
    p.lift-=.056;
    p.tilt=.18*sin(Math.PI*t-.8);
    p.bend=.23+.087*weight;
    p.cant=.29*cos(Math.PI*t);
    p.nod=.33;
    p.look=.34*cos(Math.PI*t);
    for (const h of p.arms) hand(h,1,.049,-.391,.095*weight);
  } else {
    if (action===CLIP.IDLE) rest(p,time);
    else perform(p,action,st,time);
    react(p,st,t,action===CLIP.IDLE);
  }
  gesture(p,action,st,t);
  return p;
}
