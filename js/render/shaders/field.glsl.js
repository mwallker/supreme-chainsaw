// A shaded area on the ground with a bright strip along its edge, see FieldLayer in renderer3d.js.

export const fieldVertex = /* glsl */ `attribute float val; varying float vV; void main(){ vV=val; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;

// The edge is classified per pixel from the interpolated distance to it, so it is a smooth curve however coarse the lattice is.
export const fieldFragment = /* glsl */ `uniform vec3 uFill; uniform float uA; uniform float uBand; varying float vV;
void main(){
  float v = vV, w = clamp(fwidth(v)*0.75, 0.004, 0.025);
  float inM = smoothstep(-w, w, v);
  float fillM = smoothstep(uBand - w, uBand + w, v);
  float stripM = inM * (1.0 - fillM);
  float outM = (1.0 - inM) * smoothstep(-0.07, -0.036, v);
  float a = fillM * uA + stripM * 0.95 + outM * 0.5;
  if (a < 0.003) discard;
  vec3 c = (uFill * fillM * uA + vec3(1.0) * stripM * 0.95 + vec3(0.02, 0.03, 0.05) * outM * 0.5) / a;
  gl_FragColor = vec4(c, a);
}`;
