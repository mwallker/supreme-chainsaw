import * as THREE from 'three';
import { poseAt } from './dummy-motion.js';

// Reuse the same geometry and finishes across scene switches.
const box = new THREE.BoxGeometry();
const ball = new THREE.SphereGeometry(1, 12, 8);
const drum = new THREE.CylinderGeometry(1,1,1,16);
const chest = new THREE.CylinderGeometry(1,.73,1,10);
const bladeTip = new THREE.CylinderGeometry(.02,1,.1,4);
const bow = new THREE.TorusGeometry(.36,.017,6,24,2.4);
const paint = color => new THREE.MeshStandardMaterial({ color, flatShading:true });
const oak = paint('#cd8845'), maple = paint('#f4ba71'), leather = paint('#754027');
const iron = paint('#393137'), brass = paint('#ffbb50'), teal = paint('#168481');
const red = paint('#d73a24'), ivory = paint('#fff0c1');
const eye = new THREE.MeshBasicMaterial({ color:'#88ffed' });
const glow = new THREE.MeshBasicMaterial({ color:'#ff647c' });

function joint(parent,x=0,y=0,z=0) {
  const part = new THREE.Group();
  parent.add(part);
  part.position.set(x,y,z);
  return part;
}
function part(parent, geometry, material, x,y,z, w,h,d) {
  const m = new THREE.Mesh(geometry,material);
  m.position.set(x,y,z);
  m.scale.set(w,h,d);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
function pin(parent,x,y,z,r,material=brass) {
  return part(parent,ball,material,x,y,z,r,r,r);
}
function band(parent,y,r,h,material) {
  return part(parent,drum,material,0,y,0,r,h,r);
}
function target(parent,z,radius) {
  for (const [i,material] of [leather,ivory,red,ivory,red].entries()) {
    const r = radius*(1-i*.195);
    part(parent,drum,material,0,0,z+i*.006,r,.012,r).rotation.x = Math.PI/2;
  }
}
function equipment() {
  const sword = new THREE.Group(), shield = new THREE.Group();
  const longbow = new THREE.Group(), flask = new THREE.Group();
  band(sword,0,.026,.25,leather);
  pin(sword,0,-.12,0,.038);
  part(sword,box,brass,0,.105,0,.25,.04,.05);
  part(sword,box,ivory,0,.35,0,.082,.46,.035);
  part(sword,box,brass,0,.33,.018,.014,.39,.005);
  part(sword,bladeTip,ivory,0,.625,0,.055,1,.026);
  part(shield,drum,teal,0,0,.07,.22,.065,.22).rotation.x = Math.PI/2;
  target(shield,.106,.205);
  part(longbow,bow,leather,0,0,-.34,1,1,1).rotation.set(0,-Math.PI/2,-1.2,'YXZ');
  const strings = [-1,1].map(side => {
    const end = new THREE.Vector3(0,side*.336,-.21);
    const line = part(longbow,box,ivory,0,0,0,.005,.005,1);
    return nock => {
      line.position.lerpVectors(nock,end,.5);
      line.scale.z = nock.distanceTo(end);
      line.quaternion.setFromUnitVectors(forward,direction.subVectors(end,nock).normalize());
    };
  });
  const forward = new THREE.Vector3(0,0,1), direction = new THREE.Vector3();
  const nock = new THREE.Vector3(), rest = new THREE.Vector3(0,0,-.21);
  longbow.draw = (hand,amount) => {
    longbow.worldToLocal(hand.getWorldPosition(nock)).lerp(rest,1-amount);
    for (const stretch of strings) stretch(nock);
  };
  band(longbow,0,.025,.13,brass);
  pin(flask,0,.04,0,.075,glow);
  band(flask,.12,.034,.07,brass);
  return { sword,shield,bow:longbow,flask };
}

function limb(torso,hips,side) {
  const shoulder = joint(torso,.224*side,.296);
  const elbow = joint(shoulder,0,-.195);
  const hand = joint(elbow,0,-.19);
  pin(shoulder,0,0,0,.079,iron);
  pin(shoulder,.072*side,0,0,.025);
  band(shoulder,-.104,.058,.13,maple);
  pin(elbow,0,0,0,.057,iron);
  band(elbow,-.09,.066,.136,oak);
  band(elbow,-.145,.069,.04,teal);
  band(elbow,-.164,.07,.012,brass);
  pin(hand,0,0,0,.065,leather);
  pin(hand,-side*.044,0,.039,.034,oak);

  const hip = joint(hips,.109*side);
  const knee = joint(hip,0,-.202);
  const ankle = joint(knee,0,-.202);
  pin(hip,0,0,0,.079,iron);
  band(hip,-.105,.075,.137,oak);
  pin(knee,0,0,0,.073,iron);
  pin(knee,0,0,.05,.039);
  band(knee,-.11,.073,.131,maple);
  band(knee,-.149,.078,.032,leather);
  part(ankle,box,leather,0,-.007,.03,.157,.106,.214);
  part(ankle,box,iron,0,-.057,.03,.16,.026,.219);
  part(ankle,box,oak,0,0,.1,.157,.08,.08);

  return { hand, pose(p,arm) {
    shoulder.rotation.set(-arm.raise,-side*arm.cross,side*arm.spread,'YXZ');
    elbow.rotation.x = -arm.elbow;
    // Two equal links reach the planted ankle while the pelvis bobs.
    // The toes stay parallel to the ground during the swing.
    const z = side*p.stride;
    const drop = .389 + Math.min(0,p.lift) - Math.max(0,side*p.step);
    const bend = Math.acos(Math.min(1,Math.hypot(z,drop)/.404));
    hip.rotation.x = -Math.atan2(z,drop)-bend;
    knee.rotation.x = 2*bend;
    ankle.rotation.x = -hip.rotation.x-knee.rotation.x;
  }};
}

export function buildDummy() {
  const g = new THREE.Group(), inner = joint(g), hips = joint(inner);
  const torso = joint(hips), head = joint(torso,0,.435);
  const arms = [-1,1].map(side => limb(torso,hips,side));
  const gear = equipment();
  band(hips,.025,.167,.105,leather);
  band(hips,.078,.165,.029,brass);
  part(torso,chest,oak,0,.215,0,.198,.28,.145);
  target(joint(torso,0,.211),.137,.134);
  band(torso,.376,.17,.074,teal);
  band(torso,.41,.162,.024,brass);
  for (const side of [-1,1]) {
    part(torso,box,teal,.052*side,.259,-.166,.09,.28,.024).rotation.z = .24*side;
    pin(head,.151*side,.1,0,.038);
  }
  band(torso,.43,.089,.092,iron);
  band(head,.103,.155,.188,maple);
  band(head,.195,.16,.034,leather);
  band(head,.216,.147,.019,brass);
  band(head,.115,.159,.079,iron);
  const eyes = [-1,1].map(side => part(head,ball,eye,.067*side,.115,.145,.02,.031,.013));
  for (const side of [-1,1]) {
    pin(head,.11*side,.048,.109,.012,leather);
  }
  const eyePos = new THREE.Vector3();
  return { g, inner, h:1.13,
    eyePosition(side) { return eyes[side < 0 ? 0 : 1].getWorldPosition(eyePos); },
    animate(e) {
      const p = poseAt(e.action,e.st,e.age);
      g.rotation.y = 0;
      inner.rotation.set(-p.fall*Math.PI/2,0,0);
      inner.position.set(0,p.fall*.185,p.depth);
      hips.position.y = .459 + p.lift;
      torso.rotation.set(p.bend,p.twist,p.tilt,'ZXY');
      head.rotation.set(p.nod,p.look,0);
      arms.forEach((arm,i) => arm.pose(p,p.arms[i]));
      // Detach unused props so they never enlarge the frozen shell's bounds.
      for (const [name,prop] of Object.entries(gear)) {
        if (p.gear !== name) { prop.removeFromParent(); continue; }
        const i = name === 'shield' || name === 'bow' ? 0 : 1;
        if (!prop.parent) arms[i].hand.add(prop);
        const arm = p.arms[i];
        if (name === 'sword') prop.rotation.x = 1.32+.76*arm.raise;
        else if (name === 'flask' && e.action === 'throw') prop.rotation.x = .55*arm.raise;
        else {
          // Keep the bow vertical, the shield facing out and the flask tipped
          // towards the mouth, independent of the elbow and shoulder angles.
          arms[i].hand.getWorldQuaternion(prop.quaternion).invert();
          if (name === 'flask') prop.rotateX(-.68*arm.raise);
          if (name === 'bow') prop.draw(arms[1].hand,p.draw);
        }
      }
    },
  };
}
