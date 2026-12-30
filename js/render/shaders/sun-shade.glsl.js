// The shadows of all that stands still: how high it reaches, drawn into a map, and the look into it.

/** With LEAVES it is for trees, whose crowns have holes. */
export const sunTopsVertex = /* glsl */ `
uniform vec2 extent, lean;
uniform float deep;
varying float high;
#ifdef LEAVES
  varying vec2 leafAt;
#endif
void main() {
  vec4 p = vec4(position,1.);
  #ifdef USE_INSTANCING
    p = instanceMatrix*p;
  #endif
  p = modelMatrix*p;
  high = p.y+deep;
  #ifdef LEAVES
    leafAt = uv;
  #endif
  gl_Position = vec4((p.xz+lean*p.y)/extent*2.-1.,0.,1.);
}`;

export const sunTopsFragment = /* glsl */ `
varying float high;
#ifdef LEAVES
  uniform sampler2D leaves;
  varying vec2 leafAt;
#endif
void main() {
  #ifdef LEAVES
    if (texture2D(leaves,leafAt).a<.4) discard;
  #endif
  gl_FragColor = vec4(high);
}`;

/** `away` is GLSL for how far a point is moved along its own normal, so that it does not lie in its own shade. */
export const sunRayVertex = (away) => /* glsl */ `
#include <project_vertex>
{
  vec4 p = vec4(transformed,1.);
  mat3 turned = mat3(modelMatrix);
  #ifdef USE_INSTANCING
    p = instanceMatrix*p;
    turned = turned*mat3(instanceMatrix);
  #endif
  p = modelMatrix*p;
  ${away ? `p.xyz += normalize(turned*objectNormal)*(${away});` : ''}
  sunRay = vec3(p.xz+sunLean*p.y,p.y);
}`;

/** `above` is how much higher something has to be to shade a point, in units. */
export const sunShadeHead = (deep, above) => /* glsl */ `
  uniform highp sampler2D sunTops; uniform vec2 sunExtent; varying vec3 sunRay;
  float sunTop(ivec2 at) { return smoothstep(.0,.03,texelFetch(sunTops,at,0).r-sunRay.z-${(deep + above).toFixed(3)}); }
  /** 1 where something keeps the sun out, with a soft edge three texels wide. */
  float inSunShade() {
    // Much of the land has nothing near it. There a coarse level of the map is 0, and one look is enough.
    if (textureLod(sunTops,sunRay.xy/sunExtent,4.).r==0.) return 0.;
    vec2 at = sunRay.xy/sunExtent*vec2(textureSize(sunTops,0))-.5, f = fract(at);
    ivec2 i = ivec2(floor(at));
    vec4 a = vec4(1.-f.x,1.,1.,f.x), b = vec4(1.-f.y,1.,1.,f.y), sum;
    for (int k=0;k<4;k++) sum[k] = dot(a,vec4(sunTop(i+ivec2(-1,k-1)),sunTop(i+ivec2(0,k-1)),sunTop(i+ivec2(1,k-1)),sunTop(i+ivec2(2,k-1))));
    return dot(b,sum)/9.;
  }
`;
