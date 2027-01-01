// Trunks and limbs are lines of [x, y, z, radius]. What tree.js, tree-wither.js and render/trees/grow.js need to walk along them. No imports.
export const clamp = (v,a=0,b=1) => Math.max(a,Math.min(b,v)), lerp = (a,b,t) => a+(b-a)*t;

/** A point on a line, `t` from 0 to 1 by the number of its points. */
export function along(points,t) {
  const s = clamp(t)*(points.length-1), i = Math.min(points.length-2,Math.floor(s)), f = s-i;
  return points[i].map((v,k)=>lerp(v,points[i+1][k],f));
}
/** The point of a trunk at a height, and its place `t` on the line. */
export function atHeight(points,y) {
  let i = 1;
  while (i<points.length-1 && points[i][1]<y) i++;
  const a = points[i-1], b = points[i], f = clamp((y-a[1])/(b[1]-a[1] || 1));
  return {p:a.map((v,k)=>lerp(v,b[k],f)), t:(i-1+f)/(points.length-1)};
}
