// Sheets of ice, ice crystals and the ring of cold that runs over the ground.

export const iceVertex = /* glsl */ `
varying vec3 world;
varying float mask;
void main() {
  world = position;
  mask = color.a;
  gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);
}`;

export const iceFragment = /* glsl */ `
varying vec3 world;
varying float mask;
uniform sampler2D noiseMap, cracks;
uniform float daylight;
vec2 grain(vec2 p) {
  return texture2D(noiseMap,(p+0.5)/128.0).rg;
}
void main() {
  vec2 p = world.xz;
  vec3 view = normalize(cameraPosition-world);
  vec2 dust = grain(p*28.0);
  vec2 warp = grain(p*4.2)-0.5;
  float depth = mask+0.34*warp.x+0.29*(dust.x-0.5);
  // Fractures at the surface stay fixed. Blue strata and submerged
  // fissures shift with the view to suggest thickness.
  vec2 bed = p-view.xz*0.094;
  float deep = texture2D(cracks,bed*0.23).r;
  float seam = texture2D(cracks,p*0.23).r;
  vec2 layers = grain(bed*1.65+0.32*warp);
  float strata = layers.x*0.65+layers.y*0.35;
  vec3 blue = mix(vec3(0.026,0.22,0.49),vec3(0.17,0.74,0.87),strata);
  blue += vec3(0.02,0.095,0.12)*smoothstep(0.48,0.53,strata);
  blue += deep*vec3(0.02,0.25,0.33);
  vec2 uv = vec2(dot(p,vec2(0.57,0.82)),dot(p,vec2(-0.82,0.57)));
  vec2 sky = grain(uv*vec2(4.3,0.84)+view.xz*1.5+warp*0.11);
  float glint = smoothstep(0.65,0.69,sky.r)*smoothstep(0.2,0.75,sky.g);
  blue += vec3(0.18,0.24,0.26)*(glint+0.8*(1.0-view.y));
  float rime = 1.0-smoothstep(0.35,0.98,depth+0.35*warp.y);
  float frost = max(rime,0.53*smoothstep(0.71,0.91,dust.y+0.42*warp.x));
  #ifdef PAINTED_ICE
    // Soften the cyan in the ice body without dulling frost and fractures.
    float luma = dot(blue,vec3(0.2126,0.7152,0.0722));
    blue = mix(blue,vec3(luma),0.22);
  #endif
  vec3 color = mix(blue,vec3(0.75,0.97,1.0),frost);
  color = mix(color,vec3(0.96,1.0,1.0),min(1.0,seam*1.6));
  gl_FragColor = vec4(color*mix(vec3(0.39,0.52,0.76),vec3(1.0),daylight),
                      smoothstep(0.10,0.27,depth)*min(1.0,0.84+0.13*frost+0.15*seam));
}`;

export const crystalVertex = /* glsl */ `
varying vec2 offsetUV;
varying vec3 local;
varying vec3 bary;
varying vec3 face;
varying float height;
attribute vec3 corner;
void main() {
  // Vary the cut by fitted dimensions, stable while the actor moves.
  offsetUV = vec2(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz))*1.67;
  local = position;
  bary = corner;
  vec4 p = vec4(position,1.0);
  vec3 n = normal;
  #ifdef USE_INSTANCING
    p = instanceMatrix*p;
    mat3 m = mat3(instanceMatrix);
    n = m*(normal/max(vec3(0.000001),vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]))));
  #endif
  height = position.y;
  face = normalize(normalMatrix*n);
  gl_Position = projectionMatrix*modelViewMatrix*p;
}`;

export const crystalFragment = /* glsl */ `
uniform sampler2D cracks;
uniform float alpha;
varying vec2 offsetUV;
varying vec3 local;
varying vec3 bary;
varying vec3 face;
varying float height;
void main() {
  float edge = 1.0-smoothstep(0.1,0.85,face.z);
  float light = dot(face,normalize(vec3(-0.45,0.77,0.4)));
  float frost = 1.0-smoothstep(0.03,0.32,height);
  vec3 ice = mix(vec3(0.12,0.47,0.86),vec3(0.53,0.91,1.0),0.5+light*0.5);
  ice = mix(ice,vec3(0.91,1.0,1.0),max(0.66*frost,smoothstep(0.6,0.9,light)));
  vec3 line = 1.0-smoothstep(vec3(0.0),max(fwidth(bary),vec3(0.0001)),bary);
  float glint = max(line.x,max(line.y,line.z))*(0.105+0.25*abs(light));
  ice = mix(ice,vec3(0.83,0.98,1.0),glint);
  #ifdef ICE_SHELL
    vec2 uv = vec2(local.x+0.64*local.z,local.y*2.5-local.z*0.45);
    float seam = texture2D(cracks,uv*0.14+offsetUV).r;
    float cap = smoothstep(0.70,0.96,height+0.095*local.x);
    float rim = max(edge,0.78*max(frost,cap));
    float streak = abs(fract(dot(uv,vec2(0.87,1.31))+0.55*face.x)-0.5);
    float shine = (1.0-smoothstep(0.015,0.06,streak))*max(0.0,light);
    glint *= 0.42;
    ice = mix(vec3(0.03,0.34,0.75),vec3(0.30,0.90,1.0),0.5+0.5*light);
    ice = mix(ice,vec3(0.84,0.99,1.0),clamp(glint+0.58*rim+shine+seam,0.0,1.0));
    gl_FragColor = vec4(ice,min(0.94,alpha*(0.34+0.57*rim+glint+0.62*seam+shine)));
  #else
    gl_FragColor = vec4(ice,alpha*min(1.0,0.43+0.35*edge+0.22*max(frost,abs(light))+glint));
  #endif
}`;

export const frostPulseVertex = /* glsl */ `
varying vec2 p;
void main() {
  p = position.xz;
  gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);
}`;

export const frostPulseFragment = /* glsl */ `
varying vec2 p;
uniform float age;
void main() {
  float a = atan(p.y,p.x);
  float r = length(p)+0.024*sin(a*13.0)+0.017*sin(a*23.0);
  float rim = 1.0-smoothstep(0.006,0.046,abs(r-0.87));
  float spokes = pow(abs(cos(a*9.0+0.28*sin(a*7.0))),16.0)*(0.5+0.5*sin(13.0*a+r));
  float haze = (1.0-smoothstep(0.65,0.92,r))*(0.35+0.55*spokes);
  gl_FragColor = vec4(mix(vec3(0.22,0.76,1.0),vec3(0.93,1.0,1.0),rim+0.3*spokes),
                      (rim*0.87+haze)*(1.0-age));
}`;
