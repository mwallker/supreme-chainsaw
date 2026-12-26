// The Voidscar: its corrupted ground, the rift, what grows there and the motes in the air.

export const murk = (cells) => /* glsl */ `
  uniform sampler2D murkMap;
  uniform float voidTime;
  uniform vec3 voidLight;
  // Dim violet turns blue on the screen, so what only smoulders is redder than what shines.
  #define voidGloom (voidLight*vec3(1.12,1.4,.6))
  vec4 murk(vec2 p) { return texture2D(murkMap,p/${cells.toFixed(1)}); }
  // The beat of all that is corrupted. It runs along the veins, away from their roots.
  float beatAt(float far) { float wave = .5+.5*sin(voidTime*1.3-far); return .3+.7*wave*wave; }
`;

export const veins = (coarse, side) => /* glsl */ `
  uniform sampler2D veinMap;
  /** Veins at a point: how much of one there is, the light around it, and how far along it is. */
  vec3 veinsAt(vec2 p) {
    vec2 uv = p/${side.toFixed(1)};
    vec2 vein = texture2D(veinMap,uv).rg, wide = texture2D(veinMap,uv,${coarse ? '3.' : '4.'}).rg;
    float glow = wide.r+.8*texture2D(veinMap,uv,${coarse ? '4.6' : '5.6'}).r;
    return vec3(vein.r,glow,6.*wide.g/max(.02,wide.r));
  }
`;

export const blightHead = (coarse, cells, side) => /* glsl */ `
  varying vec3 field;
  uniform sampler2D strokes;
  uniform float strength, variation, level;
  uniform vec3 soil[2], crust[2];
  ${murk(cells)}
  ${veins(coarse, side)}
`;

export const blightColours = /* glsl */ `
  vec2 p = field.xz;
  vec3 brush = texture2D(strokes,p/2.7).rgb-.5, fleck = texture2D(strokes,p.yx/1.3).rgb-.5;
  vec4 broad = murk(p*.73), small = murk(p*2.6+7.), fine = murk(p*12.7);
  float grain = dot(brush,vec3(.58,.65,.41))+.3*fine.x;
  #include <color_fragment>
  vec3 earth = groundTone.rgb; // the tile's own colour
  vec2 made = vec2(groundTone.a,groundCover.r);

  // Dead soil: grey and dusty, with the last warmth going out of it.
  float dust = .62*broad.x+.4*small.x+.5*grain;
  vec3 dead = mix(soil[0],soil[1],smoothstep(-.7,.62,dust));
  dead *= 1.+strength*(.42*grain+.22*fleck.b);
  dead *= 1.+variation*vec3(.2,-.04,.16)*broad.w;

  // The crust eats into it with a ragged edge, in folds that shine like oil.
  float sick = groundCover.g+.12*small.y+.05*small.z+.10*strength*grain;
  float eaten = smoothstep(.47,.55,sick);
  vec4 folds = murk((p+.28*small.zw)*vec2(1.5,2.3)+19.);
  float fold = folds.x+.42*murk((p+.2*broad.yz)*4.7+.5*grain).y;
  vec3 skin = mix(crust[0],crust[1],smoothstep(-.8,.9,fold+.6*strength*grain));
  skin *= 1.+strength*(.5*grain+.34*fleck.g+.16*fine.y);
  // A sheen lies on the upper side of each fold.
  float sheen = smoothstep(.02,.34,fold-.42*folds.y)*smoothstep(1.1,.5,fold);
  skin += crust[1]*vec3(.75,.7,1.15)*sheen*(.35+.5*strength*grain);
  vec3 land = mix(dead*mix(1.,.5,smoothstep(.16,.5,sick)),skin,eaten);

  vec3 vein = veinsAt(p+.16*small.xy+.05*fine.zw), hair = veinsAt(p.yx*vec2(-1.9,1.9)+3.1+.2*small.zw);
  float force = smoothstep(.5,.9,sick), beat = beatAt(vein.z+3.*broad.z);
  // Veins reach a little way into the soil that is still free, but are dark there.
  float reach = smoothstep(.34,.47,sick), line = smoothstep(.16,.62,vein.x), thin = smoothstep(.25,.8,hair.x)*smoothstep(.45,.7,sick);
  land *= 1.-.7*max(line*reach,.6*thin);
  float light = eaten*line*(.35+.95*force)*beat+.3*thin*force*(.35+.65*beat);
  float dim = eaten*.25*vein.y*(.15+.85*force)*beat+.10*smoothstep(.36,.5,sick)*(1.-eaten)*smoothstep(-.2,.7,small.y+broad.x)*(.4+.6*beat);
  float bank = 1.-smoothstep(.01,.26,field.y-level);
  dim += .26*bank*bank;
  totalEmissiveRadiance += strength*(voidLight*light*1.1+voidGloom*dim+vec3(.5,.26,.62)*smoothstep(.55,.95,vein.x)*eaten*force*beat*.8);

  // Rock, floor and wall keep their own colour under the same grain, and roads stay readable.
  diffuseColor.rgb = mix(land,earth*(1.+.8*grain),made.x);
  diffuseColor.rgb *= mix(vec3(1.),vec3(.8,.74,.72),made.y*(1.-eaten));
  totalEmissiveRadiance *= 1.-made.x;
  // A tile that is not ready arrives pink: keep it pink.
  if (earth.r>.7 && earth.g<.02 && earth.b>.35) { diffuseColor.rgb = earth; totalEmissiveRadiance = vec3(0.); }
`;

export const blightCliff = /* glsl */ `
if (cliff>0.) {
  vec3 side = abs(normalize(cliffWall));
  vec2 on = side.x>side.z ? cliffAt.zy : cliffAt.xy;
  vec3 seam = veinsAt(on.yx*1.15+.2*murk(on*1.7).xy+5.);
  float low = 1.-smoothstep(.3,3.1,cliffAt.y+.7*murk(on*.6).z), throb = beatAt(2.4*cliffAt.y+seam.z);
  float split = smoothstep(.2,.65,seam.x);
  diffuseColor.rgb *= 1.-.7*cliff*split;
  totalEmissiveRadiance += voidLight*cliff*(.12+.88*low)*throb*1.15*split;
  totalEmissiveRadiance += voidGloom*cliff*(.12+.88*low)*throb*.24*seam.y;
}
#include <alphamap_fragment>`;

export const riftHead = (cells) => /* glsl */ `
  uniform sampler2D bed;
  uniform vec4 region;
  ${murk(cells)}
  float cellHash(vec2 cell) { vec3 n = fract(cell.xyx*vec3(.1031,.1030,.0973)); n += dot(n,n.yzx+33.33); return fract((n.x+n.y)*n.z); }
  /** Sparks in the dark, each in a cell of its own. */
  float sparks(vec2 p, float share) {
    vec2 cell = floor(p);
    float own = cellHash(cell+97.);
    if (own<1.-share) return 0.;
    vec2 h = vec2(cellHash(cell+3.),cellHash(cell+51.));
    float size = .03+.05*h.x*h.y;
    return (1.-smoothstep(size*.2,size,length(p-cell-.2-.6*h)))*(.5+.5*sin(voidTime*(1.+2.*h.x)+40.*h.y));
  }
  /** How many metres it is to a thread of light, about. The threads are where a noise is zero, and are equally wide wherever it is flat. */
  float threadAt(vec2 p, float n) {
    const float e = .12;
    vec2 slope = vec2(murk(p+vec2(e,0.)).x-n,murk(p+vec2(0.,e)).x-n)/e;
    return abs(n)/max(.55,length(slope));
  }
`;

export const riftSurface = /* glsl */ `
  #include <normal_fragment_begin>
  vec3 eye = normalize(vViewPosition)*mat3(viewMatrix);
  vec2 p = cameraPosition.xz-(vViewPosition*mat3(viewMatrix)).xz-region.xy;
  float depth = .5-texture2D(bed,p/region.zw).r;
  float inside = smoothstep(.02,.34,depth);
  vec2 sink = eye.xz/max(.25,eye.y); // how far a layer moves for each metre that it lies below
  vec2 drift = vec2(.07,.025)*voidTime;
  // Three layers of slow clouds, the lower ones larger.
  vec4 bend = murk(p*.6+drift*.6);
  vec2 top = p+.7*bend.xy+drift, middle = p-sink*.6+.9*bend.zw-drift*.7, low = p-sink*1.9+.4*bend.xy+drift*.3;
  vec4 a = murk(top*1.1), b = murk(middle*.8+13.), c = murk(low*.55+31.), grit = murk(top*5.3+.8*a.xy);
  float cloud = c.x+.45*b.y+.2*a.z, veil = b.x+.4*a.y+.12*grit.x;
  vec3 body = vec3(.004,.0016,.0085);
  // Fibres run along the clouds, as in smoke that is lit from below.
  float fibre = pow(1.-abs(murk(top*vec2(1.3,2.4)+.9*b.xy+.5*a.zw).w),5.)*smoothstep(-.35,.6,veil), deepFibre = pow(1.-abs(murk(low*vec2(1.7,.9)+1.1*c.zw).z),6.)*smoothstep(-.2,.7,cloud);
  body += voidGloom*inside*(.035*smoothstep(-.1,1.1,cloud)+.07*pow(smoothstep(-.1,1.1,veil),2.)+.13*fibre+.07*deepFibre);
  body *= 1.-.6*smoothstep(-.1,.7,c.y+.3*a.w);
  // Threads of light curl through the upper two layers.
  float run = smoothstep(-.1,.75,b.z+.3*a.x), beat = beatAt(2.5*b.w+p.x*.7);
  float deep = threadAt(middle*.9+.22*a.zw,murk(middle*.9+.22*a.zw).x), near = threadAt(top*1.5+.16*grit.xy,murk(top*1.5+.16*grit.xy).x);
  float px = max(fwidth(p.x),fwidth(p.y)), wide = .006+.013*run;
  float core = 1.-smoothstep(wide*.4,wide+px,deep), wisp = 1.-smoothstep(.004,.018+px,near);
  vec3 light = run*beat*(voidLight*.8*core+voidGloom*.2*exp(-deep*8.))+vec3(.5,.27,.62)*core*core*run*run*beat*.45;
  light += voidLight*.24*wisp*smoothstep(.1,.8,a.x+.3*b.x);
  light *= mix(.2,1.,inside);
  light += vec3(.72,.55,1.)*inside*(.75*sparks((p-sink*1.2)*1.9,.16)+.4*sparks((p-sink*2.6)*3.1+5.,.13));
  // The edge smoulders where it eats the land.
  float bite = depth+.035*grit.y+.03*a.x+.02*grit.z;
  float rim = 1.-smoothstep(.0,.045,abs(bite-.035)), halo = exp(-max(0.,bite-.03)*12.), stir = .35+.65*smoothstep(-.5,.6,a.y+.4*grit.w);
  light += (voidLight*.85*rim*(.4+.6*beat)+voidGloom*.26*halo)*stir+vec3(.42,.2,.52)*rim*rim*stir*stir*beat*.6;
  diffuseColor = vec4(body*2.5,1.);
  totalEmissiveRadiance += body+light;
`;

export const growthVertex = /* glsl */ `
#include <begin_vertex>
grown = grow; stands = instanceMatrix[3].xyz; spot = position;`;

export const growthHead = (cells) => /* glsl */ `varying vec3 grown, stands, spot;
  ${murk(cells)}
`;

export const growthGlow = /* glsl */ `
#include <emissivemap_fragment>
{
  float t = clamp(grown.x,0.,1.), tone = grown.y, own = vColor.r;
  float edge = pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);
  float beat = beatAt(stands.x*1.9+stands.z*1.3+tone*2.);
  vec2 along = vec2(spot.x*7.+spot.z*5.+tone*30.,spot.y*2.6);
  if (grown.z>.5) {
    // Dark glass, with light that gathers in the point and in flaws along the stem.
    float flaw = smoothstep(.12,.75,murk(along).x+.4*murk(along*3.1).y);
    diffuseColor.rgb = mix(vec3(.018,.008,.04),vec3(.17,.07,.33),t*t)*own*(.8+.5*flaw);
    totalEmissiveRadiance += (voidGloom*(.05+.34*flaw*t)+voidLight*(.36*t*t*t+.4*edge*(.3+.7*t)))*own*(.62+.38*beat);
    totalEmissiveRadiance += vec3(.42,.22,.6)*smoothstep(.72,1.,t)*(.12+.3*beat*tone);
  } else {
    // Horn: nearly black, and split near the foot, where it glows inside.
    float n = abs(murk(along*vec2(1.3,2.2)).z), split = 1.-smoothstep(.02,.07+fwidth(n),n);
    diffuseColor.rgb = mix(vec3(.13,.07,.13),vec3(.035,.018,.045),t)*own*(.75+.5*tone);
    totalEmissiveRadiance += voidLight*((1.-smoothstep(.1,.62,t))*(.95*split+.05)*(.4+.6*beat));
    totalEmissiveRadiance += voidGloom*edge*(.16+.3*t);
  }
}`;

export const moteVertex = (box) => /* glsl */ `
attribute vec3 own;
uniform vec3 focus;
uniform float voidTime, pixels;
varying float light;
varying float white;
void main() {
  float age = fract(position.y+voidTime*(.045+.05*own.x));
  vec2 at = position.xz*${box.toFixed(1)}+.35*vec2(sin(voidTime*.7+own.y*40.),cos(voidTime*.6+own.z*40.))*(.3+age);
  at = focus.xz+mod(at-focus.xz,${box.toFixed(1)})-${(box/2).toFixed(1)};
  vec4 seen = viewMatrix*vec4(at.x,focus.y+age*(1.2+2.6*own.z),at.y,1.);
  gl_Position = projectionMatrix*seen;
  gl_PointSize = clamp(pixels*(.06+.12*own.y*own.y)/-seen.z,3.,40.);
  white = own.x;
  light = smoothstep(0.,.12,age)*(1.-smoothstep(.45,1.,age))*(.55+.45*sin(voidTime*(1.5+3.*own.x)+own.y*60.));
}`;

export const moteFragment = /* glsl */ `
uniform vec3 voidLight;
varying float light, white;
void main() {
  float d = length(gl_PointCoord-.5)*2.;
  float core = 1.-smoothstep(.1,.42,d), halo = pow(max(0.,1.-d),2.);
  gl_FragColor = vec4(pow(voidLight,vec3(.6))*(.55*halo+.8*core)+vec3(.6,.45,.6)*core*white,light);
}`;

export const missingMoteFragment = /* glsl */ `
uniform vec3 voidLight;
void main() {
  if (length(gl_PointCoord-.5)>.5) discard;
  gl_FragColor = vec4(voidLight,1.);
  #include <colorspace_fragment>
}`;
