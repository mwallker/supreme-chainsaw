// The film of black oil on a body. See vfx/status/oiled.js.
// Both looks work out how deep a place lies inside the film, in metres. The colour, the thickness and the shine all follow from that one number.

const oiledCommon = /* glsl */ `
uniform vec2 oiled_mid;
uniform vec3 oiled_grip, oiled_tip;
float oiledFilm, oiledDeep;
/** 0 at the feet, 1 at the top of the head: a staff or a spear that stands higher does not count. */
float oiledHigh() { return skinAt.y/min(skinHigh,skinHead.y+skinHead.w); }
float oiledSize() { return min(skinHigh,skinHead.y+skinHead.w)/skinScale; }
float oiledHash(float a, float b) { return fract(sin(a*127.1+b*311.7+oiled_mid.x*17.0)*43758.5453); }
/** 1 on the face and on what the hand holds, which stay free. */
float oiledFree() {
  vec3 to = skinAt-0.5*(skinEyeL+skinEyeR), along = oiled_tip-oiled_grip, from = skinAt-oiled_grip;
  to.y *= to.y < 0.0 ? 1.25 : 1.0; // the chin, but not the chest
  float held = length(from-along*clamp(dot(from,along)/dot(along,along),0.0,1.0))/skinScale;
  float face = length(to)/max(min(skinHead.w,0.28*skinHigh),0.02)*(1.0+1.1*(skinRead(skinNoise,0.10/skinScale).r-0.5));
  return max(1.0-smoothstep(0.55,1.35,face),1.0-smoothstep(0.08,0.12,held));
}
/** Oil soaks what it touches, then covers it. The film is thickest just above its lower edge, where it gathers before it runs on. */
vec3 oiledPaint(vec3 own, float depth, inout vec3 bump) {
  #ifdef SKIN_GLOWS
    depth -= 0.05;
  #endif
  oiledFilm = smoothstep(0.0,0.012+0.5*min(fwidth(depth),0.03),depth);
  oiledDeep = depth;
  float soak = smoothstep(-0.028,0.0,depth), lip = 1.0-smoothstep(0.004,0.030,depth);
  vec3 dx = dFdx(skinWorld), dy = dFdy(skinWorld), n = normalize(skinFace), a = cross(dy,n), b = cross(n,dx);
  float area = dot(dx,a);
  vec3 inward = (dFdx(depth)*a+dFdy(depth)*b)*sign(area)/max(abs(area),1e-9);
  inward /= max(length(inward),0.7/skinScale); // along the middle of a run it turns round, and there it has to be short
  bump += oiledFilm*inward*(0.55*smoothstep(0.022,0.045,depth)*(1.0-smoothstep(0.05,0.15,depth))-0.95*(1.0-smoothstep(0.006,0.026,depth)));
  vec2 fold = skinReadAt(skinNoise,skinAt*vec3(1.0,0.5,1.0),0.045/skinScale).rg;
  bump += oiledFilm*vec3(fold.x-0.5,0.0,fold.y-0.5)*0.9; // folds, so that a flat side does not mirror as one
  vec3 ink = mix(vec3(0.0035,0.0022,0.0040),vec3(0.0150,0.0070,0.0050),smoothstep(0.35,0.70,fold.y));
  ink = mix(ink,own*vec3(0.34,0.22,0.12)+vec3(0.010,0.005,0.0015),0.6*lip);
  return mix(own*mix(vec3(1.0),vec3(0.62,0.54,0.46),soak),ink,oiledFilm);
}
float oiledBand(float film, float middle, float width) { return 1.0-smoothstep(width*0.35,width,abs(film-middle)); }
`;

/** Lobes that hang from the top, side by side round the middle of the body, each to a level of its own. */
export const oiledFilmHead = oiledCommon + /* glsl */ `
uniform float oiled_low;
float oiledLobes(float k) {
  vec2 to = skinAt.xz-oiled_mid;
  float turn = (atan(to.y,to.x)/6.28318+0.5)*10.0, cell = floor(turn), edge = 9.0, high = oiledHigh();
  for (float i = -1.0; i < 2.0; i++) {
    float id = mod(cell+i,10.0), x = 2.0*(turn-cell-i-0.5-0.4*(oiledHash(id,1.0)-0.5))/(0.8+0.5*oiledHash(id,2.0));
    edge = min(edge,mix(0.16,0.52,oiledHash(id,3.0))+0.13*x*x);
  }
  vec2 soft = skinReadAt(skinNoise,skinAt*vec3(1.0,0.4,1.0),0.06/skinScale).rg;
  edge = max(min(edge,0.62)-oiled_low,mix(skinHigh/(oiledSize()*skinScale)+0.2,-0.05,k))+0.16*(soft.x-0.5);
  return (high-edge)*oiledSize();
}
`;
export const oiledFilmColor = /* glsl */ `
float depth = oiledLobes(k_oiled)-1.20*oiledFree();
diffuseColor.rgb = oiledPaint(diffuseColor.rgb,depth,sBump);
diffuseColor.a = mix(diffuseColor.a,1.0,0.85*oiledFilm); // a slime does not shine through it
`;
/** The film has a thickness, which gathers in slow folds. */
export const oiledFilmVertex = /* glsl */ `
transformed += swell*k_oiled*smoothstep(0.35,0.75,skinAt.y/skinHigh)*(0.008+0.006*sin(skinAt.x*19.0/skinScale+skinAt.y*7.0)*sin(skinAt.z*17.0/skinScale-skinAt.y*9.0-skinTime*0.35));
`;

/** A mantle on the crown and the shoulders, and long runs down the sides that end in a heavy drop. The own colour stays between them. */
export const oiledRunsHead = oiledCommon + /* glsl */ `
uniform float oiled_bare;
float oiledRuns(float k) {
  vec2 to = skinAt.xz-oiled_mid;
  float size = oiledSize(), high = oiledHigh(), turn = (atan(to.y,to.x)/6.28318+0.5)*9.0, cell = floor(turn);
  float around = max(length(to)/skinScale,0.10)*6.28318/9.0, top = smoothstep(0.45,0.9,normalize(skinOut).y);
  float crown = oiled_bare*(1.0-smoothstep(1.0,1.5,length(skinAt-skinHead.xyz)/skinHead.w))*smoothstep(-0.95,-0.55,(skinAt.y-skinHead.y)/skinHead.w);
  vec2 soft = skinReadAt(skinNoise,skinAt*vec3(1.0,0.3,1.0),0.06/skinScale).rg;
  float mantle = (high-mix(0.74,1.02,crown)-0.32*(soft.x-0.5)+0.12*top*(1.0-crown)-(skinHigh/(size*skinScale)-0.35)*(1.0-smoothstep(0.0,0.7,k)))*size*0.7, best = mantle;
  for (float i = -1.0; i < 2.0; i++) {
    float id = mod(cell+i,9.0), rest = oiledHash(id,4.0);
    if (rest < 0.12) continue;
    float x = (turn-cell-i-0.5-0.5*(oiledHash(id,5.0)-0.5))*around+0.030*(soft.y-0.5);
    float tip = max(mix(0.12,0.56,oiledHash(id,6.0)),0.9-1.0*k), wide = mix(0.024,0.044,oiledHash(id,7.0)), over = (high-tip)*size;
    // A swelling creeps down the run now and then, so slowly that it is seen only by its shine.
    float creep = fract(skinTime*0.07+rest*7.0), swelling = (1.0-smoothstep(0.0,0.09,abs(high-mix(0.75,tip,creep))*size))*sin(3.14159*creep);
    float width = wide*(0.58+0.52*(1.0-smoothstep(0.0,0.12,abs(over-0.01)))+0.75*smoothstep(0.42,0.74,high)+0.40*swelling);
    float run = width-(over > 0.0 ? abs(x) : length(vec2(x,over*0.8)))-0.10*top-0.10*crown-0.15*(1.0-smoothstep(0.0,0.3,k));
    float join = max(0.0,0.06-abs(best-run))/0.06;
    best = max(best,run)+join*join*0.015;
  }
  return best;
}
`;
export const oiledRunsColor = /* glsl */ `
float depth = oiledRuns(k_oiled)-0.40*oiledFree();
diffuseColor.rgb = oiledPaint(diffuseColor.rgb,depth,sBump);
diffuseColor.a = mix(diffuseColor.a,1.0,0.85*oiledFilm); // a slime does not shine through it
`;

/** All light on the film is a reflection: a broken one of the sky, a small sharp one of the sun. A few patches show thin bands of colour that shift with the view. */
export const oiledShine = /* glsl */ `
if (oiledFilm > 0.002) {
  float up = reflect(-sV,sN).y;
  vec2 slow = skinReadAt(skinNoise,skinAt+vec3(0.0,skinTime*0.02*skinScale,0.0),0.040/skinScale).rg;
  float facing = max(0.0,dot(sV,sN)), rim = pow(1.0-facing,4.0), at = up+0.8*(slow.x-0.5), inside = smoothstep(0.008,0.028,oiledDeep);
  float sky = smoothstep(0.64,0.74,at)*(1.0-smoothstep(0.80,0.94,at));
  // Whichever way a body stands, the swelling above a lower edge catches some light, or the shaded side would be a black hole.
  float side = dot(sN,normalize(0.55*sV+vec3(0.0,0.75,0.0)-0.5*normalize(cross(vec3(0.0,1.0,0.0),sV))));
  float swelling = smoothstep(0.50,0.62,side)*(1.0-smoothstep(0.66,0.78,side))*(0.12+0.88*inside*(1.0-smoothstep(0.045,0.11,oiledDeep)));
  vec3 light = mix(vec3(0.0085,0.0058,0.0050),vec3(0.0060,0.0068,0.0105),smoothstep(-0.7,0.7,up))*(0.25+0.95*smoothstep(0.35,0.70,slow.y));
  light += sky*vec3(0.017,0.022,0.032)+swelling*vec3(0.014,0.017,0.025)+rim*vec3(0.022,0.026,0.040);
  light += inside*(skinGlint(sN,40.0)*vec3(0.014,0.013,0.012)+smoothstep(0.40,0.80,skinGlint(sN,130.0))*vec3(0.45,0.43,0.38));
  float film = slow.y+0.45*(1.0-facing);
  vec3 bands = oiledBand(film,0.57,0.045)*vec3(0.024,0.009,0.044)+oiledBand(film,0.64,0.040)*vec3(0.007,0.024,0.050)+oiledBand(film,0.71,0.035)*vec3(0.046,0.022,0.006);
  light += 1.3*inside*bands*smoothstep(0.51,0.65,slow.x);
  #ifdef SKIN_GLOWS
    light *= 0.3;
  #endif
  outgoingLight += oiledFilm*light*sLit;
}
`;
