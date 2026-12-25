// Vectors as plain lists of three numbers. This file imports nothing, so that workers can use it too: import maps, which
// find `three`, do not reach them.
export const sub = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
export const add = (a,b,s=1) => [a[0]+b[0]*s,a[1]+b[1]*s,a[2]+b[2]*s];
export const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const unit = a => { const l = Math.hypot(...a) || 1; return [a[0]/l,a[1]/l,a[2]/l]; };
export const lerp = (a,b,t) => a+(b-a)*t;
export const scale = (c,k) => [c[0]*k,c[1]*k,c[2]*k];
export const UP = [0,1,0];
