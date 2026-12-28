import * as T from 'three';
import { KIND } from '../../data/enums.js';
import { CLIP, GEAR } from '../enums.js';
import { carry, HIP, poseAt, releaseAt } from './dummy-motion.js';
import { heldBy } from './dummy-gear.js';
import { bindDummy, dummyParts } from './dummy-model.js';

const { sin, cos }=Math;
const X=new T.Vector3(1,0,0), Y=new T.Vector3(0,1,0), Z=new T.Vector3(0,0,1);
const neutral=new T.Quaternion();
const reach=new T.Vector3(), bend=new T.Vector3(), axis=new T.Vector3();
const across=new T.Vector3(), up=new T.Vector3(), front=new T.Vector3();
const basis=new T.Matrix4();
const target=new T.Vector3(), pole=new T.Vector3(), direction=new T.Vector3();
const nock=new T.Vector3(), rest=new T.Vector3(.025,.079,-.15), tip=new T.Vector3();

// The rig lives in model space. Solve both links against the same target,
// keeping the elbow/knee on the side selected by the pole. Even at full
// extension the pieces keep their length and the joint doesn't flip.
function solve(upper,lower,end,target,pole,length,knee=false) {
  reach.subVectors(target,upper.position);
  const half=Math.min(length-.0001,reach.length()*.5);
  reach.normalize();
  bend.copy(pole).addScaledVector(reach,-reach.dot(pole)).normalize();
  lower.position.copy(upper.position).addScaledVector(reach,half)
    .addScaledVector(bend,Math.sqrt(length*length-half*half));
  end.position.copy(upper.position).addScaledVector(reach,2*half);
  // The bend plane is shared by the links, including when a hand crosses
  // the chest. Projecting a fixed right vector here can flip a raised arm.
  axis.crossVectors(reach,bend).normalize();
  if (knee) axis.negate();
  for (const link of [upper,lower]) {
    up.subVectors(link.position,link===upper ? lower.position : end.position).normalize();
    front.crossVectors(axis,up);
    front.normalize();
    across.crossVectors(up,front);
    link.quaternion.setFromRotationMatrix(basis.makeBasis(across,up,front));
  }
}

function poseLimb(n,s,p) {
  const foot=p.feet[s<0 ? 0 : 1], hand=p.arms[s<0 ? 0 : 1];
  const hip=n['leg'+s], ankle=n['boot'+s], shoulder=n['arm'+s], wrist=n['hand'+s];
  hip.position.set(.085*s,0,0).applyQuaternion(n.hips.quaternion).add(n.hips.position);
  target.set(foot.x,.065+foot.y+p.air,foot.z);
  pole.set(s*.23,.08,1);
  solve(hip,n['shin'+s],ankle,target,pole,.238,true);
  ankle.rotation.set(foot.pitch,foot.yaw,0,'YXZ');

  if (s<0&&p.both) holdHandle(n,p);
  else {
    poseArm(shoulder,n['fore'+s],wrist,n.body,s,p);
    if (hand.pin) lean(n,s,p,hand);
  }
  fingers(n,s,hand);
}

function fingers(n,s,h) {
  for (let i=0;i<4;i++) {
    const key=s+'_'+i;
    const curl=T.MathUtils.lerp(h.curl,i<3 ? .94 : .62,h.hook);
    const rest=(1-curl)*(.02+.067*i);
    n['base'+key].position.y=[.036,.011,-.013,-.035][i]+h.hook*(i===0 ? .009 : -.004);
    n['base'+key].rotation.set((i-1.42)*.126*h.splay*(1-curl),-.81*curl-rest,0);
    n['mid'+key].rotation.y=-.98*curl-rest;
    n['tip'+key].rotation.y=-.92*curl-.43*rest;
  }
  const tuck=h.curl+.4*h.hook;
  n['thumb'+s].rotation.set(-.34+.23*tuck,-.48-.62*tuck,0);
  n['thumbEnd'+s].rotation.set(.42+.35*tuck,.23+.63*tuck,0);
}

const forward=new T.Vector3(), handle=new T.Vector3(), offset=new T.Vector3();
function poseArm(shoulder,elbow,wrist,body,s,p) {
  const h=p.arms[s<0 ? 0 : 1], q=body.quaternion;
  shoulder.position.set(.184*s,.307+h.shrug,h.reach).applyQuaternion(q).add(body.position);
  target.set(s*h.x,h.y,h.z).applyQuaternion(q).add(shoulder.position);
  // An arm that crosses the front keeps its elbow out, or it would pass
  // through the chest.
  const cross=T.MathUtils.smoothstep(-h.x,0,.2);
  pole.set(s*(h.out+.9*cross),-.72,1.1*cross-1).applyQuaternion(q);
  if (h.hook) pole.lerp(offset.set(1,-.32,-1),h.hook);
  const item=s>0 ? p.gear===GEAR.SWORD||p.sip : p.gear===GEAR.BOW||p.gear===GEAR.SHIELD||p.shield;
  bendArm(shoulder,elbow,wrist,s,p,h,item);
}
function bendArm(shoulder,elbow,wrist,s,p,h,item,along) {
  solve(shoulder,elbow,wrist,target,pole,.209);
  forward.subVectors(wrist.position,elbow.position).normalize();
  // The IK target is inside the fist. Move back along the forearm to
  // its ball joint, rotate the palm there, then recover the grip centre.
  wrist.position.addScaledVector(forward,-.06);
  if (item) {
    handle.set(0,1,0);
    if (along) handle.copy(along);
    else if (p.gear===GEAR.SWORD) {
      // The way the stroke goes, seen from the forearm. The blade trails it.
      across.set(cos(p.plane),-sin(p.plane),0).cross(forward).normalize();
      handle.copy(forward).multiplyScalar(cos(p.cock)).addScaledVector(across,-sin(p.cock));
    } else if (p.gear===GEAR.FLASK) {
      handle.applyAxisAngle(X,p.tip);
    }
    across.crossVectors(handle,forward).normalize();
    front.crossVectors(across,handle);
    wrist.quaternion.setFromRotationMatrix(basis.makeBasis(across,handle,front));
  } else {
    wrist.quaternion.copy(elbow.quaternion);
    wrist.rotateX(Math.PI/2);
    wrist.rotateZ(s*h.roll);
    wrist.rotateY(s*h.flex);
    if (h.hook) wrist.quaternion.slerp(neutral,h.hook);
  }
  wrist.position.add(offset.set(-s*.018,0,.064).applyQuaternion(wrist.quaternion));
}

// Put the weight of an arm on a flat palm: on the ground, or on the knee. The
// back of the hand looks up, and the arm is solved again to reach the spot.
const flat=new T.Quaternion(), palm=new T.Vector3();
function lean(n,s,p,h) {
  const shoulder=n['arm'+s], elbow=n['fore'+s], wrist=n['hand'+s];
  if (h.knee) palm.copy(n['shin'+s].position).add(offset.set(0,.075,-.02));
  else palm.set(h.px,h.py,h.pz);
  goal.copy(wrist.position).lerp(palm,h.pin);
  across.set(0,s,0);
  front.set(h.knee ? -s*.25 : s*.55,0,h.knee ? 1 : -.8).normalize();
  flat.setFromRotationMatrix(basis.makeBasis(across,up.crossVectors(front,across),front));
  flat.slerp(wrist.quaternion,1-h.pin);
  // From the grip back to the wrist, which is what the arm has to reach.
  target.copy(goal).sub(offset.set(-s*.018,0,.064).applyQuaternion(flat));
  const joint=palm.copy(target);
  for (let i=0;i<4;i++) {
    solve(shoulder,elbow,wrist,target,pole,.209);
    forward.subVectors(wrist.position,elbow.position).normalize();
    wrist.position.addScaledVector(forward,-.06);
    target.add(joint).sub(wrist.position);
  }
  wrist.quaternion.copy(flat);
  wrist.position.add(offset.set(-s*.018,0,.064).applyQuaternion(flat));
}

// The second hand closes on the handle below the first. Turning the palm to
// the handle moves the grip, so aim again by what is missing.
const goal=new T.Vector3(), swordAxis=new T.Vector3();
const CROSS=.4; // cosine of the angle
function holdHandle(n,p) {
  const h=p.arms[0], q=n.body.quaternion, wrist=n['hand-1'], shoulder=n['arm-1'];
  swordAxis.copy(Y).applyQuaternion(n.hand1.quaternion);
  goal.copy(n.hand1.position).addScaledVector(swordAxis,-.095);
  shoulder.position.set(-.184,.307+h.shrug,h.reach).applyQuaternion(q).add(n.body.position);
  target.copy(goal);
  // Both the wrist and the elbow have a say in how the palm meets the handle.
  // Turn the elbow until the forearm crosses the handle at a good angle.
  direction.subVectors(goal,shoulder.position);
  const half=Math.min(.99,direction.length()/.418), side=Math.sqrt(1-half*half);
  direction.normalize();
  const along=direction.dot(swordAxis);
  up.copy(swordAxis).addScaledVector(direction,-along);
  const slant=up.length(), turn=(half*along-CROSS)/(side*slant);
  const lift=turn/(1+turn**4)**.25; // eases into the limit of one, so that the elbow doesn't jump there
  across.crossVectors(direction,swordAxis).normalize(); // away from the body
  pole.copy(up).multiplyScalar(lift/slant).addScaledVector(across,Math.sqrt(1-lift*lift));
  for (let i=0;i<5;i++) {
    bendArm(shoulder,n['fore-1'],wrist,-1,p,h,true,swordAxis);
    target.add(goal).sub(wrist.position);
  }
}

// Arrow between the index and middle fingers, above the bow knuckles.
const nockOffset=new T.Vector3(0,.026,.008);
function drawBow(n,amount) {
  nock.copy(n.hand1.position).add(nockOffset).sub(n.bow.position).lerp(rest,1-amount);
  for (const s of [-1,1]) {
    const line=n['string'+s];
    tip.set(0,s*.344,-.15);
    line.position.lerpVectors(nock,tip,.5);
    line.scale.z=nock.distanceTo(tip);
    line.quaternion.setFromUnitVectors(Z,tip.sub(nock).normalize());
  }
  return nock.add(n.bow.position);
}

// Use the very same wrist solve for release points and earlier blade
// positions, even on a backward seek. Never change the displayed rig.
const body=new T.Object3D(), upper=new T.Object3D(), lower=new T.Object3D(), grip=new T.Object3D();
function sampleGrip(p) {
  body.position.set(p.sway,HIP+p.lift+p.air,p.shift);
  body.rotation.set(p.bend,p.twist,p.tilt,'YXZ');
  poseArm(upper,lower,grip,body,1,p);
  return grip;
}
function sweep(trail,e,t) {
  const pos=trail.geometry.attributes.position;
  for (let i=0;i<pos.count/2;i++) {
    const pose=poseAt(e.action,e.st,t-i*.01);
    const {position:wrist,quaternion}=sampleGrip(pose);
    const dir=direction.copy(Y).applyQuaternion(quaternion);
    wrist.addScaledVector(dir,.23).toArray(pos.array,i*6);
    wrist.addScaledVector(dir,.403).toArray(pos.array,i*6+3);
  }
  pos.needsUpdate=true;
  const u=t-releaseAt(e.action);
  trail.material.opacity=T.MathUtils.smoothstep(u,-.17,-.03)*(1-T.MathUtils.smoothstep(u,.09,.26));
}

function equipment(n,inner,e,p) {
  const t=e.age%2, at=releaseAt(e.action), u=t-at;
  const tossing=e.action===CLIP.THROW&&!e.st.stunned&&!e.st.frozen&&u>=0&&u<.68;
  const bow=p.gear===GEAR.BOW;
  // Detach unused props so their bounds don't enlarge the frozen shell.
  for (const gear of [n.sword,n.flask,n.bow,n.shield,n.trail,n.arrow]) {
    const active=gear.name===p.gear || (gear===n.shield&&p.shield) || (gear===n.flask&&tossing)
      || (gear===n.trail&&p.gear===GEAR.SWORD&&u>-.17&&u<.26)
      || (gear===n.arrow&&bow&&t>.495&&u<.37);
    if (!active) gear.removeFromParent();
    else if (!gear.parent) inner.add(gear);
  }
  if (n.sword.parent) {
    n.sword.position.copy(n.hand1.position);
    n.sword.quaternion.copy(n.hand1.quaternion);
    n.sword.rotateY(Math.PI/2); // an edge, not the flat, in line with the knuckles
    if (n.trail.parent) sweep(n.trail,e,t);
  }
  if (n.shield.parent) {
    n.shield.position.copy(n['hand-1'].position);
    n.shield.rotation.set(-.1,p.twist*.4,0);
  }
  if (n.flask.parent) {
    n.flask.quaternion.copy(n.hand1.quaternion);
    n.flask.position.copy(n.hand1.position);
    if (tossing) {
      const k=u/.68;
      const start=sampleGrip(poseAt(e.action,e.st,at));
      n.flask.position.copy(start.position).lerp(offset.set(0,.09,2.7),k);
      n.flask.position.y+=3.8*k*(1-k);
      n.flask.quaternion.copy(start.quaternion);
      n.flask.rotateX(k*7);
    }
  }
  if (bow) {
    n.bow.position.copy(n['hand-1'].position);
    const nock=drawBow(n,p.draw);
    if (!n.arrow.parent) return;
    n.arrow.position.copy(nock);
    const rest=offset.set(.025,.079,0).add(n.bow.position);
    n.arrow.quaternion.setFromUnitVectors(Y,rest.sub(nock).normalize());
    if (u>=0) {
      const start=sampleGrip(poseAt(e.action,e.st,at)).position.add(nockOffset);
      const end=offset.set(start.x,start.y-.03,3.4);
      n.arrow.position.copy(start).lerp(end,u/.37);
      n.arrow.quaternion.setFromUnitVectors(Y,end.sub(start).normalize());
    }
  }
}

// Someone in the world has no clip to play: the legs follow the way the body goes.
const RUN=2.2, STRIDE={walk:.667,run:1.25}, FASTEST=3; // metres a second; metres of a cycle; cycles a second
const RATE={walk:1,run:1.5}; // cycles in a second of the clip
function blend(a,b,w) {
  for (const key in a) {
    if (typeof a[key]==='number') a[key]+=(b[key]-a[key])*w;
    else if (typeof a[key]==='object') blend(a[key],b[key],w);
  }
  return a;
}
// A clip of the playground lasts two seconds, an ability as long as its stages say. The blow lands at the release.
const END=1.95, RECOVER=.75, IN=.07, OUT=.3; // the end of a clip; seconds from the release to the end, to take over the body and to give it back
const STROKES=new Set([CLIP.ATTACK,CLIP.HEAVY,CLIP.CLEAVE,CLIP.SLAM]);
/** The clip for a motion with what is in the hands. */
function clipFor(clip,{left,two}) {
  if (clip===CLIP.ATTACK&&two) return CLIP.HEAVY;
  return clip===CLIP.SLAM&&left ? CLIP.ATTACK : clip; // the other hand is not free
}
/** Works out the hands of pose `p`: `clip` is what is being played, if anything, and `loosed` says that it has let go. */
function grasp(p,held,clip,loosed) {
  const lob=clip===CLIP.THROW;
  p.right=lob ? loosed ? '' : GEAR.FLASK : held.right||'';
  p.left=held.left||'';
  p.gear=p.left===GEAR.BOW ? GEAR.BOW : lob ? p.right : p.right ? GEAR.SWORD : '';
  p.shield=!!p.left&&p.left!==GEAR.BOW;
  const [l,r]=p.arms;
  if (p.right) r.curl=1;
  if (p.left) l.curl=1;
}
function walker(r,held) {
  const me={action:CLIP.IDLE,age:0,st:{}}, none={};
  let act=null, clip='', began=0, windup=0;
  let last=null, x=0, z=0, speed=0, cycle=0, going=0;
  return (actor,time)=>{
    const {position}=r.g, size=r.inner.scale.x, dt=last===null ? 0 : time-last;
    if (dt>0) {
      const now=Math.hypot(position.x-x,position.z-z)/dt/size, ease=1-Math.exp(-dt*12);
      const step=now<20 ? now : 0; // further than that it was put there
      speed+=(step-speed)*ease;
      going+=((step>.15 ? 1 : 0)-going)*ease;
    }
    last=time; x=position.x; z=position.z;
    const lying=actor.dead||actor.downed;
    me.st=lying ? none : actor.st||none;
    me.age=lying ? 0 : time;
    const still=poseAt(CLIP.IDLE,me.st,me.age);
    if (!lying&&going>=.02) {
      const gait=speed>RUN ? CLIP.RUN : CLIP.WALK;
      cycle+=dt*Math.min(FASTEST,speed/STRIDE[gait]);
      blend(still,poseAt(gait,me.st,cycle/RATE[gait]),Math.min(1,going*1.05));
    }
    const stuck=lying||me.st.frozen||me.st.stunned;
    if (!stuck) carry(still,held.left,held.right);
    if (r.act&&r.act!==act&&r.act.m.clip) { clip=clipFor(r.act.m.clip,held); began=r.act.at/1000; windup=r.act.windup/1000; }
    act=r.act;
    const after=time-began-windup;
    if (stuck||after>=RECOVER) clip='';
    if (clip) {
      const at=releaseAt(clip), t=after<0 ? at*Math.max(0,1+after/windup) : at+(END-at)*after/RECOVER;
      const p=poseAt(clip,me.st,t), turn=t<1.3 ? p.turn : 0; // a whole turn ends where it began
      if (!STROKES.has(clip)) { p.cock=still.cock; p.plane=still.plane; }
      if (held.left===GEAR.SHIELD&&clip===CLIP.ATTACK) p.both=false;
      blend(still,p,Math.min(1,Math.max(0,time-began)/IN)*Math.min(1,(RECOVER-after)/OUT));
      still.turn=turn;
      still.both=p.both&&!!held.right&&after<RECOVER-OUT;
    }
    grasp(still,held,clip,after>=0);
    still.nocked=clip===CLIP.SHOOT&&after<0&&still.draw>.05;
    return [me,still];
  };
}

/** What somebody in the world holds. The effects of an ability draw what flies, and the trail of a blow. */
function holdGear(n,inner,p) {
  for (const name of Object.values(GEAR)) {
    const gear=n[name];
    if (name!==p.right&&name!==p.left&&!(name===GEAR.ARROW&&p.nocked)) { if (gear.parent) gear.removeFromParent(); }
    else if (!gear.parent) inner.add(gear);
  }
  if (p.right) {
    const gear=n[p.right];
    gear.position.copy(n.hand1.position);
    gear.quaternion.copy(n.hand1.quaternion);
    if (p.right!==GEAR.FLASK) gear.rotateY(p.right===GEAR.SWORD||p.right===GEAR.DAGGER ? Math.PI/2 : -Math.PI/2); // the edge in line with the knuckles
  }
  if (!p.left) return;
  const gear=n[p.left];
  gear.position.copy(n['hand-1'].position);
  if (p.left===GEAR.SHIELD) gear.rotation.set(-.1,p.twist*.4,0);
  else if (p.left===GEAR.BOW) {
    const nock=drawBow(n,p.draw);
    if (!p.nocked) return;
    n.arrow.position.copy(nock);
    n.arrow.quaternion.setFromUnitVectors(Y,offset.set(.025,.079,0).add(gear.position).sub(nock).normalize());
  } else gear.quaternion.copy(n['hand-1'].quaternion);
}

export function buildDummy(entity, r, lowPower=false) {
  const {root:inner,nodes:n}=dummyParts();
  for (const name of Object.values(GEAR)) n[name].removeFromParent(); // or it would be baked into the body
  r.h=1.18;
  r.head=[0,1.02,.012,.14];
  r.eyes=[[-.06,1.01,.133],[.06,1.01,.133]];
  const follow=walker(r,heldBy(entity));
  r.limbs=true;
  r.torch=n.litTorch; // the renderer lights it
  r.animate = (actor, time) => {
    // The playground plays a clip at a time of its choice.
    const [e,p]=actor.age==null ? follow(actor,time) : [actor,poseAt(actor.action,actor.st,actor.age)];
    inner.rotation.set(-p.fall*Math.PI/2,p.turn,0,'YXZ');
    inner.position.set(0,p.fall*.17,p.depth);
    n.hips.position.set(p.sway,HIP+p.lift+p.air,p.shift);
    n.hips.rotation.set(T.MathUtils.lerp(.24*p.bend,p.seat,p.seated),p.pelvis,p.roll,'YXZ');
    n.body.position.copy(n.hips.position);
    n.body.rotation.set(p.bend,p.twist,p.tilt,'YXZ');
    n.head.rotation.set(p.nod,p.look,p.cant,'YXZ');
    for (const s of [1,-1]) { // the sword hand first, for the other may hold on to the same handle
      n['eye'+s].scale.y=1-.93*p.blink;
      n['tail'+s].rotation.set(.25+p.flutter+s*.048,.1*s,s*.28+p.drift);
      poseLimb(n,s,p);
    }
    if (actor.age==null) holdGear(n,inner,p);
    else equipment(n,inner,e,p);
  };
  r.animate({action:CLIP.IDLE,age:0,st:{}},0);
  const {skeleton,detail}=bindDummy(inner,lowPower,entity.kind===KIND.PLAYER ? entity.color : undefined);
  r.detail=detail;
  r.disposeRig=()=>skeleton.dispose();
  r.inner.add(inner);
}
