// The ironwork of a door: straps and a ring, on a small texture of their own with clear parts. They lie on the door as a
// layer, so the boards run on below them and the iron can be finer than the big sheet allows. All lengths are metres.
import { mulberry32 } from '../../rng.js';
import { clamp, lerp, mix, noise, step } from './brush.js';

/** Pixels in a metre, and the size of the texture. */
const FINE = 800, WIDE = 832, HIGH = 320;
export const IRON = {wide:WIDE, high:HIGH};
/** Where each piece lies on the texture and its size, and the point of it that is fixed to the door. */
const plates = {strap0:{x:0,y:0,w:.8,h:.2,at:[0,.1]}, strap1:{x:0,y:.2,w:.8,h:.2,at:[0,.1]}, ring:{x:.8,y:0,w:.24,h:.32,at:[.12,.08]}};
const LONG = .7;   // of a strap
const HANG = .083; // of the ring, from its middle to the middle of the iron

const iron = {deep:[40,36,38], base:[80,76,80], light:[126,120,122], shine:[214,202,190], shadow:[34,22,18]};
/** The light comes from the upper left, as everywhere on the sheets. */
const light = (x,y)=>-(x*.45+y*.89);

/** Lay a plate on a surface: `o` is where it is fixed, X and Y run right and up along the surface, `n` points away from it. */
export function plate(shape,id,o,X,n,tint=()=>[1,1,1]) {
  const r = plates[id], [l,t] = [-r.at[0],r.at[1]], corners = [[0,r.h],[r.w,r.h],[r.w,0],[0,0]];
  shape.face(corners.map(([u,v])=>[o[0]+X[0]*(l+u),o[1]+t-v,o[2]+X[2]*(l+u)]),n,corners.map(([u,v])=>[(r.x+u)*FINE/WIDE,(r.y+v)*FINE/HIGH]),corners.map(([u])=>tint(u/r.w)));
}

/** Paint the texture, `scale` of its full size. Returns {data, width, height}. */
export function paintIron(scale=1) {
  const width = WIDE*scale, height = HIGH*scale, m = FINE*scale, data = new Uint8Array(width*height*4), rand = mulberry32(61), pixel = 1/m;
  for (let i=0;i<data.length;i+=4) data.set(iron.shadow,i);
  /** `look(x,y)` gives layers [colour, cover] from the bottom up, seen from the fixed point of the piece. */
  const draw = ({x,y,w,h,at},look)=>{
    for (let j=Math.round(y*m);j<Math.round((y+h)*m);j++) for (let i=Math.round(x*m);i<Math.round((x+w)*m);i++) {
      let c = iron.shadow, a = 0;
      for (const [own,cover] of look((i+.5)/m-x-at[0],(j+.5)/m-y-at[1])) { const all = cover+a*(1-cover); if (all>0) c = mix(c,own,cover/all); a = all; }
      data.set([...c.map(Math.round),Math.round(a*255)],(j*width+i)*4);
    }
  };
  const cover = d=>clamp(d/pixel+.5); // `d` is how far inside the outline
  /** Beaten iron: broad flat places from the hammer, a lit upper edge and a dark lower one. `up` is how much the edge faces the light. */
  const beaten = (x,y,depth,up,seed)=>{
    const blow = noise(x*13+y*9,y*17-x*3,seed), touch = noise(x*70,y*90,seed+1);
    let c = mix(iron.base,iron.light,.38*step(blow,.5,.56)); c = mix(c,iron.deep,.3*(1-step(blow,.32,.38))+.14*touch+.25*step(y,-.01,.05));
    const wide = .0045+.005*noise(x*40,y*40,seed+2), rim = 1-step(depth,wide,wide+.0022);
    return up>0 ? mix(c,iron.shine,rim*up*(.45+.4*step(touch,.35,.6))) : mix(c,iron.deep,rim*-up*.85);
  };
  /** Shade below and round a thing that stands out: darkest where it touches the wood. */
  const shade = (d,strength=.62)=>[iron.shadow,strength*step(d,-.03,.004)];
  const bolt = (x,y,r)=>{
    const l = Math.hypot(x,y), up = light(x,y)/r, c = mix(mix(iron.base,iron.deep,clamp(-up*.9+.1)),iron.light,clamp(up*.8));
    return [[iron.deep,.8*step(r*1.5-Math.hypot(x-r*.15,y-r*.35),0,r*.45)],[mix(c,iron.shine,.95*(1-step(Math.hypot(x+r*.3,y+r*.4),r*.14,r*.42))),cover(r-l)]];
  };
  for (const id of ['strap0','strap1']) {
    const seed = Math.floor(rand()*900), end = .04, bolts = [.07,.35+.06*rand(),LONG-end];
    // How far a point is inside the outline: a bar that gets narrower and ends in a round leaf.
    const inside = (x,y)=>{
      const wob = (noise(x*34,y*14+9,seed)-.5)*.005, half = lerp(.052,.024,step(x/(LONG-end),0,1));
      return Math.max(Math.min(half-Math.abs(y),LONG-end-x),end-Math.hypot(x-LONG+end,y*1.04))+wob;
    };
    draw(plates[id],(x,y)=>{
      const d = inside(x,y), e = .002, gx = inside(x+e,y)-inside(x-e,y), gy = inside(x,y+e)-inside(x,y-e), g = Math.hypot(gx,gy) || 1;
      return [shade(inside(x-.004,y-.013)),[beaten(x,y,d,light(-gx/g,-gy/g),seed+20),cover(d)],...bolts.flatMap((u,i)=>bolt(x-u,y,i===2 ? .019 : .0165))];
    });
  }
  // The ring hangs from a square plate with cut corners.
  draw(plates.ring,(x,y)=>{
    const square = (x,y)=>Math.min(.04-Math.abs(x),.04-Math.abs(y),.062-(Math.abs(x)+Math.abs(y))*.92), hoop = (x,y)=>.0155-Math.abs(Math.hypot(x,y-HANG)-HANG);
    const d = square(x,y), side = Math.abs(x)>Math.abs(y) ? light(Math.sign(x),0) : light(0,Math.sign(y)), t = hoop(x,y);
    const l = Math.hypot(x,y-HANG) || 1, off = (l-HANG)/.0155, up = light(x/l,(y-HANG)/l)*off, blow = noise(x*40,y*40,77);
    let c = mix(mix(iron.base,iron.deep,clamp(-up*.95+Math.abs(off)**3*.35)),iron.light,clamp(up*1.1));
    c = mix(mix(c,iron.deep,.3*step(blow,.5,.6)),iron.shine,.85*step(up,.38,.62)*(1-step(Math.abs(off),.72,.95)));
    return [shade(square(x-.004,y-.01)),shade(hoop(x-.005,y-.014),.55),[beaten(x,y,d,side,41),cover(d)],[iron.deep,.6*step(hoop(x-.002,y-.005),-.008,.002)*cover(d)],[c,cover(t)],...bolt(x,y,.019)];
  });
  return {data,width,height};
}
