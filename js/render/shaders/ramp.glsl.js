// Colours from a ramp of four.

/** Looks a colour up in a ramp of four, `t` from 0 to 1. */
export const rampStop = /* glsl */ `
vec3 stop(vec3 list[4],float t) {
  t = clamp(t,0.,1.)*3.;
  return t<1. ? mix(list[0],list[1],t) : t<2. ? mix(list[1],list[2],t-1.) : mix(list[2],list[3],t-2.);
}
`;
