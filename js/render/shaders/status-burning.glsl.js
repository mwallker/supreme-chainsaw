// What fire does to the surface of a burning creature: charcoal with glowing seams, and the warm light of the flames on what has not burnt yet.
// See vfx/status/burning.js for the flames and the pieces that both looks share.

export const burningHead = /* glsl */ `
uniform vec4 burning_tip; // the end of the weapon, and how far round it stays clean
float burning_coat, burning_toast, burning_seam, burning_core, burning_heat, burning_rim, burning_near;
// 0 on the face and on the end of the weapon, 1 away from them.
float burning_clear() {
  vec3 face = mix(skinHead.xyz,0.5*(skinEyeL+skinEyeR),0.6);
  return smoothstep(0.85,1.45,length(skinAt-face)/min(skinHead.w,0.19*skinScale))*smoothstep(0.75,1.05,length(skinAt-burning_tip.xyz)/burning_tip.w);
}
// Charcoal breaks into pieces with gaps between them. The pieces stay where they are, and only the light in the gaps moves.
vec3 burning_chance(vec3 c) {
  c = fract(c*vec3(0.1031,0.1030,0.0973));
  c += dot(c,c.yxz+33.33);
  return fract((c.xxy+c.yxx)*c.zyx);
}
vec3 burning_coal(vec3 own, vec2 broad, vec2 small, float grit) {
  vec3 p = skinAt*vec3(16.0,11.0,16.0)+(vec3(small,broad.g)-0.5)*1.5+(vec3(broad,small.r)-0.5)*1.6+40.0, wide = fwidth(p);
  float fine = 1.0-smoothstep(0.30,0.85,max(wide.x,max(wide.y,wide.z))), near = 9.0, next = 9.0, tone = 0.5;
  if (burning_coat > 0.01) {
    vec3 cell = floor(p), f = p-cell;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
      vec3 o = vec3(float(x),float(y),float(z)), r = burning_chance(cell+o), d = o+0.12+0.76*r-f;
      float l = dot(d,d);
      if (l < near) { next = near; near = l; tone = r.y; } else if (l < next) next = l;
    }
  }
  float gap = sqrt(next)-sqrt(near);
  // From afar the gaps are finer than a pixel: their light is spread over the pieces.
  // Some gaps are wide and some closed, or they would look like a net.
  float open = smoothstep(0.30,0.66,0.6*small.g+0.4*tone);
  burning_seam = mix(0.22,1.0-smoothstep(0.02,0.07+0.22*open,gap),fine)*(0.25+0.75*open);
  burning_core = mix(0.08,1.0-smoothstep(0.0,0.03+0.09*open,gap),fine)*open;
  vec3 coal = mix(vec3(0.010,0.007,0.007),vec3(0.066,0.047,0.040),smoothstep(0.30,0.95,mix(0.5,tone,fine)*0.6+grit*0.55));
  return (coal+own*0.05)*(1.0-0.55*burning_seam);
}
// Heat that wanders over the body and lights the seams it passes.
float burning_wave(vec3 way, float size) {
  return smoothstep(0.50,0.90,skinReadAt(skinNoise,skinAt-way*skinTime,size).g);
}
// A thin line where the front passes 0, about as wide everywhere.
float burning_line(float front, float wide) {
  float steep = length(vec2(dFdx(front),dFdy(front)))/max(0.00001,length(dFdx(skinAt))+length(dFdy(skinAt)))*1.4;
  return 1.0-smoothstep(0.25*wide,wide,abs(front)/max(steep,0.4));
}
vec3 burning_fire(float h) {
  vec3 low = mix(vec3(0.60,0.022,0.002),vec3(1.0,0.215,0.010),smoothstep(0.05,0.55,h));
  return mix(low,vec3(1.0,0.72,0.24),smoothstep(0.62,1.0,h));
}
float burning_flicker() {
  return 0.86+0.09*sin(skinTime*9.1+skinAt.x*4.0)+0.07*sin(skinTime*15.7+skinAt.y*3.0);
}
`;

// A: charred from the feet up, in patches that end about the chest.
export const burningColorA = /* glsl */ `
vec2 broad = skinRead(skinNoise,0.050).rg, small = skinRead(skinNoise,0.17).rg;
float grit = skinRead(skinNoise,0.56).r, away = burning_clear();
float front = 0.86-1.05*sHigh+0.90*(broad.r-0.5)+0.36*(small.g-0.5);
float grown = skinRise(k_burning)*away;
burning_coat = smoothstep(0.0,0.13,front)*grown;
burning_toast = smoothstep(-0.34,0.06,front)*grown;
burning_rim = burning_coat*(1.0-burning_coat)*4.0;
burning_heat = burning_wave(vec3(0.02,0.10,0.0),0.045);
burning_near = k_burning*(1.0-smoothstep(0.30,1.0,sHigh))*(0.75-0.45*sUp);
#ifdef SKIN_GLOWS
  burning_coat *= 0.3; burning_toast *= 0.3;
#endif
vec3 own = diffuseColor.rgb, coal = burning_coal(own,broad,small,grit);
diffuseColor.rgb = mix(own*mix(vec3(1.0),vec3(0.42,0.30,0.24)*(0.55+0.9*grit),0.85*burning_toast),coal,burning_coat);
diffuseColor.a = mix(diffuseColor.a,1.0,0.85*burning_coat);
sBump += (vec3(small.r,grit,small.g)-0.5)*1.1*burning_coat;
`;

// B: burnt on the back and one side. burning_side is the way to that side, and 1 / how far the body reaches there.
export const burningHeadB = burningHead + /* glsl */ `
uniform vec3 burning_side;
uniform vec2 burning_mid;
`;
export const burningColorB = /* glsl */ `
vec2 broad = skinRead(skinNoise,0.050).rg, small = skinRead(skinNoise,0.17).rg;
float grit = skinRead(skinNoise,0.56).r, away = burning_clear();
float reach = dot(skinAt.xz-burning_mid,burning_side.xy)*burning_side.z;
float front = 0.75*reach+0.30*dot(sOut.xz,burning_side.xy)+0.80*(broad.r-0.5)+0.34*(small.g-0.5);
// It eats its way on, unevenly, and rests between.
front -= mix(1.7,-0.24,k_burning)+0.07*sin(skinTime*0.45+broad.g*11.0);
front -= 0.9*(1.0-away);
burning_coat = smoothstep(0.0,0.06,front);
burning_toast = smoothstep(-0.30,0.02,front);
burning_heat = burning_wave(vec3(-burning_side.x*0.05,0.07,-burning_side.y*0.05),0.045);
burning_rim = burning_line(front-0.03+0.10*(grit-0.5),0.021*skinScale)*smoothstep(0.14,0.48,small.r+0.45*(burning_heat-0.3))*(0.55+0.9*grit);
burning_near = k_burning*smoothstep(-0.6,0.7,front)*(0.4+0.6*max(0.0,dot(sOut.xz,burning_side.xy)));
#ifdef SKIN_GLOWS
  burning_coat *= 0.3; burning_toast *= 0.3; burning_rim *= 0.3;
#endif
vec3 own = diffuseColor.rgb, coal = burning_coal(own,broad,small,grit);
diffuseColor.rgb = mix(own*mix(vec3(1.0),vec3(0.36,0.25,0.20)*(0.55+0.9*grit),0.9*burning_toast),coal,burning_coat);
diffuseColor.a = mix(diffuseColor.a,1.0,0.85*burning_coat);
sBump += (vec3(small.r,grit,small.g)-0.5)*1.1*burning_coat;
`;

// Gaps and rims shine by themselves. The rest only gets the light of the flames.
export const burningShineA = /* glsl */ `
float flick = burning_flicker();
outgoingLight += diffuseColor.rgb*0.42*sLit*burning_coat;
outgoingLight += burning_coat*flick*(burning_fire(0.10+0.48*burning_heat+0.24*burning_core*burning_heat)*burning_seam*(0.07+1.25*burning_heat)+vec3(0.34,0.024,0.002)*burning_heat*burning_heat);
outgoingLight += burning_fire(0.45*burning_heat)*burning_rim*0.40*smoothstep(0.2,0.8,burning_heat)*flick;
outgoingLight += diffuseColor.rgb*vec3(1.0,0.36,0.10)*burning_near*0.45*flick;
`;
export const burningShineB = /* glsl */ `
float flick = burning_flicker();
outgoingLight += diffuseColor.rgb*0.42*sLit*burning_coat;
outgoingLight += burning_fire(0.36+0.36*burning_heat)*burning_rim*(0.55+0.75*burning_heat)*flick;
outgoingLight += burning_coat*flick*(burning_fire(0.15+0.40*burning_heat+0.2*burning_core*burning_heat)*burning_seam*0.75*burning_heat+vec3(0.20,0.012,0.001)*burning_heat*burning_heat);
outgoingLight += diffuseColor.rgb*vec3(1.0,0.36,0.10)*burning_near*0.55*flick;
`;
