import { mulberry32 } from '../rng.js';
import { along, atHeight, clamp, lerp } from './tree-lines.js';

// What cold, drought and fire leave of a tree. It works on a finished plan and draws its own numbers, so the wood stays the same tree
// whatever happens to it. Where leaves are gone, limbs go on in bare branches that no one sees below a full crown.
//
// Every pad and every branch has a fate, a number from 0 to 1. More drought or fire takes those with a higher one, so that a tree
// that burns down step by step never gets a leaf back.

const TAU = Math.PI*2;
/** From this much of its crown on, a tree has whole pads. With less, only loose sprays hang on. */
const WHOLE = .5;

/**
 * Changes the lists of `tree`. `crown` is how much of its leaves it has in this biome, and `burnt` how far it has burnt down, from 0 to 1:
 * leaves go first, then twigs, and then limbs break.
 */
export function wither({seed,evergreen,scale,tallest,trunks,limbs,pads,whorls,sprigs,carried,fruit,herbs,tufts},{crown,burnt}) {
  const left = crown*clamp(1-burnt*1.6), bare = left<WHOLE, own = k => mulberry32(Math.imul(seed,1597334677)+k*7919+5);
  if (left===1) return;
  const fates = own(0), fated = list => new Map(list.map(p=>[p,fates()])), fate = fated(evergreen ? whorls : pads), breaks = fated(carried);
  const broken = c => !c.done && breaks.get(c)<(burnt-.55)*.9; // the heavy boughs of a fork stand
  const drop = c => { for (const t of c.twigs) limbs.splice(limbs.indexOf(t),1); };

  /** Bare branches of one limb. Each limb has numbers of its own, so that one which breaks does not change the others. */
  const brancher = (rand,phase) => {
    const S = (a,b)=>lerp(a,b,rand());
    /** A branch from a point, in a direction: it bends up, or hangs with `sag`, and parts into thinner ones, `deep` times. Gives the lines of those that are there. */
    const branch = (from,[dx,dy,dz],long,wide,deep,sag=0,order=1) => {
      const n = order===1 ? 3 : 2, line = [[...from,wide]], step = long/n; let d = [dx,dy,dz], p = from;
      for (let i=1;i<=n;i++) {
        d = [d[0]+S(-.34,.34),d[1]+S(-.2,.34)-sag,d[2]+S(-.34,.34)]; const l = Math.hypot(...d) || 1; d = d.map(v=>v/l);
        p = p.map((v,k)=>v+d[k]*step); line.push([...p,Math.max(.007,wide*lerp(1,.2,i/n))]);
      }
      // Fire takes the thin ends first and leaves stubs.
      const gone = rand(), end = 1-.6*burnt*rand(), there = order===1 ? gone>(burnt-.6)*.9 : gone>burnt*1.25;
      const lines = there ? [end<.98 ? [0,.5,1].map(t=>along(line,t*end)) : line] : [];
      if (there) limbs.push({points:lines[0], phase, twig:true, dead:order});
      if (deep) for (let i=0,m=2+(rand()<.4 ? 1 : 0);i<m;i++) {
        const q = along(line,S(.3,.85)*Math.min(1,end)), a = S(0,TAU), k = S(.6,1); // off to a side
        const /** @type {[number, number, number]} */ to = [d[0]+Math.cos(a)*k,d[1]+S(-.1,.5)-sag,d[2]+Math.sin(a)*k], far = long*S(.42,.66), next = Math.min(q[3]*.8,wide*.6);
        if (there) lines.push(...branch([q[0],q[1],q[2]],to,far,next,deep-1,sag,order+1));
      }
      return lines;
    };
    /** Branches around the end of a line, up to `long`: the lines of each. */
    const crownless = (points,long,many,rise) => {
      const b = points.at(-1), c = points.at(-2), l = Math.hypot(b[0]-c[0],b[1]-c[1],b[2]-c[2]) || 1, start = rand()*TAU, all = [];
      for (let i=0;i<many;i++) {
        const q = along(points,i ? S(.62,.97) : 1), a = start+i/many*TAU;
        all.push(branch(q.slice(0,3),[(b[0]-c[0])/l*.9+Math.cos(a)*.75,(b[1]-c[1])/l*.6+S(...rise),(b[2]-c[2])/l*.9+Math.sin(a)*.75],long*S(.75,1.2),Math.max(.014,Math.min(q[3]*.9,.02+.022*long)),1));
      }
      return all;
    };
    return {S,rand,branch,crownless};
  };
  const snap = (c,{S}) => { const end = S(.4,.75); c.limb.points.splice(0,Infinity,...[0,.25,.5,.75,1].map(t=>along(c.limb.points.slice(),t*end))); c.limb.broken = true; drop(c); };
  if (burnt>.6) for (const c of carried) if (!broken(c)) { drop(c); c.twigs = []; } // these are the thinnest

  if (evergreen) {
    // A withered pine keeps dry needles at the ends of a few branches only. These have fates of their own.
    const needles = (k,phase,branches) => { const rand = own(k); for (const lines of branches) if (rand()<left*.9 && lines.length) sprigs.push({lines, phase, share:1/branches.length}); };
    // Boughs of a pine have no limbs of their own under the leaves.
    whorls.filter(w=>!w.tip && !w.plate).forEach((w,k)=>{
      const {S,rand,branch} = brancher(own(100+k),w.phase), {p} = atHeight(trunks[0].points,w.at[1]);
      const branches = Array.from({length:w.n},(_,i)=>branch(p.slice(0,3),[Math.cos(w.turn+(i+S(-.3,.3))/w.n*TAU),S(-.3,.05),Math.sin(w.turn+(i+S(-.3,.3))/w.n*TAU)],
        w.r*(rand()<.25 ? S(.25,.45) : S(.65,1.1)),Math.min(p[3]*.65,.022+.026*w.r),bare && w.r>.6 ? 2 : 1,.05));
      if (bare) needles(400+k,w.phase,branches);
    });
    carried.forEach((c,k)=>{ const b = brancher(own(200+k),c.pad.phase); if (broken(c)) snap(c,b); else if (bare) needles(500+k,c.pad.phase,b.crownless(c.limb.points,c.pad.r,3,[-.1,.4])); });
    const kept = bare ? [] : whorls.filter(w=>w.tip || fate.get(w)<.2+left*1.5);
    whorls.splice(0,whorls.length,...kept.map(w=>w.tip ? w : {...w, scrap:true, share:left*.95}));
  } else {
    // Without leaves around it the end of a trunk would look sawn off, so it runs out in a point.
    if (bare) trunks.forEach(({points},k)=>{ const b = brancher(own(300+k),.5); b.crownless(points,.62*scale,4,[.4,1]); points.forEach((q,i)=>{ const t = i/(points.length-1); q[3] *= lerp(1,.16,clamp((t-.45)/.55)**1.3); }); });
    const caps = p => p.at[1]>tallest*.84 || trunks.some(({points})=>{ const [x,y,z] = points.at(-1); return Math.hypot(p.at[0]-x,p.at[2]-z)<p.r*.6 && p.at[1]+p.h*.5>y; }); // it hides where a trunk ends
    const kept = new Set(pads.filter(p=>fate.get(p)<(bare ? left*(p.small ? 1.3 : .9) : p.small ? left*.9 : left+.12) || !bare && caps(p)));
    carried.forEach((c,k)=>{
      const b = brancher(own(100+k),c.pad.phase);
      if (broken(c)) { snap(c,b); kept.delete(c.pad); }
      else if (bare) b.crownless(c.limb.points,c.pad.r*b.S(.85,1.15),3,[.1,.6]);
      else if (!kept.has(c.pad)) b.crownless(c.limb.points,c.pad.r*b.S(.6,.8),2,[.1,.35]);
    });
    pads.splice(0,pads.length,...[...kept].map(p=>bare ? {...p, scrap:true} : p));
  }
  if (bare) fruit.length = 0;
  const foot = bare ? .3+.7*crown*(1-burnt) : 1; // little grows at the foot of a dead tree
  herbs.length = Math.round(herbs.length*(bare ? left : 1-burnt)); tufts.length = Math.round(tufts.length*foot*(1-.8*burnt));
}
