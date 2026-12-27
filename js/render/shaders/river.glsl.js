// Open water of rivers, ponds and the streams of waterfalls.
import { waves } from './water.glsl.js';

/**
 * How clear water looks, for any surface of it. One sees through it down to the bed: gravel, bent by the waves and lit through them. The deeper it is,
 * the more of the light is lost, red first. On top lies what the waves mirror: the sky, more of it the flatter one looks, and the sun.
 * Colours are for light that falls on them; what is mirrored does not depend on that and goes into the emission.
 */
export const openWater = /* glsl */ `
  uniform sampler2D waveTile, gravelTile;
  uniform vec3 waterAbsorb, waterMurk, bedStone, bedMud, skyTone, sunTone;
  uniform float bedStones, foamLap, sunPower;
  // Slope along x and z, and height. Three sheets of waves cross, so that they move without sliding one way.
  vec3 wavesAt(vec2 p, float t) {
    const mat2 turn = mat2(.6,.8,-.8,.6), back = mat2(-.28,.96,-.96,-.28);
    vec3 a = texture2D(waveTile,p*.27+vec2(.035,.022)*t).xyz*2.-1.;
    vec3 b = texture2D(waveTile,turn*p*.41+vec2(-.058,.012)*t).xyz*2.-1.;
    vec3 c = texture2D(waveTile,back*p*.93+vec2(.04,-.085)*t).xyz*2.-1.;
    return vec3(.42*a.xy+.55*(b.xy*turn)+.62*(c.xy*back),.45*a.z+.4*b.z+.15*c.z);
  }
  // Foam that a current carries: shreds of fine bubbles. It starts anew time and again, or it would be drawn out for ever, and two of these fade
  // into each other.
  float foamOn(vec2 p) {
    float wide = texture2D(waveTile,p*.55).a, small = texture2D(waveTile,mat2(.8,.6,-.6,.8)*p*1.45+.2).a, shred = texture2D(waveTile,p*.23+.6).b;
    return .30*wide+.42*small+.42*shred;
  }
  float laceAt(vec2 p, vec2 drift, float t) {
    float k = fract(t*.4), h = fract(t*.4+.5);
    return mix(foamOn(p-drift*(k-.5)*2.5),foamOn(p-drift*(h-.5)*2.5+.37),abs(2.*k-1.));
  }
  // Foam along banks and stones. A broken line laps at the edge of the water, and shreds of it drift a little further out. 'depth' is as in the bed
  // map, 'far' the way to the bank in metres, and 'lively' says how much the water moves.
  float bankFoam(vec2 p, float depth, float far, float lace, float lively, float t) {
    float where = current(p*.85+11.), other = current(p*2.6-5.);
    float lap = .5+.5*sin(1.25*t+4.*where+2.*other); // comes and goes, and not everywhere at once
    float wide = (.034+.050*lap)*(.80+.45*where)*mix(.65,1.,lively)*(.35+.65*foamLap);
    float line = 1.-smoothstep(wide*.45,wide,depth+.060*(lace-.55)+.012*other);
    line *= max(1.-smoothstep(.002,.013,depth),smoothstep(.38,.68,lace+.10*other)); // whole at the very edge, then full of holes
    float shreds = (1.-smoothstep(.02,.30+.16*lap,far))*smoothstep(-.65,.35,where+.35*other+.35*lively-.8*(1.-foamLap));
    return (.45+.55*foamLap)*max(.92*line*smoothstep(-.80,-.15,where+.5*other+.4*lively),.80*smoothstep(.92,1.14,lace+.62*shreds)*step(.001,shreds));
  }
  vec3 bedAt(vec2 p, float deep) {
    // Two layers of the tile hide that it repeats. Deep down it blurs.
    float where = current(p*.43+7.), other = current(p*1.1+3.);
    vec3 stones = mix(texture2D(gravelTile,p*.62,2.6*deep).rgb,texture2D(gravelTile,mat2(.8,.6,-.6,.8)*p*.81+.3,2.6*deep).rgb,smoothstep(-.12,.12,where+.35*other));
    float bare = bedStones*smoothstep(-.75,.15,current(p*.62+21.)+.35*other+.5*(1.-smoothstep(.1,.7,deep)));
    vec3 mud = bedMud*(.82+.30*other+.5*dot(stones,vec3(.33)));
    return mix(mud,stones*bedStone,bare);
  }
  // 'eye' points to the camera, 'deep' is in metres, and 'shade' tells where a bank stands in the way of the mirrored sky.
  void seeWater(vec2 p, vec3 eye, float deep, vec2 slope, float shade, float t, out vec3 body, out vec3 gleam) {
    float high = max(eye.y,.22);
    vec2 bent = p-eye.xz/high*.55*min(deep,.8)-slope*(.10+.55*min(deep,.7));
    vec3 bed = bedAt(bent,deep);
    // The waves gather the light into a web that runs over the bed.
    float web = texture2D(waveTile,bent*.52+vec2(.05,.03)*t).b+texture2D(waveTile,mat2(.6,.8,-.8,.6)*bent*.61+vec2(-.05,.045)*t).b-1.;
    web = pow(max(0.,1.-3.4*abs(web)),4.);
    bed *= .86+1.5*web*smoothstep(.02,.22,deep)*exp(-deep*1.6);
    vec3 left = exp(-waterAbsorb*deep*(1.+.6/high));
    // Little light comes back from far down: one sees by it where water is too deep to wade.
    body = bed*left+waterMurk*(1.-left)*mix(vec3(1.),vec3(.22,.36,.42),smoothstep(.55,1.6,deep));

    vec3 face = normalize(vec3(-slope.x,1.,-slope.y)), away = reflect(-eye,face);
    away.y = abs(away.y);
    float mirror = .03+.97*pow(1.-clamp(dot(eye,face),0.,1.),5.);
    float cloud = smoothstep(-.25,.75,current(away.xz/(away.y+.35)*1.9+p*.06+.02*t)+.4*current(away.xz/(away.y+.35)*5.));
    vec3 sky = skyTone*(mix(1.35,.62,smoothstep(.1,.95,away.y))+.75*cloud);
    sky = mix(sky,skyTone*vec3(.10,.13,.07),shade);
    // The sun's glitter path follows the view.
    vec2 axis = normalize(eye.xz);
    vec3 sun = normalize(vec3(-axis.x*.55-axis.y*.24,1.05,-axis.y*.55+axis.x*.24));
    float glint = pow(max(0.,dot(away,sun)),1100.)*(1.-shade);
    body *= 1.-mirror;
    gleam = sky*mirror*1.5+sunTone*sunPower*(1.1*glint+.012*pow(max(0.,dot(away,sun)),24.));
  }
`;

export const riverHead = /* glsl */ `
  uniform sampler2D bank, channel;
  uniform vec4 region;
  uniform vec2 focus, anchor;
  uniform sampler2D fractures;
  uniform bool frozen;
  uniform bool still;
  uniform float rippleStart;
  uniform float riverTime;
  uniform vec4 fallAt;
  uniform vec3 foamTone;
  ${waves}
  ${openWater}
  float depthAt(vec2 p) {
    vec2 uv = (p-region.xy)/region.zw;
    vec2 edge = abs(uv-.5);
    return mix(.5-texture2D(bank,uv).r,.28,smoothstep(.495,.5,max(edge.x,edge.y)));
  }
`;

export const riverSurface = /* glsl */ `
  #include <normal_fragment_begin>
  vec3 eye = normalize(vViewPosition) * mat3(viewMatrix);
  vec2 p = cameraPosition.xz - (vViewPosition * mat3(viewMatrix)).xz;
  vec2 axis = normalize(vec2(viewMatrix[0].z,viewMatrix[2].z));
  vec2 local = p-anchor;
  float depth = depthAt(p);
  // Look back up the bank along the reflected ray.
  vec2 ray = axis*clamp(length(eye.xz)/eye.y,.15,2.4);
  if (!frozen) {
    vec4 course = texture2D(channel,(p-region.xy)/region.zw);
    float deep = course.r*DEEPEST;
    deep = min(deep,.03+3.*max(0.,depth))+.9*smoothstep(.34,.47,depth); // deep water, which cannot be waded
    vec2 drift = still ? vec2(0.) : (course.gb*255.-128.)/127.*FASTEST;
    vec3 wave = wavesAt(p,riverTime*(still ? .35 : 1.));
    float rough = (still ? .05 : .13)+.16*smoothstep(.25,.7,length(drift));
    vec2 slope = wave.xy;
    // What falls into the water beats it up and sends out rings.
    vec2 away = p-fallAt.xy;
    away.x -= clamp(away.x,-fallAt.z,fallAt.z);
    away.y *= .74; // the strands come down at different distances from the rock
    float far = length(away), beaten = fallAt.w*exp(-far*1.15);
    float uneven = current(p*3.1+vec2(0.,-.9)*riverTime);
    slope = slope*(rough+.30*beaten)+away/(far+.06)*cos(far*19.-riverTime*8.5+1.6*uneven)*.20*beaten*smoothstep(.05,.3,far);
    if (still) {
      float age = riverTime-rippleStart, out0 = length(local), offset = out0-age*1.35;
      slope += local/(out0+.05)*sin(offset*31.)*exp(-offset*offset*11.)*smoothstep(0.,.16,age)*(1.-smoothstep(.3,1.8,age))*.34;
    }
    float reach = .47+1.1*(slope.x+slope.y);
    float shade = max(.8*(1.-smoothstep(-.05,.26,depthAt(p-ray*reach))),1.-smoothstep(-.04,.24,depthAt(p-ray*reach*.45)));
    vec3 body, gleam;
    seeWater(p,eye,deep,slope,shade,riverTime,body,gleam);

    // Foam: churned up where the fall comes down, carried on from there, and thin along whatever stands in the current.
    float lace = laceAt(p+slope*.3,drift,riverTime), patches = current(p*.8+3.)+.5*current(p*2.3-.05*riverTime);
    float boil = current(p*5.5+vec2(.7*uneven,-1.6*riverTime))+.6*current(p*12.+vec2(1.1,-1.9)*riverTime);
    float churn = fallAt.w*(1.-smoothstep(.02,.85,far+.13*uneven+.10*boil))*mix(.1,1.,smoothstep(.03,.30,depth+.08*boil)); // it breaks up at the bank
    // Fine bubbles make the water around it pale and dull before there is foam on it.
    float air = clamp(fallAt.w*exp(-far*1.9)*(.9+.3*uneven)+.5*course.a*course.a,0.,1.);
    body = mix(body,mix(waterMurk*3.2,foamTone,.34)*(.82+.12*boil),.72*air);
    float amount = course.a*(.95+.30*patches), lively = still ? 0. : clamp(length(drift)/FASTEST*1.6,0.,1.);
    float far0 = -1.05*log(max(.02,1.-course.r*DEEPEST/.95)); // metres to the bank, the reverse of what channelMap does
    float foam = .85*smoothstep(1.07-.74*amount,1.19-.63*amount,lace+.15), froth = smoothstep(.10,.75,churn+.30*(lace-.5)+.10*boil);
    foam = max(foam,bankFoam(p+slope*.12,depth,far0,lace,lively,riverTime));
    foam = max(foam,.94*froth);
    body = mix(body,foamTone*mix(.62+.52*lace,.66+.26*boil+.24*lace,froth),foam);
    gleam *= 1.-foam;
    totalEmissiveRadiance += gleam;
    diffuseColor = vec4(body,max(smoothstep(.002,.055,depth),foam*smoothstep(-.03,.01,depth)));
  } else {
    vec3 w = waterWaves(p,riverTime*.55);
    float chop = ripples(local*8. + .5*w.yz,riverTime*1.1);
    float fine = ripples(local*19. + .4*vec2(w.z,chop),-riverTime*1.5);
    float stroke = .22*w.z+.62*chop+.26*fine;
    float shoal = 1.-smoothstep(.0,.28,depth);
    // Narrow strokes break the long dark projections of the reeds.
    float reach = .47+.21*stroke+.14*ripples(local*5.,riverTime*.4);
    float shade = 1.-smoothstep(-.05,.26,depthAt(p-ray*reach));
    shade = max(shade*.76,1.-smoothstep(-.04,.24,depthAt(p-ray*reach*.45)));
    float sky = smoothstep(-.65,.72,w.x+.3*w.y+.12*stroke);
    // The pale lip stays locked to the surface. The darker split below
    // it shifts slightly with the eye, like a fault seen through glass.
    vec2 uv = local*.112+.5;
    float seam = texture2D(fractures,uv).r;
    float fault = texture2D(fractures,uv-eye.xz*.0036,1.1).r;
    vec2 grain = vec2(dot(local,vec2(.8,.6)),dot(local,vec2(-.6,.8)));
    float haze = current(grain*vec2(.62,1.42)+.13*w.y)+.24*current(grain*5.);
    float frost = smoothstep(.16,.92,shoal+.23*haze+.13*chop);
    vec3 ice = mix(vec3(.065,.14,.208),vec3(.195,.311,.38),
                   smoothstep(-1.,1.,haze+.21*w.z));
    ice = mix(ice,vec3(.52,.63,.65),.84*frost);
    float contact = 1.-smoothstep(.0,.075,depth);
    ice *= (1.-.46*contact)*(1.-.34*shade)*(1.+.054*fine+.06*chop);
    ice = mix(ice,vec3(.025,.092,.159),.83*fault);
    ice += vec3(.39,.4,.38)*seam*(.72+.35*w.y);
    // Long, soft sky reflections pass over the fixed fractures.
    float band = dot(local,vec2(.52,-.85))+.12*w.y+.04*w.z;
    float light = 1.-smoothstep(.0,.68,abs(band+.82*sin(riverTime*.36)+eye.x));
    float facet = smoothstep(.36,.44,light+.16*haze+.05*chop);
    ice += vec3(.115,.14,.16)*(.59*light+.41*facet)*(.45+.55*sky);
    ice += vec3(.53,.49,.38)*light*seam*smoothstep(.22,.69,w.z);
    diffuseColor = vec4(ice,.96);
  }
`;
