// Leaves, bark and herbs of trees: how they sway, are cut out and get their colours. See trees/textures.js for how they are put into a material.
import { rampStop } from './ramp.glsl.js';
import { gusts } from './wind.glsl.js';

export const treeHead = /* glsl */ `
attribute vec4 tone, sway;
attribute float dissolve, veil; // see tree.js
invariant gl_Position; // see-through trees are drawn twice, and both must meet at the same depth
flat varying float vDissolve, vVeil;
varying vec4 vTone;
varying vec3 vSpot;
varying float vChar;
${gusts}`;

// Wind. The tree leans with slow gusts that travel over the land, every pad swings in its own time, and leaves flutter at their
// tips. It is pushed along the wind of the world, however the tree is turned.
export const treeSway = /* glsl */ `
vec3 transformed = position;
vTone = tone;
vDissolve = dissolve;
vVeil = veil;
vSpot = position;
vChar = tone.w<.05 ? sway.w : 0.; // wood does not flutter, see grow.js
{
  #ifdef USE_INSTANCING
    mat4 place = modelMatrix*instanceMatrix;
  #else
    mat4 place = modelMatrix;
  #endif
  vec3 push = normalize(wind+vec3(1e-4,0.,0.))*mat3(place), side = vec3(-push.z,0.,push.x);
  float force = length(wind), stir = stirAt(place[3].xz);
  vec3 moved = push*sway.x*(.035+.085*STEADY);
  if (stir>0.) {
    float stand = standAt(place[3].xz), beat = sway.z*6.283+stand, gust = gustAt(stand);
    float swing = sin(seconds*1.45+beat)*.6+sin(seconds*2.6+beat*1.7)*.25;
    vec3 swayed = push*sway.x*(.035+.085*gust+.02*sin(seconds*1.9+stand));
    swayed += sway.y*gust*(push*swing*.09+side*cos(seconds*1.1+beat*1.3)*.05+vec3(0.,swing*.045,0.));
    swayed += normal*(sway.w-vChar)*sin(seconds*(4.2+sway.z*2.)+beat*5.+dot(position,vec3(5.,3.,7.)))*.016;
    moved = mix(moved,swayed,stir);
  }
  transformed += force*moved;
}
`;

export const leafHead = /* glsl */ `
flat varying float vDissolve, vVeil;
varying vec4 vTone;
varying vec3 vSpot;
varying float vChar;
uniform vec3 ramp[4], turned[4], ground[4], rock;
uniform vec4 barkCover, dusting;
uniform float share, glass; // for glass see treeMaterials()
${rampStop}
// Uneven, so that neither char nor snow lies on a tree like a coat of paint.
float patches(vec3 p) { return .5+.25*sin(p.x*3.1+sin(p.y*2.3)*1.7)+.25*sin(p.y*4.3+p.z*3.7+sin(p.x*5.1)); }
`;

// Leaves are cut out by the alpha of the sheet. Mipmaps wash it out, so it is raised with every level, or crowns would go bald at a
// distance. The edge is one pixel wide and goes to the samples of the canvas, so it is smooth without blending.
export const leafCutOut = /* glsl */ `
vec4 paint = texture2D(map,vMapUv);
// How much of a tree in the way of the camera gives way: its crown, and its trunk above the height of a man.
float clears = vVeil*(vTone.w>.75 ? 1. : smoothstep(1.4,3.4,vSpot.y));
// What stays of it is drawn like any other tree, so that it can be seen through the crowns before it.
if (glass==0. && vVeil>0. && (vTone.w>.75 || clears>.95)) discard;
if (vDissolve<1.) { // one level of detail turns into another: each pixel belongs to one of the two
  float grain = fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
  if (vDissolve>0. ? grain>=vDissolve : grain<-vDissolve) discard;
}
{
  vec2 texel = vMapUv*vec2(textureSize(map,0)), dx = dFdx(texel), dy = dFdy(texel);
  float cover = paint.a*(1.+.25*max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy)))));
  // A card seen from its edge would be a thin line, so it fades out before.
  if (vTone.w>.75) cover *= smoothstep(.05,.22,abs(dot(normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition))),normalize(vViewPosition))));
  diffuseColor.a = clamp((cover-.5)/max(fwidth(cover),.001)+.5,0.,1.);
  if (glass==0.) diffuseColor.a *= 1.-clears;
  // Nobody sees wood from inside, and the far side of a trunk would shine through the seams of the near one as fine dots.
  if (diffuseColor.a<.05 || vTone.w<.05 && !gl_FrontFacing) discard;
}
if (glass<0.) { gl_FragColor = vec4(0.,0.,0.,diffuseColor.a); return; } // only its depth counts
if (glass>0.) diffuseColor.a = 1.-clears*(1.-glass);
`;

// A leaf looks its colour up by how light it is: its paint, its place on the pad, the sky it sees and the side the sun is on. So
// light is yellow and shade is cool, as on the sheets, where shading alone would only make one green darker.
export const leafColours = /* glsl */ `
{
  vec3 own;
  if (vTone.w<.25) {
    // The sun of the game makes colours stronger and pale ones white, so bark and fruit get paler paint, and white bark is held back.
    own = pow(paint.rgb,vec3(2.2))*vTone.rgb;
    float pale = dot(own,vec3(.3,.59,.11));
    if (vTone.w<.05) own = mix(own,pow(barkCover.rgb,vec3(2.2))*(.5+1.1*pale),clamp(barkCover.a*mix(.8,1.15,patches(vSpot)),0.,1.)); else own *= rock;
    own = mix(vec3(pale),own,.86)*1.5/(1.+.95*pale);
    // Charcoal, with a little of the wood where the fire did not reach, and grey ash on what lies flat.
    float char = smoothstep(.12,.62,vChar+.35*(patches(vSpot*1.3)-.5)*step(.01,vChar));
    float cinder = smoothstep(.55,1.,inverseTransformDirection(normal,viewMatrix).y+.4*(patches(vSpot*2.1)-.5));
    own = mix(own,mix(vec3(.026,.023,.023)+.16*pale,vec3(.19,.178,.17),.65*cinder),char);
    // Dark cracks lie deep and pale plates stand out, so the paint of the bark is also its relief.
    vec2 stepX = dFdx(vMapUv), stepY = dFdy(vMapUv);
    vec3 grey = vec3(.3,.59,.11), alongX = dFdx(-vViewPosition), alongY = dFdy(-vViewPosition), acrossX = cross(alongY,normal), acrossY = cross(normal,alongX);
    float high = dot(paint.rgb,grey), area = dot(alongX,acrossX)*faceDirection;
    vec2 rise = .032*(1.-min(.8,pale))*(vec2(dot(texture2D(map,vMapUv+stepX).rgb,grey),dot(texture2D(map,vMapUv+stepY).rgb,grey))-high);
    normal = normalize(abs(area)*normal-sign(area)*(rise.x*acrossX+rise.y*acrossY));
  }
  else {
    float t = .17+.68*vTone.x*mix(.35,1.,vTone.y)-.1*(1.-vTone.y)+(paint.r-.5)*1.15;
    #if NUM_DIR_LIGHTS > 0
      t += (.34*dot(normal,directionalLights[0].direction)-.1)*vTone.y;
    #endif
    vec3 c;
    float deep = mix(.66,1.,smoothstep(-.3,.06,t)); // below the darkest colour leaves still differ
    if (vTone.w<.75) c = stop(ground,t);
    else {
      float early = fract(paint.g+vTone.z)+.3*(.75-vTone.y); // leaves in the open turn first
      c = mix(stop(ramp,t),stop(turned,t),share>0. ? 1.-smoothstep(share-.08,share+.08,early) : 0.);
      c = mix(c,mix(vec3(.1,.075,.06),vec3(.46,.29,.17),clamp(t,0.,1.)),smoothstep(0.,1.,(1.-vTone.w)*5.*(.7+.6*paint.g))); // scorched
    }
    own = pow(mix(vec3(.36,.26,.18)*(.6+paint.r),c*deep,step(.5,paint.b)),vec3(2.2));
  }
  // Snow and ash lie on what faces the sky and has nothing above it.
  if (dusting.a>0. && (vTone.w<.05 || vTone.w>.75)) {
    float up = inverseTransformDirection(normal,viewMatrix).y, leaf = step(.5,vTone.w);
    float lies = smoothstep(.45,.95,up+.5*(patches(vSpot*1.7)-.5)+(paint.r-.5)*.5)*mix(1.,vTone.y*smoothstep(.45,.9,vTone.x),leaf);
    own = mix(own,pow(dusting.rgb,vec3(2.2)),dusting.a*lies);
  }
  #if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)
    own *= vColor;
  #endif
  diffuseColor.rgb = own*diffuse;
}
`;
