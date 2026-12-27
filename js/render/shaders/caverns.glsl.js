// The caverns: their floor and walls, the ceiling, dripstone, crystals and the daylight that falls in. vfx/caverns.js explains how they belong together.

const noise = (cells) => /* glsl */ `
  uniform sampler2D murkMap;
  vec4 murk(vec2 p) { return texture2D(murkMap,p/${cells.toFixed(1)}); }
`;

// ---- light, for everything that belongs to the land
export const lightVertex = /* glsl */ `
#include <project_vertex>
{
  vec4 p = vec4(caveWhole,1.);
  #ifdef USE_INSTANCING
    p = instanceMatrix*p;
  #endif
  caveAt = (modelMatrix*p).xyz;
}`;

export const lightHead = /* glsl */ `
  uniform sampler2D caveGlow;
  uniform vec3 caveSize; // points of the lattice to each side, and metres between them
  uniform vec4 caveBeam; // where daylight lands, how wide, and how much of the sun is left elsewhere
  uniform vec2 caveLean;
  varying vec3 caveAt;
  vec4 caveGlowAt(vec2 p) { return texture2D(caveGlow,(p/caveSize.z+.5)/caveSize.xy); }
  /** 1 in the daylight that falls through the ceiling, 0 outside of it. */
  float inBeam(vec3 at) {
    vec2 off = at.xz-caveLean*at.y-caveBeam.xy;
    float turn = atan(off.y,off.x), far = length(off)*(1.+.07*sin(3.*turn+.6)+.05*sin(5.*turn+2.)+.03*sin(11.*turn));
    return 1.-smoothstep(caveBeam.z*.62,caveBeam.z*1.12,far);
  }
`;
export const lightSun = 'directLight.color *= mix(caveBeam.w,1.,inBeam(caveAt));';
/** The light of the crystals comes from where the map of it gets brighter. `mirror` is for water, which shows them upside down, and `even` for
 * things that stand in the open and get some of it from every side. */
export const lightGlow = (mirror, even = false) => /* glsl */ `
{
  const vec3 LUMA = vec3(.3,.55,.15);
  vec3 face = normal*mat3(viewMatrix);
  vec2 q = caveAt.xz+face.xz*.55;
  vec3 glow = caveGlowAt(q).rgb;
  float here = dot(glow,LUMA), e = .45;
  vec2 up = vec2(dot(caveGlowAt(q+vec2(e,0.)).rgb-caveGlowAt(q-vec2(e,0.)).rgb,LUMA),dot(caveGlowAt(q+vec2(0.,e)).rgb-caveGlowAt(q-vec2(0.,e)).rgb,LUMA));
  vec3 from = normalize(vec3(up.x,.55*here+.002,up.y));
  float lit = ${even ? '.44+.76' : '.22+1.05'}*max(0.,dot(face,from));
  totalEmissiveRadiance += glow*lit*exp(-.38*max(0.,caveAt.y-1.))*diffuseColor.rgb;
  ${mirror ? `
  vec3 look = normalize(caveAt-cameraPosition);
  vec2 wave = vec2(current(caveAt.xz*2.3+.31*riverTime)+.5*current(caveAt.xz*6.1-.4*riverTime),current(caveAt.zx*2.7-.27*riverTime));
  vec2 back = look.xz/max(.22,-look.y);
  vec3 seen = .5*caveGlowAt(caveAt.xz+back*.7+wave*.30).rgb+.5*caveGlowAt(caveAt.xz+back*1.5+wave*.65).rgb;
  totalEmissiveRadiance += seen*(.035+.5*pow(1.-clamp(-look.y,0.,1.),3.));` : ''}
}
#include <lights_fragment_end>`;

/** Draws the paint towards one brightness, and keeps its colour. */
export const evenPaint = /* glsl */ `
diffuseColor.rgb *= pow(max(dot(diffuseColor.rgb,vec3(.2126,.7152,.0722)),.0015)/caveEven.x,caveEven.y-1.);
#include <alphamap_fragment>`;

/** Light that the floor and the walls give back to the side away from the sun, as in cliffs.glsl.js. */
export const evenLight = /* glsl */ `
reflectedLight.indirectDiffuse *= 1.+caveEven.z*smoothstep(.30,-.40,dot(normal*mat3(viewMatrix),caveSun));
`;

// ---- floor and walls
/**
 * Rock that stands between the camera and a floor behind it is cut off, so that one looks into the halls from above. How high it may stand is where the
 * line of sight to that floor passes over it. `low` is what is left of a wall, in metres. Only a lane from the camera to
 * `caveFocus`, the point that it looks at, is kept open: rock beyond that point and to the sides of the lane stands in full, whatever lies behind it.
 * `seenAt` of caverns.js says the same for the mouse: change both.
 */
export const groundVertexHead = /* glsl */ `
  attribute vec4 caveEast, caveWest; // metres to the next floor in eight directions, from the east by the south
  attribute float caveFoot; // the height of the nearest floor
  uniform float caveInside;
  uniform vec2 caveFocus;
  uniform float caveTop;
  varying vec3 field;
  varying float caveCut;
`;
export const groundVertex = (low, share) => /* glsl */ `
{
  vec2 away = position.xz-cameraPosition.xz;
  float far = max(.01,length(away)), way = mod(atan(away.y,away.x)*${(4/Math.PI).toFixed(6)}+8.,8.);
  float room[8];
  room[0] = caveEast.x; room[1] = caveEast.y; room[2] = caveEast.z; room[3] = caveEast.w;
  room[4] = caveWest.x; room[5] = caveWest.y; room[6] = caveWest.z; room[7] = caveWest.w;
  int one = int(way)%8;
  float behind = mix(room[one],room[(one+1)%8],fract(way)), steep = max(0.,cameraPosition.y-caveFoot)/far;
  float cap = caveFoot+${low.toFixed(2)}+max(0.,behind-.4)*steep*.8;
  vec2 ahead = normalize(caveFocus-cameraPosition.xz+1e-4), off = position.xz-caveFocus;
  float beyond = dot(off,ahead), aside = abs(off.x*ahead.y-off.y*ahead.x); // metres
  float lane = ${share.toFixed(2)}*distance(cameraPosition,vec3(caveFocus.x,caveFoot,caveFocus.y))/projectionMatrix[0][0]; // a share of what one sees to each side
  cap = mix(cap,max(cap,caveTop+1.),max(caveInside,max(smoothstep(-.3,1.2,beyond),smoothstep(lane,lane+1.2,aside))));
  caveCut = position.y-cap;
  transformed.y = min(position.y,cap);
}
#include <project_vertex>`;

export const groundHead = (cells) => /* glsl */ `
  varying vec3 field;
  varying float caveCut;
  uniform sampler2D strokes;
  uniform float strength, variation, level, caveTop;
  uniform vec3 silt[2], damp[2], flow[2], caveSky;
  uniform float caveInside;
  ${noise(cells)}
  float floorWet = 0.;
  vec2 floorBend = vec2(0.); // which way the stones of the floor lean
`;

export const groundColours = /* glsl */ `
  vec2 p = field.xz;
  vec3 brush = texture2D(strokes,p/2.7).rgb-.5;
  vec4 broad = murk(p*.62), small = murk(p*2.3+7.);
  float grain = dot(brush,vec3(.58,.65,.41));
  #include <color_fragment>
  vec3 earth = groundTone.rgb;
  float room = caveGlowAt(p).a; // metres to the nearest rock

  // The rock of the walls, trodden flat. Earth lies on it, and leaves the higher slabs bare.
  vec4 slab = texture2D(cliffRock,p/5.3+.02*broad.xy)*2.-1.;
  float bare = smoothstep(-.10,.42,.75*broad.x+.30*small.y+.55*slab.a+.35*slab.b+.10*grain);
  vec3 dust = mix(silt[0],silt[1],clamp(.46+.50*broad.z+.18*small.x+.20*grain,0.,1.));
  vec3 worn = mix(damp[0],damp[1],clamp(.48+.45*slab.a+.35*broad.y+.12*grain,0.,1.));
  worn *= slab.b>0. ? 1.+1.8*slab.b : 1.+1.35*slab.b;
  vec3 land = mix(dust*(1.+1.05*min(0.,slab.b)+.6*max(0.,slab.b)),worn,bare);
  land *= (1.+.46*slab.a)*(1.+strength*.24*grain); // each slab has a tone of its own, as the stones of the walls do
  floorBend = slab.rg*(.45+.55*bare);
  // A finer break of the same rock, or the slabs would be smooth from near.
  vec4 chip = texture2D(cliffRock,p.yx/1.9+.3)*2.-1.;
  land *= (1.+.22*chip.a)*(chip.b>0. ? 1.+.45*chip.b : 1.+.75*chip.b);
  floorBend += chip.rg*.35;
  // Dark rock comes up in places, as wide veins and as single slabs, and soot and damp earth lie in the hollows between.
  vec4 vast = murk(p*.27+31.);
  float black = smoothstep(.02,.34,vast.x+.35*small.z+.30*slab.a), one = smoothstep(.30,.62,-slab.a+.5*vast.y+.2*small.x), soot = smoothstep(.10,.6,vast.z+.4*broad.w-.5*slab.b);
  land = mix(land,dot(land,vec3(.3,.55,.15))*vec3(.40,.41,.50),.85*max(black,.8*one));
  land *= mix(vec3(1.),vec3(.46,.40,.36),.8*soot);

  // Dripstone creeps from the walls over the floor, in low terraces.
  float creep = 1.-smoothstep(.15,.95,room+.55*broad.y+.3*small.x), steps = fract(room*3.4+.9*small.x+.5*broad.y);
  vec3 sinter = mix(flow[0],flow[1],.35+.35*smoothstep(-.6,.7,small.w+.6*grain)+.3*smoothstep(.55,.95,steps));
  sinter *= .62+.38*smoothstep(0.,.25,steps);
  land = mix(land,sinter*.8,.40*creep*step(.0,room));

  // Shallow films of water in the hollows and along the river.
  float shore = 1.-smoothstep(.0,.16,field.y-level-.02*grain);
  floorWet = max(smoothstep(.40,.56,broad.w*.8+.20*small.x-.22*slab.b)*(1.-creep)*(1.-smoothstep(.02,.4,abs(dFdx(field.y))+abs(dFdy(field.y)))),shore);
  floorWet *= 1.-inBeam(caveAt); // it dries up where daylight falls
  land *= mix(1.,.42,floorWet);
  floorBend *= 1.-floorWet;
  land *= 1.+variation*vec3(.16,.02,-.12)*broad.y;
  diffuseColor.rgb = land;
  if (earth.r>.7 && earth.g<.02 && earth.b>.35) diffuseColor.rgb = earth; // not ready: keep it pink
`;

/** The slabs of the floor catch the light as the walls do. */
export const groundNormal = /* glsl */ `#include <normal_fragment_maps>
normal = normalize(normal+mat3(viewMatrix)*vec3(floorBend.x,0.,-floorBend.y)*.95*(1.-cliff));`;

/** After the paint of the cliffs: water that ran down the rock, and the rock where it is cut. */
export const groundRock = /* glsl */ `
// From inside, the camera may stand in the rock. Then the wall in front of it is open, with all that is carved into it.
// Far off, a wall with floor in front of it stays: only its smooth normal faces away, and there would be a hole.
if (caveInside>0. && cliffWall.y<.8 && dot(cliffWall.xz,cameraPosition.xz-cliffAt.xz)<0. && (distance(cameraPosition.xz,field.xz)<11. || caveGlowAt(field.xz+.8*normalize(cameraPosition.xz-field.xz)).a<.3)) discard;
if (cliff>0.) {
  vec3 side = abs(normalize(cliffWall));
  float along = side.x>side.z ? cliffAt.z : cliffAt.x;
  vec4 run = murk(vec2(along*2.1,cliffAt.y*.22)+3.), wide = murk(vec2(along*.5,cliffAt.y*.2)+17.);
  float ran = smoothstep(.12,.55,run.x+.5*wide.y);
  diffuseColor.rgb *= 1.-.24*cliff*ran;
  float lime = smoothstep(.28,.62,run.z+.7*wide.z);
  diffuseColor.rgb = mix(diffuseColor.rgb,mix(flow[0],flow[1],.45+.4*smoothstep(-.5,.6,murk(vec2(along*6.,cliffAt.y*.8)).y)),.20*cliff*lime);
}
#include <alphamap_fragment>`;

export const groundCutGlow = /* glsl */ `
{
  vec3 look = normalize(caveAt-cameraPosition);
  // Still films of water mirror the light behind them.
  if (floorWet>0.) {
    vec2 back = look.xz/max(.25,-look.y);
    vec3 seen = .6*caveGlowAt(caveAt.xz+back*.6).rgb+.4*caveGlowAt(caveAt.xz+back*1.3).rgb;
    totalEmissiveRadiance += (1.-cliff)*floorWet*(seen*(.02+.30*pow(1.-clamp(-look.y,0.,1.),2.5))+.006*vec3(.55,.7,1.));
  }
  // Grains of crystal in the rock glitter as one passes by.
  vec3 speck = floor(caveAt*120.), h = fract(sin(vec3(dot(speck,vec3(12.99,78.23,37.72)),dot(speck,vec3(39.35,11.13,83.16)),dot(speck,vec3(73.16,52.24,9.15))))*43758.55);
  float catches = pow(max(0.,dot(normalize(h-.5),-look)),18.), near = 1.-smoothstep(.004,.010,length(fwidth(caveAt)));
  totalEmissiveRadiance += step(.97,h.x)*catches*near*caveGlowAt(caveAt.xz+(normal*mat3(viewMatrix)).xz*.5).rgb*2.2;
  // Where rock is cut, one sees its inside: dim near the hall, and lost in the dark further in. A pale line follows the edge.
  float cut = max(smoothstep(-.02,.03,caveCut),smoothstep(caveTop-.34,caveTop-.12,field.y+.16*murk(field.xz*1.3).x));
  float lip = smoothstep(-.17,-.03,caveCut)*(1.-smoothstep(-.02,.03,caveCut));
  float left = (1.+.6*lip)*(1.-cut); // the light is summed up by now
  reflectedLight.directDiffuse *= left; reflectedLight.indirectDiffuse *= left;
  totalEmissiveRadiance *= 1.+.6*lip;
  float inner = -caveGlowAt(field.xz).a; // metres into the rock
  vec4 broken = texture2D(cliffRock,field.xz/3.1+.3)*2.-1.;
  vec3 mass = caveSky+cliffTone[1]*vec3(.075,.072,.076)*(1.+.7*broken.a)*(1.+.9*broken.b)*exp(-1.15*max(0.,inner-.1));
  totalEmissiveRadiance = mix(totalEmissiveRadiance,mass,cut);
}
`;

// ---- the ceiling
export const roofHead = /* glsl */ `
  varying vec3 caveNormal;
  uniform sampler2D roofSheet;
  uniform vec3 rockTone[2];
  uniform float caveInside;
  vec4 roofPiece = vec4(0.);
`;
/** Only seen from inside. It comes and goes grain by grain. */
export const dripFade = /* glsl */ `
if (caveInside<.999 && fract(52.98*fract(dot(floor(gl_FragCoord.xy),vec2(.06711,.00584))))>=caveInside) discard;
`;
/** The rock of the walls, seen from below. */
export const roofColours = /* glsl */ `
#include <color_fragment>
{
  roofPiece = texture2D(roofSheet,caveAt.xz/4.)*2.-1.;
  vec3 stone = mix(rockTone[0],rockTone[1],.42+.35*roofPiece.a+.25*caveNormal.x);
  stone *= roofPiece.b>0. ? 1.+.6*roofPiece.b : 1.+.85*roofPiece.b;
  diffuseColor.rgb = stone;
}`;
export const roofNormal = /* glsl */ `#include <normal_fragment_maps>
normal = normalize(normal+mat3(viewMatrix)*vec3(roofPiece.r,0.,roofPiece.g)*.9);`;

// ---- the shaft of daylight
export const beamVertex = /* glsl */ `
varying vec3 at, face;
varying float high;
attribute float along;
void main() {
  at = position; face = normal; high = along;
  gl_Position = projectionMatrix*viewMatrix*vec4(position,1.);
}`;
export const beamFragment = (cells) => /* glsl */ `
varying vec3 at, face;
varying float high;
uniform vec3 tone;
uniform float caveTime, power;
${noise(cells)}
void main() {
  float through = abs(dot(normalize(face),normalize(cameraPosition-at)));
  vec2 turn = normalize(face.xz+1e-5); // no angle, which would jump once on the way round
  float streak = .62+.5*murk(turn*2.6+vec2(.05*caveTime,high*.35)).x+.35*murk(turn*6.+vec2(high*.2,-.03*caveTime)).y;
  float smoke = .8+.5*murk(at.xy*.45+vec2(.04,-.02)*caveTime).z;
  float light = pow(through,1.7)*streak*smoke*smoothstep(0.,.28,high)*smoothstep(1.,.45,high);
  gl_FragColor = vec4(tone*light*power,1.);
}`;
export const dustVertex = (low) => /* glsl */ `
attribute vec3 own;
uniform float caveTime, pixels;
varying float light;
void main() {
  vec3 at = position+.22*vec3(sin(caveTime*.31+own.x*40.),sin(caveTime*.23+own.y*40.),cos(caveTime*.27+own.z*40.));
  vec4 seen = viewMatrix*vec4(at,1.);
  gl_Position = projectionMatrix*seen;
  gl_PointSize = clamp(pixels*(.012+.02*own.x*own.x)/-seen.z,1.5,9.);
  light = (.25+.75*pow(.5+.5*sin(caveTime*(.5+own.y)+own.z*60.),3.))*smoothstep(${low.toFixed(1)},1.,at.y);
}`;
export const dustFragment = /* glsl */ `
uniform vec3 tone;
varying float light;
void main() {
  float d = length(gl_PointCoord-.5)*2.;
  gl_FragColor = vec4(tone*light*(1.-smoothstep(.2,1.,d))*.55,1.);
}`;

// ---- the air around crystals
/** The disc stands a little nearer than its crystals, so that it does not end at the floor or at the wall behind them. */
export const shimmerVertex = /* glsl */ `
attribute vec4 at; // where, and how wide
attribute vec3 tone;
uniform float gemTime;
varying vec2 off;
varying vec3 shine;
void main() {
  vec4 seen = viewMatrix*vec4(at.xyz,1.);
  seen.xyz *= 1.-min(.5,.7*at.w/length(seen.xyz));
  off = position.xy;
  shine = tone*(.9+.1*sin(gemTime*.7+at.x*1.7+at.z*1.3))*smoothstep(.6,2.5,-seen.z);
  gl_Position = projectionMatrix*(seen+vec4(position.xy*at.w,0.,0.));
}`;
export const shimmerFragment = /* glsl */ `
uniform float power;
varying vec2 off;
varying vec3 shine;
void main() {
  float d = 1.-min(1.,length(off));
  gl_FragColor = vec4(shine*power*d*d*(.4+.6*d),1.);
}`;
