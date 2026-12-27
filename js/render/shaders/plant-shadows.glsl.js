// The shadows of plants: drawn into a map, softened, and laid on the ground.
import { SUNBEAM } from './sunbeam.glsl.js';

export const plantShadowVertex = /* glsl */ `
uniform vec2 extent, lean;
varying float tip, place;
void main() {
  place = 0.;
  #ifdef USE_INSTANCING_COLOR
    place = floor(instanceColor.r*.5)/PLACES;
    if (place>0.) place = .1+.9*place; // well apart from the plants that have none
  #endif
  vec4 p = modelMatrix*instanceMatrix*vec4(position,1.);
  // Slide each vertex along the sunbeam until it lands level with its own root.
  float height = max(0.,p.y-instanceMatrix[3].y);
  tip = smoothstep(.04,.6,height);
  gl_Position = vec4((p.xz+lean*height)/extent*2.-1.,0.,1.);
}`;

export const plantShadowFragment = /* glsl */ `
varying float tip, place;
void main() { float dark = 1.-.45*tip; gl_FragColor = vec4(dark,dark*(1.-place),0.,1.); }`;

export const softenVertex = /* glsl */ `varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy,0.,1.); }`;

export const softenFragment = /* glsl */ `
varying vec2 at;
uniform sampler2D source;
uniform vec2 texel;
void main() {
  vec2 sum = vec2(0.);
  for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++)
    sum += texture2D(source,at+vec2(i,j)*texel*1.5).rg*float((2-abs(i))*(2-abs(j)));
  gl_FragColor = vec4(sum/16.,0.,1.);
}`;

export const plantShadeSunbeam = (most, strength) => /* glsl */ `${SUNBEAM}
{
  vec2 shadow = texture2D(plantShade,plantUv).rg;
  float place = 1.-shadow.g/max(shadow.r,.004);
  directLight.color *= 1.-${most}*(${strength})*shadow.r;
}`;
