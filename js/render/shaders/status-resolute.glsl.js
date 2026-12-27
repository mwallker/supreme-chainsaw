// What resolve does to the surface of a body: it has shaken off a stun or the ice, and stands firm. The pieces are joined into its material, see
// vfx/status/resolute.js. Quiet and warm: the light of a low sun, or the tone of sunlit stone. Nothing here glows like magic.

// ------------------------------------------------------------ A: steadied
/** For a body with this many edges that catch the light. */
export const resoluteSunHead = (edges) => /* glsl */ `
uniform vec3 resolute_from[${edges}], resolute_way[${edges}]; // the edges of the body that catch light from above, in its own frame
uniform float resolute_round; // 1 for a body without edges, like a slime: there the light lies on the crown
uniform float resolute_rise, resolute_phase; // how far the first light has climbed: it does not come down again when the status goes
float resoluteSun, resoluteBand, resoluteBreath, resoluteStay;
float resoluteFar(vec3 p) { // to the nearest edge
  float best = 99.0;
  for (int i = 0; i < ${edges}; i++) {
    vec3 gap = p-resolute_from[i], way = resolute_way[i];
    gap -= way*clamp(dot(gap,way)/dot(way,way),0.0,1.0);
    best = min(best,dot(gap,gap));
  }
  return sqrt(best);
}
`;
// Honey light lies along the upper edges, as if the low sun had found this one creature: a thin stroke, and a soft fall-off into the faces beside it.
export const resoluteSunColor = /* glsl */ `
vec2 broad = skinRead(skinNoise,0.055).rg, small = skinRead(skinNoise,0.22).rg;
float ragged = (broad.x-0.5)+0.35*(small.x-0.5);
// The light climbs once from the feet, with a crisp front and a long tail, and leaves the rest behind it.
float gap = mix(-0.12,1.75,resolute_rise)-sHigh+0.18*ragged;
resoluteStay = min(1.0,k_resolute/max(0.01,resolute_rise));
resoluteBand = smoothstep(0.0,0.045,gap)*exp(-4.5*max(0.0,gap))*(1.0-smoothstep(0.88,1.0,resolute_rise))*resoluteStay;
resoluteStay *= smoothstep(0.0,0.30,gap);
// Every few seconds a faint breath of it swells from below.
float beat = fract(skinTime/5.4+resolute_phase), swellAt = sHigh-mix(-0.35,1.35,beat/0.5)+0.20*ragged;
resoluteBreath = resoluteStay*exp(-swellAt*swellAt/0.05)*step(beat,0.5);
float far = resoluteFar(skinAt)/skinScale, wide = 0.75+0.5*broad.y;
float stroke = (1.0-smoothstep(0.006,0.017,far/wide))*smoothstep(0.42,0.62,small.y+0.3*(broad.x-0.5))*mix(0.4,1.0,skinDay);
float fall = exp(-far/(0.055*wide));
resoluteSun = resoluteStay*max(fall,0.62*resolute_round*smoothstep(0.25,0.95,sUp+0.35*ragged));
stroke *= resoluteStay;
#ifdef SKIN_GLOWS
  resoluteSun = stroke = 0.0; resoluteBand *= 0.4; resoluteBreath *= 0.3; // eyes and orbs keep their own light
#endif
vec3 own = diffuseColor.rgb;
float luma = dot(own,vec3(0.2126,0.7152,0.0722));
vec3 gold = vec3(0.92,0.52,0.13)*(0.09+0.92*min(luma,0.22+0.35*luma))*(0.85+0.30*small.x)+own*vec3(0.26,0.20,0.04); // without the blue, or a blue body turns white
// What faces up is warmed a little. Halfway from blue to gold lies white, so on a blue body it turns gold at once.
float top = resoluteStay*smoothstep(0.2,0.9,sUp), cool = smoothstep(0.10,0.32,own.b-own.r);
#ifdef SKIN_GLOWS
  top = 0.0;
#endif
own *= mix(vec3(1.0),vec3(1.04,0.82,0.45),0.75*top);
diffuseColor.rgb = mix(mix(own,gold,max(0.92*smoothstep(0.0,0.8,resoluteSun),0.9*top*cool)),vec3(0.86,0.55,0.20),0.70*stroke);
`;
export const resoluteSunShine = /* glsl */ `
const vec3 honey = vec3(1.0,0.64,0.25);
float rim = pow(1.0-max(0.0,dot(sV,sN)),2.4), up = smoothstep(-0.3,0.6,normalize(skinOut).y);
#ifndef SKIN_GLOWS
  outgoingLight += sLit*resoluteSun*diffuseColor.rgb*vec3(0.50,0.33,0.12);
  outgoingLight += resoluteStay*sLit*rim*up*honey*0.30;
  outgoingLight += (0.10+0.90*sLit)*resoluteBreath*(diffuseColor.rgb*honey*0.42+honey*(0.012+0.14*rim));
#endif
outgoingLight += resoluteBand*(diffuseColor.rgb*honey*1.7+honey*(0.16+0.25*rim))*(0.35+0.65*sLit);
`;

// ------------------------------------------------------------ B: dust ring
export const resoluteStoneHead = /* glsl */ `
uniform float resolute_ledge; // height of the shoulders or the back, in metres
float resoluteStone;
vec3 resoluteDice(vec3 cell) { return fract(sin(vec3(dot(cell,vec3(127.1,311.7,74.7)),dot(cell,vec3(269.5,183.3,246.1)),dot(cell,vec3(113.5,271.9,124.6))))*43758.5453); }
// The planes that a mason's flat chisel leaves: which one a place lies in, as three chances that belong to it.
vec3 resolutePlane(vec3 p) {
  vec3 cell = floor(p-0.5), best = vec3(0.0);
  float least = 9.0;
  for (int i = 0; i < 8; i++) {
    vec3 at = cell+vec3(float(i%2),float((i/2)%2),float(i/4)), dice = resoluteDice(at), gap = at+0.2+0.6*dice-p;
    float far = dot(gap,gap);
    if (far < least) { least = far; best = resoluteDice(at+17.0); }
  }
  return best;
}
`;
// The lower body has the firm, warm tone of hewn sandstone: flat planes of unequal light, and in some of them the fine strokes of the chisel.
// It thins out towards the shoulders.
export const resoluteStoneColor = /* glsl */ `
vec2 broad = skinRead(skinNoise,0.055).rg, small = skinRead(skinNoise,0.24).rg;
float level = skinAt.y/resolute_ledge, ragged = (broad.x-0.5)+0.25*(small.x-0.5);
vec3 at = skinAt/skinScale, side = abs(sOut), plane = resolutePlane(at*vec3(8.0,6.0,8.0)+vec3(0.30,0.0,0.18)*at.yzy*8.0);
// The tone climbs plane by plane, so that it ends at straight edges and not in a haze.
resoluteStone = (1.0-smoothstep(0.58,0.94,level+0.14*(plane.y-0.5)+0.14*ragged+1.0-k_resolute))*smoothstep(0.0,0.2,k_resolute);
vec2 face = side.y > max(side.x,side.z) ? at.xz : side.x > side.z ? at.zy : at.xy;
// Fine strokes, side by side, all with one lean in a plane. Some are missing, and each has its own length.
float lean = plane.y < 0.5 ? 0.42 : -0.30, across = (face.x*cos(lean)+face.y*sin(lean))/0.0200, run = face.y*cos(lean)-face.x*sin(lean), thin = fwidth(across);
vec3 dice = resoluteDice(vec3(floor(across),floor(run/0.055+0.37*floor(across)),3.0));
float line = abs(fract(across)-0.5), end = abs(fract(run/0.055+0.37*floor(across))-0.5);
float hold = step(0.42,dice.x)*(1.0-smoothstep(0.26+0.16*dice.y,0.32+0.18*dice.y,end))*step(0.55,plane.z)*(1.0-smoothstep(0.25,0.60,thin));
vec2 mark = hold*vec2(1.0-smoothstep(0.03,0.12+thin,line),1.0-smoothstep(0.04,0.12+thin,abs(line-0.24)));
#ifdef SKIN_GLOWS
  resoluteStone *= 0.2; mark *= 0.0;
#endif
vec3 own = diffuseColor.rgb;
float luma = dot(own,vec3(0.2126,0.7152,0.0722));
vec3 stone = vec3(0.67,0.425,0.200)*(0.34+0.46*sqrt(luma))+own*vec3(0.11,0.10,0.03);
stone *= (0.72+0.50*plane.x)*(0.88+0.24*small.x)*(1.0-0.30*mark.x+0.20*mark.y);
diffuseColor.rgb = mix(own,stone,0.80*resoluteStone);
sBump += resoluteStone*0.5*(plane-0.5);
`;
export const resoluteStoneShine = /* glsl */ `
float rim = pow(1.0-max(0.0,dot(sV,sN)),2.6);
#ifndef SKIN_GLOWS
  outgoingLight += sLit*resoluteStone*(diffuseColor.rgb*vec3(0.26,0.20,0.13)+rim*vec3(0.07,0.05,0.028));
#endif
`;
