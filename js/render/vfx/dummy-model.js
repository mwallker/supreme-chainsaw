import * as T from 'three';
import { GEAR } from '../enums.js';
import { MISSING } from '../missing.js';
import { finest } from '../detail.js';

// Revolved profiles give the turned wood and the hammered rims their own
// silhouette. Each row is [height, half width, half depth, forward offset].
const tau = Math.PI*2;
function finish(color, metalness=0, roughness=.66) {
  return new T.MeshStandardMaterial({color,metalness,roughness,vertexColors:true});
}
const iron = finish('#342e36',.22), leather = finish('#633022'), dark = finish('#331e1c');
const brass = finish('#e59b46',.38,.36), gold = finish('#ffda82',.32,.32);
const teal = finish('#10787b'), sea = finish('#26a59a'), deep = finish('#094452');
const wood = finish('#cd7739'), light = finish('#f3b768'), bone = finish('#ffe4ad');
const red = finish('#c52e19'), steel = finish('#cae5ec',.35,.24);
const pole = finish('#cd7739'); // wood without its grain, for what is baked with the painted parts
const eye = new T.MeshBasicMaterial({color:'#86fff0',toneMapped:false});
const glow = new T.MeshBasicMaterial({color:'#ff5973'}), flame = new T.MeshBasicMaterial({color:'#ffc04a'});
const arcane = new T.MeshBasicMaterial({color:'#c3a6ff'}), storm = new T.MeshBasicMaterial({color:'#fff38a'});

// Continuous fine growth lines with darker wandering bands. Generated once,
// with no image downloads or dependence on the simulation random stream.
function grain() {
  const size=256, data=new Uint8Array(size*size*4);
  for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
    const u=tau*x/size, v=tau*y/size;
    const a=18*u+1.6*Math.sin(5*u+v)+.8*Math.sin(3*u-v)+.3*Math.sin(10*u+2*v);
    const line=Math.pow(.5+.5*Math.cos(a*2+.6*Math.sin(8*u-v)),8);
    const shade=229+12*Math.sin(a)-38*line+6*Math.cos(95*u+3*Math.sin(v+u));
    data.set([shade,shade,shade,255],(y*size+x)*4);
  }
  const tex=new T.DataTexture(data,size,size);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.magFilter=T.LinearFilter;
  tex.minFilter=T.LinearMipmapLinearFilter;
  tex.generateMipmaps=tex.needsUpdate=true;
  return tex;
}


function joint(parent,name,x=0,y=0,z=0) {
  const node=new T.Group();
  node.name=name;
  node.position.set(x,y,z);
  parent.add(node);
  return node;
}
function mesh(parent,geo,mat,x=0,y=0,z=0) {
  const m=new T.Mesh(geo,mat);
  m.position.set(x,y,z);
  m.castShadow=m.receiveShadow=true;
  parent.add(m);
  return m;
}
function shell(parent,mat,rows,n=24) {
  const pos=[],uv=[],colors=[],idx=[];
  rows.forEach(([y,w,d=w,z=0],j)=>{
    for (let i=0;i<=n;i++) {
      const a=i*tau/n, k=pos.length/3;
      pos.push(Math.sin(a)*w,y,z+Math.cos(a)*d);
      uv.push(i/n,y*2.7);
      const shade=.68+.32*Math.sin(Math.PI*(j+.5)/rows.length);
      colors.push(shade,shade,shade);
      if (j&&i) idx.push(k-n-2,k-n-1,k,k-n-2,k,k-1);
    }
  });
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return mesh(parent,geo,mat);
}
function rim(parent,mat,y,w,h,d=w) {
  const b=Math.min(.005,h*.25), a=y-h/2, c=y+h/2;
  return shell(parent,mat,[[a,0],[a,w-b,d-b],[a+b,w,d],[c-b,w,d],[c,w-b,d-b],[c,0]]);
}
const sphere=new T.SphereGeometry(1,16,10), smallSphere=new T.SphereGeometry(1,10,6);
sphere.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(sphere.attributes.position.count*3).fill(1),3));
function oval(parent,mat,x,y,z,w,h=w,d=w) {
  const m=mesh(parent,sphere,mat,x,y,z);
  m.scale.set(w,h,d);
  return m;
}
// Raised, bevelled inlays in the XY plane.
function plate(parent,mat,outline,z,depth=.009,bevel=.003) {
  const shape=new T.Shape(outline.map(([x,y])=>new T.Vector2(x,y)));
  const geo=new T.ExtrudeGeometry(shape,{depth,bevelSize:bevel,bevelThickness:bevel,bevelSegments:2});
  geo.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(geo.attributes.position.count*3).fill(1),3));
  return mesh(parent,geo,mat,0,0,z);
}
function diamond(parent,mat,y,z,w,h) {
  return plate(parent,mat,[[0,y-h],[w,y],[0,y+h],[-w,y]],z,.006,.002);
}
function bullseye(parent,r) {
  for (const [i,mat] of [dark,brass,red,bone,red,bone,red].entries()) {
    const disc=rim(parent,mat,0,r*[1,.96,.89,.73,.56,.39,.235][i],i===0 ? .025 : .009);
    disc.rotation.x=Math.PI/2;
    disc.position.z=i*.005;
  }
  for (let i=0;i<8;i++) oval(parent,gold,r*.927*Math.cos(i*tau/8),r*.927*Math.sin(i*tau/8),.013,.004);
}
function mask(head) {
  // A carved brow and cheek guards frame the recessed, luminous eyes.
  shell(head,iron,[[0,0],[.008,.065,.069],[.055,.122,.115],[.15,.135,.123],[.202,.09,.08],[.214,0]]);
  shell(head,wood,[[.139,.137,.126],[.157,.143,.134],[.205,.122,.112],[.235,.072,.064],[.243,0]]);
  rim(head,brass,.151,.144,.012,.135);
  plate(head,light,[[0,.003],[-.077,.026],[-.109,.079],[-.047,.06],[0,.076],[.047,.06],[.109,.079],[.077,.026]],.095,.015,.006);
  diamond(head,brass,.045,.116,.016,.027);
  diamond(head,deep,.045,.126,.008,.015);
  for (const s of [-1,1]) {
    const side=joint(head,'temple'+s);
    side.scale.x=s;
    const brow=plate(side,light,[[.002,.117],[.104,.154],[.14,.176],[.101,.209],[.036,.233],[0,.235]],.118,.014,.005);
    brow.rotation.y=.48;
    const trim=plate(side,gold,[[.002,.116],[.114,.149],[.133,.168],[.014,.133]],.137,.005,.002);
    trim.rotation.y=.48;
    const cheek=plate(side,wood,[[.061,.012],[.112,.024],[.148,.105],[.14,.17],[.105,.129],[.095,.077]],.048,.025,.005);
    cheek.rotation.y=.33;
    oval(side,dark,.061,.099,.106,.049,.036,.018).rotation.z=.22;
    const socket=joint(side,'eye'+s,.06,.101,.121);
    oval(socket,eye,0,0,0,.018,.026,.008).rotation.z=.22;
    const cap=joint(side,'cap',.132,.107,-.003);
    cap.rotation.z=-Math.PI/2;
    rim(cap,dark,0,.059,.03);
    rim(cap,brass,.017,.05,.015);
    rim(cap,deep,.026,.036,.007);
    rim(cap,gold,.031,.018,.008);
  }
  diamond(head,brass,.16,.145,.029,.052);
  diamond(head,deep,.16,.155,.018,.033);
  diamond(head,sea,.164,.163,.01,.021);
  // Tied tuft of teal cloth sweeps back from a brass clasp.
  rim(head,brass,.237,.044,.024);
  shell(head,teal,[[.237,.018],[.269,.032,.04,-.014],[.291,.029,.058,-.053],
    [.305,.014,.042,-.104],[.307,0,0,-.153]],12).userData.scarf=.8;
}
function trunk(hips,body) {
  shell(hips,deep,[[-.072,.141,.098],[-.052,.154,.107],[.033,.123,.088],[.082,.104,.09]]);
  rim(hips,leather,.038,.138,.059,.108);
  rim(hips,brass,.014,.14,.01,.11);
  diamond(hips,brass,.044,.109,.04,.034);
  diamond(hips,teal,.044,.12,.021,.018);
  shell(body,wood,[[-.02,.094,.084],[.09,.111,.094],[.19,.151,.109],[.297,.176,.117],[.346,.139,.09],[.38,.068,.071]]);
  rim(body,dark,.104,.126,.023,.102);
  rim(body,brass,.118,.128,.012,.104);
  for (const s of [-1,1]) {
    const strap=joint(body,'strap'+s,.093*s,.228,.076);
    strap.rotation.z=-s*.48;
    oval(strap,leather,0,0,0,.024,.153,.022);
    oval(strap,gold,0,.105,.02,.008);
  }
  bullseye(joint(body,'target',0,.232,.111),.108);
  rim(body,iron,.392,.07,.092);
  for (const [y,w,angle,mat] of [[.348,.147,.13,deep],[.366,.155,-.15,teal],[.389,.143,.08,sea]]) {
    const wrap=oval(body,mat,0,y,0,w,.041,w*.89);
    wrap.rotation.z=angle;
    wrap.userData.scarf=mat===deep ? .5 : mat===teal ? .75 : 1;
  }
  for (const s of [-1,1]) {
    const tail=joint(body,'tail'+s,s*.046,.378,-.113);
    plate(tail,s<0 ? teal : sea,[[-.042,0],[.039,0],[.034,-.28],[-.007,-.246],[-.04,-.292]],0).userData.scarf=s<0 ? .75 : 1;
    plate(tail,brass,[[-.037,-.203],[.034,-.228],[.034,-.238],[-.037,-.213]],.01,.003,.001);
  }
  mask(joint(body,'head',0,.396,.012));
}
// The grip is the origin. +Z runs from the wrist to the knuckles, +Y
// along the handle towards the thumb. Mirror only the sculpt, keeping
// the wrist and weapon frames right-handed on both sides.
function glove(hand,s) {
  const palm=joint(hand,'palm'+s);
  palm.scale.x=s;
  const lengthwise=(node,mat,rows)=> {
    const m=shell(node,mat,rows,12);
    m.rotation.x=Math.PI/2;
    return m;
  };
  const pad=joint(palm,'pad'+s,.026,0,0);
  lengthwise(pad,leather,[[-.081,0],[-.073,.021,.027],[-.046,.029,.045],
    [-.017,.023,.052],[.005,.018,.05],[.017,.012,.042],[.021,0]]);
  oval(palm,dark,.018,0,-.064,.033,.036,.027);
  // Raised backplate over the metacarpals and a smaller brass inlay.
  const back=joint(palm,'back'+s,.048,0,-.028);
  back.rotation.y=Math.PI/2+.11;
  plate(back,wood,[[-.026,-.036],[-.016,-.044],[.015,-.034],[.023,0],
    [.015,.034],[-.016,.043],[-.026,.036]],0,.005,.003);
  diamond(back,brass,0,.008,.012,.019);
  diamond(back,deep,0,.015,.006,.011);

  function phalanx(node,len,r) {
    lengthwise(node,light,[[0,r*.79],[.004,r],[len*.62,r*.95],[len-.003,r*.84],[len,r*.54],[len+.001,0]]);
    oval(node,dark,0,0,0,r*.98,r*.97,r*.98);
  }
  for (let i=0;i<4;i++) {
    const key=s+'_'+i;
    const r=[.0119,.012,.0113,.0101][i], scale=[1,1.055,.97,.82][i];
    const base=joint(palm,'base'+key,.034,[.036,.011,-.013,-.035][i],i===3 ? .002 : .01);
    const mid=joint(base,'mid'+key,0,0,.032*scale);
    const tip=joint(mid,'tip'+key,0,0,.026*scale);
    phalanx(base,.032*scale,r);
    phalanx(mid,.026*scale,r*.93);
    phalanx(tip,.021*scale,r*.85);
  }
  const thumb=joint(palm,'thumb'+s,.012,.03,-.038);
  const end=joint(thumb,'thumbEnd'+s,0,0,.054);
  phalanx(thumb,.054,.017);
  phalanx(end,.039,.014);
}

function limbs(root,s) {
  const arm=joint(root,'arm'+s), fore=joint(root,'fore'+s), hand=joint(root,'hand'+s);
  oval(arm,iron,0,0,0,.069);
  shell(arm,light,[[-.204,.033],[-.166,.045],[-.095,.052],[-.038,.047]]);
  // Overlapping shoulder lames and leather cuff.
  shell(arm,teal,[[-.066,0],[-.066,.084,.093],[-.021,.09,.097],[.052,.078,.078],[.079,.042,.044],[.083,0]]);
  rim(arm,brass,-.06,.087,.016,.096);
  rim(arm,deep,-.036,.09,.014,.098);
  oval(arm,gold,s*.088,.004,0,.01);
  oval(fore,iron,0,0,0,.048);
  shell(fore,wood,[[-.15,.038],[-.13,.045],[-.058,.061],[-.025,.051]]);
  rim(fore,brass,-.046,.063,.014);
  rim(fore,leather,-.121,.056,.036);
  rim(fore,brass,-.105,.061,.011);
  rim(fore,teal,-.135,.058,.014);
  oval(fore,iron,0,-.149,0,.033);
  glove(hand,s);

  const leg=joint(root,'leg'+s), shin=joint(root,'shin'+s), boot=joint(root,'boot'+s);
  oval(leg,iron,0,0,0,.066);
  shell(leg,wood,[[-.216,.045],[-.167,.057],[-.069,.072],[-.022,.053]]);
  rim(leg,leather,-.151,.063,.023);
  oval(shin,iron,0,0,0,.058);
  oval(shin,brass,0,.002,.042,.048,.053,.022);
  oval(shin,leather,0,.002,.057,.036,.041,.016);
  shell(shin,light,[[-.235,.04],[-.16,.048],[-.072,.066],[-.041,.051]]);
  rim(shin,teal,-.077,.069,.043);
  rim(shin,brass,-.055,.069,.013);
  rim(shin,leather,-.18,.06,.059);
  rim(shin,brass,-.16,.061,.01);
  shell(boot,dark,[[-.065,0],[-.065,.064,.097,.031],[-.057,.07,.107,.03],[-.038,.07,.106,.03],[-.032,.062,.1,.03]]);
  shell(boot,leather,[[-.04,.068,.103,.03],[-.009,.069,.099,.029],[.017,.06,.075,.014],[.04,.052,.054],[.053,0]]);
  oval(boot,wood,0,-.018,.092,.064,.028,.05);
  rim(boot,dark,.028,.067,.024);
}
// The grip is the origin and +Y the way to the head, as for the sword. An edge or a beak looks along +X.
const shaft=(gear,y,length,r=.014)=>rim(gear,pole,y,r,length);
const blade=(gear,mat,outline,depth=.012)=>plate(gear,mat,outline,-depth/2,depth,.003);
function axeHead(gear,y,k) {
  blade(gear,steel,[[-.02,y-.04*k],[.03*k,y-.03*k],[.12*k,y-.1*k],[.15*k,y],[.12*k,y+.1*k],[.03*k,y+.03*k],[-.02,y+.04*k]],.018*k);
  rim(gear,iron,y,.024*k,.09*k);
}
function weapons(root) {
  const make=(name,build)=>build(joint(root,name));
  make(GEAR.DAGGER,g=>{
    rim(g,leather,0,.017,.11);
    rim(g,brass,.062,.045,.016,.02);
    blade(g,steel,[[-.024,.068],[-.02,.2],[0,.28],[.02,.2],[.024,.068]],.01);
  });
  make(GEAR.CLUB,g=>{
    shell(g,pole,[[-.09,0],[-.09,.017],[.12,.022],[.36,.045],[.43,.04],[.45,0]],12);
    rim(g,leather,0,.021,.12);
    rim(g,iron,.33,.049,.03);
  });
  make(GEAR.AXE,g=>{ shaft(g,.14,.5); axeHead(g,.34,.85); });
  make(GEAR.GREATAXE,g=>{ shaft(g,.17,.86,.017); axeHead(g,.5,1.5); rim(g,leather,-.05,.021,.3); });
  make(GEAR.PICKAXE,g=>{
    shaft(g,.14,.5);
    blade(g,steel,[[-.2,.3],[-.1,.355],[0,.37],[.1,.355],[.2,.3],[.1,.32],[0,.33],[-.1,.32]],.022);
    rim(g,iron,.35,.024,.06);
  });
  make(GEAR.HAMMER,g=>{ shaft(g,.1,.4); rim(g,iron,.29,.066,.07,.042); });
  make(GEAR.MAUL,g=>{ shaft(g,.17,.86,.018); rim(g,iron,.55,.15,.17,.09); rim(g,red,.55,.153,.05,.093); });
  make(GEAR.SPEAR,g=>{ shaft(g,.12,1.2,.013); rim(g,leather,.69,.018,.06); blade(g,bone,[[-.03,.74],[0,.89],[.03,.74],[0,.71]],.014); });
  for (const [name,ball] of [[GEAR.STAFF,arcane],[GEAR.STORM_STAFF,storm]]) make(name,g=>{
    shaft(g,.02,1.1,.016);
    rim(g,brass,.56,.03,.03);
    g.userData.shines=[ball,.62,.05];
  });
  for (const name of [GEAR.TORCH,GEAR.LIT_TORCH]) make(name,g=>{
    shaft(g,.08,.4,.015);
    rim(g,name===GEAR.TORCH ? dark : iron,.29,.032,.07);
    if (name===GEAR.LIT_TORCH) g.userData.shines=[flame,.33,.042];
  });
}
/** What is baked into one mesh, and the prop for something that nobody has drawn. */
const BAKED=[GEAR.SWORD,GEAR.SHIELD,'stave',GEAR.DAGGER,GEAR.CLUB,GEAR.AXE,GEAR.GREATAXE,GEAR.PICKAXE,GEAR.HAMMER,GEAR.MAUL,GEAR.SPEAR,GEAR.STAFF,GEAR.STORM_STAFF,GEAR.TORCH,GEAR.LIT_TORCH];

function props(root) {
  const sword=joint(root,GEAR.SWORD), shield=joint(root,GEAR.SHIELD);
  rim(sword,leather,-.027,.021,.29); // room for two hands
  oval(sword,brass,0,-.177,0,.031);
  plate(sword,brass,[[-.117,.076],[-.073,.117],[0,.128],[.073,.117],[.117,.076],[.015,.091],[-.015,.091]],-.013,.025,.004);
  plate(sword,steel,[[-.032,.116],[-.043,.18],[-.029,.56],[0,.645],[.029,.56],[.043,.18],[.032,.116]],-.008,.016,.005);
  diamond(sword,brass,.117,.017,.038,.051);
  diamond(sword,teal,.117,.027,.02,.031);
  diamond(sword,deep,.34,.014,.006,.175);
  rim(shield,leather,0,.021,.14);
  for (const y of [-.07,.07]) oval(shield,brass,0,y,.033,.016,.016,.048);
  bullseye(joint(shield,'buckler',0,0,.079),.211);
  const flask=joint(root,GEAR.FLASK);
  oval(flask,glow,0,0,0,.029,.064,.029);
  rim(flask,brass,.073,.021,.027);
  const bow=joint(root,GEAR.BOW), stave=joint(bow,'stave');
  for (const s of [-1,1]) {
    const limb=shell(stave,pole,[[0,.018],[.1,.017,.02,.015],[.22,.013,.018,-.023],[.307,.01,.011,-.11],[.344,.007,.008,-.15]],12);
    limb.scale.y=s;
    oval(stave,gold,0,.344*s,-.15,.011);
    mesh(bow,new T.BoxGeometry(.004,.004,1),new T.MeshBasicMaterial({color:'#fff2cb'})).name='string'+s;
  }
  rim(stave,leather,0,.022,.135);
  weapons(root);
  const arrow=joint(root,GEAR.ARROW);
  rim(arrow,light,.303,.008,.606);
  shell(arrow,steel,[[.569,.027],[.65,0]],5);
  rim(arrow,teal,.052,.016,.072);

  const ribbon=new T.PlaneGeometry(1,1,1,12);
  const colors=[];
  for (let i=0;i<=12;i++) colors.push(1,.54,.22,0,1,.92,.62,.56*(1-i/12)**1.5);
  ribbon.setAttribute('color',new T.Float32BufferAttribute(colors,4));
  const trail=mesh(root,ribbon,new T.MeshBasicMaterial({
    vertexColors:true,transparent:true,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending
  }));
  trail.name=GEAR.TRAIL;
  trail.frustumCulled=trail.castShadow=trail.receiveShadow=false;
}

// Clone transforms only. Geometry, maps and materials survive scene switches.
let template;
export function dummyParts() {
  if (!template) {
    wood.map=light.map=grain();
    template=new T.Group();
    trunk(joint(template,'hips'),joint(template,'body'));
    for (const s of [-1,1]) limbs(template,s);
    props(template);
    for (const name of BAKED) bakeGear(template.getObjectByName(name));
    mesh(joint(template,GEAR.MISSING),new T.BoxGeometry(.05,.5,.05).translate(0,.2,0),MISSING);
    template.traverse(part=>{ if (part.geometry) part.geometry.userData.shared=true; });
  }
  const root=template.clone(), nodes={};
  root.traverse(n=>{ if(n.name) nodes[n.name]=n; });
  return {root,nodes};
}

// Bake the posed body once. A carved part is rigid, so each vertex has a
// single joint with weight one. Its bind position also gives the status
// shaders a stable place to paint, even as the fingers open and close.
// All painted and metal surfaces use one finish palette. Keep the original
// roughness and metalness in the green and blue channels sampled by Three.
const finishes=[iron,leather,dark,brass,gold,teal,sea,deep,bone,red,steel,pole];
const palette=new T.DataTexture(new Uint8Array(finishes.flatMap(m=>
  [0,Math.round(255*m.roughness),Math.round(255*m.metalness),255])),finishes.length,1);
palette.needsUpdate=true;
const painted=finish(0xffffff,1,1), timber=finish(0xffffff);
painted.roughnessMap=painted.metalnessMap=palette;

function skinGeometry(parts, joints, lowPower) {
  const pos=[], normal=[], uv=[], color=[], index=[], bone=[], weight=[], scarf=[];
  for (const part of parts) {
    const geometry=lowPower && part.geometry===sphere ? smallSphere : part.geometry;
    const shape=geometry.clone().applyMatrix4(part.matrixWorld);
    const start=pos.length/3, joint=joints.indexOf(part.parent);
    const a=shape.attributes;
    pos.push(...a.position.array);
    normal.push(...a.normal.array);
    const slot=finishes.indexOf(part.material);
    const tint=part.material.color;
    for (let i=0;i<a.position.count;i++) {
      if (slot>=0) uv.push((slot+.5)/finishes.length,.5);
      else uv.push(a.uv.getX(i),a.uv.getY(i));
      if (part.material===eye) color.push(1,1,1);
      else color.push(tint.r*(a.color?.getX(i) ?? 1),tint.g*(a.color?.getY(i) ?? 1),tint.b*(a.color?.getZ(i) ?? 1));
      bone.push(joint,0,0,0);
      weight.push(1,0,0,0);
    }
    // Cloth that can have another colour: where it is, and how dark next to the rest.
    if (part.userData.scarf) scarf.push({start,shades:Array.from({length:a.position.count},(_,i)=>part.userData.scarf*(a.color?.getX(i) ?? 1))});
    // A mirrored palm or temple has the opposite winding.
    const flip=part.matrixWorld.determinant()<0;
    const vertex=i=>start+(shape.index ? shape.index.getX(i) : i);
    for (let i=0;i<(shape.index || a.position).count;i+=3)
      index.push(vertex(i),vertex(i+(flip?2:1)),vertex(i+(flip?1:2)));
  }
  const geo=new T.BufferGeometry();
  geo.setIndex(index);
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(normal,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setAttribute('color',new T.Float32BufferAttribute(color,3));
  geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(bone,4));
  geo.setAttribute('skinWeight',new T.Float32BufferAttribute(weight,4));
  geo.userData.scarf=scarf;
  return geo;
}

// A sword or a shield never bends, so its parts become one mesh.
function bakeGear(gear) {
  gear.updateMatrixWorld(true);
  const parts=[];
  gear.traverse(part=>{ if (part.isMesh) parts.push(part); });
  const geometry=skinGeometry(parts,[],false);
  geometry.deleteAttribute('skinIndex');
  geometry.deleteAttribute('skinWeight');
  gear.clear();
  mesh(gear,geometry,painted);
  if (gear.userData.shines) {
    const [mat,y,r]=gear.userData.shines;
    oval(gear,mat,0,y,0,r).castShadow=false;
  }
}

// Far away, corners of a joint that lie close together become one. The levels are
// lists of triangles over the same corners, so they share every attribute.
const CELLS=[.03,.07], FROM=[170,70], SLACK=.85; // metres; pixels to a metre from which a level is used, and it is left a little later
function coarser(geo,cell,joints,plain) {
  const {position,skinIndex,uv}=geo.attributes, best=new Map(), keys=[], at=new T.Vector3(), centre=new T.Vector3();
  for (let i=0;i<position.count;i++) {
    const key=[skinIndex.getX(i),plain ? uv.getX(i) : 0,...[position.getX(i),position.getY(i),position.getZ(i)].map(v=>Math.round(v/cell))].join();
    // The corner furthest out stays, or thin inlays would sink into what is below them.
    const far=at.fromBufferAttribute(position,i).distanceTo(centre.setFromMatrixPosition(joints[skinIndex.getX(i)].matrixWorld));
    if (!(best.get(key)?.far>=far)) best.set(key,{i,far});
    keys.push(key);
  }
  const to=keys.map(key=>best.get(key).i);
  const index=[], had=new Set();
  for (let i=0;i<geo.index.count;i+=3) {
    const [a,b,c]=[0,1,2].map(k=>to[geo.index.getX(i+k)]);
    if (a===b||b===c||c===a) continue;
    const low=Math.min(a,b,c), key=(low===a ? [a,b,c] : low===b ? [b,c,a] : [c,a,b]).join();
    if (had.has(key)) continue;
    had.add(key);
    index.push(a,b,c);
  }
  const out=new T.BufferGeometry();
  out.attributes=geo.attributes; // the very same, with what a status adds to them
  out.setIndex(index);
  return out;
}
/** `plain` is for one colour of the palette to a part, which must not run into the next. */
function levelsOf(geo,joints,plain) {
  const all=[geo,...CELLS.map(cell=>coarser(geo,cell,joints,plain))];
  for (const level of all) { level.userData.shared=true; level.userData.coarse=all.at(-1); }
  return all;
}

/** The same levels with the scarf in another colour. Everything but the colours is shared. */
function dyed(levels,dye) {
  const [{attributes,userData:{scarf}}]=levels, tint=new T.Color(dye), color=attributes.color.clone();
  if (!scarf.length) return levels;
  for (const {start,shades} of scarf) shades.forEach((k,i)=>color.setXYZ(start+i,tint.r*k,tint.g*k,tint.b*k));
  const own={...attributes,color}, all=levels.map(({index,userData})=>{
    const geo=new T.BufferGeometry();
    geo.attributes=own;
    geo.setIndex(index);
    geo.userData={...userData};
    return geo;
  });
  for (const geo of all) geo.userData.coarse=all.at(-1);
  return all;
}

const skins=new Map();
/** `dye` is the colour of the scarf, if it is not the common one. */
export function bindDummy(root,lowPower,dye) {
  // At bind time equipment is detached and the figure is in its rest pose.
  root.updateMatrixWorld(true);
  timber.map=wood.map;
  const joints=[], groups=new Map();
  root.traverse(part=>{
    if (!part.isMesh) { joints.push(part); return; }
    const material=part.material===eye ? eye : part.material.map ? timber : painted;
    if (!groups.has(material)) groups.set(material,[]);
    groups.get(material).push(part);
  });
  if (!skins.has(lowPower)) skins.set(lowPower,Array.from(groups,([material,parts])=>
    [material,levelsOf(skinGeometry(parts,joints,lowPower),joints,material===painted)]));
  const key=`${lowPower} ${dye}`;
  if (dye&&!skins.has(key)) skins.set(key,skins.get(lowPower).map(([material,levels])=>[material,dyed(levels,dye)]));
  for (const parts of groups.values()) for (const part of parts) part.removeFromParent();
  const skeleton=new T.Skeleton(joints), meshes=[];
  for (const [material,levels] of skins.get(dye ? key : lowPower)) {
    const part=new T.SkinnedMesh(levels[0],material);
    part.bind(skeleton,new T.Matrix4());
    part.castShadow=part.receiveShadow=true;
    part.boundingSphere=new T.Sphere(new T.Vector3(0,.5,0),2);
    root.add(part);
    meshes.push([part,levels]);
  }
  let now=0;
  /** Draws the body in the detail that suits its size, in pixels to a metre. */
  const detail=pixels=>{
    let level=FROM.findIndex((from,i)=>pixels>=from*(i>=now ? SLACK : 1));
    if (level<0) level=FROM.length;
    level=Math.max(finest,level);
    if (level===now) return;
    now=level;
    for (const [part,levels] of meshes) part.geometry=levels[now];
  };
  return {skeleton,detail};
}
