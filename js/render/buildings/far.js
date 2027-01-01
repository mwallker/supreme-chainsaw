import * as THREE from 'three';
import { HOUSE_PART, OPENING, REGION } from '../enums.js';
import { SKIN } from '../../data/enums.js';
import { mulberry32 } from '../../rng.js';
import { at, STACK, TIMBERS } from './atlas.js';
import { EAVE, GLASS, UPPER, WALL } from '../../blueprints/house.js';
import { BANDS, DEEP, TOP as CREST, comb } from './straw.js';
import { TOP, strips } from './shingles.js';
import { fittings } from './elements.js';
import { Assembly, Element, UP, add, lerp, scale, tone, unit } from './kit.js';

// The far model: the same house in a few hundred triangles. It is drawn instead of the elements when the house is
// small on the screen. Near or far, it also casts the shadow of the closed house, in one draw call.
//
// cottage.js calls these methods beside its own work, so both models always follow the same plan.

const corners = (s,t) => [[s[0],t[1]],[s[1],t[1]],[s[1],t[0]],[s[0],t[0]]];

export function farModel({seed,warp,shade,straw,skin=SKIN.STONE,stain}) {
  const face = {stone:REGION.WALL,boards:REGION.PLANKS}[skin] || REGION.DAUB, long = face===REGION.PLANKS ? 2 : 4; // its painting and how many metres that shows
  const far = new Assembly({warp,shade,stain}), veil = new Assembly({warp}), rand = mulberry32(seed*53+11), pick = n=>Math.floor(rand()*n);
  /** Shapes in the space of the house itself. */
  const draw = (part,make) => { const e = new Element(); make(e); far.place(part,e,[0,0,0]); };
  const quad = (shape,p,n,region,c,s=[0,1],t=[0,1]) => shape.face(p,n,corners(s,t).map(([u,v])=>at(region,u,v)),c);
  /** The outline `section` of [height, distance] drawn along a line, with both ends closed. */
  const along = (part,a,b,section,region,tint) => draw(part,({solid})=>{
    const way = [b[0]-a[0],0,b[2]-a[2]], l = Math.hypot(...way), X = unit(way), Z = [-X[2],0,X[0]], n = Math.max(1,Math.round(l/2.2));
    const p = (i,[y,z])=>add(add(add(a,b.map((v,k)=>v-a[k]),i/n),UP,y),Z,z);
    for (let i=0;i<n;i++) for (let k=1;k<section.length;k++) { const q = section[k-1], r = section[k], face = unit(add(scale(UP,r[1]-q[1]),Z,q[0]-r[0]));
      quad(solid,[p(i,q),p(i+1,q),p(i+1,r),p(i,r)],face,region+pick(2),tint,region===REGION.LOG ? [.02,.98] : [.1,.9],[(k-1)/(section.length-1),k/(section.length-1)]); }
    for (const [i,d] of [[0,-1],[n,1]]) solid.face(section.map(q=>p(i,q)),scale(X,d),section.map(([y,z])=>at(REGION.LOGEND,.5+z,.5-y)),scale(tint,.7));
  });
  const pane = (panel,solid,glow,o,top) => panel(o.lit ? glow : solid,o.at-o.w/2+.02,o.at+o.w/2-.02,o.y0+.02,top,.045,REGION.GLASS+(o.glass+(o.lit ? 0 : GLASS)),o.lit ? [.95,.9,.84] : [.9,.9,.9]);
  /** An upright box or a tapering one, from `y0` to `y1`, without its underside. */
  const block = (part,[x,y0,z],y1,w,d,region,tint=[1,1,1],top=1,X=[1,0,0],Z=[0,0,1],rows=1) => draw(part,({solid})=>{
    const p = (a,b,t)=>add(add([x,lerp(y0,y1,t),z],X,a*w/2*lerp(1,top,t)),Z,b*d/2*lerp(1,top,t)), ring = [[-1,1],[1,1],[1,-1],[-1,-1]];
    ring.forEach(([a,b],k)=>{ const [c,e] = ring[(k+1)%4], n = unit(add(scale(X,a+c),Z,b+e));
      const from = STACK.corners[k]+STACK.margin, all = STACK.round+STACK.margin*2, s = region===REGION.STACK ? [from/all,(from+(k%2 ? STACK.deep : STACK.across))/all] : [0,1];
      for (let r=0;r<rows;r++) quad(solid,[p(a,b,r/rows),p(c,e,r/rows),p(c,e,(r+1)/rows),p(a,b,(r+1)/rows)],n,region,tint,s); });
    quad(solid,ring.map(([a,b])=>p(a,b,1)),UP,region,scale(tint,1.1));
  });
  return {
    block,
    /** One wall: `on(u,y,d)` gives a point `d` in front of its outer face. */
    wall(s,part,on,{boards,post}) {
      const Z = [s.out[0],0,s.out[1]], n = Math.ceil(s.len/2);
      const panel = (e,u0,u1,y0,y1,d,region,tint,...uv)=>quad(e,[on(u0,y0,d),on(u1,y0,d),on(u1,y1,d),on(u0,y1,d)],Z,region,tint,...uv);
      draw(part,e=>{
        e.even = true; // as the panels of the near house
        for (let i=0;i<n;i++) { const a = i*2, b = Math.min(s.len,a+2); const u = long===4 ? i%2/2 : 0; panel(e.solid,a,b,0,EAVE,0,face,[1,1,1],[u,u+(b-a)/long]); }
      });
      draw(part,({solid,glow,iron})=>{
        if (s.gable) solid.face([on(0,EAVE,0),on(s.len,EAVE,0),on(s.len/2,EAVE+s.gable,0)],Z,[[0,1],[1,1],[.5,0]].map(([u,v])=>boards ? at(REGION.PLANKS,u,v) : at(face,u*s.len/4,v)),[.95,.95,.95]);
        for (const o of s.openings) {
          const l = o.at-o.w/2, r = o.at+o.w/2;
          panel(solid,l-.09,r+.09,o.kind===OPENING.DOOR ? 0 : o.y0-.09,o.y1+.12,.03,REGION.TIMBER+pick(TIMBERS),[.72,.7,.7]);
          if (o.kind===OPENING.DOOR) panel(solid,l+.03,r-.03,.02,o.y1,.04,REGION.DOOR,[.9,.9,.9]), fittings(iron,o.w-.06,.02,o.y1,.045,on(l+.03,0,0),[s.dir[0],0,s.dir[1]],Z); else pane(panel,solid,glow,o,o.y1-.06);
        }
        if (s.gable) panel(solid,-.1,s.len+.1,EAVE-.14,EAVE+.06,.05,REGION.TIMBER+pick(TIMBERS),[.95,.95,.95]);
        if (skin===SKIN.TIMBER) for (let k=1;k<s.len;k++) if (!s.openings.some(o=>Math.abs(o.at-k)<o.w/2+.1)) panel(solid,k-.06,k+.06,.2,EAVE,.02,REGION.TIMBER+pick(TIMBERS),[.9,.87,.85]);
        if (post) for (const [n3,p,q] of [[Z,on(0,0,.03),on(.16,0,.03)],[[-s.dir[0],0,-s.dir[1]],on(-WALL/2-.03,0,.03),on(-WALL/2-.03,0,-.14)]]) {
          const o = n3===Z ? on(-WALL/2-.03,0,.03) : p; quad(solid,[o,q,add(q,UP,EAVE),add(o,UP,EAVE)],n3,REGION.BALK+pick(2),[1,1,1]); }
      });
      draw(HOUSE_PART.BASE,({solid})=>{ for (let i=0;i<n;i++) { const a = i*2-(i ? 0 : WALL/2), b = Math.min(s.len,i*2+2)+(i===n-1 ? WALL/2 : 0); panel(solid,a,b,-1.1,.23,.06,REGION.FOOT,[1,1,1],[0,Math.min(1,(b-a)/2)]); } });
    },
    /** One wall of the framed storey: plaster with its posts, and the beam below it. */
    upper(s,on,boards) {
      const Z = [s.out[0],0,s.out[1]], w = s.len/s.n, wide = Math.ceil(s.len/2-.3);
      const panel = (e,u0,u1,y0,y1,d,region,tint,...uv)=>quad(e,[on(u0,y0,d),on(u1,y0,d),on(u1,y1,d),on(u0,y1,d)],Z,region,tint,...uv);
      draw(HOUSE_PART.UPPER,({solid,glow})=>{
        for (let i=0;i<wide;i++) panel(solid,s.len*i/wide,s.len*(i+1)/wide,EAVE,EAVE+UPPER,0,skin===SKIN.BOARDS ? REGION.PLANKS : REGION.DAUB,[1,1,1],skin===SKIN.BOARDS ? [0,1] : [i%2/2,i%2/2+.5]);
        for (let k=0;k<=s.n;k++) { if (skin===SKIN.BOARDS && k && k<s.n) continue; const edge = k===0 || k===s.n, a = k*w-(k===0 ? .03 : .06), b = k*w+(k===s.n ? .03 : .06); panel(solid,a-(k===s.n ? .1 : 0),b+(k===0 ? .1 : 0),EAVE,EAVE+UPPER,edge ? .03 : .02,REGION.TIMBER+pick(TIMBERS),[.9,.87,.85]); }
        panel(solid,-.05,s.len+.05,EAVE-.24,EAVE+.1,.06,REGION.TIMBER+pick(TIMBERS),[.95,.95,.95]);
        if (s.gable) { solid.face([on(0,EAVE+UPPER,0),on(s.len,EAVE+UPPER,0),on(s.len/2,EAVE+UPPER+s.gable,0)],Z,[[0,1],[1,1],[.5,0]].map(([u,v])=>at(boards ? REGION.PLANKS : REGION.DAUB,u,v)),[.95,.95,.95]);
          panel(solid,-.1,s.len+.1,EAVE+UPPER-.14,EAVE+UPPER+.06,.05,REGION.TIMBER+pick(TIMBERS),[.95,.95,.95]); }
        for (const o of s.openings) { const l = o.at-o.w/2, r = o.at+o.w/2;
          panel(solid,l-.09,r+.09,o.y0-.09,o.y1+.12,.035,REGION.TIMBER+pick(TIMBERS),[.72,.7,.7]); pane(panel,solid,glow,o,o.y1-.02); }
      });
    },
    /** One slope, with the arguments of `slope` in cottage.js. `at(u,t,n)` is a point on it. */
    slope(at3,U,S,N,length,run,{hidden,verges,style}) {
      const rows = Math.max(1,Math.round(run/style.step)), dt = run/rows, cols = Math.max(1,Math.round(length/(style.straw ? 2 : 1.6))), du = length/cols;
      const tint = style.tint || [1,1,1], gone = (i,j,h=1)=>hidden && [[0,0],[1,0],[0,h],[1,h]].every(([a,b])=>hidden(at3((i+a)*du,(j+b)*dt,.2)));
      draw(HOUSE_PART.ROOF,({solid,straw:thatch})=>{
        for (let j=0;j<rows;j++) {
          const b = pick(BANDS), from = pick(4), v = .95+.1*rand(), out = verges.map(on=>on ? .1+.09*rand() : 0);
          for (let i=0;i<cols;i++) {
            if (gone(i,j)) continue;
            if (!style.straw) { const id = REGION.COURSE+pick(strips.course), t = y=>(TOP.to-y)/(TOP.to-TOP.from);
              quad(solid,[at3(i*du,j*dt,.13),at3((i+1)*du,j*dt,.13),at3((i+1)*du,(j+1)*dt,.13),at3(i*du,(j+1)*dt,.13)],N,id,scale(tint,v),[0,1],[t(.95),t(-.05)]); continue; }
            const u0 = i*du-(i ? 0 : out[0]), u1 = (i+1)*du+(i<cols-1 ? 0 : out[1]);
            // One leaning sheet to a course, below the surface of the real one, and one more that hangs over the eaves.
            const line = j ? [[CREST,.03,0],[-.2,.15,DEEP]] : [[CREST,.03,0],[0,.17,DEEP-.2],[-.3,.02,DEEP]];
            const sheet = (shape,line)=>shape.grid(line.map(([y,z,d],k)=>[u0,u1].map(u=>({p:at3(u,Math.min(run,(j+y)*dt),z),n:unit(add(N,S,[.12,-.12,-.6][k])),uv:comb(b,from+u,d)}))),[v,v,v]);
            sheet(thatch,line);
            // The ends are ragged, so the shadow comes from a shorter sheet with a straight edge.
            const e = new Element(); sheet(e.straw,j ? [[CREST,.02,0],[.02,.115,DEEP]] : [[CREST,.02,0],[.02,.14,DEEP]]); veil.place(HOUSE_PART.ROOF,e,[0,0,0]);
          }
        }
        for (let i=0;i<cols;i++) if (!gone(i,0,rows)) quad(solid,[at3(i*du,0,-.01),at3((i+1)*du,0,-.01),at3((i+1)*du,run,-.01),at3(i*du,run,-.01)],scale(N,-1),REGION.PLANKS,scale(style.under,.58));
        verges.forEach((on,k)=>{ if (!on) return; const out = style.straw ? .04 : 0, u = k ? length+out : -out, low = style.straw ? -.23 : -.1; quad(solid,[at3(u,0,low),at3(u,run,low),at3(u,run,low+.24),at3(u,0,low+.24)],scale(U,k ? 1 : -1),REGION.TIMBER+pick(TIMBERS),[.58,.56,.56]); });
      });
    },
    ridge:(a,b)=>straw ? along(HOUSE_PART.ROOF,a,b,[[-.08,-.26],[.1,-.27],[.36,-.07],[.36,.09],[.1,.27],[-.08,.26]],REGION.LOG,[.95,.95,.95])
      : along(HOUSE_PART.ROOF,a,b,[[-.1,-.225],[.17,-.07],[.17,.07],[-.1,.225]],REGION.SHINGLE,[1.05,1,.95]),
    flag(p,X,Z,tint) { draw(HOUSE_PART.BASE,({solid})=>quad(solid,[[-1,1],[1,1],[1,-1],[-1,-1]].map(([a,b])=>add(add(p,X,a*.47),Z,b*.47)),UP,REGION.STONE+pick(TIMBERS),tint)); },
    /** Things in the yard, `p` on the ground and `k` in size. */
    prop(kind,p,k,U,V) {
      const [w,h,d,region,tint,top=1] = {barrel:[.46,.62,.46,REGION.BARREL], crate:[.5,.45,.5,REGION.CRATE], sack:[.36,.38,.36,REGION.CLOTH,tone(0xb59c74),.4], woodpile:[1,.5,.42,REGION.TIMBER+0,[.9,.85,.8],.7], boulder:[.7,.32,.56,REGION.ROCK,[1,1,1],.6], shrub:[.5,.42,.5,null,null,.6]}[kind] || [];
      if (region) block(HOUSE_PART.BASE,add(p,UP,-.05),p[1]+h*k,w*k,d*k,region,tint,top,U,V);
    },
    /** Every second spray of ivy, as one larger card. */
    ivy(part,p,X,Y,Z,tint) { if (pick(2)) return; draw(part,({leaf})=>{ const n = unit(Z), v = pick(2)/2, u = pick(2)/2, g = .75;
      leaf.face([[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>add(add(add(p,X,a*g),Y,b*g),Z,.12)),n,[[u+.01,v+.49],[u+.49,v+.49],[u+.49,v+.01],[u+.01,v+.01]],tint); }); },
    /** Returns the drawn model and the mesh that only casts the shadow. */
    finish(materials) {
      const group = far.finish(materials), {solid} = far.shapes, sheets = veil.shapes.straw, geo = new THREE.BufferGeometry(), index = [], first = solid.position.length/3;
      for (const m of group.children) m.castShadow = false;
      for (const {lists} of far.parts.values()) for (const i of lists.solid) index.push(i);
      // The shadow map draws the backs of faces. A sheet of straw has no back, so it goes in both ways round.
      for (const {lists} of veil.parts.values()) for (let i=0;i<lists.straw.length;i+=3) { const [a,b,c] = lists.straw.slice(i,i+3).map(k=>k+first); index.push(a,b,c,a,c,b); }
      geo.setAttribute('position',new THREE.Float32BufferAttribute([...solid.position,...sheets.position],3));
      geo.setIndex(index);
      geo.setDrawRange(0,0); // nothing to draw, except while the shadow map is made
      const caster = new THREE.Mesh(geo,shadowOnly);
      caster.castShadow = true;
      caster.onBeforeShadow = ()=>geo.setDrawRange(0,Infinity);
      caster.onAfterShadow = ()=>geo.setDrawRange(0,0);
      return {group, caster, triangles:far.triangles, shadow:index.length/3, dispose() { far.dispose(); geo.dispose(); }};
    },
  };
}
const shadowOnly = new THREE.MeshBasicMaterial({colorWrite:false, depthWrite:false});
