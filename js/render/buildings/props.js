import { vnoise } from '../../rng.js';
import { add, beam, card, cross, dot, lathe, lerp, scale, stone, tone, unit } from './kit.js';

const UP = [0,1,0];
/** A frame at (x, y, z) turned by `rot`: `at` places points and `dir` turns directions. */
function frame(x,y,z,rot) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const dir = (a,b,d) => [a*c+d*s,b,-a*s+d*c];
  return {at:(a,b,d)=>add([x,y,z],dir(a,b,d)), dir, rot};
}
const iron = tone(0x4a4748), linen = tone(0xc9b48c);

/** A lantern on a bracket. Returns where its light comes from. */
export function lantern({wood,plain,glow},p,out,rand) {
  const hook = add(add(p,out,.24),UP,.1), side = cross(UP,out);
  beam(wood,add(p,UP,.1),add(hook,out,.04),UP,.045,.05,{rand,tint:[.6,.55,.52],bevel:.01});
  beam(wood,add(p,UP,-.09),add(add(p,out,.15),UP,.09),UP,.035,.035,{rand,tint:[.6,.55,.52],bevel:.01});
  const c = add(hook,UP,-.24), r = .05;
  beam(plain,add(hook,UP,-.09),add(hook,UP,.02),out,.012,.012,{rand,tint:iron,bevel:.002});
  lathe(plain,add(c,UP,.115),[[.078,0],[.045,.035],[.012,.062]],{sides:4,tint:iron});
  lathe(plain,add(c,UP,-.025),[[0,0],[.066,0],[.066,.022],[0,.022]],{sides:4,tint:iron});
  lathe(glow,c,[[r,0],[r*1.1,.06],[r,.115]],{sides:4,tint:[1.35,.5,.09]});
  for (let k=0;k<4;k++) { const a = k*Math.PI/2, d = add(scale(side,Math.cos(a)*.056),out,Math.sin(a)*.056);
    beam(plain,add(c,d),add(add(c,d),UP,.115),out,.011,.011,{rand,tint:iron,bevel:.002}); }
  return add(add(c,out,.12),UP,.05);
}

function barrel({wood,plain},[x,y,z],k,rand) {
  const h = .62*k, r = .25*k, tint = scale([1.2,1.1,1],.85+.25*rand());
  lathe(wood,[x,y,z],[[r*.8,0],[r*.94,h*.2],[r,h*.5],[r*.94,h*.8],[r*.82,h],[r*.73,h],[r*.73,h-.03],[0,h-.03]],{sides:16,tint,tile:.8,seam:.22});
  for (const [t,q] of [[.13,.9],[.32,.985],[.68,.985],[.87,.9]])
    lathe(plain,[x,y+h*t,z],[[r*q,-.022],[r*q+.013,-.018],[r*q+.013,.018],[r*q,.022]],{sides:16,tint:iron});
}
function crate({wood},{at,dir},k,rand) {
  const s = .25*k, h = .44*k, t = .035;
  const plank = (a,b,up,w,d=t,v=1) => beam(wood,a,b,up,w,d,{rand,tint:scale([1.12,1.05,1],v*(.84+.24*rand())),bevel:.01,edge:1.35});
  for (const side of [-1,1]) for (let i=0;i<3;i++) {
    const y = h*(i+.5)/3;
    plank(at(-s,y,side*s),at(s,y,side*s),dir(0,0,1),h/3-.012);
    plank(at(side*s,y,-s),at(side*s,y,s),dir(1,0,0),h/3-.012);
  }
  for (const a of [-1,1]) for (const b of [-1,1]) plank(at(a*(s+.012),-.01,b*(s+.012)),at(a*(s+.012),h+.015,b*(s+.012)),dir(0,0,1),.065,.065,.9);
  for (let i=0;i<4;i++) plank(at(-s,h-.012,s*((i+.5)/2-1)),at(s,h-.012,s*((i+.5)/2-1)),UP,s/2-.01);
}
function sack({plain},[x,y,z],rand) {
  const tint = scale(linen,.55+.2*rand());
  lathe(plain,[x,y-.01,z],[[.15,0],[.2,.05],[.205,.15],[.165,.27],[.07,.35],[.045,.37],[.085,.43],[.05,.44]],{sides:11,tint,seam:.08,lean:[.12*(rand()-.5),.12*(rand()-.5)]});
  lathe(plain,[x,y+.36,z],[[.058,-.012],[.058,.012]],{sides:8,tint:tone(0x4f3a26)});
}
/** A rounded mass with a dozen planes struck off it: broad shoulders, small chips, softened where they meet. */
function boulder({stone:batch},[x,y,z],k,rand) {
  const seed = rand()*99, turn = rand()*6, rows = 11, cols = 26, tint = scale([1,.98,.97],.85+.25*rand());
  const cuts = [];
  for (let i=0;i<13;i++) {
    const a = i*2.4+turn+rand()*.7, up = i<2 ? .75+.2*rand() : i<8 ? .1+.35*rand() : .4+.4*rand(), flat = Math.sqrt(1-up*up);
    cuts.push({n:[Math.cos(a)*flat,up,Math.sin(a)*flat],d:i<8 ? .74+.17*rand() : .9+.08*rand()});
  }
  const at = (v,a) => {
    const dir = [Math.sin(v)*Math.cos(a),Math.cos(v),Math.sin(v)*Math.sin(a)];
    let r = 1;
    const hits = cuts.map(cut=>{ const c = dot(dir,cut.n), far = c>.1 ? cut.d/c : 9; r = Math.min(r,far); return far; });
    let n = scale(dir,Math.exp(-(1-r)/.035)); // the turn from one plane to the next is worn round
    hits.forEach((far,i)=>{ if (far<9) n = add(n,cuts[i].n,Math.exp(-(far-r)/.035)); });
    r *= .33*k;
    // The texture is laid over the crown like a cloth, so it has no seam and hardly stretches.
    const reach = v*.3*k, uv = [seed+Math.cos(a)*reach,seed+Math.sin(a)*reach];
    return {p:[x+dir[0]*r*1.25,y-.05+dir[1]*r*1.1,z+dir[2]*r],n:unit(n),uv};
  };
  for (let i=0;i<rows;i++) for (let j=0;j<cols;j++) {
    const v = i/rows*Math.PI*.62, vv = (i+1)/rows*Math.PI*.62, a = j/cols*Math.PI*2+turn, aa = (j+1)/cols*Math.PI*2+turn;
    const q = [at(v,a),at(v,aa),at(vv,aa),at(vv,a)];
    batch.quad(q.map(o=>o.p),q[2].n,q.map(o=>o.uv),
      q.map(o=>scale(tint,.8+.26*Math.max(0,o.n[1]))),q.map(o=>o.n));
  }
}
function shrub({ivy},[x,y,z],k,rand) {
  for (let i=0;i<20;i++) {
    const a = rand()*6.28, h = Math.sqrt(rand()), r = (.27*Math.sqrt(1-h*h*.75)+.03)*k;
    const n = unit([Math.cos(a)*(1.1-h),.25+h,Math.sin(a)*(1.1-h)]), s = (.13+.06*rand())*k;
    const side = unit(cross(UP,n)), up = cross(n,side), q = Math.floor(rand()*6), v = (.5+.6*h)*(.88+.24*rand());
    card(ivy,[x+Math.cos(a)*r,y+.05+h*.34*k,z+Math.sin(a)*r],scale(side,s),scale(up,s*1.25),unit(add(n,UP,.7)),
      [q%3/3+.01,(q<3 ? .5 : 0)+.01,q%3/3+.323,(q<3 ? .5 : 0)+.49],[v*1.04,v,v*.85]);
  }
}
function woodpile({wood},{at,dir},rand) {
  for (let row=0;row<4;row++) for (let i=0;i<7-row;i++) {
    const a = (i-(6-row)/2)*.15, y = .07+row*.125, r = .14+.02*rand(), slip = (rand()-.5)*.05;
    beam(wood,at(a,y,-.2+slip),at(a,y,.2+slip),dir(0,1,0),r,r,{rand,tint:scale([.8,.74,.7],.8+.35*rand()),bevel:.042,smooth:.7,end:1.75,edge:1.05});
  }
}

/** Things that stand around the outside. */
export function yardGoods(plan,base,{rand,ground}) {
  for (const {kind,x,z,rot,scale:k} of plan.props) {
    const p = [x,ground(x,z),z], f = frame(...p,rot);
    if (kind==='barrel') barrel(base,p,k,rand);
    else if (kind==='crate') crate(base,f,k,rand);
    else if (kind==='sack') sack(base,p,rand);
    else if (kind==='boulder') boulder(base,p,k,rand);
    else if (kind==='shrub') shrub(base,p,k,rand);
    else if (kind==='woodpile') woodpile(base,frame(...p,Math.PI/2),rand);
  }
}

/** Furniture on the floor. Returns the open fires as [x, y, z]. */
export function furnishings(plan,base,{rand,timber,rock}) {
  const {wood,plain,glow,stone:stones} = base, fires = [];
  for (const {kind,x,z,w,d,rot} of plan.furniture) {
    const f = frame(x,0,z,rot), {at,dir} = f, side = dir(1,0,0), out = dir(0,0,1);
    const bar = (a,b,up,bw,bh,o) => beam(wood,at(...a),at(...b),up,bw,bh,{rand,tint:timber(),bevel:.012,edge:1.3,...o});
    if (kind==='hearth') {
      // `w` is how far it stands out from the wall and `d` its width, before the turn into the room.
      const half = d/2, deep = w/2, block = (a,y,c,bw,bh,bd,k=1) => stone(stones,at(a,y,c),rot,bw,bh,bd,{rand,tint:scale(rock(),k)});
      for (let y=0;y<.78;) { const h = Math.min(.17+.09*rand(),.8-y); for (const s of [-1,1]) block(s*(half-.13),y+h/2,0,.26,h*.98,w); y += h; }
      for (let i=0;i<4;i++) block((i-1.5)*(d/4),.03,.06,d/4-.01,.09,w+.12);
      bar([-half-.08,.86,.02],[half+.08,.86,.02],UP,w+.06,.15,{tint:timber(.8),bevel:.025});
      for (let y=.94;y<plan.eave-.02;) { // the hood narrows towards the flue
        const h = Math.min(.19+.05*rand(),plan.eave-y), k = lerp(1,.74,(y-.94)/(plan.eave-.94)), m = (.4+.2*rand())*d*k;
        block(-d*k/2+m/2,y+h/2,-.04,m*.98,h*.98,(w-.06)*k); block(d*k/2-(d*k-m)/2,y+h/2,-.04,(d*k-m)*.98,h*.98,(w-.06)*k);
        y += h;
      }
      const back = [[-half+.2,.05],[half-.2,.05],[half-.2,.8],[-half+.2,.8]];
      plain.quad(back.map(([a,y])=>at(a,y,-deep+.05)),out,[[0,0],[1,0],[1,1],[0,1]],[.03,.02,.017]);
      for (const [a,b,y] of [[-.24,.2,.13],[.22,-.18,.14],[-.2,-.1,.21]]) bar([a,y,-.06],[b,y+.02,.1],UP,.075,.075,{tint:[.22,.16,.13],bevel:.024,end:.8});
      for (let i=0;i<16;i++) { const a = (rand()-.5)*.52, c = (rand()-.5)*.22, s = .02+.025*rand(); lathe(glow,at(a,.085,c),[[s,0],[s*.8,s],[0,s*1.3]],{sides:5,tint:[1.7,.38+.3*rand(),.05]}); }
      fires.push(at(0,.12,.02));
    } else if (kind==='bed') {
      for (const a of [-1,1]) {
        const head = a>0, h = head ? .72 : .5;
        for (const c of [-1,1]) bar([a*(w/2-.04),0,c*(d/2-.04)],[a*(w/2-.04),h,c*(d/2-.04)],out,.075,.075);
        for (let y=.24;y<h-.05;y+=.13) bar([a*(w/2-.04),y,-d/2+.05],[a*(w/2-.04),y,d/2-.05],UP,.035,.12);
      }
      for (const c of [-1,1]) bar([-w/2+.05,.23,c*(d/2-.03)],[w/2-.05,.23,c*(d/2-.03)],UP,.045,.13);
      const quilt = (a0,a1,y,c,tint,folds=0) => { // a soft slab with rounded edges
        const n = 10, m = 6, p = (i,j) => { const u = i/n*2-1, v = j/m*2-1, e = Math.max(Math.abs(u)**8,Math.abs(v)**4);
          return at(lerp(a0,a1,i/n),y-.1*e+folds*(vnoise(i*.9,j*.9+a0,plan.seed)-.5),v*c); };
        for (let i=0;i<n;i++) for (let j=0;j<m;j++) {
          const q = [p(i,j),p(i+1,j),p(i+1,j+1),p(i,j+1)], nrm = unit(cross(add(q[3],q[0],-1),add(q[1],q[0],-1)));
          plain.quad(q,nrm[1]<0 ? scale(nrm,-1) : nrm,[[0,0],[1,0],[1,1],[0,1]],scale(tint,(i%5===4 ? .8 : 1)*(.92+.14*rand())));
        }
      };
      quilt(-w/2+.08,w/2-.08,.36,d/2-.05,tone(0xbba884));
      quilt(-w/2+.07,w*.16,.405,d/2-.02,tone(0x7c3d34),.05);
      quilt(w*.25,w/2-.1,.45,d*.34,tone(0xd6c7a5),.02);
    } else if (kind==='table') {
      for (let i=0;i<4;i++) bar([-w/2,.52,d*((i+.5)/4-.5)],[w/2,.52,d*((i+.5)/4-.5)],UP,d/4-.008,.05);
      for (const a of [-1,1]) for (const c of [-1,1]) bar([a*(w/2-.09),0,c*(d/2-.08)],[a*(w/2-.1),.5,c*(d/2-.09)],out,.07,.07);
      const c = at(-w*.2,.545,.05);
      lathe(plain,c,[[.06,0],[.065,.012],[.02,.018],[.02,.1],[0,.1]],{sides:10,tint:linen});
      lathe(glow,add(c,UP,.105),[[.004,0],[.013,.02],[0,.055]],{sides:6,tint:[2.6,1.4,.4]});
      lathe(plain,at(w*.2,.545,-.08),[[.035,0],[.085,.045],[.075,.045],[.03,.012]],{sides:12,tint:tone(0x7a5a41)});
      lathe(plain,at(w*.3,.545,.13),[[.035,0],[.038,.09],[.03,.09],[.028,.01]],{sides:10,tint:tone(0x6c6964)});
    } else if (kind==='stool') {
      lathe(wood,at(0,.28,0),[[.13,0],[.145,.02],[.14,.045],[0,.05]],{sides:12,tint:timber()});
      for (let k=0;k<3;k++) { const a = k*2.1; bar([Math.cos(a)*.12,0,Math.sin(a)*.12],[Math.cos(a)*.07,.29,Math.sin(a)*.07],out,.04,.04); }
    } else if (kind==='shelf') {
      for (const a of [-1,1]) bar([a*(w/2-.03),0,0],[a*(w/2-.03),1.25,0],out,.05,d-.02);
      for (const y of [.1,.48,.86,1.22]) bar([-w/2,y,0],[w/2,y,0],UP,d,.035);
      const pots = [0x8c4a35,0x5b7a74,0x8a7550,0x6a5068,0x9a8a62];
      for (const y of [.12,.5,.88]) for (let i=0;i<3;i++) {
        const r = .042+.022*rand(), h = .11+.09*rand();
        lathe(plain,at((i-1)*.165,y,.02),[[r*.7,0],[r,h*.4],[r*.85,h*.75],[r*.45,h*.86],[r*.55,h],[0,h]],{sides:10,tint:tone(pots[Math.floor(rand()*5)])});
      }
    } else if (kind==='chest') {
      for (let i=0;i<3;i++) for (const c of [-1,1]) bar([-w/2,.06+i*.1,c*(d/2-.02)],[w/2,.06+i*.1,c*(d/2-.02)],out,.097,.04);
      for (let i=0;i<3;i++) for (const a of [-1,1]) bar([a*(w/2-.02),.06+i*.1,-d/2],[a*(w/2-.02),.06+i*.1,d/2],side,.097,.04);
      bar([0,.33,-d/2-.02],[0,.33,d/2+.02],UP,w+.04,.1,{bevel:.04,tint:timber(.85)});
      for (const c of [-.3,.3]) beam(plain,at(-w/2-.03,.33,c*d),at(w/2+.03,.33,c*d),UP,.05,.125,{rand,tint:iron,bevel:.04});
    } else if (kind==='rug') {
      const bands = [0x6e3a30,0xb39866,0x7c4537,0x5d5a48,0x7c4537,0xb39866,0x6e3a30];
      bands.forEach((c,i)=>{ const a = (i/7-.5)*w, b = ((i+1)/7-.5)*w;
        plain.quad([at(a,.012,-d/2),at(b,.012,-d/2),at(b,.012,d/2),at(a,.012,d/2)],UP,[[0,0],[1,0],[1,1],[0,1]],tone(c,.9+.15*rand())); });
    }
  }
  return fires;
}
