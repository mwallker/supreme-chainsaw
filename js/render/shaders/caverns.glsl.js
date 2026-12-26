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
/** The light of the crystals comes from where the map of it gets brighter. `mirror` is for water, which shows them upside down. */
export const lightGlow = (mirror) => /* glsl */ `
{
  const vec3 LUMA = vec3(.3,.55,.15);
  vec3 face = normal*mat3(viewMatrix);
  vec2 q = caveAt.xz+face.xz*.55;
  vec3 glow = caveGlowAt(q).rgb;
  float here = dot(glow,LUMA), e = .45;
  vec2 up = vec2(dot(caveGlowAt(q+vec2(e,0.)).rgb-caveGlowAt(q-vec2(e,0.)).rgb,LUMA),dot(caveGlowAt(q+vec2(0.,e)).rgb-caveGlowAt(q-vec2(0.,e)).rgb,LUMA));
  vec3 from = normalize(vec3(up.x,.55*here+.002,up.y));
  float lit = .22+1.05*max(0.,dot(face,from));
  totalEmissiveRadiance += glow*lit*exp(-.38*max(0.,caveAt.y-1.))*diffuseColor.rgb;
  ${mirror ? `
  vec3 look = normalize(caveAt-cameraPosition);
  vec2 wave = vec2(current(caveAt.xz*2.3+.31*riverTime)+.5*current(caveAt.xz*6.1-.4*riverTime),current(caveAt.zx*2.7-.27*riverTime));
  vec2 back = look.xz/max(.22,-look.y);
  vec3 seen = .5*caveGlowAt(caveAt.xz+back*.7+wave*.30).rgb+.5*caveGlowAt(caveAt.xz+back*1.5+wave*.65).rgb;
  totalEmissiveRadiance += seen*(.035+.5*pow(1.-clamp(-look.y,0.,1.),3.));` : ''}
}
#include <lights_fragment_end>`;

// ---- floor and walls
/**
 * Rock that stands between the camera and a floor behind it is cut off, so that one looks into the halls from above. How high it may stand is where the
 * line of sight to that floor passes over it. `low` is what is left of a wall, in metres.
 */
export const groundVertexHead = /* glsl */ `
  attribute vec4 caveEast, caveWest; // metres to the next floor in eight directions, from the east by the south
  attribute float caveFoot; // the height of the nearest floor
  uniform float caveInside;
  varying vec3 field;
  varying float caveCut;
`;
export const groundVertex = (low) => /* glsl */ `
{
  vec2 away = position.xz-cameraPosition.xz;
  float far = max(.01,length(away)), way = mod(atan(away.y,away.x)*${(4/Math.PI).toFixed(6)}+8.,8.);
  float room[8];
  room[0] = caveEast.x; room[1] = caveEast.y; room[2] = caveEast.z; room[3] = caveEast.w;
  room[4] = caveWest.x; room[5] = caveWest.y; room[6] = caveWest.z; room[7] = caveWest.w;
  int one = int(way)%8;
  float behind = mix(room[one],room[(one+1)%8],fract(way)), steep = max(0.,cameraPosition.y-caveFoot)/far;
  float cap = caveFoot+${low.toFixed(2)}+max(0.,behind-.4)*steep*.8;
  cap = mix(cap,99.,caveInside);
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
  vec3 brush = texture2D(strokes,p/2.7).rgb-.5, fleck = texture2D(strokes,p.yx/1.1).rgb-.5;
  vec4 broad = murk(p*.62), small = murk(p*2.3+7.), fine = murk(p*11.3);
  float grain = dot(brush,vec3(.58,.65,.41))+.3*fine.x;
  #include <color_fragment>
  vec3 earth = groundTone.rgb;
  float room = caveGlowAt(p).a; // metres to the nearest rock

  // Silt that the water left behind, with grit in it, over worn stone.
  // It is the rock of the walls, trodden flat: silt fills its hollows first.
  vec4 slab = texture2D(cliffRock,p/5.3+.04*broad.xy)*2.-1.;
  float bare = smoothstep(-.34,.10,broad.x+.40*small.y+.30*grain+.55*slab.b);
  vec3 dust = mix(silt[0],silt[1],smoothstep(-.8,.8,.5*broad.z+.40*small.x+.55*grain));
  vec3 worn = mix(damp[0],damp[1],smoothstep(-.7,.8,.7*slab.a+.4*broad.y+.35*small.z+.4*grain));
  worn *= slab.b>0. ? 1.+.8*slab.b : 1.+.9*slab.b;
  vec3 land = mix(dust,worn,bare);
  land *= 1.+strength*(.20*grain+.16*fleck.b);
  floorBend = slab.rg*bare;
  // Grit: single light and dark grains.
  float grit = murk(p*21.).z+.5*murk(p*37.).x;
  land *= 1.+.22*smoothstep(.42,.6,grit)-.2*smoothstep(.42,.6,-grit);

  // Dripstone creeps from the walls over the floor, in low terraces.
  float creep = 1.-smoothstep(.15,.95,room+.55*broad.y+.3*small.x), steps = fract(room*3.4+.9*small.x+.5*broad.y);
  vec3 sinter = mix(flow[0],flow[1],.35+.35*smoothstep(-.6,.7,small.w+.6*grain)+.3*smoothstep(.55,.95,steps));
  sinter *= .62+.38*smoothstep(0.,.25,steps);
  land = mix(land,sinter*.8,.62*creep*step(.0,room));

  // Shallow films of water in the hollows and along the river.
  float shore = 1.-smoothstep(.0,.16,field.y-level-.02*grain);
  floorWet = max(smoothstep(.36,.45,broad.w*.8+.26*small.x-.22*slab.b)*(1.-creep)*(1.-smoothstep(.02,.4,abs(dFdx(field.y))+abs(dFdy(field.y)))),shore);
  floorWet *= 1.-inBeam(caveAt); // it dries up where daylight falls
  land *= mix(1.,.42,floorWet);
  floorBend *= 1.-floorWet;
  land *= 1.+variation*vec3(.16,.02,-.12)*broad.y;
  diffuseColor.rgb = land;
  if (earth.r>.7 && earth.g<.02 && earth.b>.35) diffuseColor.rgb = earth; // not ready: keep it pink
`;

/** The slabs of the floor catch the light as the walls do. */
export const groundNormal = /* glsl */ `#include <normal_fragment_maps>
normal = normalize(normal+mat3(viewMatrix)*vec3(floorBend.x,0.,-floorBend.y)*.45*(1.-cliff));`;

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
  // What is cut, and the top of the rock, is black. A pale line follows the edge.
  float cut = max(smoothstep(-.02,.03,caveCut),smoothstep(caveTop-.34,caveTop-.12,field.y+.16*murk(field.xz*1.3).x));
  float lip = smoothstep(-.17,-.03,caveCut)*(1.-smoothstep(-.02,.03,caveCut));
  float left = (1.+.6*lip)*(1.-cut); // the light is summed up by now
  reflectedLight.directDiffuse *= left; reflectedLight.indirectDiffuse *= left;
  totalEmissiveRadiance *= 1.+.6*lip;
  float inner = -caveGlowAt(field.xz).a; // metres into the rock
  vec3 mass = caveSky+vec3(.012,.015,.022)*exp(-max(0.,inner)*1.7)*max(0.,.8+.8*murk(field.xz*2.1).y+.5*murk(field.xz*7.).x);
  totalEmissiveRadiance = mix(totalEmissiveRadiance,mass,cut);
}
`;

// ---- the ceiling and dripstone
export const dripHead = (cells) => /* glsl */ `
  varying vec3 caveNormal;
  uniform sampler2D strokes;
  uniform vec3 flow[2], rockTone[2];
  uniform float caveInside;
  ${noise(cells)}
  vec4 murkAll(vec3 p, vec3 n) { vec3 w = n*n; return murk(p.zy)*w.x+murk(p.xz)*w.y+murk(p.xy)*w.z; }
`;
/** Only seen from inside. It comes and goes grain by grain. */
export const dripFade = /* glsl */ `
if (caveInside<.999 && fract(52.98*fract(dot(floor(gl_FragCoord.xy),vec2(.06711,.00584))))>=caveInside) discard;
`;
export const dripColours = (roof) => /* glsl */ `
#include <color_fragment>
{
  vec3 n = normalize(caveNormal), at = caveAt;
  vec4 broad = murkAll(at*.7,n), small = murkAll(at*3.1+5.,n), fine = murkAll(at*13.,n);
  vec3 daub = texture2D(strokes,vec2(at.x*.8+at.z*.6,at.y*.55)*.8).rgb-.5;
  float tone = .45*broad.x+.3*small.y+.3*fine.x+1.1*dot(daub,vec3(.5,.5,.4));
  ${roof ? `
  float seam = abs(broad.w+.3*small.z), crack = 1.-smoothstep(.02,.09,seam);
  vec3 stone = mix(rockTone[0],rockTone[1],smoothstep(-.8,.8,tone));
  stone = mix(stone,mix(flow[0],flow[1],.5+.4*small.x),.45*smoothstep(.05,.5,broad.y));
  stone *= 1.-.5*crack;` : `
  // Built up in rings, which the water keeps wet.
  float ring = sin(at.y*(26.+6.*vColor.g)+2.2*small.x+3.*broad.x);
  vec3 stone = mix(flow[0],flow[1],smoothstep(-.8,.9,tone+.09*ring));
  stone *= .94+.06*smoothstep(-.4,.5,ring);
  stone *= .72+.28*smoothstep(-.2,.35,small.w+.6*broad.z); // dark where it is wet`}
  diffuseColor.rgb = stone*${roof ? '1.' : 'vColor.r'};
}`;
/** Wet stone shines at its edges in the colour of the crystals nearby. */
export const dripShine = /* glsl */ `
{
  vec3 look = normalize(vViewPosition);
  float edge = pow(1.-clamp(dot(normal,look),0.,1.),3.);
  totalEmissiveRadiance += .16*edge*caveGlowAt(caveAt.xz+(normal*mat3(viewMatrix)).xz*.8).rgb;
}
`;

// ---- crystals
export const gemVertex = /* glsl */ `
#include <begin_vertex>
grown = grow; spot = position; stands = instanceMatrix[3].xyz;
gemNormal = mat3(instanceMatrix)*normal;`;
export const gemHead = (cells) => /* glsl */ `
  varying vec3 grown, spot, stands, gemNormal;
  uniform float caveTime;
  ${noise(cells)}
`;
export const gemGlow = /* glsl */ `
#include <emissivemap_fragment>
{
  // grown: along the stem, a number of its own, and across a face from -1 to 1 at its edges
  float t = clamp(grown.x,0.,1.), tone = grown.y, side = abs(grown.z);
  vec3 hue = vColor.rgb, look = normalize(vViewPosition), into = look*mat3(viewMatrix);
  float facing = clamp(dot(normal,look),0.,1.);
  // Clouds and flaws inside lie deeper than the face, so they move against it.
  vec3 inside = spot-into*(.10+.05*tone);
  vec4 cloud = murk(vec2(inside.x+inside.z*.7,inside.y*.55)*7.+tone*31.), flaw = murk(vec2(inside.z-inside.x*.6,inside.y*.9)*17.+tone*13.);
  float veil = smoothstep(-.35,.75,cloud.x+.4*flaw.y);
  // Planes inside the stem, and the fine steps in which it grew.
  float plane = dot(inside.xz,vec2(cos(tone*6.),sin(tone*6.)))*11.+tone*5.+.5*cloud.z, split = fract(plane), soft = fwidth(plane);
  float planes = mix(.5,mix(split,.0,smoothstep(1.-soft-.02,1.,split)),1.-smoothstep(.3,.9,soft));
  float grew = murk(vec2(tone*17.+floor(grown.x*2.),spot.y*19.)).x+.6*murk(vec2(tone*7.,spot.y*47.)).y;
  float px = fwidth(grown.z), rim = smoothstep(.84-px,.97,side);
  float beat = .88+.12*sin(caveTime*.7+stands.x*1.7+stands.z*2.3+tone*6.);
  // Clear and pale at the point, deep and bright towards the root.
  vec3 deep = hue*(.12+.88*hue*hue), pale = mix(hue,vec3(1.),.6);
  float core = mix(1.,.35,smoothstep(.0,.95,t))*(.35+.65*facing);
  vec3 light = deep*(.12+1.0*core*veil)+hue*.22*veil*veil*(1.-t)+pale*.26*pow(veil,5.)*facing*(1.-.6*t);
  light += pale*(rim*(.05+.16*t)+.10*smoothstep(.7,1.,t));
  light *= .72+.62*planes;
  light *= 1.+.30*smoothstep(.1,.5,grew)-.18*smoothstep(.1,.5,-grew);
  light += hue*.45*pow(1.-facing,2.5);
  // Each face catches a different part of the hall.
  light *= .66+.55*fract(tone*7.3+dot(floor(normalize(gemNormal)*3.),vec3(.37,.21,.53)));
  totalEmissiveRadiance += light*beat*.95;
  diffuseColor.rgb = mix(deep*.35,pale*.30,rim*.35+.25*t);
}`;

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
  float turn = atan(face.z,face.x+1e-5), streak = .62+.5*murk(vec2(turn*2.6+.05*caveTime,high*.35)).x+.35*murk(vec2(turn*6.,high*.2-.03*caveTime)).y;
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
