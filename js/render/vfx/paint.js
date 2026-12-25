// From a colour on the screen to the paint that gives it. Sun and tone mapping make a colour lighter and much stronger, so a palette
// says what is to be seen and this finds the paint, the same way for grass and for trees. No imports.

/** What the tone mapping of the renderer (ACES, by day) makes of a colour in linear light. */
function mapped(c) {
  const by = (m,v)=>m.map(r=>r[0]*v[0]+r[1]*v[1]+r[2]*v[2]);
  const film = by([[.59719,.35458,.04823],[.076,.90834,.01566],[.0284,.13383,.83777]],c.map(v=>v*1.05/.6)).map(v=>(v*(v+.0245786)-.000090537)/(v*(.983729*v+.432951)+.238081));
  return by([[1.60475,-.53108,-.07367],[-.10208,1.10813,-.00605],[-.00327,-.07276,1.07602]],film);
}
/** The paint that ends up as `hex` in light of the given strength, as [r, g, b] to the power of 1/2.2. */
export function paintFor(hex,light = 1) {
  const goal = [1,3,5].map(i=>(parseInt(hex.slice(i,i+2),16)/255)**2.2);
  let c = goal.map(v=>v*.5);
  for (let i=0;i<60;i++) { const now = mapped(c); c = c.map((v,k)=>Math.min(4,Math.max(.0015,v*Math.min(1.5,Math.max(.6,goal[k]/Math.max(.001,now[k])))**.7))); }
  return c.map(v=>(v/light)**(1/2.2));
}
/** The light on each tone of a ramp, from shade to highlight, with the sun of the showroom. Leaves in the shade get less than those on top. */
const LIGHT = [1,1.12,1.25,1.4];
export const paintRamp = ramp => ramp.map((hex,i)=>paintFor(hex,LIGHT[i]));
/** Looks a colour up in a ramp of four, `t` from 0 to 1. */
export const RAMP_GLSL = `
vec3 stop(vec3 list[4],float t) {
  t = clamp(t,0.,1.)*3.;
  return t<1. ? mix(list[0],list[1],t) : t<2. ? mix(list[1],list[2],t-1.) : mix(list[2],list[3],t-2.);
}
`;
