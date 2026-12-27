// Waves that all water shares, and puddles.

// Shared world coordinates keep reflected crests and the charge in phase.
export const waves = /* glsl */ `
float waterHash(vec2 cell) {
  vec3 n = fract(cell.xyx*vec3(0.1031,0.1030,0.0973));
  n += dot(n,n.yzx + 33.33);
  return fract((n.x+n.y)*n.z);
}
float current(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.0-2.0*f);
  return 2.0*mix(mix(waterHash(i),waterHash(i+vec2(1,0)),f.x),
                 mix(waterHash(i+vec2(0,1)),waterHash(i+vec2(1)),f.x),f.y)-1.0;
}
// Two trains of short waves that cross at a flat angle. They run against each other at the same speed, so that the water does not seem to
// slide one way. With one train alone it looks combed, and with round waves like smoke.
float ripples(vec2 p, float t) {
  return 0.74*(current(mat2(0.93,0.36,-0.36,0.93)*p*vec2(1.0,2.9) + vec2(-0.10,-0.66)*t)
             + current(mat2(0.36,0.93,-0.93,0.36)*p*vec2(1.1,2.7) + vec2(-0.11,0.62)*t));
}
// The swell is slow and wide, and bends the ripples on it. The points where two trains cross slide sideways, so the finer ripples get
// their time backwards and slide the other way.
vec3 waterWaves(vec2 p, float t) {
  float swell = current(p*0.49 + vec2(0.08,-0.13)*t);
  vec2 q = p + vec2(0.21,-0.16)*swell;
  float chop = ripples(q*1.4,0.8*t);
  float wind = ripples(q*3.4 + 0.15*chop,-1.2*t);
  return vec3(swell,chop,wind);
}`;

export const puddleHead = /* glsl */ `varying vec2 waterPos;
  uniform float waterTime;
  ${waves}
`;

export const puddleSurface = /* glsl */ `
  #include <normal_fragment_begin>
  vec3 w = waterWaves(waterPos, waterTime);
  float slope = dot(w,vec3(0.26,0.52,0.22));
  vec3 tilt = vec3(w.y*0.095,0.0,0.16*slope);
  normal = normalize(normal + mat3(viewMatrix)*tilt);
  float grazing = 1.0-max(0.0,dot(normal,normalize(vViewPosition)));
  float facet = smoothstep(-0.26,-0.14,slope) + smoothstep(0.24,0.34,slope);
  diffuseColor.rgb *= 0.75 + 0.12*facet + 0.15*w.x;
  diffuseColor.rgb += vec3(0.025,0.10,0.15)*grazing;
  float shine = w.z + 0.50*w.y + 0.27*w.x;
  float glint = 0.7*smoothstep(1.06,1.42,shine);
  totalEmissiveRadiance += vec3(0.002,0.014,0.022)*(0.16*facet + grazing + glint);
  diffuseColor.rgb += vec3(0.22,0.40,0.45)*glint;
  diffuseColor.a *= 1.0+0.18*glint;
`;
