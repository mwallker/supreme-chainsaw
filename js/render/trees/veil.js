// Which crowns stand between the camera and what it looks at. No imports, so tests can read it.

/** How far from the line of sight a crown begins to give way, and where it is gone, as a share of its size. A narrow band: half a crown is a pattern of dots. */
const GONE = 1.1, WHOLE = 1.3;
/** 0 for a crown that the line from `eye` to `goal` stays clear of, 1 for one that it goes through. The crown is an egg from `low` to `high` above the
 * foot, and `room` is how far around the line it has to stay away. */
export function veilOf(eye,goal,[x,y,z],low,high,reach,room=.6) {
  const wide = reach+room, tall = (high-low)/2+.6, a = [(eye.x-x)/wide,(eye.y-y-(low+high)/2)/tall,(eye.z-z)/wide], d = [(goal.x-eye.x)/wide,(goal.y-eye.y)/tall,(goal.z-eye.z)/wide];
  const t = Math.max(0,Math.min(1,-(a[0]*d[0]+a[1]*d[1]+a[2]*d[2])/(d[0]**2+d[1]**2+d[2]**2 || 1))), far = Math.hypot(a[0]+d[0]*t,a[1]+d[1]*t,a[2]+d[2]*t);
  const k = Math.max(0,Math.min(1,(WHOLE-far)/(WHOLE-GONE)));
  return k*k*(3-2*k);
}
