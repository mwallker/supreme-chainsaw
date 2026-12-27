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

// A soft attack and a separately timed recovery. Overlap the envelopes
// instead of stopping the entire body on every key pose.
const beat = (t,a,b,c,d=b) => ease(a,b,t)-ease(d,c,t);
const mix = (a,b,w) => a+(b-a)*w;
const hand = (h,w,x,y,z,out=.8) => {
  h.x=mix(h.x,x,w); h.y=mix(h.y,y,w); h.z=mix(h.z,z,w); h.out=mix(h.out,out,w);
};
const contact = { attack:.72, cleave:.76, slam:.87, shield_bash:.63, hit:.31,
  knockback:.31, shoot:.91, aimed_shot:1.13, flare_shot:.91, craft:.64, drink:1,
  frost_nova:.82, lightning:.65, tremor:.87, rockfall:.87, revive:1.06 };
export const releaseAt = id => contact[id] ?? .75;

function gait(p,clip,st,time) {
  const running=clip==='dash', back=clip==='drag';
  const cycle=time*(running ? 2 : 1)*(st.oiled || st.mired ? .5 : 1);
  const a=TAU*cycle, stride=(running ? .215 : back ? -.12 : .168);
  const stance=running ? .38 : .59;
  p.sway=(running ? .019 : .036)*sin(a+.18);
  p.lift=-.068+(running ? .064 : .038)*(.5-.5*cos(2*a-1.1));
  p.air=running ? .046*max(0,-cos(2*a-.9)) : 0;
  p.bend=back ? -.19 : running ? .36 : .105;
  p.pelvis=-.18*cos(a);
  p.roll=.055*sin(a-.4);
  p.twist=.19*cos(a-.3);
  p.tilt=-.05*sin(a);
  p.look=-p.twist*.87;
  p.nod-=p.bend*.72;
  p.flutter+=running ? .78 : .32;
  for (let i=0;i<2;i++) {
    // Supporting foot travels backwards at constant ground speed. Toe-off,
    // passing the other ankle and heel strike occupy the remaining cycle.
    const u=(cycle+(i===0 ? .5 : 0))%1, f=p.feet[i], h=p.arms[i];
    const swing=max(0,(u-stance)/(1-stance));
    const trail=sin(swing*Math.PI);
    f.x=(i===0 ? -1 : 1)*.085;
    f.z=stride*(u<stance ? 1-2*u/stance : 2*ease(.08,.94,swing)-1);
    f.y=(running ? .19 : .083)*trail**2 + (running ? .077 : .038)*beat(u,stance*.66,stance+.06,.91);
    f.pitch=(running ? .91 : .45)*beat(u,stance*.66,stance+.1,.92)-.16*beat(u,.85,.96,1);
    f.y=max(f.y,Math.abs(sin(f.pitch))*(f.pitch>0 ? .13 : .066)+.065*(cos(f.pitch)-1));
    const pendulum=-cos(TAU*u-.43);
    hand(h,1,.04,-.35+pendulum**2*.086+(running ? .085 : 0),.09+pendulum*(running ? .29 : .213));
    if (back) hand(h,1,-.022,-.096,.345+.032*cos(a));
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

function melee(p,id,t,st) {
  const [l,r]=p.arms;
  const at=releaseAt(id), u=t-at, high=skills[id]==='slam', wide=id==='cleave';
  const coil=beat(u,-at,-.23,-.025);
  const drive=beat(u,-.19,.084,.88,.17);
  const follow=beat(u,-.035,.175,.94,.255);
  const arc=beat(u,-.17,.02,.23);
  const guard=1-beat(u,-.55,-.27,.91,.47);
  lunge(p,t,at,st.rooted);
  p.gear=id==='rockfall'||id==='tremor' ? '' : 'sword';
  p.twist+=(high ? .42 : .98)*coil-(wide ? 1.18 : .78)*drive+.15*guard;
  p.bend+=-.21*coil+(high ? .68 : .33)*drive-.1*follow;
  p.tilt+=-.12*coil+.18*follow;
  p.look-=.79*p.twist;
  p.nod-=.64*p.bend;
  p.drift+=.27*coil-.4*follow;
  p.flutter+=.52*drive;
  // Ready guard, pull back, reach through impact, then fold the wrist.
  hand(r,1,.083,-.193,.28);
  hand(l,1,-.055,-.11,.247);
  const wind=beat(u,-at,-.18,.16,-.115);
  hand(r,wind,high ? .073 : .179,high ? .322 : .102,high ? .074 : .137,1.5);
  hand(l,wind,-.082,.013,.333);
  hand(r,drive,-.184,high ? -.175 : -.069,.307);
  hand(r,follow,-.227,-.212,.17);
  hand(r,arc,-.058,high ? .102 : .02,.407);
  hand(l,drive,.113,-.245,-.083);
  if (high) hand(l,wind,.06,.214,.16);
  r.reach=.035*arc;
  r.shrug=.047*wind;
  // Blade trails the shoulder. Its tip crosses the centre line on contact.
  const windBlade=beat(u,-at+.05,-.155,.055);
  const cut=beat(u,-.108,.158,1.02,.37);
  p.slash=-.28+(high ? .71 : 2.28)*windBlade-(wide ? 1.95 : high ? .12 : 1.27)*cut;
  p.edge=.63+(high ? 1.53 : .22)*windBlade-(high ? 1.32 : 1.04)*cut;
  p.bank=.31*windBlade-.38*cut;
  p.follow=high ? 0 : cut;
}

function perform(p,action,st,time) {
  const t=time%2, clip=skills[action]||action, at=releaseAt(action), u=t-at;
  const [l,r]=p.arms;
  const charge=beat(t,0,at-.23,at+.025);
  const thrust=beat(u,-.21,.028,.75,.19);
  const settle=beat(u,-.08,.17,.94,.36);
  const focus=beat(t,0,at-.21,1.67,at+.21);
  const locked=st.rooted && ['walk','dash','jump','knockback','drag','spin'].includes(clip);
  if (locked) return;
  switch (clip) {
    case 'walk': case 'dash': case 'drag': gait(p,clip,st,time); break;
    case 'jump': {
      const load=beat(t,.04,.34,.52), land=beat(t,1.07,1.21,1.72);
      const flight=max(0,min(1,(t-.52)/.55)), tuck=sin(Math.PI*flight);
      p.air=4*.364*flight*(1-flight);
      p.lift-=.173*load+.158*land;
      p.bend+=.73*load+.62*land-.19*tuck;
      p.shift-=.093*(load+land);
      p.nod-=.53*p.bend;
      const sweep=beat(t,.27,.64,1.25);
      for (const [i,h] of p.arms.entries()) {
        hand(h,beat(t,.04,.32,.6),.155,-.25,-.206);
        hand(h,sweep,.12,i ? .193 : .087,.32);
        hand(h,land,.22,-.227,.202);
        p.feet[i].y+=(i ? .125 : .057)*tuck;
        p.feet[i].z+=(i ? .127 : -.155)*tuck;
        p.feet[i].pitch=(i ? .23 : .77)*tuck;
      }
      p.flutter+=.67*beat(t,.83,1.12,1.51);
      break;
    }
    case 'attack': case 'cleave': case 'slam': melee(p,action,t,st); break;
    case 'push': case 'bash':
      lunge(p,t,at,st.rooted);
      if (clip==='bash') p.gear='shield';
      p.twist+=clip==='bash' ? .62*(thrust-charge) : .1*thrust;
      p.bend+=.31*thrust-.14*charge;
      p.look-=p.twist*.76;
      for (const h of p.arms) {
        hand(h,focus,-.043,-.055,.215);
        hand(h,thrust,0,.048,.411);
      }
      if (clip==='bash') hand(r,thrust,.108,-.26,-.091);
      break;
    case 'shoot': {
      const aim=beat(t,.03,.5,1.89,at+.245);
      const draw=beat(t,.28,.52,at+.054,at);
      const loose=beat(u,0,.162,.65);
      p.gear='bow';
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
      l.reach=.04*aim;
      break;
    }
    case 'throw': case 'cast': {
      const lob=clip==='throw', lash=action==='lightning';
      const whip=beat(u,-.15,.02,.51,.1);
      lunge(p,t,at,st.rooted);
      p.twist+=.73*charge-.61*thrust;
      p.bend+=.25*settle-.14*charge;
      p.look-=.83*p.twist;
      p.nod-=.6*p.bend;
      hand(r,beat(u,-at,-.21,.16,-.14),lob ? .23 : .04,lob||lash ? .25 : -.131,lob ? -.101 : .19,1.4);
      hand(r,thrust,-.085,-.081,.33);
      hand(r,whip,-.096,lob ? .173 : .088,.378);
      hand(l,charge,-.06,-.034,.32);
      hand(l,settle,.16,-.21,-.105);
      r.reach=.045*whip;
      if (lob && t<at) p.gear='flask';
      p.flutter+=.46*settle;
      break;
    }
    case 'drink': {
      hand(r,1,.046,-.25,.236);
      const sip=beat(t,.37,.93,1.67,1.16);
      p.gear='flask';
      p.sip=true;
      p.tip=.28*(1-focus)-1.24*sip;
      hand(r,focus,-.038,-.051,.28);
      hand(r,sip,-.151,.113,.231,1.3);
      p.nod+=.26*charge-.27*sip;
      p.look+=.21*charge;
      p.sway+=.03*sip;
      break;
    }
    case 'craft': {
      const tap=beat(t,.16,.47,.66)+.68*beat(t,.66,.9,1.05)+.43*beat(t,1.05,1.2,1.34);
      hand(l,1,-.166,-.194,.291);
      hand(r,1,-.144,-.118+.242*tap,.28-.095*tap);
      p.nod+=.39-.11*tap;
      p.bend+=.22-.08*tap;
      p.twist+=.12*tap;
      break;
    }
    case 'spit':
      p.bend+=-.26*charge+.5*thrust;
      p.nod+=.23*charge-.39*thrust;
      p.shift+=.08*thrust;
      break;
    case 'burst': case 'spin': case 'raise': case 'heal': {
      const raise=clip==='raise', heal=clip==='heal';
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
      if (clip==='spin') {
        p.turn=TAU*ease(.24,1.28,t);
        p.feet[0].y+=.09*beat(t,.29,.5,.75);
        p.feet[1].y+=.09*beat(t,.75,1,1.28);
      }
      break;
    }
    case 'hit': case 'knockback': {
      const recoil=beat(u,-.022,.123,.56), slump=beat(u,.09,.46,1.31);
      p.bend+=-.51*recoil+.44*slump;
      p.twist-=.42*recoil-.18*slump;
      p.nod-=.37*beat(u,0,.16,.49)-.29*slump;
      p.lift-=.083*slump;
      p.shift-=.083*recoil;
      hand(l,recoil,.175,-.114,.187);
      hand(r,slump,-.167,-.121,.177);
      if (clip==='knockback') {
        p.depth=-.46*beat(u,0,.37,1.37,.68);
        p.air=.132*max(0,1-((u-.17)/.17)**2);
        p.feet[1].z-=.11*slump;
      }
      break;
    }
    case 'downed': case 'revive': {
      // Hold the destination after the first cycle until Replay.
      const falling=clip==='downed';
      const a=falling ? min(time,1.51) : max(0,1.51-time);
      const buckle=beat(a,.05,.54,1.07);
      p.fall=ease(.37,1.04,a);
      p.lift-=.217*buckle;
      p.bend+=.59*buckle-.12*beat(a,.65,.95,1.22);
      p.twist+=.37*buckle;
      p.shift-=.105*buckle;
      p.nod+=.48*buckle;
      hand(l,p.fall,.265,-.292,.01);
      hand(r,p.fall,.15,-.34,.04);
      break;
    }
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
  }
  if (st.nightsight) {
    p.look+=w*(.57*beat(t,.12,.58,1.33,.79)-.26*beat(t,1.18,1.52,1.96));
    p.nod-=.13*w;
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
    if (idle&&!st.rooted) { p.feet[1].y=.146*pull; p.sway-=.07*pull; }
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
    if (idle) hand(r,1,-.169,-.155,.17);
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
    if (clip==='walk'||clip==='dash'||clip==='drag') {
      h.curl=clip==='walk' ? .34 : .72;
      h.flex=.09+.115*swing;
    }
    if (clip==='push'||clip==='cast'||clip==='burst'||clip==='raise'||clip==='heal'||clip==='spin') {
      const open=beat(u,-.24,.04,.86,.27);
      const gather=beat(t,.04,releaseAt(action)-.22,releaseAt(action));
      h.curl+=.37*gather-.24*open;
      h.splay+=.76*open;
      h.roll+=((clip==='heal' || clip==='raise') ? -1 : 1.33)*open;
      h.flex+=((clip==='cast' || clip==='push') ? 1.04 : .47)*open;
    }
    if (clip==='hit'||clip==='knockback'||clip==='jump'||st.burning||st.shocked) {
      h.splay=.8;
      h.curl=.12;
    }
    if (st.chilled||st.resolute||clip==='bash') h.curl=.78;
    if (clip==='craft') h.curl=i ? .9 : .35;
  }
  if (st.frozen||st.stunned) return;
  if (p.gear==='sword') {
    r.curl=1;
    l.curl=.63-.48*beat(u,-.23,.09,.75);
    l.splay=1-l.curl;
  }
  if (p.gear==='shield') l.curl=1;
  if (p.gear==='bow') {
    l.curl=.98;
    r.hook=beat(t,.06,.36,releaseAt(action)+.11,releaseAt(action));
    r.curl*=1-beat(u,-.075,.061,.55);
    r.splay+=.49*beat(u,0,.14,.53);
  }
  if (clip==='throw'||clip==='drink') {
    const toss=clip==='throw' ? ease(-.065,.07,u) : 0;
    r.curl=.81*(1-toss)+.24*ease(.24,.83,u);
    r.splay=.18+.61*toss*(1-ease(.14,.72,u));
    r.flex+=.36*beat(u,0,.14,.67)*toss;
  }
}

// +Z is forward. Hands are offsets from the moving shoulder girdle, feet
// are independent floor anchors. All tracks can be sampled out of order.
export function poseAt(action,st,time) {
  const t=st.frozen ? 0 : time%2;
  const breath=sin(t*Math.PI), weight=sin(t*Math.PI-.65);
  const p={
    lift:-.01+.005*breath, sway:.016*weight, shift:0, air:0, depth:0, turn:0, fall:0,
    bend:.058-.023*breath, twist:.052*weight, tilt:.038*weight, pelvis:-.046*weight, roll:.03*weight,
    nod:-.055+.045*cos(t*Math.PI), look:.106*sin(t*Math.PI+.4), cant:-.025*weight,
    blink:beat(t,1.48,1.54,1.65), drift:.074*sin(t*Math.PI), flutter:.07*weight,
    gear:'', edge:0, slash:0, bank:0, follow:0, tip:0, draw:0,
    feet:[-1,1].map(s=>({x:s*.121,y:0,z:-s*.052,yaw:s*.18,pitch:0})),
    arms:[-1,1].map(s=>({x:.066,y:-.363,z:.117+s*.027*weight,shrug:.006*breath,reach:0,out:.59})),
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
    perform(p,action,st,time);
    react(p,st,t,action==='idle');
  }
  gesture(p,action,st,t);
  return p;
}

// Visual cue at the point of contact. The preview never executes a skill.
export function releaseFx(action, {x,y}) {
  const skill = SKILLS[action];
  const c = skill?.c || '#ffdfa0';
  const aimed = { fx:x, fy:y, tx:x, ty:y+6, c };
  switch (action) {
    case 'shield_bash': return { type:'hit',x,y:y+1 };
    case 'hit': case 'knockback': return { type:'hit', x,y };
    case 'thornvine':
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
