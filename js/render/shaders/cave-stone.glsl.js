// Crystals and dripstone, painted from sheets that have the light and the lean of a carved surface, see vfx/cave-stone.js.

export const stoneVertexHead = /* glsl */ `
  attribute vec3 along;
  #ifdef GEM
  attribute vec2 grow;
  #endif
  varying vec2 stoneUv, stoneGrow;
  varying vec3 stoneUp, stoneFace, stoneAt;
`;
export const stoneVertex = /* glsl */ `
  #include <begin_vertex>
  stoneUv = uv;
  stoneUp = along; stoneFace = normal; stoneAt = position;
  #ifdef GEM
  stoneGrow = grow;
  #else
  stoneGrow = vec2(position.y,0.);
  #endif
  #ifdef USE_INSTANCING
  #ifdef DRIP
  // The sheet goes around once, and up as far as its pieces keep their shape.
  stoneUv.y *= length(instanceMatrix[1].xyz)/length(instanceMatrix[0].xyz);
  #endif
  stoneUp = mat3(instanceMatrix)*stoneUp; stoneFace = mat3(instanceMatrix)*stoneFace; stoneAt = (instanceMatrix*vec4(position,1.)).xyz;
  #endif`;

export const stoneHead = /* glsl */ `
  uniform sampler2D stoneSheet;
  uniform float stoneBend;
  varying vec2 stoneUv, stoneGrow;
  varying vec3 stoneUp, stoneFace, stoneAt;
  /** Lean across and along, the light that gets there, and the tone of the paint, all from -1 to 1. */
  vec4 stonePiece = vec4(0.);
  vec3 stoneBent = vec3(0.,1.,0.);
`;

/** The surface leans as it was carved. */
const lean = /* glsl */ `
  stonePiece = texture2D(stoneSheet,stoneUv)*2.-1.;
  {
    vec3 face = normalize(stoneFace), up = normalize(stoneUp-face*dot(stoneUp,face)+1e-5), side = cross(up,face);
    stoneBent = normalize(face+stoneBend*(stonePiece.r*side+stonePiece.g*up));
  }`;
export const bendNormal = /* glsl */ `#include <normal_fragment_maps>
normal = normalize(mat3(viewMatrix)*stoneBent);`;

export const gemPaint = /* glsl */ `
${lean}
vec3 stone = vec3(.6);
#ifdef USE_COLOR
stone = vColor.rgb;
#endif
{
  // Dark and full at the root, paler towards the point. The shards inside shift it, and each face has a tone of its own.
  float up = stoneGrow.x, tone = .22+.32*smoothstep(.05,1.,up)+.42*stonePiece.a+.24*(stoneGrow.y-.5);
  float grey = dot(stone,vec3(.3,.55,.15));
  vec3 deep = stone*vec3(.27,.25,.33), pale = mix(stone,vec3(1.,.95,.86),.26);
  vec3 paint = tone<.45 ? mix(deep,stone,smoothstep(-.10,.45,tone)) : mix(stone,pale,smoothstep(.45,1.05,tone));
  // Worn edges are chalky, and lose the colour of the stone.
  paint = mix(paint,vec3(.86,.82,.76)*(.35+.65*sqrt(grey)),.40*smoothstep(.10,.75,stonePiece.b));
  paint *= stonePiece.b<0. ? 1.+.55*stonePiece.b : 1.;
  // Dirt lies at the foot.
  paint = mix(vec3(.10,.085,.07),paint,smoothstep(-.06,.13,up+.05*stonePiece.a));
  diffuseColor.rgb = paint;
  // It shines from within: clear shards let more light out than cloudy ones, cracks stay dark, and one sees deepest into a face that one looks straight at.
  float clear = smoothstep(-.45,.75,stonePiece.a+.3*(stoneGrow.y-.5)), deepIn = abs(dot(normalize(vViewPosition),normalize(mat3(viewMatrix)*stoneFace)));
  float shine = (.12+1.05*clear)*(.45+.55*deepIn)*(1.2-.55*up)*smoothstep(-.02,.22,up)*(1.+(stonePiece.b<0. ? .75 : .45)*stonePiece.b);
  shine *= .9+.1*sin(gemTime*.7+stoneAt.x*1.7+stoneAt.z*1.3);
  vec3 hue = stone/max(max(stone.r,stone.g),max(stone.b,.01));
  totalEmissiveRadiance += gemInner*shine*mix(hue*hue,sqrt(hue),.06+.34*clear*clear);
}`;

/** The rock of the walls and its rules, see cliffs.glsl.js: light above, shade below, worn edges and cracks. Lime runs down it, and it is wet. */
export const dripPaint = /* glsl */ `
${lean}
{
  float bright = 1., rust = .5;
  #ifdef USE_COLOR
  bright = vColor.r; rust = vColor.g;
  #endif
  float up = smoothstep(-.35,.75,stoneBent.y+.10*stonePiece.a);
  vec3 stone = mix(dripTones[0],dripTones[1],clamp(.25+.60*up+.22*stonePiece.a,0.,1.));
  stone *= mix(vec3(1.),vec3(1.12,.95,.80),rust);
  // Lime lies on the end and on whatever stands out.
  stone = mix(stone,dripTones[2]*(.60+.40*up),.55*smoothstep(.25,.95,stoneGrow.x+.30*stonePiece.a+.55*stonePiece.b));
  stone *= stonePiece.b>0. ? 1.+.75*stonePiece.b : max(.30,1.+.95*stonePiece.b);
  stone *= mix(.55,1.,smoothstep(-.03,.14,stoneGrow.x));
  diffuseColor.rgb = max(stone,vec3(.004))*bright;
  vec3 see = normalize(cameraPosition-caveAt);
  float gloss = pow(1.-clamp(dot(stoneBent,see),0.,1.),3.)*(.35+.65*smoothstep(-.3,.4,stonePiece.b));
  totalEmissiveRadiance += caveGlowAt(caveAt.xz+stoneBent.xz*.7).rgb*gloss*.6;
}`;
