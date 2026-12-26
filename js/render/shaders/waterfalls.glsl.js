// What pours over a cliff: water and its ice, lava, sand and the matter of the void. Everything that moves is a function of the time alone, so it
// stops and starts again with the scene.
import { waves } from './water.glsl.js';
import { basalt } from './drylands.glsl.js';
import { openWater } from './river.glsl.js';

// ---- the sheet, from the spring down to where it lands
// `run` is how far across it is from edge to edge as -1 to 1, the seconds until it gets there, how far down as 0 to 1, and metres from the
// middle. `layer` is 1 for what is in front, and the depth of the stream in metres. A pattern that is fixed to the seconds travels with what
// falls, and stretches as that gets faster. Never multiply the time by anything that differs from place to place: the pattern would be
// drawn out further and further the longer the scene runs.
export const sheetVertex = (code,moves) => `attribute vec4 run; attribute vec2 layer; varying vec4 fallRun; varying vec2 fallLayer;
${moves ? 'uniform float fallTime; uniform vec2 fallLumps;' : ''}
${code.replace('#include <begin_vertex>',`#include <begin_vertex>
fallRun = run; fallLayer = layer;
${moves ? sheetLumps : ''}`)}`;
// Lumps travel down the strands, so that their outlines are never straight.
const sheetLumps = /* glsl */ `if (layer.x>.5) {
  float q = (run.y-fallTime)*fallLumps.y;
  transformed += objectNormal*fallLumps.x*smoothstep(.03,.6,run.z)*(.6*sin(q+layer.x*5.)+.45*sin(q*2.3+run.w*7.+layer.x*9.));
}`;

const TONES = {
  water:`uniform vec3 foamTone; uniform sampler2D strandTile;\n${openWater}`, lava:'', sand:'uniform vec3 fallTones[4];',
  void:'uniform vec3 fallTint;\n#define fallGloom (fallTint*vec3(1.12,1.4,.6))',
};
export const sheetHead = (kind) => /* glsl */ `
  varying vec4 fallRun; varying vec2 fallLayer;
  uniform float fallTime, fallHigh, fallLip;
  uniform vec4 fallLand;
  ${waves}
  ${kind==='lava' ? basalt : TONES[kind]}
`;

const SHEETS = {
  water:/* glsl */ `
  // 0 is the stream and the film that goes over the lip, a positive layer is a strand in front of it, a negative one a trickle on the rock.
  float layer = fallLayer.x;
  vec2 q = vec2(u*.74+layer*.37,tau*.66+layer*.23);
  vec4 big = texture2D(strandTile,q), small = texture2D(strandTile,q*vec2(2.7,2.2)+.41);
  float much = .62*big.r+.38*small.r;
  // The further it has fallen, the more air is in it.
  float white, cover;
  if (layer>.5) {
    float thin = mix(.82,.66,smoothstep(.0,.55,drop)), here = much+.30*edge-.20*smoothstep(.45,1.,drop)*(1.-small.g);
    float soft = .07+fwidth(much);
    // At the lip they are clear, and air gets into them on the way down.
    float airy = smoothstep(.0,.24,drop-.17*fract(layer*.377)+.30*(big.r-.45)*smoothstep(.0,.06,drop)+.10*(small.r-.5));
    cover = mix(.30*smoothstep(.0,.5,edge)*smoothstep(.02,.13,drop+.05*(big.r-.5)),.97*smoothstep(thin-soft,thin+soft,here),airy);
    cover *= smoothstep(.02,.50,edge+.70*(small.r-.45)); // frayed, not cut off, where it turns away
    white = smoothstep(.30,1.04,.46*big.r+.62*small.g+.16*edge-.04)*airy;
  } else if (layer<-.5) {
    // Thin runs, which break up and glint
    vec4 run = texture2D(strandTile,vec2(u*2.1+layer*.37,tau*.9+layer*.23));
    float here = .80*run.r+.35*run.g+.45*edge;
    cover = .62*smoothstep(.62,1.15,here)*smoothstep(0.,.35,edge);
    white = smoothstep(.70,1.35,here);
  } else {
    float thin = mix(.88,.56,smoothstep(.0,.6,drop)), soft = .06+fwidth(much);
    white = smoothstep(thin-soft,thin+soft,much);
    cover = mix(mix(.86,.22,smoothstep(.02,.42,drop)),.92,white)*smoothstep(.0,.13,edge+.55*(much-.55)-.10*drop);
    white *= .55+.45*small.g;
  }
  vec3 foamy = mix(layer>.5 ? vec3(.21,.32,.36) : vec3(.31,.42,.46),vec3(1.),white)*foamTone, glassy = waterMurk*1.4;
  vec3 tone = mix(glassy,foamy,layer<-.5 ? 1. : smoothstep(.02,layer>.5 ? .22 : .5,white));
  // The strands shade each other: they are darker where they turn away, and the further back they hang. Without this they run into one white band.
  float open = layer>.5 ? smoothstep(-.05,.95,edge+.35*(small.g-.5))*mix(.64,1.,smoothstep(.3,.9,depth)) : 1.;
  tone *= mix(vec3(.40,.52,.58),vec3(1.),open);
  fallTilt = (big.b*2.-1.)*.85+(small.b*2.-1.)*.55;
  totalEmissiveRadiance += foamTone*sunTone*sunPower*.085*white*open; // white water passes light on, also into its shade
  totalEmissiveRadiance += skyTone*.16*smoothstep(.62,.9,big.r)*(1.-white)*step(-.5,layer)*(1.-.7*drop);
  cover *= landing;
  if (layer==0. && drop<.16) {
    // The stream is water like that of the river, but shallow and quick.
    vec3 eye = normalize(vViewPosition)*mat3(viewMatrix);
    vec2 p = cameraPosition.xz-(vViewPosition*mat3(viewMatrix)).xz;
    vec3 wave = wavesAt(vec2(u,tau*.8)*.8,fallTime*.35), body, gleam;
    seeWater(p,eye,depth*1.7,wave.xy*.12,.35,fallTime,body,gleam);
    // Drawn out towards the lip: streaks of foam from the banks and the stones there.
    float near = smoothstep(.9,.0,fallLip-fallRun.y), foam = .75*smoothstep(.80,1.12,big.r*.55+.45*small.g+.55*near*smoothstep(.55,.05,edge)+.35*(1.-smoothstep(.0,.07,depth))*smoothstep(-.1,.6,wave.z));
    body = mix(body,foamTone*(.72+.30*small.r),foam);
    float over = smoothstep(.0,.16,drop);
    totalEmissiveRadiance += gleam*(1.-foam)*(1.-over);
    tone = mix(body,tone,over);
    cover = mix(max(smoothstep(.004,.05,depth),foam),cover,over);
  }
  diffuseColor = vec4(tone,cover*smoothstep(0.,.35,fallRun.y));`,
  lava:/* glsl */ `
  // Crust forms on the stream, tears apart over the edge and hangs in the melt as dark rags.
  float sway = current(vec2(u*1.7,tau*.9));
  vec2 q = vec2(u*2.3+.5*sway,tau*1.15);
  q = warpStone(q);
  vec2 plate = plates(q);
  float grit = .55*current(vec2(u*17.,tau*5.))+.45*current(vec2(u*41.,tau*11.));
  float fold = current(vec2(u*9.+1.2*sway,tau*1.6));
  float gap = plate.x+.09*grit;
  float width = mix(.13,.42,falls)-.20*(1.-bed)+.10*sway+.06*fold+.10*drop+.35*smoothstep(.72,1.,drop)-.30*smoothstep(.45,0.,edge)*(1.-.4*drop);
  float aa = max(.02,fwidth(gap)*.7);
  float melt = 1.-smoothstep(width-aa,width+aa,gap), heat = 1.-smoothstep(0.,max(.02,width),max(0.,gap));
  float ropes = .5+.5*fold+.25*grit, pulse = .5+.5*sin(fallTime*1.1+3.*sway+drop*4.);
  vec3 crust = mix(vec3(.018,.013,.018),vec3(.085,.058,.056),plate.y)*(1.+.7*grit+.35*fold);
  float rim = exp(-max(0.,gap-width)*9.);
  diffuseColor = vec4(crust*(1.-melt),1.);
  totalEmissiveRadiance += vec3(.34,.026,.002)*rim*rim*(1.-melt)
    + melt*(vec3(1.15,.10,.004)*(.45+.6*ropes)+vec3(1.9,.78,.07)*pow(heat,1.7)*(.35+.65*ropes)*(.7+.3*pulse)*smoothstep(.0,.5,edge+.2*fold))
    + vec3(.30,.022,.002)*(1.-bed)*(.6+.4*pulse);
  diffuseColor.a = smoothstep(.0,.05,edge-.09-.10*fold*falls-.05*grit+.12*(1.-falls))*smoothstep(0.,.8,fallRun.y)*landing;
  if (body0) {
    diffuseColor.a = landing;
    totalEmissiveRadiance *= mix(vec3(.62,.34,.25),vec3(1.),smoothstep(.0,.85,edge)); // cooler where it turns away
  }`,
  sand:/* glsl */ `
  float sway = current(vec2(u*1.6,tau*1.3));
  float rope = current(vec2(u*5.2+3.,.3*fallTime+drop)), streams = current(vec2(u*8.5+.6*sway+own,tau*2.6)), threads = current(vec2(u*24.+sway+own,tau*4.2)), grain = current(vec2(u*62.,tau*24.));
  float body = .5*rope+.5*streams+.42*threads+.22*grain;
  float ripple = current(vec2(u*2.2+.6*sway,tau*5.5));
  vec3 tone = mix(fallTones[1],fallTones[2],smoothstep(-.9,.25,mix(.55+.25*ripple+.35*streams,body,falls)));
  tone = mix(tone,fallTones[3],smoothstep(.15,.95,mix(.8*streams+.3*ripple+.3*grain,body+.25*drop,falls)));
  tone = mix(tone,fallTones[0],.4*smoothstep(-.3,-1.1,body)*falls);
  tone *= 1.+.16*grain;
  float fray = smoothstep(.02,.42,edge+.22*streams+.22*threads+.08*grain-.10*drop)*landing;
  float cover = mix(1.,smoothstep(-1.15,-.35,body+.7*edge-.45*drop),falls)*mix(smoothstep(.0,.75,bed+.25*streams+.12*grain),fray,falls)*mix(1.,.93,falls);
  if (body0) {
    // Loose: grains and thin veils, through which the light comes.
    cover = .90*smoothstep(-.45,.75,.8*body+.30*grain+1.25*edge-.85-.20*drop)*landing*smoothstep(.0,.10,drop);
    fallLift = 1.9;
  }
  diffuseColor = vec4(tone,cover*smoothstep(0.,.5,fallRun.y));`,
  void:/* glsl */ `
  // Dark matter that comes apart into wisps, with threads of light in it.
  float sway = current(vec2(u*1.5+own,tau*.9)), curl = current(vec2(u*3.1+.8*sway,tau*1.7+4.));
  float veil = .6*curl+.5*current(vec2(u*7.+1.3*curl+own,tau*2.6)), fine = current(vec2(u*21.+2.*curl,tau*4.5));
  float beat = .5+.5*sin(fallTime*1.3+3.*sway-drop*5.);
  float line = current(vec2(u*3.6+1.1*curl+own,tau*1.25+9.)), hair = current(vec2(u*9.5+1.6*sway+own,tau*2.1+2.));
  float thread = 1.-smoothstep(.015,.075+fwidth(line),abs(line)), wisp = 1.-smoothstep(.01,.10+fwidth(hair),abs(hair));
  float run = smoothstep(-.35,.6,veil+.4*sway);
  float cover = smoothstep(.0,.55,edge+.42*veil+.10*fine-.12*drop)*mix(.96,.90,falls)*landing;
  cover = mix(smoothstep(.0,.5,bed+.3*veil),cover,falls);
  if (body0) cover = max(.62*smoothstep(.0,.8,edge+.35*veil),.85*thread*run)*smoothstep(.0,.12,drop)*landing;
  diffuseColor = vec4(mix(vec3(.010,.004,.020),vec3(.050,.020,.085),smoothstep(-.4,.9,veil+.3*fine)),cover*smoothstep(0.,.9,fallRun.y));
  totalEmissiveRadiance += fallGloom*(.10+.42*smoothstep(-.1,.9,veil+.35*fine)+.30*smoothstep(.45,.05,edge+.3*veil))*(.55+.45*beat)
    + fallTint*(1.5*thread*run*(.4+.6*beat)+.85*wisp*smoothstep(-.4,.5,sway+.3*veil))
    + vec3(.55,.32,.62)*thread*thread*run*beat*.8
    + fallTint*.5*smoothstep(.72,1.,drop)*(.5+.5*veil)+fallGloom*.5*(1.-bed)*(.5+.5*beat);`,
};
export const sheetColours = (kind) => /* glsl */ `
  float t = fallRun.x, tau = fallRun.y-fallTime, drop = fallRun.z, depth = fallLayer.y, u = fallRun.w, own = fallLayer.x*17.3;
  float falls = smoothstep(.0,.10,drop), bed = smoothstep(.0,.15,depth); // 0 along the banks
  float fallTilt = 0., fallLift = 1.1;
  // The strands are closed bodies. One sees only their near side, and they thin out where one looks along it.
  bool body0 = fallLayer.x>.5;
  if (body0 && !gl_FrontFacing) discard;
  if (body0) fallLift = .5;
  float edge = body0 ? smoothstep(.02,.80,abs(dot(normalize(vNormal),normalize(vViewPosition)))) : 1.-abs(t);
  float landing = 1.-smoothstep(.90,.99,drop+.045*current(vec2(u*9.,fallTime*2.1))); // it goes under in the splash, not along a line
  ${SHEETS[kind]}
`;

// What falls is lit from all sides, for light goes through it.
export const sheetNormal = /* glsl */ `#include <normal_fragment_maps>
{
  vec3 up = (viewMatrix*vec4(0.,1.,0.,0.)).xyz, out0 = normal*faceDirection;
  normal = normalize(out0+up*fallLift+1.1*fallTilt*normalize(cross(up,out0)+vec3(1e-4,0.,0.)));
}`;

// ---- where it lands
export const splashVertex = (code) => 'varying vec3 splashAt;\n'+code.replace('#include <begin_vertex>','#include <begin_vertex>\nsplashAt = position;');
export const splashHead = (kind) => /* glsl */ `
  varying vec3 splashAt;
  uniform float fallTime, fallHigh;
  uniform vec4 fallLand; // the middle, and in w half the width of what comes down
  ${waves}
  ${TONES[kind]}
`;
// Water has none: there the pool itself is stirred up, see fallAt in river.glsl.js.
const SPLASHES = {
  lava:/* glsl */ `
  float swirl = current(at*2.4+vec2(0.,-.12)*fallTime), grit = current(vec2(round0*6.,far*7.-.7*fallTime)), fold = current(vec2(round0*2.6+.6*swirl,far*4.2-.45*fallTime));
  float near = max(0.,far+.16*swirl+.07*grit), well = exp(-near*near*8.);
  float vein = 1.-smoothstep(.03,.30,abs(fold+.2*grit)), light = well*(.62+.38*vein)+.45*vein*smoothstep(1.,.25,near);
  diffuseColor = vec4(0.,0.,0.,smoothstep(.04,.55,light)*rim);
  totalEmissiveRadiance += mix(vec3(.42,.022,.002),vec3(1.55,.36,.02),smoothstep(.2,1.05,light*(.72+.28*vein)+.22*grit));`,
  sand:/* glsl */ `
  // It slides down the heap in fans, which start and stop.
  float fan = current(vec2(round0*2.3,.35*fallTime)), slide = current(vec2(round0*5.5+.5*fan,far*3.2-1.7*fallTime)), grain = current(vec2(round0*34.,far*30.-9.*fallTime));
  float moves = smoothstep(-.45,.4,fan+.45*slide)*smoothstep(1.5,.2,far);
  vec3 tone = mix(fallTones[1],mix(fallTones[2],fallTones[3],smoothstep(-.2,.7,slide+.3*grain)),smoothstep(-1.1,-.1,slide+.25*fan));
  diffuseColor = vec4(tone*(1.+.12*grain),max(.85*(1.-smoothstep(.05,.5,far+.12*slide)),.7*moves)*rim);`,
  void:/* glsl */ `
  float fine = current(at*7.+vec2(0.,-.5*fallTime)), bend = current(at*1.7+vec2(.12,-.2)*fallTime);
  // Arms wind round the place and are drawn out of it.
  float arm = current(vec2(round0*1.9+1.5*far+.9*bend+.22*fallTime,far*2.6-.55*fallTime)), hair = current(vec2(round0*4.6-1.1*far+bend,far*5.5-.8*fallTime+5.));
  float well = 1.-smoothstep(0.,.6,far+.14*fine+.10*bend), fade = smoothstep(1.2,.1,far);
  float light = ((1.-smoothstep(.02,.20,abs(arm+.10*fine)))+.55*(1.-smoothstep(.02,.16,abs(hair))))*fade;
  diffuseColor = vec4(vec3(.012,.004,.022),clamp(.72*well+.8*light,0.,1.)*rim);
  totalEmissiveRadiance += fallTint*(.95*light*(.55+.45*bend)+.40*well*well)+fallGloom*.3*well+vec3(.5,.3,.6)*light*light*.18;`,
};
export const splashColours = (kind) => /* glsl */ `
  vec2 at = splashAt.xz-fallLand.xz;
  // metres from the line on which it comes down
  float side = clamp(at.x,-fallLand.w*.72,fallLand.w*.72);
  vec2 away = vec2(at.x-side,at.y+.08);
  float far = length(away);
  // How far round this line it is. Patterns in these two run outwards without a pole where they all would meet, and without a shear that grows.
  float round0 = side+.45*atan(away.x,abs(away.y)+.04);
  float rim = 1.-smoothstep(.72,1.,length(at)/1.6);
  ${SPLASHES[kind]}
`;

// ---- mist, drops, embers, dust and motes
export const sprayVertexHead = /* glsl */ `
  attribute vec4 own; attribute float sort;
  uniform float fallTime, fallHigh; uniform vec2 fallReach; uniform vec4 fallLand, fallFlight; // fallReach: how far out it lands, and how much of that is due to a ledge
  uniform vec3 wind;
  varying vec2 sprayAt, sprayLife; varying vec4 sprayOwn;
`;
// Each sets `spot`, `size` in metres and `age` from 0 to 1.
const PLACES = {
  water:/* glsl */ `
  if (sort<.5) { // water that is thrown up and comes apart
    age = fract(own.x+fallTime*(1.05+.6*own.y));
    spot += vec3(side*(.95+.25*age),.02+(.35+.75*own.w)*1.7*age*(1.-age),.10+(.10+.42*own.y)*age);
    size = vec2(.13+.10*own.w+.22*age,.17+.16*own.w+.16*age);
  } else if (sort<1.5) {
    age = fract(own.x+fallTime*(1.05+.6*own.y));
    float turn = own.z*6.283, fast = .35+1.05*own.w; // up and down again
    spot += vec3(side*.95+cos(turn)*fast*.6*age,.04+(.45+.95*own.y)*2.2*age*(1.-age),.05+(.25+.75*abs(sin(turn)))*fast*.6*age);
    size = vec2(.75,1.3)*(.006+.010*own.z);
  } else { // drops and shreds that leave the strands, thrown furthest in the middle like these
    age = fract(own.x+fallTime/fallFlight.w);
    float sec = age*fallFlight.w;
    float off = side/fallLand.w, thrown = (1.42-.70*off*off)*(.50+.60*own.w);
    spot = vec3(fallLand.x+side*(sort<2.5 ? .90 : .74)*(1.+.40*age),fallLand.y+fallHigh-fallFlight.y*sec-.5*fallFlight.z*sec*sec,fallLand.z-fallReach.x+fallReach.y*smoothstep(0.,.3,age)+fallFlight.x*thrown*sec+.06*own.y);
    size = sort<2.5 ? vec2(.0055+.006*own.y,.010+.030*age) : vec2(.05+.09*own.y,.12+.20*own.y+.16*age);
    along = normalize((viewMatrix*vec4(0.,fallFlight.y+fallFlight.z*sec,-fallFlight.x*thrown,0.)).xy+vec2(0.,1e-4));
    if (sort>2.5) {
      size *= smoothstep(.10,.55,age); // none before the water has come apart
      age = .16+.50*age;
    }
  }`,
  lava:/* glsl */ `
  if (sort<.5) {
    age = fract(own.x+fallTime*(.09+.05*own.y));
    spot += vec3(side*(.8+.5*age),.15+2.1*age,.1+.35*own.w*age);
    size = vec2(.25+.62*age);
  } else {
    age = fract(own.x+fallTime*(.26+.25*own.y));
    spot += vec3(side*1.05+.22*sin(age*9.+own.z*40.),.05+(.5+1.5*own.w)*age,.02+.5*own.z*age+.16*cos(age*7.+own.w*30.));
    size = vec2(.013+.018*own.z)*(1.-.5*age);
  }`,
  sand:/* glsl */ `
  age = fract(own.x+fallTime*(.16+.12*own.y));
  spot += vec3(side*(.9+1.1*age),.02+(.12+.5*own.z)*sqrt(age),.05+(.2+.9*own.w)*age);
  size = vec2(.18+.55*age);`,
  void:/* glsl */ `
  if (sort<.5) {
    age = fract(own.x+fallTime*(.12+.08*own.y));
    float turn = own.z*6.283+age*2.6;
    spot += vec3(cos(turn)*(.35+.9*age),.04+.55*age*own.w,sin(turn)*(.3+.6*age)+.2);
    size = vec2(.24+.5*age);
  } else {
    // Sparks do not fall: they are drawn up along the sheet.
    age = fract(own.x+fallTime*(.10+.12*own.y));
    spot += vec3(side*1.25+.14*sin(age*8.+own.z*30.),fallHigh*age*(.5+.6*own.w),.10+.35*own.z-.45*age*age);
    size = vec2(.014+.022*own.z);
  }`,
};
export const sprayPlace = (kind) => /* glsl */ `
  float age = 0., side = (own.z*2.-1.)*fallLand.w; vec2 size = vec2(.1);
  vec3 spot = fallLand.xyz;
  vec2 along = vec2(0.,1.); // where its long side points, as one sees it
  ${PLACES[kind]}
  spot += wind*(.10+.12*own.y)*age*(1.6-sort);
  float turnBy = own.w*6.283+age*(own.y-.5)*2.;
  vec2 corner = (sort<.5 ? mat2(cos(turnBy),sin(turnBy),-sin(turnBy),cos(turnBy))*(position.xy*size) : mat2(along.y,-along.x,along)*(position.xy*size));
  sprayAt = position.xy; sprayLife = vec2(age,sort); sprayOwn = own;
  vec3 transformed = spot;
`;
export const sprayHead = (kind) => /* glsl */ `
  varying vec2 sprayAt, sprayLife; varying vec4 sprayOwn;
  uniform float fallTime, fallHigh; uniform vec4 fallLand;
  ${waves}
  ${TONES[kind]}
`;
// A puff and a drop of each kind: how much it covers, its colour and its own light.
const MOTES = {
  water:[['.62*splat*smoothstep(0.,.08,age)','foamTone*(.86+.3*lobes)','vec3(0.)'],['bead*.85*smoothstep(1.,.7,age)','foamTone','.05*skyTone']],
  lava:[['puff*.17','vec3(.16,.13,.13)','vec3(.10,.012,.001)*(1.-age)'],['bead*smoothstep(1.,.5,age)','vec3(0.)','mix(vec3(1.7,.62,.06),vec3(1.1,.10,.004),age)']],
  sand:[['puff*.24','mix(fallTones[2],fallTones[3],.5)','vec3(0.)'],['0.','vec3(1.)','vec3(0.)']],
  void:[['puff*.30','vec3(.03,.012,.05)','fallGloom*.16*(1.-age)'],['bead*smoothstep(1.,.6,age)*(.55+.45*sin(fallTime*5.+sprayOwn.z*40.))','vec3(0.)','fallTint*1.5+vec3(.4,.3,.45)*sprayOwn.y']],
};
export const sprayColours = (kind) => {
  const [puff,drop] = MOTES[kind];
  return /* glsl */ `
  float age = sprayLife.x, reach = length(sprayAt);
  bool isPuff = sprayLife.y<.5 || sprayLife.y>2.5;
  // Uneven lobes keep the puffs from reading as discs.
  float lobes = current(sprayAt*1.7+sprayOwn.xy*31.)*.34+current(sprayAt*3.9+sprayOwn.zw*17.)*.16;
  float puff = pow(1.-smoothstep(.10,1.,reach+lobes),1.4)*smoothstep(0.,.14,age)*pow(1.-age,1.2), bead = 1.-smoothstep(.15,1.,reach);
  // Torn clumps of drops, which thin out from their edges.
  float torn = .40*current(sprayAt*2.4+sprayOwn.xy*23.)+.36*current(sprayAt*vec2(8.,5.)+sprayOwn.zw*41.)+.34*current(sprayAt*vec2(19.,12.)+sprayOwn.yx*57.), splat = smoothstep(.0,.42,torn+.62-1.05*reach-.85*age);
  diffuseColor = isPuff ? vec4(${puff[1]},${puff[0]}) : vec4(${drop[1]},${drop[0]});
  totalEmissiveRadiance += isPuff ? ${puff[2]} : ${drop[2]};
`;
};

// ---- a fall that has frozen
export const iceHead = /* glsl */ `
  varying vec4 fallRun; varying vec2 fallLayer;
  ${waves}
`;
export const iceColours = /* glsl */ `#include <normal_fragment_maps>
{
  float u = fallRun.w, y = fallRun.y, drop = fallRun.z, shoal = 1.-smoothstep(0.,.17,fallLayer.y), front = fallLayer.x;
  vec3 out0 = inverseTransformDirection(normal,viewMatrix);
  float falls = smoothstep(.01,.06,drop), rim = 1.-abs(dot(normal,normalize(vViewPosition)));
  // Milky bands run down the ice, and clear blue shows between them.
  float sway = current(vec2(u*2.1,y*1.3)), band = current(vec2(u*9.+.8*sway,y*1.1)), fine = current(vec2(u*27.+sway,y*2.6)), knot = current(vec2(u*5.,y*5.5+front*7.));
  float milk = smoothstep(-.55,.85,.55*band+.35*fine+.4*knot+.5*front-.2);
  vec3 ice = mix(vec3(.075,.20,.30),vec3(.36,.54,.62),milk);
  ice = mix(ice,vec3(.66,.77,.80),smoothstep(.35,.95,.5*band+.5*knot+.55*rim+.25*front));
  float haze = current(vec2(u*1.1,y*.9))+.3*current(vec2(u*6.,y*5.));
  vec3 lake = mix(vec3(.085,.17,.24),vec3(.20,.32,.39),smoothstep(-1.,1.,haze));
  lake = mix(lake,vec3(.52,.63,.65),.84*smoothstep(.10,.95,shoal+.30*haze+.12));
  ice = mix(lake,ice,falls);
  // Snow lies on whatever looks up.
  float snow = smoothstep(.62,.95,out0.y+.20*fine+.22*knot)*mix(.22,.75,falls)*(1.-.8*smoothstep(.97,1.,drop));
  ice = mix(ice,vec3(.84,.90,.93),snow);
  ice *= mix(.72,1.,smoothstep(-.6,.5,out0.y+.5+.6*front));
  diffuseColor = vec4(ice,1.);
  totalEmissiveRadiance += vec3(.004,.022,.034)*falls*(1.-snow)*(.6+.8*rim);
  normal = normalize(normal+.28*(viewMatrix*vec4(0.,1.,0.,0.)).xyz);
}`;

// ---- the rock beside a fall is wet, or shines in the light of what falls
export const nearFallVertex = (code) => 'varying vec3 besideFall;\n'+code.replace('#include <project_vertex>',/* glsl */ `#include <project_vertex>
{
  vec4 p = vec4(transformed,1.);
  #ifdef USE_INSTANCING
    p = instanceMatrix*p;
  #endif
  besideFall = (modelMatrix*p).xyz;
}`);
export const nearFallHead = /* glsl */ `
  varying vec3 besideFall;
  uniform vec3 fallTop, fallFoot, fallGlow; uniform float fallWet, fallTime;
`;
export const nearFallShade = /* glsl */ `
{
  vec3 down = fallFoot-fallTop, way = besideFall-fallTop;
  float far = length(way-down*clamp(dot(way,down)/dot(down,down),0.,1.));
  float foot = smoothstep(1.3,.2,besideFall.y-fallFoot.y);
  float ragged = .16*sin(besideFall.x*5.3+besideFall.y*2.1)+.10*sin(besideFall.y*9.+besideFall.z*7.+besideFall.x*3.);
  diffuseColor.rgb *= 1.-fallWet*(1.+.35*foot)*(1.-smoothstep(.55+.35*foot,1.35+.6*foot,far+ragged));
  // Turf at its foot gives way to wet soil, also on the slope between the rock and the pool. Turf has hardly any blue, unlike rock.
  float turf = smoothstep(.3,.6,1.-diffuseColor.b/max(diffuseColor.g,.001));
  float soil = max(1.3*fallWet*(1.-smoothstep(.5,1.7,far+ragged)),min(1.,2.4*fallWet)*turf*(1.-smoothstep(1.3,2.2,far+ragged)));
  diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.060,.052,.040)*(1.+.5*ragged),foot*soil);
  float shine = 1./(1.+3.2*far*far);
  totalEmissiveRadiance += fallGlow*(.045+.9*diffuseColor.rgb)*shine*shine*(.92+.08*sin(fallTime*2.3+besideFall.y*2.));
}
#include <lights_lambert_fragment>`;
