// The wood of a roof shingle: long tongues of light and shade with crisp, crooked borders that climb the board, dusky violet
// at the top and warm at the foot, where the edge is frayed to pale wood. Lengths are sheet units.
import { clamp, lerp, mix, noise, step } from './brush.js';

// The colours of a board from its upper end to its foot. They are dim, because the warm sun of the game strengthens them.
const ramp = [[79,63,63],[91,74,73],[101,84,81],[108,90,82],[116,95,82]];
const pale = [152,125,102], gap = [49,37,34], inside = [66,55,49];
const SLATE = [88,92,93], RUST = [120,79,69];
/** What sets each of the twelve boards apart: a weathered patch as [colour, across, down], both 0 to 1, and a split foot. */
const marks = [
  {patch:[SLATE,.12,.62]}, {}, {patch:[SLATE,.74,.55]}, {patch:[SLATE,.22,.75]},
  {patch:[RUST,.14,.46]}, {split:-.06}, {split:.02}, {split:.1},
  {patch:[SLATE,.68,.62]}, {patch:[RUST,.8,.5]}, {}, {patch:[SLATE,.8,.85]},
];

/** A crooked line down the board: straight cuts between corners `apart` units from each other, more or less. */
function crooked(rand,h,apart,swing) {
  const at = [[-h,0]];
  let x = 0;
  for (let y=-h/2-apart*rand();y<h/2+apart*1.6;y+=apart*(.55+.9*rand())) { x = clamp(x*.75+(rand()-.5)*2*swing,-swing*1.6,swing*1.6); at.push([y,x]); }
  at.push([h*2,x]);
  let k = 1;
  return y => {
    if (y<at[k-1][0]) k = 1;
    while (k<at.length-1 && y>at[k][0]) k++;
    const [a,b] = [at[k-1],at[k]];
    return lerp(a[1],b[1],(y-a[0])/(b[0]-a[0]));
  };
}

/** Paint shingle number `i` on the whole of the canvas `p`. */
export function paintShingle(p,rand,i) {
  const w = p.w-5, h = p.h-4, seed = Math.floor(rand()*900), {patch,split} = marks[i%marks.length], R = (a,b)=>a+(b-a)*rand();
  // All tongues of a board lean the same way. Each is wide at the foot and runs out to a point above, where it fades. One of
  // its borders is crisp, the other one melts away in places.
  const side = rand()<.5 ? -1 : 1, lean = side*R(.06,.27);
  const tongue = (x,wide,by,top)=>({x:x*w, wide:wide*w, by, top:top*h, lean:lean+R(-.09,.09), left:crooked(rand,h,60,w*.09), right:crooked(rand,h,60,w*.09), crisp:rand()<.5, seed:Math.floor(rand()*900)});
  const tongues = [
    tongue(-.42*side,R(.34,.5),-.09,-.9), tongue(.42*side,R(.34,.5),-.1,-.9), // the shade at both sides
    tongue(R(-.14,.14),R(.42,.6),.1,R(-.75,-.5)), tongue(R(-.26,.26),R(.26,.4),.08,R(-.4,-.12)),
    tongue(R(.18,.38)*side,R(.2,.32),.07,R(-.3,.05)), tongue(R(-.4,-.15)*side,R(.18,.3),-.06,R(-.45,0)), tongue(R(-.35,.35),R(.12,.22),.06,R(-.5,.1)),
  ];
  let row = null; // where the borders of the tongues are at the height y
  const borders = y=>{ row = y; for (const t of tongues) {
    const half = t.wide/2*clamp((y-t.top)/(h*.62))**.7, middle = t.x-t.lean*y;
    t.a = middle-half+t.left(y); t.b = middle+half+t.right(y); t.melt = 1.4+9*step(noise(y/46,3,t.seed),.45,.8); t.on = t.by*step(y-t.top,0,h*.16);
  } };
  const cut = {x0:R(11,17), x1:R(11,17), y0:R(11,16), y1:R(11,16)}, line = split===undefined ? 0 : split*w, long = R(38,48);
  const bite = (x,y)=>{ // the corners are sawn off
    const dx = w/2-Math.abs(x), dy = h/2-Math.abs(y);
    return Math.max(0,Math.min(dx,dy)-(dx+dy-((x<0 ? cut.x0 : cut.x1)+(y<0 ? cut.y0 : cut.y1))*.6)*.707);
  };
  p.fill(()=>gap);
  return p.block(p.w/2,p.h/2,w,h,{round:3,wob:2,grain:30,seed,soft:.7,bite},(x,y,depth)=>{
    if (y!==row) borders(y);
    const t = clamp(y/h+.5,0,.9999)*(ramp.length-1), k = Math.floor(t), fine = noise(x/4,y/38,seed+1)-.5, streak = noise((x+lean*y)/13,y/90,seed+2)-.5;
    let v = fine*.05+streak*.045;
    for (const one of tongues) if (one.on && x>one.a-3 && x<one.b+3) {
      const a = x-one.a+fine*3, b = one.b-x+fine*3;
      v += one.on*clamp((one.crisp ? a : b)/1.3+.5)*clamp((one.crisp ? b : a)/one.melt+.5);
    }
    let c = mix(ramp[k],ramp[k+1],t-k);
    if (patch) c = mix(c,patch[0],.4*(1-step(Math.hypot((x/w+.5-patch[1])*1.15,(y/h+.5-patch[2])*1.1)+streak*.22,.02,.5)));
    c = [c[0]*(1+v),c[1]*(1+v*.96),c[2]*(1+v*.82)]; // light is warm and shade is violet
    // The foot is rubbed down to pale wood: a thin line, broken in places, with splinters that stand up from it. They are
    // tallest at the corners.
    const up = h/2-y;
    if (up>60) return c;
    const corner = Math.exp(-(w/2-Math.abs(x))/11), spike = Math.max(0,noise(x/2.7,1,seed+4)*.6+noise(x/7,5,seed+5)*.55-.42);
    const tall = 1+4.5*step(noise(x/21,2,seed+6),.25,.7)+corner*8+spike*(6+44*corner+26*step(noise(x/26,8,seed+7),.5,.75));
    let worn = clamp((tall-Math.min(up,depth*1.3+up*.6))/1.5+.5);
    if (split!==undefined && up<long) {
      const from = up/long, open = 6*(1-from), away = Math.abs(x-line-up*.1);
      worn = Math.max(worn,.75*clamp(open+3.2*(1-from)-away+.5));
      c = mix(c,pale,worn*.85);
      return mix(c,mix(inside,gap,from),clamp(open-away+.5)*clamp((1-from)*8));
    }
    return mix(c,pale,worn*(.84+.5*fine));
  });
}
