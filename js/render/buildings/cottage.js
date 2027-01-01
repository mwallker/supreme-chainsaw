import * as THREE from 'three';
import { SKIN } from '../../data/enums.js';
import { FURNISHING, HOUSE_PART, HOUSE_SIDE, OPENING, PIECE, REGION } from '../enums.js';
import { mulberry32, vnoise } from '../../rng.js';
import { EAVE, GLASS, WALL } from '../../blueprints/house.js';
import { stains } from '../../blueprints/woods.js';
import { LOGS, STUB, element, panelOf, windowKind } from './elements.js';
import { Assembly, UP, add, cross, darkenJoints, dot, lerp, scale, sub, unit } from './kit.js';
import { BANDS, LENGTH, STRAW } from './straw.js';
import { furnishings, yardGoods } from './props.js';
import { farModel } from './far.js';

const VERGE = .3; // how far the roof hangs over the gables
const ROOFS = {
  shingle:{eaves:.36, lift:.05, step:.46, course:[PIECE.SHINGLES,12], edge:[PIECE.SHINGLE_EAVES,6], cap:PIECE.RIDGE_CAP, caps:2, under:[1,1,1]},
  thatch:{eaves:.4, lift:.06, step:STRAW, under:[1.5,1.05,.65], barge:-.13, straw:true},
};
const LEAN = {...ROOFS.shingle, tint:[1.7,1.36,1.06]}; // beside straw, the lean-to and the canopy have warm, weathered boards
const smooth = (v,a,b) => { const t = Math.max(0,Math.min(1,(v-a)/(b-a))); return t*t*(3-2*t); };

/**
 * Put a plan together from the building elements. `ground(x,z)` gives the land height in the same local space,
 * whose origin is on the floor. Returns the group and a `view()` that opens the house to look inside.
 *
 * What stands at first is only a shell. The inner faces of the walls, the floor and the furniture are a second assembly,
 * which gets its meshes when the door or the house is opened for the first time. The shade between the parts is baked
 * elsewhere and comes a moment later, see `ready`.
 */
export function buildCottage(plan,materials,ground=()=>-.1) {
  const {main,wing,eave,pitch,sides,wear,chimney,annex,upper,jetty,wingJetty,wingEave,skin} = plan, roof = ROOFS[plan.roof];
  const panel = panelOf(skin), gableOf = s => (s.name===HOUSE_SIDE.WING ? plan.wingBoarded : plan.boarded) ? PIECE.GABLE_BOARDS : skin===SKIN.STONE ? PIECE.GABLE : PIECE.GABLE_DAUB;
  const rand = mulberry32(plan.seed*31+7), noise = (plan.seed%997)*3.1;
  const R = (a,b) => a+(b-a)*rand(), any = (id,n) => element(id+Math.floor(rand()*n));
  const reach = main.x1+jetty+VERGE, sag = .05+.09*wear;
  // The elements are true, but the finished house leans and settles: the ridge sags and the walls bulge a little.
  const warp = p => {
    const free = .12*smooth(p[1],.25,1.6);
    return [p[0]+free*(vnoise(p[2]*.75+noise,p[1]*.8,61)-.5),
      p[1]+sag*((p[0]/reach)**2-.62)*smooth(p[1],eave-.44,eave)+free*.7*(vnoise(p[0]*.8+noise,p[2]*.8,62)-.5),
      p[2]+free*(vnoise(p[0]*.75+noise,p[1]*.8,63)-.5)];
  };
  // Large shapes carry the light: stains drift from warm to cool across many elements at once.
  const drift = (k,t) => { t = smooth(t,.2,.8); return [k*lerp(.86,1.1,t),k*lerp(.88,1.06,t),k*lerp(.98,1.02,t)]; };
  // A wall panel has corners only at its foot and top, so shade set there would spread over all of it. Its
  // shade is painted on the stones instead: such elements are marked `even`.
  const shade = (p,part,even) => {
    if (part===HOUSE_PART.ROOF) return drift(1,vnoise(p[0]*.62+noise,(p[2]*1.3-p[1])*.62,53));
    if (even) return drift(1,vnoise(p[0]*.8+p[2]*.7+noise,p[1]*.9,77));
    const foot = lerp(.68,1,smooth(p[1]-ground(p[0],p[2]),-.05,.5));
    if (part===HOUSE_PART.BASE) return [foot,foot,foot];
    const under = p[1]<eave+.05 ? lerp(.76,1,smooth(eave-p[1],-.05,.5)) : 1; // shade below the eaves
    const over = upper && p[1]<EAVE ? lerp(.7,1,smooth(EAVE-p[1],0,.45)) : 1; // and below the upper storey
    return drift(foot*under*over,vnoise(p[0]*.8+p[2]*.7+noise,p[1]*.9,77));
  };
  let slopes = 0;
  const stain = stains[plan.wood]?.by;
  const house = new Assembly({warp,shade,stain}), leaf = new Assembly({stain}), indoors = []; // where the inner halves of the elements belong
  /** Place an element of the shell and remember its inner half. */
  const shell = (part,e,...at) => { house.place(part,e,...at); if (e.inside.triangles) indoors.push([part,e.inside,...at]); };
  const far = farModel({seed:plan.seed,warp,shade,straw:roof.straw,skin,stain});

  const out3 = s => [s.out[0],0,s.out[1]], dir3 = s => [s.dir[0],0,s.dir[1]];
  const on = (s,u,y=0,d=0) => [s.a[0]+s.dir[0]*u+s.out[0]*d,y,s.a[1]+s.dir[1]*u+s.out[1]*d];
  const outer = (s,u,y,d=0) => on(s,u,y,WALL/2+d);
  /** A length of timber from a to b, `w` across and `h` deep towards `up`. `id` is its element, whose x points towards `out`. */
  const timber = (part,a,b,up,w,h,{id=w>.1 ? PIECE.BEAM : PIECE.LATH,tint,out}={}) => {
    const along = sub(b,a), X = unit(cross(along,up)), Z = unit(cross(X,along)), v = R(.92,1.08);
    house.place(part,any(id,4),a,scale(X,out && dot(X,out)<0 ? -w : w),along,scale(Z,h),tint || [v,v,v]);
  };
  const grey = (a,b) => { const v = R(a,b); return [v,v,v]; };

  const turnsOut = i => { const s = sides[i%sides.length], q = sides[(i+sides.length-1)%sides.length]; return q.dir[0]*s.out[0]+q.dir[1]*s.out[1]>0; };

  /** Lit windows of one kind show their glow either way round. */
  const turned = (X,{lit},r) => lit && r>=.5 ? scale(X,-1) : X;
  // ---- walls: a row of panels, each with its footing, and an opening where the plan has one
  let hinge, lamp;
  /** Skirting and wall plate of one panel, for the inside. */
  const woodwork = (part,s,k,n) => { for (const id of [PIECE.SKIRTING,PIECE.PLATE]) indoors.push([part,element(id+n%4),on(s,k),dir3(s),UP,out3(s)]); };
  sides.forEach((s,i)=>{
    far.wall(s,HOUSE_PART.SIDE+i,(u,y,d)=>outer(s,u,y,d),{boards:s.gable && gableOf(s)===PIECE.GABLE_BOARDS, post:turnsOut(i)});
    const part = HOUSE_PART.SIDE+i, X = dir3(s), Z = out3(s), doorway = s.openings.find(o=>o.kind===OPENING.DOOR), from = doorway ? doorway.at-1 : 0;
    const put = (id,u,y=0) => shell(part,element(id),on(s,u,y),X,UP,Z);
    // Metre 3 of the plaster has a bare place that belongs away from the windows, so a wall starts where none of them meets it.
    const daubed = skin===SKIN.TIMBER || skin===SKIN.PLASTER, held = s.openings.filter(o=>o.kind===OPENING.WINDOW).map(o=>Math.floor(o.at));
    const start = doorway ? 0 : daubed ? [0,1,2,3].map(n=>i+n).find(n=>held.every(k=>(k+n)%4!==3)) ?? i : i;
    for (let k=0;k<s.len;k++) {
      if (doorway && (k===from || k===from+1)) { // the skirting stops at the frame of the door
        indoors.push([part,element(PIECE.PLATE+(k+i)%4),on(s,k),dir3(s),UP,out3(s)],[part,element(PIECE.SKIRTING+(k+i)%4),on(s,k===from ? k : k+.67),scale(dir3(s),.33),UP,out3(s)]);
        continue;
      }
      const piece = skin===SKIN.BOARDS ? (k*3+i*5+plan.seed)%4 : ((k-from+start)%4+4)%4, half = Math.abs(k-from)%2, pane = s.openings.find(o=>o.kind===OPENING.WINDOW && Math.floor(o.at)===k);
      woodwork(part,s,k,k+i);
      put(pane ? panel+'Window'+(pane.size*4+piece) : panel+piece,k);
      shell(HOUSE_PART.BASE,element(PIECE.FOOTING+half),on(s,k),X,UP,Z);
      if (!pane) continue;
      shell(part,element(PIECE.WINDOW+windowKind(pane)),on(s,pane.at),turned(X,pane,rand()),UP,Z);
      // Shutters need room beside the window, clear of corner posts, the door and its lantern.
      const wide = pane.w/2+.22, room = Math.min(pane.at,s.len-pane.at)>wide+.3 && s.openings.every(o=>o===pane || o.kind===OPENING.ATTIC || Math.abs(o.at-pane.at)>wide+o.w/2+.45);
      if (room && (plan.seed*7+i*3)%10<6) for (const q of [-1,1]) house.place(part,element(PIECE.SHUTTER+pane.size),outer(s,pane.at+q*wide,0,skin===SKIN.TIMBER ? .05 : .02),X,UP,Z,grey(.85,1.1));
    }
    shell(part,element(panel+'End'),on(s,s.len),X,UP,Z);
    shell(part,element(panel+'End'),on(s,0),scale(X,-1),UP,Z);
    if (s.gable) put(gableOf(s)+(s.len-2),0,EAVE);
    if (skin===SKIN.TIMBER || skin===SKIN.BOARDS) framing(s,i,part,doorway ? from : -9);
    for (const o of s.openings) if (o.kind===OPENING.ATTIC) put(PIECE.ATTIC+(o.glass+(o.lit ? 0 : GLASS)),o.at,o.y0);
    if (doorway) doorstep(s,doorway,part,put,from);
    // The room has a post in every corner, and one where the wing opens.
    const q = sides[(i+sides.length-1)%sides.length], into = p => scale(out3(p),-1), first = s.name===HOUSE_SIDE.WING_LEFT;
    if (turnsOut(i)) indoors.push([HOUSE_PART.CORNER+i,element(PIECE.NOOK+i%2),on(s,0),into(s),UP,into(q)]);
    else indoors.push([HOUSE_PART.CORNER+i,element(PIECE.NEWEL+i%2),on(s,0),into(first ? s : q),UP,into(first ? q : s)]);
    if (turnsOut(i)) house.place(HOUSE_PART.CORNER+i,any(PIECE.POST,3),on(s,0),X,UP,Z,grey(.94,1.06));
  });
  /** The timbers of a framed wall. Boards only get the lowest one. The panels `from` and the next have the door between them. */
  function framing(s,i,part,from) {
    const X = dir3(s), Z = out3(s), lay = (id,u,x=X)=>house.place(part,element(id),on(s,u),x,UP,Z), v = plan.seed+i*3;
    const beside = k => k===from || k===from+1, held = k => s.openings.find(o=>o.kind===OPENING.WINDOW && Math.floor(o.at)===k);
    for (let k=0;k<s.len;k++) {
      if (beside(k)) lay(PIECE.SOLE+(v+k)%4,k===from ? k : k+.67,scale(X,.33)); else lay(PIECE.SOLE+(v+k)%4,k);
      if (skin===SKIN.BOARDS) continue;
      if (!s.gable) lay(PIECE.STUD_HEAD+(v+k*3)%4,k); // the tie beam of a gable lies there already
      if (k && !(beside(k) && beside(k-1))) lay(PIECE.STUD+(v+k)%4,k);
      if (beside(k)) continue;
      const pane = held(k);
      if (pane) lay(PIECE.STUD_SILL+pane.size,k);
      else if (s.len>1 && (k===0 || k===s.len-1)) lay(PIECE.STUD_BRACE+((v+k)%2*2+(k ? 0 : 1)),k); // they lean against the corners
      else lay(PIECE.STUD_RAIL+(v+k)%2,k);
    }
    // No corner post stands where two walls meet inwards, so each of them ends with a post of its own.
    if (skin===SKIN.TIMBER) { if (!turnsOut(i)) lay(PIECE.STUD+v%4,WALL/2+.06); if (!turnsOut(i+1)) lay(PIECE.STUD+(v+1)%4,s.len-WALL/2-.06); }
  }
  // ---- the framed storey, which stands out over the walls below. It opens together with the roof.
  upper?.forEach((s,i)=>{
    const X = dir3(s), Z = out3(s), w = s.len/s.n, put = (id,u,y,wide=1) => house.place(HOUSE_PART.UPPER,element(id),on(s,u,y),scale(X,wide),UP,Z), before = upper[(i+upper.length-1)%upper.length], after = upper[(i+1)%upper.length];
    const convex = (p,q) => p.dir[0]*q.out[0]+p.dir[1]*q.out[1]>0;
    far.upper(s,(u,y,d)=>outer(s,u,y,d),plan.boarded);
    for (let k=0;k<s.n;k++) {
      const pane = s.openings.find(o=>o.kind===OPENING.UPPER && o.panel===k), end = k===0 ? 2 : k===s.n-1 ? 1 : 0;
      put(skin===SKIN.BOARDS ? PIECE.FRAME_BOARDS+((pane ? 4 : 0)+(k*3+i*5+plan.seed)%4) : PIECE.FRAME+((pane ? 3 : s.n===1 ? 0 : end)*8+(plan.seed+i*3+k*5)%8),k*w,EAVE,w); // no panel beside its twin
      if (pane) house.place(HOUSE_PART.UPPER,element(PIECE.WINDOW_UPPER+windowKind(pane)),on(s,pane.at,pane.y0),turned(X,pane,k%2),UP,Z);
    }
    for (let u=.3;u<s.len-.2;u+=.52) put(PIECE.JOIST+Math.floor(u*2)%2,u,EAVE);
    timber(HOUSE_PART.UPPER,outer(s,convex(before,s) ? -.17 : 0,EAVE-.01,-.03),outer(s,s.len+(convex(s,after) ? .17 : 0),EAVE-.01,-.03),Z,.2,.24,{id:PIECE.JETTY,out:[0,-1,0]});
    if (convex(before,s)) house.place(HOUSE_PART.UPPER,element(PIECE.FRAME_POST+i%2),on(s,0,EAVE),X,UP,Z);
    const base = Math.round(s.gable*2-2*jetty), q = s.len/base;
    if (s.gable) house.place(HOUSE_PART.UPPER,element((plan.boarded ? PIECE.GABLE_BOARDS : PIECE.GABLE_DAUB)+(base-2)),on(s,0,eave),scale(X,q),scale(UP,q),Z);
    for (const o of s.openings) if (o.kind===OPENING.ATTIC) put(PIECE.ATTIC+(o.glass+(o.lit ? 0 : GLASS)),o.at,o.y0);
  });
  function doorstep(s,o,part,put,from) {
    const X = dir3(s), Z = out3(s);
    put(panel+'Door',from); put(PIECE.DOORFRAME,o.at);
    shell(HOUSE_PART.BASE,element(PIECE.FOOTING_DOOR),on(s,from),X,UP,Z);
    lamp = outer(s,o.at+o.w/2+.27,1.02,.3);
    house.place(part,element(FURNISHING.LANTERN),lamp,X,UP,Z);
    // The leaf hangs in its own small assembly so that it can swing.
    leaf.place(HOUSE_PART.DOOR,element(PIECE.DOOR),[0,0,0]);
    hinge = {at:outer(s,o.at-o.w/2+.065,0,-.1), yaw:Math.atan2(-s.dir[1],s.dir[0])};
    // A broad step, then a few flags leading off into the grass.
    const flag = (u,d,w,l,y,h) => { const p = outer(s,u,0,d); p[1] = y ?? ground(p[0],p[2])+.03; house.place(HOUSE_PART.BASE,any(PIECE.FLAG,4),p,scale(X,w),scale(UP,h),scale(Z,l),grey(.95,1.12)); far.flag(p,scale(X,w),scale(Z,l),[1,1,1]); };
    flag(o.at-.36,.22,.7,.48,.0,.24); flag(o.at+.32,.22,.68,.46,-.008,.24);
    flag(o.at-.36,.62,.6,.4,undefined,.2); flag(o.at+.26,.65,.66,.44,undefined,.2);
    for (let k=0;k<4;k++) flag(o.at+(k%2 ? 1 : -1)*R(.12,.36),1.02+k*.3,R(.34,.5),R(.28,.38),undefined,.15);
    if (plan.canopy) {
      const l = o.at-o.w/2-.22, r = o.at+o.w/2+.22, y = o.y1+.24, D = unit(add(scale(Z,.62),UP,-.36));
      for (const u of [l+.1,r-.1]) { timber(HOUSE_PART.ROOF,outer(s,u,y-.08,.0),outer(s,u,y-.05,.58),UP,.08,.08); timber(HOUSE_PART.ROOF,outer(s,u,y-.42,.0),outer(s,u,y-.07,.44),UP,.07,.07); }
      slope(outer(s,l,y+(upper ? .12 : .27),0),X,D,r-l,.74,{verges:[false,false],style:roof.straw ? LEAN : roof});
    }
  }

  // ---- roofs
  /**
   * Cover one slope. It starts at the ridge point `top`, runs along U for `length` and falls along D for `run`. With
   * `rooms` below it, its underside shows only where it hangs over the walls.
   */
  function slope(top,U,D,length,run,{hidden,verges=[true,true],style=roof,rooms=false}={}) {
    const S = scale(D,-1), foot = add(top,D,run); let N = unit(cross(U,D)); if (N[1]<0) N = scale(N,-1);
    const cols = Math.max(1,Math.round(length)), rows = Math.max(1,Math.round(run/style.step)), du = length/cols, dt = run/rows;
    const at = (u,t,n=0) => add(add(add(foot,U,u),S,t),N,n);
    // The last course ends at the ridge.
    const trim = p => { const t = dot(sub(p,foot),S)-run; return t>0 ? add(p,S,-t) : p; };
    far.slope(at,U,S,N,length,run,{hidden,verges,style});
    let below = [];
    house.clan = ++slopes; // the shade between the boards of one slope is painted already
    if (style.straw) thatch(); else for (let j=0;j<rows;j++) {
      // Strips of uneven length, so their ends never line up from row to row, and no strip beside or above its twin.
      const ends = Array.from({length:cols+1},(_,i)=>i%cols ? (i+R(-.3,.3))*du : i*du), [id,n] = j ? style.course : style.edge, row = [];
      for (let i=0;i<cols;i++) {
        let pick = Math.floor(rand()*n);
        while (row[i-1]===pick || (j>1 && below.slice(Math.max(0,i-1),i+2).includes(pick))) pick = (pick+1)%n;
        row.push(pick);
        const u = ends[i], w = ends[i+1]-u, v = R(.93,1.07);
        if (hidden && [[0,0],[1,0],[0,1],[1,1]].every(([a,b])=>hidden(at(u+a*w,(j+b)*dt,.2)))) continue;
        const flip = rand()<.5; // half of the strips run the other way
        house.place(HOUSE_PART.ROOF,element(id+pick),at(flip ? u+w : u,j*dt),scale(U,flip ? -w : w),scale(S,dt),N,scale(style.tint || [1,1,1],v),trim);
      }
      // The lowest course has sides of its own.
      if (j) for (const [u,out] of [[0,-1],[length,1]]) if (!hidden?.(at(u,j*dt,.2))) house.place(HOUSE_PART.ROOF,element(PIECE.SHINGLE_SIDE+(j*2+(out+1)/2)%4),at(u,j*dt),scale(U,out),scale(S,dt),N,style.tint,trim);
      below = row;
    }
    // Straw runs on from strip to strip, so a course starts anywhere in one of the painted bands and follows it.
    function thatch() {
      let last = -1;
      for (let j=0;j<rows;j++) {
        let b = Math.floor(rand()*BANDS);
        if (b===last) b = (b+1)%BANDS;
        last = b;
        const flip = rand()<.5, first = Math.floor(rand()*LENGTH), v = R(.95,1.05), id = j ? PIECE.STRAW : PIECE.STRAW_EAVES;
        for (let i=0;i<cols;i++) {
          if (hidden && [[0,0],[1,0],[0,1],[1,1]].every(([a,c])=>hidden(at((i+a)*du,(j+c)*dt,.2)))) continue;
          const k = (first+(flip ? cols-1-i : i))%LENGTH;
          house.place(HOUSE_PART.ROOF,element(id+(b*LENGTH+k)),at((flip ? i+1 : i)*du,j*dt),scale(U,flip ? -du : du),scale(S,dt),N,[v,v,v],trim);
        }
        verges.forEach((on,k)=>{ if (on) house.place(HOUSE_PART.ROOF,any(j ? PIECE.STRAW_VERGE : PIECE.STRAW_VERGE_EAVES,BANDS*2),at(k ? length : 0,j*dt),scale(U,k ? 1 : -1),scale(S,dt),N,[v,v,v],trim); });
      }
    }
    // The backing bends with the courses, so it is laid a metre at a time.
    for (let i=0;i<cols;i++) for (const j of [0,1]) {
      const back = (id,high=1)=>house.place(HOUSE_PART.ROOF,element(id),at(i*du,j*run/2),scale(U,du),scale(S,run/2*high),N,style.under);
      if (style.straw) { back(PIECE.STRAW_DECK); continue; } // light would fall through the straw
      if (!j) back(PIECE.DECK_EDGE,.2);
      if (!j || !rooms || i===0 || i===cols-1) back(PIECE.DECK);
    }
    house.clan = 0;
    // Barge boards in lapped lengths.
    verges.forEach((on,k)=>{
      if (!on) return;
      const n = Math.max(1,Math.round(run/.95)), out = k ? 1 : -1, drop = style.barge || 0; // straw lies over the boards
      // Shingles end beside them, so the boards stand clear of the slope. Every other one stands out, so that the laps show.
      for (let m=0;m<n;m++) { const u = (k ? length : 0)+(style.straw ? 0 : out*.047)+out*(m%2)*.014; timber(HOUSE_PART.ROOF,at(u,run*m/n-.06,.02+drop+R(0,.02)),at(u+out*R(0,.008),run*(m+1)/n,.03+drop+R(0,.02)),N,.085,.21,{id:m%2 ? PIECE.VERGE : PIECE.VERGE_IN,tint:[.58,.56,.56],out:scale(U,out)}); }
    });
  }
  function ridge(a,b,inside=0) {
    const along = sub(b,a), l = Math.hypot(...along);
    far.ridge(a,b);
    if (roof.straw) { lash(a,unit(along),l,inside); return; }
    const n = Math.max(1,Math.round(l)), U = scale(along,1/n);
    for (let k=0;k<n;k++) house.place(HOUSE_PART.ROOF,any(roof.cap,roof.caps),add(a,U,k),U,UP,unit(cross(U,UP)),grey(.95,1.08));
  }
  /** Three logs along a thatched ridge. A rope hides every joint. `inside` runs them on into another roof. */
  function lash(a,U,l,inside) {
    const n = Math.max(1,Math.round(l/1.9)), Z = unit(cross(U,UP)), v = LOGS.map(()=>R(.86,1.06)), bend = mulberry32(plan.seed*31+Math.round(l*100));
    LOGS.forEach(([y,z,r],i)=>{
      const from = -(inside || R(.05,.32)), to = l+R(.05,.32), tint = [v[i],v[i],v[i]];
      const cut = Array.from({length:n+1},(_,k)=>k===0 ? from : k===n ? to : l*k/n);
      const p = cut.map(u=>add(add(add(a,U,u),UP,y+(bend()-.5)*.022),Z,z+(bend()-.5)*.022)); // a crooked trunk bends at its joints
      for (let k=0;k<n;k++) { const q = r*R(.97,1.03); house.place(HOUSE_PART.ROOF,any(PIECE.LOG,4),p[k],sub(p[k+1],p[k]),scale(UP,q),scale(Z,q),tint); }
      for (const [k,s] of [[0,-1],[n,1]]) house.place(HOUSE_PART.ROOF,element(PIECE.LOG_END),p[k],scale(U,s),scale(UP,r),scale(Z,r),tint);
    });
    // The ridge sags, but a log is straight from joint to joint. Move every rope to where its log runs.
    const bent = u=>{ const p = add(add(a,U,u),UP,.1); return sub(warp(p),p); }, step = l/n;
    for (let k=0;k<=n*2;k++) {
      const u = k===0 ? (inside ? .5 : .22) : k===n*2 ? l-.22 : step*k/2+(k%2 ? R(-.2,.2) : 0), t = u/step-Math.min(n-1,Math.floor(u/step)), from = u-t*step;
      house.place(HOUSE_PART.ROOF,any(PIECE.LASHING,2),add(add(a,U,u),sub(add(scale(bent(from),1-t),bent(from+step),t),bent(u))),U,UP,Z,grey(.92,1.06));
    }
  }
  const {lift,eaves} = roof, k = Math.SQRT1_2, half = (main.z1-main.z0)/2+jetty, top = eave+half*pitch+lift, side = VERGE+jetty, length = main.x1-main.x0+side*2;
  const wx = wing && (wing.x0+wing.x1)/2, wHalf = wing && (wing.x1-wing.x0)/2+wingJetty, wTop = wing && wingEave+wHalf*pitch+lift;
  const low = wingEave<eave; // a low wing ends at the upper wall instead of running into the main roof
  const underWing = p => !!wing && !low && p[2]>0 && p[2]<wing.z1+wingJetty && p[1]<wTop+.2-Math.abs(p[0]-wx)*pitch-.05;
  const underMain = p => !low && p[1]<top+.2-Math.abs(p[2])*pitch-.05;
  slope([main.x0-side,top,0],[1,0,0],[0,-k,k],length,(half+eaves)/k,{hidden:underWing,rooms:true});
  slope([main.x0-side,top,0],[1,0,0],[0,-k,-k],length,(half+eaves)/k,{rooms:true});
  const cap = roof.straw ? .03 : .1; // the ridge covers the barge boards
  ridge([main.x0-side-cap,top+.06,0],[main.x1+side+cap,top+.06,0]);
  if (wing) {
    const back = low ? main.z1+WALL/2+jetty-.06 : top-wTop, end = wing.z1+wingJetty+VERGE, deep = end-back;
    for (const q of [-1,1]) slope([wx,wTop,back],[0,0,1],[q*k,-k,0],deep,(wHalf+eaves)/k,{hidden:underMain,verges:[false,true],rooms:true});
    ridge([wx,wTop+.06,back-.05],[wx,wTop+.06,end+cap],low ? .1 : .5);
  }
  if (annex) {
    const s = annex.side, wall = (s>0 ? main.x1 : main.x0)+s*WALL/2, x = wall+s*(annex.out-.08), D = unit([s*annex.out,annex.low-annex.high,0]);
    slope([wall-s*.02,annex.high+.06,annex.z0-.18],[0,0,1],D,annex.z1-annex.z0+.22,Math.hypot(annex.out,annex.high-annex.low)+.26,{style:roof.straw ? LEAN : roof});
    timber(HOUSE_PART.ROOF,[x,annex.low,annex.z0-.14],[x,annex.low,annex.z1+.14],UP,.13,.14);
    for (const t of [0,.5,1]) {
      const z = lerp(annex.z0+.04,annex.z1-.04,t), foot = ground(x,z)-.05;
      house.place(HOUSE_PART.BASE,any(PIECE.STEM,2),[x,foot,z],[1,0,0],scale(UP,annex.low-.05-foot),[0,0,1]);
      far.block(HOUSE_PART.BASE,[x,foot,z],annex.low,.12,.12,REGION.TIMBER+0);
      house.place(HOUSE_PART.BASE,any(PIECE.FLAG,4),[x,foot+.12,z],[.3,0,0],[0,.3,0],[0,0,.28]);
      for (const q of [-1,1]) if (t+q>=0 && t+q<=1 || t===.5) timber(HOUSE_PART.ROOF,[x,annex.low-.38,z+q*.04],[x,annex.low-.05,z+q*.32],[1,0,0],.065,.075);
    }
  }

  // ---- chimney: sections of stack, broader below the eaves when it stands outside
  const stack = (part,y0,y1,w=()=>1) => {
    far.block(part,[chimney.x+chimney.hand*.1*(w(0)-1),y0,0],y1,.62*w(0),.8*(1+(w(0)-1)*1.6),REGION.STACK,[1,1,1],1,[1,0,0],[0,0,1],Math.max(1,Math.round(y1-y0)));
    const n = Math.max(1,Math.round((y1-y0)/.5)), h = (y1-y0)/n;
    // A slab covers the step where the stack gets narrower.
    for (let i=1;i<n;i++) if (w(i/n)<w((i-1)/n)) { const q = w((i-1)/n); house.place(part,any(PIECE.FLAG,4),[chimney.x+chimney.hand*.1*(q-1),y0+h*i+.05,0],[.72*q,0,0],[0,.07,0],[0,0,.86*(1+(q-1)*1.6)],grey(.95,1.05)); }
    for (let i=0;i<n;i++) { const q = w(i/n), half = rand()<.5 ? 1 : -1;
      // Beside the house the side towards it is out of sight up to the ridge.
      const wall = chimney.outside && y0+h*(i+1)<top, turn = wall ? chimney.hand : half; // never mirrored, or the joints of two courses would meet
      house.place(part,any(wall ? PIECE.STACK_WALL : PIECE.STACK,4),[chimney.x+chimney.hand*.1*(q-1),y0+h*i,0],[turn*q,0,0],[0,h/.5,0],[0,0,turn*(1+(q-1)*1.6)],grey(.98,1.03)); }
  };
  if (chimney.outside) {
    const end = sides.findIndex(s=>s.name===(chimney.hand>0 ? HOUSE_SIDE.RIGHT : HOUSE_SIDE.LEFT));
    stack(HOUSE_PART.SIDE+end,Math.min(ground(chimney.x,-.4),ground(chimney.x,.4))-.15,EAVE,t=>t<.5 ? 1.2 : 1);
  }
  stack(HOUSE_PART.ROOF,chimney.outside ? EAVE : eave+half*pitch-.6,chimney.top); // an indoor stack is hidden up to the roof
  house.place(HOUSE_PART.ROOF,element(PIECE.STACK_CAP),[chimney.x,chimney.top,0]);
  far.block(HOUSE_PART.ROOF,[chimney.x,chimney.top,0],chimney.top+.19,.78,.96,REGION.STONE+0);
  far.block(HOUSE_PART.ROOF,[chimney.x,chimney.top+.1,0],chimney.top+.225,.38,.56,REGION.WHITE,[.03,.025,.02]);

  // ---- the inside: the inner faces of the shell, the floor and the furniture
  const interior = () => {
    const room = new Assembly({warp,shade,stain});
    for (const at of indoors) room.place(...at);
    const boards = (x0,x1,z0,z1) => { for (let x=x0;x<x1;x++) for (let z=z0;z<z1;z++) room.place(HOUSE_PART.BASE,element(PIECE.FLOOR+((x-x0)%2+(z-z0)%2*2)),[x,0,z],[1,0,0],UP,[0,0,1]); };
    boards(main.x0,main.x1,main.z0,main.z1);
    if (wing) boards(wing.x0,wing.x1,main.z1,wing.z1);
    // Beams lie across the room and end on the walls. Their middle goes with the roof when the house is opened, so that
    // it does not hide who is inside; the ends stay on the walls that stand.
    const beam = (a,b,up,w,h) => { const along = sub(b,a), X = unit(cross(along,up)); room.place(HOUSE_PART.CEILING,element(PIECE.BEAM+Math.abs(Math.round(a[0]*7))%4),a,scale(X,w),along,scale(unit(cross(X,along)),h)); };
    const long = main.x1-main.x0, bays = Math.round(long/1.5), y = EAVE-.105, rear = sides.findIndex(s=>s.name===HOUSE_SIDE.BACK);
    for (let i=1;i<bays;i++) {
      const x = main.x0+long*i/bays, z0 = main.z0+WALL/2, z1 = main.z1-WALL/2, open = !!wing && x>wing.x0-.1 && x<wing.x1+.1;
      room.place(HOUSE_PART.SIDE+rear,element(PIECE.STUB+i%3),[x,0,z0]);
      const front = sides.findIndex(s=>s.name===HOUSE_SIDE.FRONT && x>=Math.min(s.a[0],s.b[0]) && x<=Math.max(s.a[0],s.b[0]));
      if (!open && front>=0) room.place(HOUSE_PART.SIDE+front,element(PIECE.STUB+(i+1)%3),[x,0,z1],[-1,0,0],UP,[0,0,-1]);
      beam([x,y,z0+STUB],[x,y,open || front<0 ? main.z1-.1 : z1-STUB],UP,.17,.17);
    }
    if (wing) beam([wing.x0+.15,y,main.z1],[wing.x1-.15,y,main.z1],UP,.2,.19);
    furnishings(plan,room,(name,u,d)=>{ const i = sides.findIndex(s=>s.name===name), s = sides[i]; return [HOUSE_PART.SIDE+i,on(s,u,0,-WALL/2-d),scale(dir3(s),-1),UP,scale(out3(s),-1)]; });
    return room;
  };

  // ---- yard

  // ---- ivy: sprays that climb from the corners and spill over the eaves
  const spray = (part,p,n,size,v) => {
    const side = unit(cross(Math.abs(n[1])>.95 ? [0,0,1] : UP,n)), up = cross(n,side), a = R(-.5,.5);
    const at = [p,scale(add(scale(side,Math.cos(a)),up,Math.sin(a)),size),scale(add(scale(up,Math.cos(a)),side,-Math.sin(a)),size),scale(n,size),[v*R(.94,1.08),v,v*.96]];
    house.place(part,any(PIECE.SPRAY,4),...at);
    far.ivy(part,...at);
  };
  yardGoods(plan,house,{rand,ground,far,shrub:(p,size)=>{
    for (let i=0;i<6;i++) { const a = i*1.05+R(-.2,.2), h = i<5 ? 0 : .22;
      spray(HOUSE_PART.BASE,add(p,[Math.cos(a)*.17*size*(h ? .2 : 1),(.17+h)*size,Math.sin(a)*.17*size*(h ? .2 : 1)]),unit([Math.cos(a),.5+h*4,Math.sin(a)]),.5*size,R(.85,1.1)); }
  }});
  if (plan.ivy>0) sides.forEach((s,i)=>{
    const weight = {front:1, wing:.5, 'wing-left':.7, 'wing-right':.7, left:.6, right:.6, back:.4}[s.name];
    for (const u of [.12,s.len-.12]) {
      if (rand()>weight*(.35+.7*plan.ivy)) continue;
      const tall = lerp(.8,s.gable ? 2 : 3,plan.ivy)*R(.7,1.1), raised = upper && !(low && s.name.startsWith(HOUSE_SIDE.WING)), turn = (raised ? eave : EAVE)-eaves*pitch-.02, into = u<1 ? 1 : -1;
      for (let h=.1;h<tall;h+=.24) for (let j=0;j<(h<tall*.45 ? 2 : 1);j++) {
        const v = u+into*(R(-.1,.18)+j*.32), size = R(.42,.56)*lerp(1.1,.75,h/tall), light = .82+.25*smooth(h,0,1)+R(-.05,.08);
        if (raised && h>turn) break;
        if (!s.gable && h>turn) { // over the edge and up the roof
          const t = (h-turn)*.9, p = outer(s,v,turn+t*k+.16,eaves-t*k+.02-WALL/2);
          if (!turnsOut(u<1 ? i : i+1)) break; // no ivy in the valley beside the wing
          spray(HOUSE_PART.ROOF,p,unit([s.out[0],1,s.out[1]]),size,light);
          spray(HOUSE_PART.ROOF,add(add(p,dir3(s),into*R(.22,.34)),[s.out[0],-1,s.out[1]],R(-.12,.12)),unit([s.out[0],1,s.out[1]]),size*.85,light);
        } else {
          const p = outer(s,v,0,.05+.05*rand()+(raised && h>EAVE-.35 ? jetty+.03 : 0)); p[1] = ground(p[0],p[2])+.1+h;
          if (s.openings.some(o=>Math.abs(v-o.at)<o.w/2+.24 && p[1]>o.y0-.2 && p[1]<o.y1+.25)) continue;
          spray(HOUSE_PART.SIDE+i,p,unit(add(out3(s),UP,.4)),size,light);
        }
      }
    }
  });

  // ---- meshes
  const group = new THREE.Group(), near = house.finish(materials), door = leaf.finish(materials), away = far.finish(materials);
  // The inside shades the shell as well: a point inside a wall is dark. So it is put together now, but gets no meshes yet.
  const {jointed,shop} = materials, room = interior(), ajarLeaf = {assembly:leaf, at:hinge.at, yaw:hinge.yaw};
  const joints = jointed && darkenJoints([{assembly:house},ajarLeaf,{assembly:room, mute:true}],jointed,shop);
  joints?.dress();
  door.position.set(...hinge.at);
  door.rotation.y = hinge.yaw;
  near.add(door);
  group.add(near,away.group,away.caster);
  let distant = false, open = false, ajar = false; // open: some walls and the roof are hidden; ajar: the door is not shut
  let inner, innerJoints, gone = false, visible = ()=>true;
  const bakeInside = () => { if (jointed && !gone) innerJoints ||= darkenJoints([{assembly:room},{assembly:house, mute:true},{...ajarLeaf, mute:true}],jointed,shop); };
  // The shade of the inside comes right after that of the shell, so that nobody waits at the door. The page itself bakes it
  // only when it is needed.
  const inside = shop?.away ? joints?.ready.then(()=>{ bakeInside(); return innerJoints?.ready; }) : null;
  /** Make the meshes of the inside once, when it is first needed. */
  const enter = () => {
    if (inner) return;
    inner = room.finish(materials);
    bakeInside(); innerJoints?.dress();
    room.show(visible);
    near.add(inner);
  };
  // The far model casts the shadow, except when the house is open: then the walls and furniture do it themselves.
  // Where shadows are baked (sun-shade.js), that of the closed house is, and only the open one has a live one.
  away.caster.castShadow = !materials.baked;
  const arrange = () => {
    if (open || ajar) enter();
    if (inner) inner.visible = open || ajar;
    for (const j of [joints,innerJoints]) j?.open(open);
    near.visible = !distant || open; away.group.visible = !near.visible; away.caster.visible = !open;
    near.traverse(o=>{ if (o.isMesh) o.castShadow = open && o.receiveShadow; });
  };
  arrange();
  return {
    group, lamp,
    /** A promise for the shade between the parts of what shows now: the house is complete then. */
    get ready() { return Promise.all([joints?.ready,inner && innerJoints?.ready]); },
    /** And for the shade of the inside, which is baked right after that of the shell, before anybody comes in. */
    get settled() { return Promise.all([this.ready,inside]); },
    /** The open fires as [x, y, z]. */
    hearths:plan.furniture.filter(f=>f.kind===FURNISHING.HEARTH).map(f=>[f.x,.12,f.z]),
    flue:[chimney.x,chimney.top+.3,0],
    /** Points just outside the lit windows, for their glow on the ground. */
    windows:sides.flatMap(s=>s.openings.filter(o=>o.kind===OPENING.WINDOW && o.lit).map(o=>outer(s,o.at,1,.55))),
    /** What is drawn now; the inside counts only while it shows. */
    get triangles() { return house.triangles+leaf.triangles+(inner?.visible ? room.triangles : 0); },
    farTriangles:away.triangles, shadowTriangles:away.shadow,
    /** The closed shell, which keeps the sky from what is beside the house. */
    blockers(to) { to.solid(away.caster); },
    /** What of it casts a baked shadow. */
    sunCasters(to) { if (!open) to.solid(away.caster); },
    /** Draw the far model instead of the elements. A house that is open to look inside always shows its elements. */
    recede(on) { distant = on; arrange(); },
    /** `cut` opens the roof and the walls that face the camera at local (cx,cz). Returns true on a change. */
    view(cut,cx=0,cz=0) {
      const turned = open!==cut; if (turned) { open = cut; arrange(); }
      const l = Math.hypot(cx,cz) || 1, stands = sides.map(s=>!cut || (s.out[0]*cx+s.out[1]*cz)/l<.12);
      door.visible = stands[sides.findIndex(s=>s.openings.some(o=>o.kind===OPENING.DOOR))];
      visible = name=>{
        const i = +name.replace(/\D/g,'');
        return name===HOUSE_PART.BASE || (name===HOUSE_PART.ROOF || name===HOUSE_PART.UPPER || name===HOUSE_PART.CEILING ? !cut : name.startsWith(HOUSE_PART.SIDE) ? stands[i] : stands[i] && stands[(i+sides.length-1)%sides.length]);
      };
      const changed = house.show(visible);
      return inner && room.show(visible) || changed || turned;
    },
    /** Turn the door, from 0 to 1. The inside shows until it is shut. */
    swing(turn) { door.rotation.y = hinge.yaw+turn*1.75; if (ajar!==(turn>0)) { ajar = turn>0; arrange(); } },
    dispose() { gone = true; group.removeFromParent(); joints?.dispose(); innerJoints?.dispose(); if (inner) room.dispose(); house.dispose(); leaf.dispose(); away.dispose(); },
  };
}
