// The shadows of rocks: their heights, drawn into a map, and the look into it.

export const rockTopsVertex = (deep) => /* glsl */ `
uniform vec2 extent, lean;
varying float high;
void main() {
  vec3 p = (modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
  high = p.y+${deep.toFixed(1)};
  gl_Position = vec4((p.xz+lean*p.y)/extent*2.-1.,0.,1.);
}`;

export const rockTopsFragment = /* glsl */ `
varying float high;
void main() { gl_FragColor = vec4(high); }`;

export const rockRayVertex = (solid) => /* glsl */ `
#include <project_vertex>
{
  vec4 p = vec4(transformed,1.);
  #ifdef USE_INSTANCING
    p = instanceMatrix*p;
  #endif
  p = modelMatrix*p;
  ${solid ? 'p.xyz += normalize(mat3(instanceMatrix)*objectNormal)*(.012+.09*length(instanceMatrix[0].xyz));' : ''}
  rockRay = vec3(p.xz+rockLean*p.y,p.y);
}`;

export const rockShadeHead = (deep) => /* glsl */ `
  uniform highp sampler2D rockTops; uniform vec2 rockExtent; varying vec3 rockRay;
  float rockTop(ivec2 at) { return smoothstep(.0,.03,texelFetch(rockTops,at,0).r-rockRay.z-${(deep+.012).toFixed(3)}); }
  /** 1 where a rock keeps the sun out, with an edge two texels wide. */
  float inRockShade() {
    // Most of the land has no rock near it. There a coarse level of the map is 0, and one look is enough.
    if (textureLod(rockTops,rockRay.xy/rockExtent,4.).r==0.) return 0.;
    vec2 at = rockRay.xy/rockExtent*vec2(textureSize(rockTops,0))-.5, f = fract(at);
    ivec2 i = ivec2(floor(at));
    vec3 a = vec3(1.-f.x,1.,f.x), b = vec3(1.-f.y,1.,f.y), sum;
    for (int k=0;k<3;k++) sum[k] = dot(a,vec3(rockTop(i+ivec2(0,k)),rockTop(i+ivec2(1,k)),rockTop(i+ivec2(2,k))));
    return dot(b,sum)/4.;
  }
`;
