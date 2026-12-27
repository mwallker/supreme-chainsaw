// What night sight does to the surface of a body: eyes like a cat's that hold a violet light. The pieces are joined into its material, see
// vfx/status/nightsight.js. Dim violet leans towards red, or it turns blue in the light of the night.

/** Both looks: the eyes are painted on whatever is in front of them, a face or the brim of a hood. A model with eyeballs has them there and nowhere else. */
export const nightsightEyesHead = /* glsl */ `
uniform vec3 nightsight_left, nightsight_right; // the eyes, on the surface
uniform vec2 nightsight_state;                  // how far they are open, and how bright they are
uniform float nightsight_size, nightsight_ball; // half the length of an eye, and the radius of the eyeballs of the model or 0, in metres
float nightsightSlit, nightsightDeep, nightsightPupil, nightsightSocket, nightsightBall, nightsightIris;
void nightsightEye(vec3 eye, float side) {
  const vec3 ahead = vec3(0.0,0.5,0.866), upright = vec3(0.0,0.866,-0.5); // they look forwards and a little up, to where they are seen from
  vec3 d = (skinAt-eye)/nightsight_size;
  vec2 q = vec2(d.x*side,dot(d,upright));
  q.y -= 0.15*q.x; // the outer corner is drawn up
  float px = fwidth(q.y)+0.0001, along = 1.0-q.x*q.x, open = nightsight_state.x;
  float turned = dot(normalize(skinOut),ahead), front = smoothstep(0.52,0.66,turned)*smoothstep(-3.0,-2.0,d.z), ball = 0.0;
  #ifdef SKIN_GLOWS
    ball = 1.0-step(1.3*nightsight_ball,length(skinAt-eye+ahead*nightsight_ball));
  #endif
  float y = abs(q.y)*(q.y > 0.0 ? 1.10 : 1.0), tall = max(0.32*open*pow(max(0.0,along),0.85)*(1.0-0.16*q.x),0.55*px*open);
  float slit = (nightsight_ball > 0.0 ? ball*smoothstep(0.0,0.3,turned) : front)*(1.0-smoothstep(-0.7*px,0.7*px,y-tall))*smoothstep(0.0,0.12+px,along)*smoothstep(0.0,0.12,open);
  if (slit > nightsightSlit) {
    nightsightSlit = slit;
    nightsightDeep = 1.0-y/max(tall,0.0001);
    nightsightPupil = (1.0-smoothstep(0.07,0.13+px,abs(q.x+0.06)+0.10*max(0.0,1.0-nightsightDeep)-0.05))*(1.0-smoothstep(0.10,0.22,px));
  }
  if (ball > 0.0) {
    nightsightBall = 1.0;
    nightsightIris = max(nightsightIris,(1.0-smoothstep(0.0,0.55,y-tall))*smoothstep(-0.1,0.5,turned)*open);
  }
  front *= 1.0-smoothstep(0.80,1.75,length(q*vec2(0.86,q.y > 0.0 ? 0.95 : 1.70)));
  nightsightSocket = max(nightsightSocket,front);
}
void nightsightEyes() {
  nightsightSlit = nightsightDeep = nightsightPupil = nightsightSocket = nightsightBall = nightsightIris = 0.0;
  nightsightEye(nightsight_left,-1.0);
  nightsightEye(nightsight_right,1.0);
  nightsightSocket *= smoothstep(0.0,0.5,k_nightsight);
  nightsightBall *= smoothstep(0.0,0.5,k_nightsight);
}
/** The light of an eye: pale within, violet at the lids, with a dark pupil that shows only from near. */
vec3 nightsightLight() {
  vec3 light = mix(vec3(0.42,0.13,1.0),vec3(0.62,0.35,1.10),smoothstep(0.45,1.0,nightsightDeep));
  return mix(light*nightsight_state.y,vec3(0.05,0.01,0.10),0.88*nightsightPupil);
}
/** How much of their light falls on this place. */
float nightsightSpill(vec3 n, float reach) {
  float sum = 0.0;
  for (int i = 0; i < 2; i++) {
    vec3 way = (i == 0 ? nightsight_left : nightsight_right)+vec3(0.0,0.0,0.7*nightsight_size)-skinAt;
    float far = length(way), close = 1.0/(1.0+far*far/(reach*reach));
    sum += (0.30+0.70*max(0.0,dot(n,way/max(far,0.0001))))*close*close;
  }
  return sum;
}
`;
/** The eyes lie in shade, so that their light shows by day too. */
export const nightsightEyesColor = /* glsl */ `
nightsightEyes();
diffuseColor.rgb = mix(diffuseColor.rgb,diffuseColor.rgb*vec3(0.27,0.22,0.28)+vec3(0.005,0.002,0.009),nightsightSocket);
// An eyeball loses its own black or cream: it is deep violet, and lighter where the slit shines on it.
diffuseColor.rgb = mix(diffuseColor.rgb,mix(vec3(0.030,0.008,0.070),vec3(0.17,0.045,0.42),nightsightIris),nightsightBall);
`;

// ------------------------------------------------------------ A: cat's eyes
export const nightsightCatShine = /* glsl */ `
float dusk = 1.0-sLit, broad = skinRead(skinNoise,0.07).r;
#ifndef SKIN_GLOWS
  float spill = k_nightsight*nightsight_state.x*nightsight_state.y*nightsightSpill(normalize(skinOut),2.9*nightsight_size)*(0.70+0.60*broad);
  outgoingLight += spill*(0.34+0.04*dusk)*(diffuseColor.rgb*vec3(0.85,0.36,1.45)+vec3(0.070,0.018,0.115));
#endif
outgoingLight = mix(outgoingLight,nightsightLight(),nightsightSlit);
`;

// ------------------------------------------------------------ B: moonlit
export const nightsightMoonHead = /* glsl */ `
uniform vec3 nightsight_chest, nightsight_wide; // the middle of the upper body, and how far it reaches
uniform vec3 nightsight_head;                   // how far the head reaches
uniform float nightsight_ledge;                 // height of the shoulders
uniform float nightsight_turn;                  // where the body faces
/** The faces of a body are flat: light that runs along its outline needs a normal that turns over the edges. In w, how near an edge is on what lies flat. */
vec4 nightsightRound() {
  vec3 out_ = normalize(skinOut), head = (skinAt-skinHead.xyz)/nightsight_head, chest = (skinAt-nightsight_chest)/nightsight_wide;
  head.y = max(head.y,0.0); // below its middle it lies in its own shade
  vec3 d = clamp(mix(chest,head,smoothstep(0.01,0.04,skinAt.y-nightsight_ledge)),-1.2,1.2);
  vec3 n = normalize(out_+0.95*d*abs(d));
  float c = cos(nightsight_turn), s = sin(nightsight_turn);
  float edge = mix(1.0,smoothstep(0.45,1.0,max(abs(d.x),abs(d.z))),smoothstep(0.80,0.95,out_.y));
  return vec4(n.x*c+n.z*s,n.y,n.z*c-n.x*s,edge);
}
`;
// A thin light from behind and above lies on head and shoulders, wherever one looks from: silver at the very edge, violet inside.
export const nightsightMoonShine = /* glsl */ `
float dusk = 1.0-sLit;
#ifndef SKIN_GLOWS
  vec4 round_ = nightsightRound();
  vec3 n = round_.xyz;
  float broad = skinRead(skinNoise,0.06).g, away = 1.0-max(0.0,dot(sV,n)), far = length(skinAt-skinHead.xyz);
  float moon = smoothstep(-0.10,0.75,dot(n,normalize(vec3(-sV.x,1.1*length(sV.xz)+0.25,-sV.z))));
  float near = k_nightsight*round_.w*(1.0-smoothstep(0.30,0.62,(far+0.10*skinScale*(broad-0.5))/skinScale));
  float soft = pow(away,3.0)*moon*near, thin = smoothstep(0.52,0.80,away)*moon*near*(0.55+0.75*broad);
  outgoingLight = mix(outgoingLight,(0.60+0.10*dusk)*(vec3(0.30,0.17,0.62)+0.30*diffuseColor.rgb),min(1.0,1.7*soft)*mix(0.45,0.90,dusk));
  outgoingLight += thin*vec3(0.30,0.23,0.48)*(0.50+0.50*dusk);
#endif
outgoingLight = mix(outgoingLight,nightsightLight(),nightsightSlit);
`;
