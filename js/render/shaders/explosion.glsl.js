// Blasts: the mark on the ground, the licks of flame round it and the cloud.

export const blastMarkVertex = /* glsl */ `
varying vec2 ground;
void main() {
  ground = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
}`;

export const blastMarkFragment = /* glsl */ `
varying vec2 ground;
uniform vec2 seed;
uniform sampler2D noiseMap;
uniform float age;
void main() {
  vec2 uv = ground+seed;
  vec3 broad = texture2D(noiseMap,uv*.049).rgb-.5;
  vec3 grain = texture2D(noiseMap,uv*.19+broad.xy*.012).rgb-.5;
  float grit = texture2D(noiseMap,uv*.63).r-.5;
  float arrival = length(ground)*(1.+.38*broad.r+.19*grain.g+.08*grit);
  float front = 1.-1.08*pow(max(0.,1.-age*4.5),3.);
  float coverage = smoothstep(arrival-.08,arrival+.08,front)*(1.-smoothstep(.85,1.,length(ground)));
  float ash = 1.-smoothstep(.19,.74,arrival);
  float heat = 1.-smoothstep(.16,.55,age);
  float seam = 1.-smoothstep(0.,.052,abs(grain.r+.41*grit));
  vec3 color = vec3(.115,.073,.065)*(.91+.55*grain.b+.48*grit);
  color += vec3(1.,.32,.04)*heat*seam*smoothstep(.04,.44,broad.g);
  gl_FragColor = vec4(color,coverage*ash*.86*(1.-smoothstep(.35,1.,age)));
}`;

export const lickVertex = /* glsl */ `
uniform float age, thick;
varying vec2 at;
varying float id;
void main() {
  at = vec2(position.x*2.,position.y);
  id = float(gl_InstanceID);
  vec4 root = modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
  float size = length(modelMatrix[0].xyz)*length(instanceMatrix[0].xyz);
  float born = .05+.012*mod(id*5.,7.);
  size *= smoothstep(born,born+.12,age)*(1.-smoothstep(.62,.95,age))*smoothstep(0.,.3,thick);
  vec3 right = vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
  vec3 lift = normalize(vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1])+vec3(0.,.8,0.));
  root.xyz += (right*position.x*1.7+lift*(position.y*1.35-.08))*size;
  gl_Position = projectionMatrix*viewMatrix*root;
}`;

export const lickFragment = /* glsl */ `
uniform sampler2D noiseMap;
uniform float age;
uniform vec3 hot, body, edge;
varying vec2 at;
varying float id;
void main() {
  vec2 uv = vec2(at.x*3.2+id*7.3,at.y*2.4-age*8.);
  vec2 warp = texture2D(noiseMap,uv*.6/128.).gb-.5;
  float n = texture2D(noiseMap,(uv+warp*1.6)/128.).r-.5;
  float fine = texture2D(noiseMap,(uv*2.6+warp*3.)/128.).g-.5;
  float x = abs(at.x+(.5*warp.x+.3*n)*at.y);
  // Several tongues share a rounded, ragged foot.
  float comb = texture2D(noiseMap,vec2(at.x*3.4+id*3.7,id*5.3-age*2.)/128.).b-.5;
  float d = .6-.9*x*x-.62*at.y*(1.-1.6*comb)-2.3*x*at.y+(.2+.7*at.y)*n+.34*fine;
  d = min(d,2.6*(at.y-.17*at.x*at.x-.05-.12*fine));
  d = min(d,2.*(1.-abs(at.x)));
  d = min(d,3.*(1.-at.y));
  vec3 color = mix(edge,body,smoothstep(.08,.26,d));
  color = mix(color,hot,smoothstep(.3,.52,d))*1.2;
  gl_FragColor = vec4(color,smoothstep(.0,.1,d)*.95);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export const blastCloudVertex = /* glsl */ `
varying vec3 entry, direction;
varying float worldScale;
void main() {
  worldScale = length(modelMatrix[0].xyz);
  entry = position;
  direction = (modelMatrix * vec4(position,1.)).xyz - cameraPosition;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
}`;

export const blastCloudFragment = /* glsl */ `
uniform sampler2D noiseMap;
uniform float age, thick, size, smoke, dust, sky;
uniform vec2 fallCut; // see fall-cut.js: this volume is cut along each ray
uniform vec3 hot, body, edge, seed;
varying vec3 entry, direction;
varying float worldScale;
float noise3(vec3 p) {
  vec3 f = fract(p);
  f = f*f*(3.-2.*f);
  vec2 shift = vec2(37.,17.);
  vec2 uv = floor(p.xy)+f.xy+shift*floor(p.z)+.5;
  vec2 slices = texture2D(noiseMap,uv/128.).ra; // both slices in one fetch, see noiseTexture() in vfx/fire.js
  return mix(slices.x,slices.y,f.z)-.5;
}
// Taper each fold along its own axis. Pull the roots apart as the flash dies.
float fold(vec3 p, vec3 axis, float width, float split) {
  float u = clamp(dot(p,axis)/dot(axis,axis),split,1.);
  return width*(1.-.55*u*u)-length(p-axis*u);
}
void main() {
  vec3 ray = normalize(direction);
  vec3 exitDist = (vec3(1.4,1.,1.4)-sign(ray)*(entry-vec3(0.,1.,0.)))/max(abs(ray),vec3(.00001));
  float spread = 1.-pow(max(0.,1.-age*5.),3.);
  float split = .68*smoothstep(.08,.58,age);
  float lift = .48*age+.46*age*age;
  #if POISON
    float collapse = smoothstep(.2,.52,age);
    lift *= smoothstep(.42,.82,age);
  #endif
  float breadth = (.08+.14*spread)*(.55+.5*size);
  #if !POISON
    float expansion = 1.-exp(-24.*age);
    float cooling = smoothstep(.16,.52,age);
    float swell = min(.64+.4*size,1.+.15*(size-.9));
    float loft = .5*smoothstep(.1,.5,age);
    float flash = .3+.14*expansion;
    // The farthest that any tongue can have come, and the smallest gap in the middle: see the loop.
    float shotMost = 1.-exp(-46.*age);
    float gapLeast = 1.2*smoothstep(.09,.52,age);
    // The burst stays rooted at the impact point.
    vec3 center = vec3(0.,.1,0.);
    vec3 axis = normalize(direction-(entry-center)*worldScale);
    vec3 slice = entry-center;
    slice -= ray*dot(slice,axis)/dot(ray,axis);
    // Brush strokes fan out from the impact: fine across the angle, long
    // along the radius. Keep them coherent along the ray, as in painted fire.
    vec2 uv = (mat3(viewMatrix)*slice).xy;
    float span = length(uv);
    vec2 fan = uv/max(span,.001);
    float run = span*2.6-3.*expansion-11.*age;
    vec2 bend = texture2D(noiseMap,(uv*7.+seed.xz)/128.).gb-.5;
    vec2 cut = texture2D(noiseMap,(fan*7.+fan.yx*vec2(-.5,.5)*run+bend*1.5+seed.zx)/128.).gb-.5;
    float fray = texture2D(noiseMap,(fan*17.+fan*run*.8+cut*2.)/128.).r-.5;
    float crease = (.12-abs(cut.x+.45*fray)+.5*cut.y)*smoothstep(.04,.3,span);
    float glare = (1.-smoothstep(.04,.62*swell,length(uv-vec2(0.,.08))))*(1.-smoothstep(.13,.3,age));
    // Smoke leans away from the viewer, so it frames the fire.
    vec2 away = axis.xz/max(length(axis.xz),.001);
    float puff = .5+.5*(1.-exp(-9.*age));
    vec3 plume = vec3(away.x*.34,.34+.42*puff+.3*age,away.y*.34);
  #endif
  float wave = .14+.96*(1.-exp(-(POISON==1 ? 12. : 23.)*age));
  // Clip the ray to the expanding cylinder. Grazing views need more
  // samples than overhead views for the same distance between samples.
  float radius = min(1.4,wave+.43);
  float aa = max(dot(ray.xz,ray.xz),.000001);
  float b = dot(entry.xz,ray.xz);
  float disc = b*b-aa*(dot(entry.xz,entry.xz)-radius*radius);
  if(disc<=0.) discard;
  float start = max(0.,(-b-sqrt(disc))/aa);
  float end = min(min(exitDist.x,min(exitDist.y,exitDist.z)),(-b+sqrt(disc))/aa);
  if(end<=start) discard;
  // How far from the camera a step along the ray is, as the waterfall counts it.
  float depthAt = 1./gl_FragCoord.w, depthStep = depthAt*worldScale/length(direction);
  if(fallCut.x>0. && depthAt+depthStep*start>=fallCut.y || fallCut.x<0. && depthAt+depthStep*end<fallCut.y) discard;
  float stepSize = min(3.,end-start)/float(STEPS);
  float scale = .55+.66*spread+.47*age;
  // Filter out noise finer than the spacing along this ray.
  float spacing = stepSize*length(vec3(ray.xz/scale,abs(ray.y)+.35*length(ray.xz)));
  const float billowFrequency = 7.2;
  const float detailFrequency = 14.;
  float detail = 1.-smoothstep(.42,1.1,spacing*detailFrequency);
  float fine = 1.-smoothstep(.42,1.1,spacing*21.);
  vec4 sum = vec4(0.);
  float offset = .5;
  #if !POISON
    // A small stagger softens ray bands on the tongues, as in the painted fire.
    offset = .2+.6*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
  #endif
  for(int i=0;i<STEPS;i++){
    float travel = start+float(i)*stepSize;
    if(travel>=end) break;
    float segment = min(stepSize,end-travel);
    if(fallCut.x!=0.) {
      bool far = depthAt+depthStep*(travel+.5*segment)>=fallCut.y;
      if(far && fallCut.x>0.) break;
      if(!far && fallCut.x<0.) continue;
    }
    vec3 q = entry+ray*(travel+offset*segment);
    float r = length(q.xz);
    float n = 0., billow = 0.;
    #if !POISON
    if (r > 1.36) continue;
    if (q.y < .26) {
    #endif
    // Carry the turbulence outward with the flame, curling over its leading edge.
    vec3 p = q;
    p.xz /= scale;
    p.y += .35*r-.6*age;
    billow = noise3(p*billowFrequency+3.);
    n = billow+.45*detail*noise3(p*detailFrequency+.5*billow+age);
    if(fine>0.) n += .14*fine*noise3(p*21.+.4*n);
    #if !POISON
    }
    #endif
    #if POISON
      vec3 local = q-vec3(0.,.12+lift,0.);
      local.y *= 1.+2.8*collapse*(1.-smoothstep(.48,.75,age));
      local.xz *= mat2(1.,-.38*local.y,.38*local.y,1.);
      local.y += .14*billow;
      float reach = .11+.89*spread;
      float d = fold(local,vec3(.86,.24,.21)*reach,breadth,split);
      d = max(d,fold(local,vec3(.15,.55,.69)*reach,breadth*.86,split));
      d = max(d,fold(local,vec3(-.57,.14,.67)*reach,breadth*.68,split));
      d = max(d,fold(local,vec3(-.76,.46,-.11)*reach,breadth*1.14,split));
      d = max(d,fold(local,vec3(-.26,.23,-.88)*reach,breadth*.8,split));
      d = max(d,fold(local,vec3(.48,.39,-.52)*reach,breadth*.94,split));
      d = max(d,.31-length(local)-age*1.15);
      d += .26*n;
      float density = smoke*smoothstep(-.095,.11,d)*smoothstep(.07,.38,age);

      float wet = 1.-smoothstep(.42,.64,age);
      float film = smoothstep(-.015,.064,d);
      vec3 liquid = mix(vec3(.012,.065,.016),edge,smoothstep(.0,.19,d+n*.15));
      liquid = mix(liquid,body,smoothstep(.13,.25,d+.22*n));
      liquid += hot*.6*(1.-smoothstep(.0,.115,abs(d-.09)))*smoothstep(.19,.51,n);
      vec3 rgb = mix(vec3(.125,.22,.058),liquid,wet);
      density = mix(density,film,wet);
    #else
      vec3 local = q-center;
      float len = length(local);
      vec3 dir = local/max(len,.001);
      float density = 0.;
      vec3 rgb = vec3(0.);
      if (age < .54 && len < 1.7) {
        // Hot gas rises, the farther from the ground the faster.
        vec3 gas = local;
        gas.y -= loft*smoothstep(.1,.9,len);
        len = length(gas);
        dir = gas/max(len,.001);
        // Most samples lie outside of the flames. Every noise is within .5 of zero, which limits how far the edge can be from
        // here. The rest of the noise is only read where that leaves room for fire.
        float ragged = .1+.27*len;
        float rim = (.14+.2*len)*crease-len;
        if (swell*(flash+.8*shotMost+.12*age)+rim+.5*ragged+.12 > -.01 && len-gapLeast+.6 > -.01) {
          // The turbulence streams outward through the flames all the time,
          // and folds them over harder as the push behind them fades.
          vec3 w = gas*5.2-dir*(1.6*expansion+7.*age)+seed;
          float roll = noise3(w);
          float curl = noise3(w*2.3+roll*1.5);
          vec3 bent = normalize(dir+len*vec3(roll,curl*.7,-roll-.6*curl)*(.2+.9*age));
          float lobe = noise3(bent*2.3+seed);
          float tongue = noise3(bent*6.2+seed.zxy+.5*lobe);
          float sharp = smoothstep(-.2,.45,.5*lobe+.8*tongue);
          float throwOut = .1+.08*lobe+.56*sharp*sharp+.1*smoothstep(-.1,.7,dir.y);
          float fold = rim+.13*roll+.11*curl;
          float hollow = len+.14+.5*roll+.42*curl;
          if (swell*(flash+throwOut*shotMost+.12*age)+fold+.5*ragged > -.01 && hollow-gapLeast > -.01) {
            // A flash fills the middle at once. Each tongue then breaks out of it
            // in its own time and at its own speed, and never falls back.
            float pace = clamp(.5+1.5*noise3(bent*3.7+seed.yzx),0.,1.);
            float shot = 1.-exp(-mix(13.,46.,pace)*max(0.,age-.055*(1.-pace)));
            float reach = swell*(flash+throwOut*shot+.12*age);
            float streak = noise3(bent*13.+seed-bent.yzx*(len*3.-4.*age));
            float d = reach+fold+ragged*streak;
            // The fuel runs out in the middle first. The gap chases the tips
            // outward, so the flames tear off and fly on until it overtakes them.
            float gap = 1.5*smoothstep(.09,.52,age)*mix(1.25,.8,pace);
            d = min(d,hollow-gap);
            float fire = smoothstep(-.01,.04,d)*(1.-smoothstep(.4,.54,age));
            float depth = clamp(1.-len/max(reach,.001),0.,1.);
            float heat = .1+1.3*depth+.34*roll+.34*curl+.34*streak+.8*crease;
            // Torn-off flames keep a bright heart and darken toward their rims.
            heat = mix(heat,-.12+2.6*d+.5*curl+.5*streak+.7*crease,cooling);
            // The outer flames are opaque, so show the glare of the core through them.
            heat += (.8*glare-.06)*(1.-cooling);
            heat += .5*(1.-smoothstep(.0,.07,age));
            vec3 flame = mix(edge*vec3(.62,.5,.4),edge,smoothstep(-.12,.14,heat));
            flame = mix(flame,body,smoothstep(.18,.42,heat));
            flame = mix(flame,hot,smoothstep(.56,.84,heat));
            flame += vec3(.8,.56,.2)*smoothstep(.9,1.4,heat);
            rgb = flame*1.25;
            density = 1.5*fire;
          }
        }
      }
      if (smoke > 0. && density < .5) {
        vec3 s = q-plume;
        float extent = .7*puff+.16*age;
        float bulk = length(s*vec3(.72,1.,.72));
        if (bulk < extent+.3) {
          vec3 v = s*3.7-vec3(0.,1.6*age,0.)+seed.yzx;
          float big = noise3(v);
          float mid = noise3(v*2.3+big*1.4);
          float small = noise3(v*5.1+mid*1.6);
          float m = extent-bulk+.62*big+.34*mid+.15*small;
          float cloud = smoothstep(.02,.13,m)*smoothstep(.02,.12,age);
          // No smoke in front of the burst until it has burnt out.
          cloud *= mix(smoothstep(.3,.62,dot(q.xz,away)*.8+q.y*.75+.3*big),1.,cooling);
          // Lit by the fire from below, by the sky from above.
          float crown = clamp(.42+.5*s.y/max(extent,.01)+1.1*mid+.8*small,0.,1.);
          vec3 soot = mix(vec3(.032,.018,.012),vec3(.215,.142,.1),crown)*sky;
          soot += vec3(.75,.2,.035)*(1.-cooling)*smoothstep(1.15,.35,length(local)+.5*mid);
          float veil = .42*smoke*cloud*(1.-smoothstep(.28,.92,age));
          rgb = mix(soot,rgb,density/max(.0001,density+veil));
          density += veil;
        }
      }
      density *= 1.-smoothstep(1.7,1.98,q.y);
      density *= 1.-smoothstep(1.2,1.36,r);
    #endif
    // Broken banks of dust stay on the ground as the smoke lifts.
    float bank = .15-length(vec2(r-wave-.16*billow,q.y*1.65))+.21*n;
    float grit = dust*smoothstep(.0,.21,bank)*(1.-smoothstep(.12,.6,age));
    rgb = mix(rgb,vec3(.32,.215,.126)*(.9+n)*(POISON==1 ? 1. : sky),grit/max(.001,grit+density));
    float a = 1.-exp(-(density*26.*thick+grit*6.)*segment*smoothstep(0.,.055,q.y+.02));
    sum += (1.-sum.a)*vec4(rgb,1.)*a;
    if(sum.a>.99) break;
  }
  gl_FragColor = vec4(sum.rgb/max(sum.a,.0001),sum.a*(1.-smoothstep(.55,.99,age)));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
