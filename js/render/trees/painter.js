import { mulberry32 } from '../../rng.js';
import { clamp, easel, lerp, mix } from '../buildings/brush.js';
import { BOUGHS, HIGH, LOOSE, SPRAYS, WIDE, layout } from './atlas.js';
import { species } from './species.js';

// Paints the sheet of a species: sprays of leaves or boughs, bark, herbs and fruit. Runs in a worker, so nothing here may
// import `three`.
//
// Leaves have no colour here. Red is their tone, from shade (0) to light (1), and textures.js looks the colour up for the
// season, so a change of the season paints nothing. Green is a number of each leaf, by which some turn earlier than others,
// and blue is 1 on a leaf and 0 on a twig. Bark and fruit have ordinary colours.

const TAU = Math.PI*2, rgb = hex => [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)), css = c => `rgb(${c.map(v=>Math.round(clamp(v,0,255))).join()})`;
const tone = (t,id,leaf=1) => css([t*255,id*255,leaf*255]);

/** The outline of a leaf: one side from the stalk to the tip as [across, along], both in shares of its length. */
function outline({wide,at,point,teeth,deep},rand) {
  const half = t => wide/2*(t<at ? Math.sin(t/at*Math.PI/2)**.72 : Math.sin((1-t)/(1-at)*Math.PI/2)**point), side = [];
  if (!teeth) for (let i=1;i<9;i++) side.push([half(i/9),i/9]);
  for (let i=0;i<teeth;i++) {
    const a = lerp(.07,.93,i/teeth), b = lerp(.07,.93,(i+.74+.16*rand())/teeth);
    side.push([half(a)*(1-deep*.55),a],[half((a+b)/2)*(1+deep*.35),(a+b)/2],[half(b)*(1+deep*(.8+.4*rand())),b+deep*.1]);
  }
  return side;
}

/** A painter of leaves on `ctx`, whose unit is a pixel of the full sheet. */
function leafPainter(ctx,shape,rand) {
  /** One leaf from its stalk at x, y, `long` pixels towards `turn`: 0 is down, and positive is to the right. */
  return (x,y,long,turn,t,{shape:own=shape,bend=(rand()-.5)*.3,shade=.42}={}) => {
    const id = rand(), left = outline(own,rand), right = outline(own,rand), c = Math.cos(turn), s = Math.sin(turn);
    const put = ([u,v],dy=0) => { const w = u+bend*v*v; return [x+(c*w+s*v)*long,y+(c*v-s*w)*long+dy]; };
    const path = (list,dy) => { ctx.beginPath(); list.forEach((p,i)=>{ const q = put(p,dy); if (i) ctx.lineTo(...q); else ctx.moveTo(...q); }); ctx.closePath(); };
    const whole = [[0,0],...left.map(([u,v])=>[-u,v]),[0,1],...right.toReversed()];
    // Its shade on the leaves below it.
    if (shade) { ctx.save(); ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = tone(.08,.5); for (const [far,k] of [[.12,.45],[.055,.8]]) { ctx.globalAlpha = shade*k; path(whole,long*far); ctx.fill(); } ctx.restore(); }
    // Dark at its stalk and light at its tip, so that a leaf stands out from the next one also at a distance.
    const wash = d=>{ const g = ctx.createLinearGradient(...put([0,.1]),...put([0,.95])); g.addColorStop(0,tone(t+d-.13,id)); g.addColorStop(.55,tone(t+d,id)); g.addColorStop(1,tone(t+d+.09,id)); return g; };
    ctx.fillStyle = wash(0); path(whole); ctx.fill();
    // One half lies in the light and one in shade, whichever way the leaf hangs.
    const lit = c>=0 ? -1 : 1, bright = lit<0 ? left.map(([u,v])=>[-u,v]) : right, dark = lit<0 ? right : left.map(([u,v])=>[-u,v]);
    ctx.fillStyle = wash(.085); path([[0,0],...bright,[0,1]]); ctx.fill();
    ctx.fillStyle = wash(-.07); path([[0,.12],...dark.filter(([,v])=>v>.3),[0,1]]); ctx.fill();
    // Between its ribs the leaf bulges, so every second field is a little lighter.
    const ribs = own.teeth>3 ? 4 : 3;
    for (let i=0;i<ribs;i++) for (const side of [-1,1]) {
      const v = lerp(.16,.68,i/ribs), reach = own.wide*.4*(1-.35*Math.abs(v-own.at)/.6);
      ctx.globalAlpha = .55; ctx.fillStyle = tone(t+(side===lit ? .15 : .02),id);
      path([[0,v],[side*reach*.55,v+.1],[side*reach,v+.24],[side*reach*.45,v+.2],[0,v+.09]]); ctx.fill();
    }
    ctx.globalAlpha = .8; ctx.strokeStyle = tone(t+.2,id); ctx.lineWidth = Math.max(1.1,long*.018); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(...put([0,0])); for (let i=1;i<=6;i++) ctx.lineTo(...put([0,i/6.4])); ctx.stroke();
    ctx.globalAlpha = 1;
  };
}
const twig = (ctx,points,wide) => {
  ctx.strokeStyle = tone(.4,.5,0); ctx.lineCap = ctx.lineJoin = 'round'; ctx.lineWidth = wide;
  ctx.beginPath(); points.forEach((p,i)=>i ? ctx.lineTo(...p) : ctx.moveTo(...p)); ctx.stroke();
};

/** Leaves of a spray fan out from its root, laid like shingles: those at the tips first, each row over the next. */
function paintSprays(ctx,{leaf:shape}) {
  const rows = [[.5,3,.62],[.38,4,.98],[.22,4,1.28],[.08,2,1.1],[0,1,0]];
  for (let k=0;k<SPRAYS+LOOSE;k++) {
    const {x,y,w,h} = layout['spray'+k], rand = mulberry32(900+k*41), leaf = leafPainter(ctx,shape,rand), S = (a,b)=>lerp(a,b,rand()), X = u=>x+u*w, Y = v=>y+v*h;
    if (k<SPRAYS) {
      for (const [d,n,fan] of rows) for (let i=0;i<n;i++) {
        const a = lerp(-fan,fan,n>1 ? (i+S(.2,.8))/n : .5);
        leaf(X(.5+Math.sin(a)*d*.64),Y(.015+Math.cos(a)*d*.98),shape.long*S(.86,1.1)*w,a*.82+S(-.2,.2),.5+S(-.15,.15)+(.25-d)*.14);
      }
      continue;
    }
    // A loose spray shows its twig and every leaf by itself.
    const lean = S(-.12,.12), spine = v=>[X(.5+lean*v*v),Y(v*.66)];
    twig(ctx,[0,.25,.5,.75,1].map(spine),4.5);
    for (let i=5;i>=0;i--) {
      const v = i/5, [px,py] = spine(v), side = i===5 ? 0 : i%2 ? 1 : -1;
      leaf(px,py,shape.long*S(.72,.9)*w,side*S(.62,1)+S(-.12,.12),.5+S(-.1,.1));
    }
  }
}
/** A bough of a pine hangs from its root: long blades on both sides of a rib, laid like the leaves of a spray. */
function paintBoughs(ctx,{leaf:shape}) {
  for (let k=0;k<BOUGHS;k++) {
    const {x,y,w,h} = layout['bough'+k], rand = mulberry32(1700+k*53), leaf = leafPainter(ctx,shape,rand), S = (a,b)=>lerp(a,b,rand()), rib = x+w/2, n = 8;
    const blade = (v,side,turn,long,t)=>leaf(rib+side*w*.02,y+v*h,long*h,side*turn,t,{bend:-side*S(.04,.2),shade:.5});
    // A dark ground, so that nothing shows through between the blades.
    ctx.fillStyle = tone(.24,.5); ctx.beginPath(); ctx.moveTo(rib-w*.2,y); ctx.lineTo(rib-w*.3,y+h*.42); ctx.lineTo(rib,y+h*.82); ctx.lineTo(rib+w*.3,y+h*.42); ctx.lineTo(rib+w*.2,y); ctx.fill();
    blade(.62,0,0,.36,.55);
    for (let i=0;i<n;i++) {
      const q = i/(n-1), v = lerp(.56,-.02,q), t = .52-.1*q;
      for (const side of rand()<.5 ? [-1,1] : [1,-1]) blade(v+S(-.02,.02),side,lerp(.36,.86,q)+S(-.07,.07),lerp(.33,.36,q)*S(.88,1.08),t+S(-.07,.07));
      if (i%2) blade(v+.02,0,0,S(.27,.34),t+S(-.02,.09));
    }
  }
}
/** Many leaves without a gap, for what lies behind the sprays. It repeats sideways, and its lower edge is ragged. */
function paintMass(ctx,{leaf:shape,evergreen}) {
  const {x,y,w,h} = layout.mass, rand = mulberry32(77), leaf = leafPainter(ctx,shape,rand), S = (a,b)=>lerp(a,b,rand());
  ctx.save(); ctx.beginPath(); ctx.rect(x,y,w,h); ctx.clip();
  ctx.fillStyle = tone(.3,.5); ctx.fillRect(x,y,w,h*.7);
  for (let row=0;row<5;row++) for (let i=0;i<8;i++) {
    const px = (i+S(-.3,.3)+row%2/2)/8*w, py = lerp(.56,-.16,row/4)*h, long = shape.long*(evergreen ? 300 : 250)*S(.85,1.1), turn = S(-.55,.55)*(evergreen ? .5 : 1), t = .46+S(-.12,.12);
    // The same draws for each copy, so both ends of the piece fit.
    const seed = Math.floor(rand()*1e9);
    for (const o of [-w,0,w]) leafPainter(ctx,shape,mulberry32(seed))(x+px+o,y+py,long,turn,t);
  }
  ctx.restore();
}
/** Broad leaves that grow at the foot of a tree. */
function paintHerbs(ctx) {
  const shape = {wide:.36, at:.5, point:1.05, teeth:0, deep:0};
  for (let k=0;k<2;k++) {
    const {x,y,w,h} = layout['herb'+k], rand = mulberry32(3100+k*7), leaf = leafPainter(ctx,shape,rand), S = (a,b)=>lerp(a,b,rand());
    for (const [n,fan,long,t] of [[3,.5,.92,.16],[4,1.2,.7,.38],[3,.72,.56,.72]]) for (let i=0;i<n;i++) {
      const a = lerp(-fan,fan,(i+S(.25,.75))/n);
      leaf(x+w*(.5+a*.05),y+h*.985,long*S(.82,1.08)*h,Math.PI-a,t+S(-.06,.06),{bend:-a*.22});
    }
  }
}

// ---- fruit
const drawn = (ctx,points,fill) => { ctx.fillStyle = css(fill); ctx.beginPath(); points.forEach((p,i)=>i ? ctx.lineTo(...p) : ctx.moveTo(...p)); ctx.fill(); };
const fruits = {
  catkin(ctx,x,y,w,h,S) {
    const base = [186,160,44], dark = [122,98,34], pale = [226,206,96];
    for (const [u,top,long] of [[.24,.2,.62],[.52,.12,.84],[.79,.24,.56]]) {
      const cx = x+u*w, r = w*.095;
      ctx.strokeStyle = css([104,96,44]); ctx.lineWidth = 3.4; ctx.beginPath(); ctx.moveTo(x+w*.5,y); ctx.quadraticCurveTo(cx,y+h*top*.4,cx,y+h*(top+.02)); ctx.stroke();
      const n = Math.round(long*h/(r*.82));
      for (let i=0;i<n;i++) for (const side of [-1,1]) {
        const v = i/(n-1), fat = r*(.62+.6*Math.sin(Math.PI*clamp(v*.86+.12))), px = cx+Math.sin(v*2.4)*3+side*fat*.46, py = y+h*(top+long*v*.96)+(side>0 ? r*.4 : 0);
        ctx.fillStyle = css(mix(dark,base,.25)); ctx.beginPath(); ctx.ellipse(px,py+2,fat*.72,fat*.62,0,0,TAU); ctx.fill();
        ctx.fillStyle = css(mix(base,side<0 ? pale : dark,S(.08,.4))); ctx.beginPath(); ctx.ellipse(px,py,fat*.66,fat*.54,side*.5,0,TAU); ctx.fill();
      }
    }
  },
  cone(ctx,x,y,w,h,S) { for (const [u,v,k] of [[.27,.36,1],[.72,.3,.95],[.5,.62,1.1]]) scaled(ctx,x+u*w,y+v*h,w*.2*k,w*.29*k,[x+w*.5,y],[[74,48,32],[118,76,48],[164,112,70]],S,5); },
  pinecone(ctx,x,y,w,h,S) { for (const [u,v,k] of [[.3,.42,1],[.7,.54,1.06]]) scaled(ctx,x+u*w,y+v*h,w*.25*k,w*.47*k,[x+w*.5,y],[[92,54,30],[152,94,50],[206,146,82]],S,7); },
  samara(ctx,x,y,w,h,S) {
    const base = [196,160,92], dark = [140,102,54], pale = [228,200,134];
    ctx.strokeStyle = css(dark); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x+w*.5,y); ctx.lineTo(x+w*.5,y+h*.24); ctx.stroke();
    for (const [a,l,t] of [[-.95,.46,.2],[.95,.46,.1],[-.55,.58,.45],[.6,.58,.3],[-.2,.66,.75],[.24,.64,.6]]) {
      const long = l*h, c = Math.cos(a), s = Math.sin(a), wide = long*.17, p = (u,v)=>[x+w*.5+(c*u*wide+s*v*long*.62),y+h*.22+(c*v*long-s*u*wide)];
      const ring = [[0,0],[-.55,.2],[-1,.55],[-.7,.86],[0,1],[.7,.86],[1,.55],[.55,.2]];
      drawn(ctx,ring.map(([u,v])=>p(u*1.14,v*1.03)),mix(dark,base,.2)); drawn(ctx,ring.map(q=>p(...q)),mix(base,pale,t+S(-.1,.1)));
      drawn(ctx,[[0,0],[.55,.2],[1,.55],[.7,.86],[0,1]].map(q=>p(...q)),mix(base,dark,.22));
      ctx.fillStyle = css(mix(dark,base,.3)); ctx.beginPath(); ctx.ellipse(...p(0,.62),wide*.3,long*.09,-a,0,TAU); ctx.fill();
    }
  },
};
/** A cone: rows of scales over a dark core, from its tip upwards. */
function scaled(ctx,cx,cy,rx,ry,from,[dark,base,pale],S,rows) {
  ctx.strokeStyle = css(mix(dark,base,.3)); ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(...from); ctx.quadraticCurveTo(cx,(from[1]+cy-ry)/2,cx,cy-ry*.8); ctx.stroke();
  ctx.fillStyle = css(dark); ctx.beginPath(); ctx.ellipse(cx,cy,rx,ry,0,0,TAU); ctx.fill();
  for (let r=0;r<rows;r++) {
    const v = 1-2*(r+.5)/rows, wide = rx*Math.sqrt(Math.max(0,1-v*v*.86)), n = 3+(r%2);
    for (let i=0;i<n;i++) {
      const u = (i+.5)/n*2-1, px = cx+u*wide*.92, py = cy+v*ry*.86, sw = wide*1.15/n, sh = ry/rows*1.25, light = clamp(.5-u*.4-v*.12+S(-.12,.12));
      drawn(ctx,[[px-sw,py-sh*.5],[px+sw,py-sh*.5],[px+sw*.8,py+sh*.45],[px,py+sh*.95],[px-sw*.8,py+sh*.45]],light<.5 ? mix(dark,base,light*1.6+.2) : mix(base,pale,light*1.5-.7));
    }
  }
}

// ---- bark
/** What all barks share: strokes that go on at the left where they leave on the right. */
function barkPainter(ctx,rand) {
  const {x,y,w,h} = layout.bark, S = (a,b)=>lerp(a,b,rand()), pick = list=>list[Math.floor(rand()*list.length)];
  const shape = (points,fill,alpha=1) => {
    ctx.fillStyle = css(fill); ctx.globalAlpha = alpha;
    ctx.beginPath();
    for (const o of [-w,0,w]) points.forEach(([u,v],i)=>i ? ctx.lineTo(x+u+o,v) : ctx.moveTo(x+u+o,v));
    ctx.fill(); ctx.globalAlpha = 1;
  };
  return {S, pick, w, h, shape,
    fill(c) { ctx.fillStyle = css(c); ctx.fillRect(x-8,y,w+16,h); },
    /** `n` strokes of a flat brush, `wide` round the trunk and `high` along it, with their ends cut off aslant. */
    planes(n,wide,high,colors,{alpha=1,lean=0,end=.2}={}) {
      for (let i=0;i<n;i++) {
        const cx = rand()*w, cy = S(-.04,1.04)*h, a = S(...wide)/2, b = S(...high)/2, k = lean+S(-.05,.05), p = (u,v)=>[cx+u*a+v*b*k,cy+v*b];
        const e = ()=>1-end*rand()*2;
        shape(a>b ? [p(-e(),-.9),p(-.3,-1),p(e(),-.85),p(1,S(-.4,.4)),p(e(),.9),p(.2,1),p(-e(),.85),p(-1,S(-.4,.4))]
          : [p(-.9,-e()),p(S(-.4,.4),-1),p(.9,-e()),p(1,.2),p(.85,e()),p(S(-.4,.4),1),p(-.85,e()),p(-1,-.1)],pick(colors),alpha);
      }
    }};
}
const barks = {
  birch(b) {
    const [dark,brown,mid,pale,white] = ['#4c4038','#7d6652','#c3b29b','#e6dac4','#f8f1e2'].map(rgb), {S,w,h} = b;
    b.fill(pale);
    b.planes(110,[90,300],[26,90],[white,pale,mix(pale,mid,.45),mix(pale,white,.5)],{alpha:.8});
    b.planes(50,[40,170],[14,46],[mix(pale,mid,.8),white,white],{alpha:.65});
    // Thin lines where the bark peels, then the dark marks: long lenses with ragged ends, each with a lit lip below.
    for (let i=0;i<70;i++) { const x = S(0,w), y = S(0,h), l = S(24,110), s = S(-3,3); b.shape([[x,y],[x+l*.5,y-1.6+s],[x+l,y+s],[x+l*.5,y+2.2+s]],mix(brown,mid,S(.1,.7)),.8); }
    for (let i=0;i<19;i++) lens(b,S(0,w),(i+S(.1,.9))/19*h,S(80,230),S(20,50),{edge:mix(dark,brown,.45),core:mix(dark,brown,S(0,.35)),lip:white});
    for (let i=0;i<34;i++) lens(b,S(0,w),S(0,h),S(16,46),S(5,10),{edge:mix(dark,brown,.5),core:dark});
  },
  alder(b) {
    const [dark,brown,mid,tan,pale] = ['#5b4738','#83684f','#a48a70','#c0a688','#dcc7a9'].map(rgb), {S,w,h} = b;
    b.fill(mix(mid,tan,.4));
    b.planes(120,[70,220],[30,110],[mid,tan,mix(mid,brown,.35),mix(tan,pale,.5)],{alpha:.72});
    b.planes(46,[34,110],[16,60],[pale,mix(tan,pale,.4),mix(mid,brown,.5)],{alpha:.6});
    for (let i=0;i<60;i++) { const x = S(0,w), y = S(0,h), l = S(20,90); b.shape([[x,y],[x+l*.5,y-1.8],[x+l,y+S(-2,2)],[x+l*.5,y+2]],mix(dark,mid,S(.1,.6)),.7); }
    for (let i=0;i<17;i++) lens(b,S(0,w),(i+S(.1,.9))/17*h,S(50,130),S(16,34),{edge:mix(dark,brown,.2),core:mix(brown,[168,104,62],S(.3,.8)),lip:pale,eye:rand01(S)<.45});
    for (let i=0;i<24;i++) lens(b,S(0,w),S(0,h),S(14,44),S(5,10),{edge:dark,core:mix(dark,brown,.4)});
  },
  elm(b) {
    const [dark,brown,rust,grey,pale] = ['#5a4638','#7c5a42','#9c6b48','#97826c','#c6ab88'].map(rgb);
    b.fill(brown);
    ridges(b,13,{dark,tones:[brown,rust,grey,mix(brown,grey,.5),mix(grey,pale,.45),pale],bend:20});
  },
  pine(b) {
    const [dark,deep,brown,rust,pale] = ['#573826','#6d452a','#925a34','#b4703c','#d3914f'].map(rgb);
    b.fill(deep);
    ridges(b,12,{dark,tones:[deep,brown,brown,rust,mix(brown,rust,.5),mix(rust,pale,.6)],bend:13});
  },
};
const rand01 = S => S(0,1);
/** A mark across the trunk, thick in the middle and torn at both ends. */
function lens({S,shape},x,y,long,high,{edge,core,lip,eye}) {
  const a = long/2, b = high/2, top = [], low = [], n = 6;
  for (let i=0;i<=n;i++) { const t = i/n*2-1, f = Math.sqrt(1-t*t*.94); top.push([x+t*a+S(-4,4),y-b*f*S(.5,1.15)]); low.unshift([x+t*a+S(-4,4),y+b*f*S(.4,1)]); }
  const grown = k => [...top,...low].map(([u,v])=>[x+(u-x)*k,y+(v-y)*k]);
  if (lip) shape(low.map(([u,v])=>[u,v]).concat(low.toReversed().map(([u,v])=>[u,v+high*.2])),lip,.75);
  shape([...top,...low],edge); shape(grown(.74).map(([u,v])=>[u,v+high*.05]),core);
  if (eye) shape(grown(.3),mix(core,[214,150,96],.6));
}
/** Long plates that run up the trunk between dark furrows. They wander, close to a point and part again. */
function ridges({S,pick,shape,planes,w,h},n,{dark,tones,bend}) {
  const wander = (v,k)=>Math.sin(v/h*TAU*1.5+k)*bend+Math.sin(v/h*TAU*4+k*2.3)*bend*.35;
  for (let i=0;i<n*5;i++) {
    const cx = (i%n+S(-.2,.2))/n*w, cy = (Math.floor(i/n)+S(-.15,.55))/5*h, long = S(210,400), wide = w/n*S(.92,1.3), steps = 7, left = [], right = [], c = pick(tones);
    for (let k=0;k<=steps;k++) {
      const t = k/steps, v = cy+(t-.5)*long, f = Math.min(1,Math.sin(Math.PI*clamp(t*.94+.03))**.55*1.08), m = cx+wander(v,cx/w*2)+S(-3,3);
      left.push([m-wide/2*f+S(-3,3),v]); right.push([m+wide/2*f+S(-3,3),v]);
    }
    const grow = (a,b,o=0)=>[...left.map(([u,v],k)=>[lerp(u,right[k][0],a)+o,v]),...right.map(([u,v],k)=>[lerp(left[k][0],u,b)+o,v]).toReversed()];
    shape(grow(-.12,1.12,2),dark,.85);       // the furrow round it
    shape(grow(0,1),c);
    shape(grow(.02,.3),mix(c,[255,226,180],.2)); // its side towards the light
    shape(grow(.72,1),mix(c,dark,.34));
    for (let q=0;q<2;q++) { const v = S(.2,.8), k = Math.round(v*steps), a = lerp(left[k][0],right[k][0],S(.2,.5)), y = left[k][1]; shape([[a,y],[a+wide*S(.2,.4),y+S(10,34)],[a+wide*S(.1,.3),y+S(50,100)],[a-wide*.05,y+S(30,60)]],mix(c,pick(tones),.5),.8); }
  }
  planes(26,[4,9],[60,200],[dark],{alpha:.55});
}

/** The whole sheet of a species as {data, width}, `wide` pixels wide. */
export function paintSpecies(id,wide=WIDE) {
  const own = species[id], k = wide/WIDE, high = HIGH*k, ctx = easel(wide,high);
  ctx.scale(k,k);
  if (own.evergreen) paintBoughs(ctx,own); else paintSprays(ctx,own);
  paintMass(ctx,own);
  paintHerbs(ctx);
  for (let i=0;i<4;i++) { const {x,y,w,h} = layout['fruit'+i], rand = mulberry32(4400+i*13); fruits[own.fruit[i>>1]](ctx,x,y,w,h,(a,b)=>lerp(a,b,rand())); }
  ctx.save(); ctx.beginPath(); ctx.rect(1024,0,512,HIGH); ctx.clip();
  barks[id](barkPainter(ctx,mulberry32(2024)));
  ctx.restore();
  // Carry a middle tone under the clear parts, so that edges do not darken at a distance.
  const d = ctx.getImageData(0,0,wide,high).data;
  for (let y=0,i=0;y<high;y++) for (let x=0;x<wide;x++,i+=4) if (d[i+3]<250) {
    const a = d[i+3]/255, under = x>=1536*k && y>=512*k ? [140,104,60] : [112,128,255];
    for (let m=0;m<3;m++) d[i+m] = lerp(under[m],d[i+m],a);
  }
  return {data:new Uint8Array(d.buffer.slice(0)), width:wide};
}
