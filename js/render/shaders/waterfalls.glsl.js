// What pours over a cliff: water and its ice, lava, sand and the matter of the void. Everything that moves is a function of the time alone, so it
// stops and starts again with the scene.
import { waves } from './water.glsl.js';
import { basalt } from './drylands.glsl.js';

// ---- the sheet, from the spring down to where it lands
// `run` is how far across it is from edge to edge as -1 to 1, the seconds until it gets there, how far down as 0 to 1, and metres from the
// middle. `layer` is 1 for what is in front, and the depth of the stream in metres. A pattern that is fixed to the seconds travels with what
// falls, and stretches as that gets faster. Never multiply the time by anything that differs from place to place: the pattern would be
// drawn out further and further the longer the scene runs.
export const sheetVertex = (code) => 'attribute vec4 run; attribute vec2 layer; varying vec4 fallRun; varying vec2 fallLayer;\n'+code.replace(
  '#include <begin_vertex>','#include <begin_vertex>\nfallRun = run; fallLayer = layer;');

const TONES = {
  water:'uniform vec3 fallTint;\n#define fallFoam mix(vec3(dot(fallTint,vec3(.3,.6,.1))),fallTint,.45)', lava:'', sand:'uniform vec3 fallTones[4];',
  void:'uniform vec3 fallTint;\n#define fallGloom (fallTint*vec3(1.12,1.4,.6))',
};
export const sheetHead = (kind) => /* glsl */ `
  varying vec4 fallRun; varying vec2 fallLayer;
  uniform float fallTime, fallHigh;
  uniform vec4 fallLand;
  ${waves}
  ${kind==='lava' ? basalt : TONES[kind]}
`;

const SHEETS = {
  water:/* glsl */ `
  // Ropes of water keep their place at the lip. What travels down them are knots and gaps.
  float sway = current(vec2(u*1.3,tau*1.1));
  float rope = current(vec2(u*4.6+3.,.22*fallTime+drop*.8));
  float knots = current(vec2(u*4.4+.9*sway+own,tau*5.2)), threads = current(vec2(u*11.+1.8*sway+.8*knots+own,tau*8.5+7.)), fine = current(vec2(u*29.+2.*knots+own,tau*15.));
  float body = .42*rope+.66*knots+.52*threads+.26*fine;
  float white = smoothstep(.10-.55*drop,.95-.60*drop,body);
  white = max(white,.8*smoothstep(.10,.03,drop)*falls*smoothstep(-.2,.7,threads+.4*fine)); // it breaks at the lip
  // The stream above has the colours of the river: dark over its shoals, with a thin waterline, and ripples that run along it.
  vec2 q = vec2(u,tau*.75);
  float chop = ripples(q*vec2(7.,8.)+.4*sway,fallTime*.9), small = ripples(q*vec2(17.,19.)+.4*chop,-fallTime*1.3), stroke = .30*sway+.62*chop+.26*small;
  float shoal = 1.-smoothstep(0.,.17,depth), bank = 1.-smoothstep(.002,.016+fwidth(depth),abs(depth-.018-.010*stroke));
  vec3 river = mix(vec3(.029,.074,.105),vec3(.066,.152,.228),smoothstep(-.65,.75,.8*sway+.3*chop))*(1.+.13*stroke+.07*small);
  river = mix(river,vec3(.018,.034,.033)*(1.+.36*stroke),.87*shoal);
  river += vec3(.17,.19,.19)*smoothstep(1.1,1.65,chop+.48*small+.35*sway)+vec3(.30,.30,.24)*bank*smoothstep(-.23,.56,stroke);
  vec3 deep = mix(vec3(.055,.135,.185),vec3(.25,.41,.49),smoothstep(-.7,.7,body));
  vec3 tone = mix(river,deep,falls);
  tone = mix(tone*fallTint,vec3(.80,.89,.92)*fallFoam,white*falls);
  float edge = 1.-abs(t);
  float fray = smoothstep(.02,.34,edge+.20*knots+.16*threads+.05*fine+.05)*smoothstep(0.,.16,edge+.05*fine)*landing;
  float gaps = smoothstep(-.95,-.35,body+.45*edge-.25*drop);
  float cover = mix(.97-.24*shoal,mix(.62,.95,white)*gaps,falls)*mix(1.,fray,falls);
  if (fallLayer.x>.5) cover = smoothstep(.18,.62,body-.25+.25*drop)*fray*.85*smoothstep(.08,.3,drop); // only the brightest strands stand in front
  cover *= smoothstep(0.,.35,fallRun.y);
  diffuseColor = vec4(tone,cover);`,
  lava:/* glsl */ `
  // Crust forms on the stream, tears apart over the edge and hangs in the melt as dark rags.
  float sway = current(vec2(u*1.7,tau*.9));
  vec2 q = vec2(u*2.3+.5*sway,tau*1.15);
  q = warpStone(q);
  vec2 plate = plates(q);
  float grit = .55*current(vec2(u*17.,tau*5.))+.45*current(vec2(u*41.,tau*11.));
  float fold = current(vec2(u*9.+1.2*sway,tau*1.6));
  float edge = 1.-abs(t);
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
  if (fallLayer.x>.5) diffuseColor.a = 0.;`,
  sand:/* glsl */ `
  float sway = current(vec2(u*1.6,tau*1.3));
  float rope = current(vec2(u*5.2+3.,.3*fallTime+drop)), streams = current(vec2(u*8.5+.6*sway+own,tau*2.6)), threads = current(vec2(u*24.+sway+own,tau*4.2)), grain = current(vec2(u*62.,tau*24.));
  float body = .5*rope+.5*streams+.42*threads+.22*grain, edge = 1.-abs(t);
  float ripple = current(vec2(u*2.2+.6*sway,tau*5.5));
  vec3 tone = mix(fallTones[1],fallTones[2],smoothstep(-.9,.25,mix(.55+.25*ripple+.35*streams,body,falls)));
  tone = mix(tone,fallTones[3],smoothstep(.15,.95,mix(.8*streams+.3*ripple+.3*grain,body+.25*drop,falls)));
  tone = mix(tone,fallTones[0],.4*smoothstep(-.3,-1.1,body)*falls);
  tone *= 1.+.16*grain;
  float fray = smoothstep(.02,.42,edge+.22*streams+.22*threads+.08*grain-.10*drop)*landing;
  float cover = mix(1.,smoothstep(-1.15,-.35,body+.7*edge-.45*drop),falls)*mix(smoothstep(.0,.75,bed+.25*streams+.12*grain),fray,falls)*mix(1.,.93,falls);
  if (fallLayer.x>.5) cover = smoothstep(.2,.7,body-.2)*fray*.7*smoothstep(.06,.3,drop);
  diffuseColor = vec4(tone,cover*smoothstep(0.,.5,fallRun.y));`,
  void:/* glsl */ `
  // Dark matter that comes apart into wisps, with threads of light in it.
  float sway = current(vec2(u*1.5+own,tau*.9)), curl = current(vec2(u*3.1+.8*sway,tau*1.7+4.));
  float veil = .6*curl+.5*current(vec2(u*7.+1.3*curl+own,tau*2.6)), fine = current(vec2(u*21.+2.*curl,tau*4.5));
  float edge = 1.-abs(t), beat = .5+.5*sin(fallTime*1.3+3.*sway-drop*5.);
  float line = current(vec2(u*3.6+1.1*curl+own,tau*1.25+9.)), hair = current(vec2(u*9.5+1.6*sway+own,tau*2.1+2.));
  float thread = 1.-smoothstep(.015,.075+fwidth(line),abs(line)), wisp = 1.-smoothstep(.01,.10+fwidth(hair),abs(hair));
  float run = smoothstep(-.35,.6,veil+.4*sway);
  float cover = smoothstep(.0,.55,edge+.42*veil+.10*fine-.12*drop)*mix(.96,.90,falls)*landing;
  cover = mix(smoothstep(.0,.5,bed+.3*veil),cover,falls);
  if (fallLayer.x>.5) cover = (.75*thread*run+.35*smoothstep(.3,.9,veil))*smoothstep(.1,.35,drop)*smoothstep(.1,.5,edge+.2*veil);
  diffuseColor = vec4(mix(vec3(.010,.004,.020),vec3(.050,.020,.085),smoothstep(-.4,.9,veil+.3*fine)),cover*smoothstep(0.,.9,fallRun.y));
  totalEmissiveRadiance += fallGloom*(.10+.42*smoothstep(-.1,.9,veil+.35*fine)+.30*smoothstep(.45,.05,edge+.3*veil))*(.55+.45*beat)
    + fallTint*(1.5*thread*run*(.4+.6*beat)+.85*wisp*smoothstep(-.4,.5,sway+.3*veil))
    + vec3(.55,.32,.62)*thread*thread*run*beat*.8
    + fallTint*.5*smoothstep(.72,1.,drop)*(.5+.5*veil)+fallGloom*.5*(1.-bed)*(.5+.5*beat);`,
};
export const sheetColours = (kind) => /* glsl */ `
  float t = fallRun.x, tau = fallRun.y-fallTime, drop = fallRun.z, depth = fallLayer.y, u = fallRun.w, own = fallLayer.x*17.3;
  float falls = smoothstep(.0,.10,drop), bed = smoothstep(.0,.15,depth); // 0 along the banks
  float landing = 1.-smoothstep(.90,.99,drop+.045*current(vec2(u*9.,fallTime*2.1))); // it goes under in the splash, not along a line
  ${SHEETS[kind]}
`;

// What falls is lit from all sides, for light goes through it.
export const sheetNormal = /* glsl */ `#include <normal_fragment_maps>
normal = normalize(normal*faceDirection+1.1*(viewMatrix*vec4(0.,1.,0.,0.)).xyz);`;

// ---- where it lands
export const splashVertex = (code) => 'varying vec3 splashAt;\n'+code.replace('#include <begin_vertex>','#include <begin_vertex>\nsplashAt = position;');
export const splashHead = (kind) => /* glsl */ `
  varying vec3 splashAt;
  uniform float fallTime, fallHigh;
  uniform vec4 fallLand; // the middle, and in w half the width of what comes down
  ${waves}
  ${TONES[kind]}
`;
const SPLASHES = {
  water:/* glsl */ `
  float swirl = current(at*2.1+vec2(.0,-.35)*fallTime);
  float boil = current(at*6.5+vec2(.9*swirl,-1.7*fallTime))+.6*current(at*13.+vec2(1.3*fallTime,-1.1*fallTime));
  float churn = 1.-smoothstep(.10,.85,far+.20*boil+.14*swirl);
  // Rings of foam run outwards and break up on the way.
  float wave = sin((far-.62*fallTime)*13.+2.2*swirl+.7*boil), ring = smoothstep(.35,.95,wave+.35*boil)*smoothstep(1.35,.35,far)*smoothstep(-.5,.35,swirl+.3*boil);
  float lace = smoothstep(.30,.75,current(at*4.2+vec2(.5*swirl,-.55*fallTime))+.35*boil)*smoothstep(1.2,.4,far);
  float foam = max(churn*(.72+.28*boil),max(.55*ring,.42*lace));
  diffuseColor = vec4(mix(vec3(.55,.68,.73),vec3(.88,.93,.94),smoothstep(.2,.9,foam))*fallFoam,clamp(foam,0.,.95)*rim);`,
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
  uniform float fallTime, fallHigh; uniform vec4 fallLand; uniform vec3 wind;
  varying vec2 sprayAt, sprayLife; varying vec4 sprayOwn;
`;
// Each sets `spot`, `size` in metres and `age` from 0 to 1.
const PLACES = {
  water:/* glsl */ `
  if (sort<.5) {
    age = fract(own.x+fallTime*(.20+.14*own.y));
    spot += vec3(side*(1.+.5*age),.06+(.25+.95*own.z)*sqrt(age),.05+(.1+.75*own.w)*age);
    size = vec2(.20+.50*age+.22*own.y);
  } else {
    age = fract(own.x+fallTime*(1.05+.6*own.y));
    float turn = own.z*6.283, fast = .35+.95*own.w; // up and down again
    spot += vec3(side*.95+cos(turn)*fast*.55*age,.04+(.45+.75*own.y)*2.2*age*(1.-age),.05+(.25+.75*abs(sin(turn)))*fast*.55*age);
    size = vec2(.75,1.5)*(.007+.011*own.z);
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
  ${PLACES[kind]}
  spot += wind*(.10+.12*own.y)*age*(1.6-sort);
  float turnBy = own.w*6.283+age*(own.y-.5)*2.;
  vec2 corner = (sort<.5 ? mat2(cos(turnBy),sin(turnBy),-sin(turnBy),cos(turnBy))*position.xy : position.xy)*size;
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
  water:[['puff*.20','vec3(.86,.92,.94)*fallFoam','vec3(0.)'],['bead*.85*smoothstep(1.,.7,age)','vec3(.92,.96,.97)*fallFoam','vec3(.03)']],
  lava:[['puff*.17','vec3(.16,.13,.13)','vec3(.10,.012,.001)*(1.-age)'],['bead*smoothstep(1.,.5,age)','vec3(0.)','mix(vec3(1.7,.62,.06),vec3(1.1,.10,.004),age)']],
  sand:[['puff*.24','mix(fallTones[2],fallTones[3],.5)','vec3(0.)'],['0.','vec3(1.)','vec3(0.)']],
  void:[['puff*.30','vec3(.03,.012,.05)','fallGloom*.16*(1.-age)'],['bead*smoothstep(1.,.6,age)*(.55+.45*sin(fallTime*5.+sprayOwn.z*40.))','vec3(0.)','fallTint*1.5+vec3(.4,.3,.45)*sprayOwn.y']],
};
export const sprayColours = (kind) => {
  const [puff,drop] = MOTES[kind];
  return /* glsl */ `
  float age = sprayLife.x, reach = length(sprayAt);
  bool isPuff = sprayLife.y<.5;
  // Uneven lobes keep the puffs from reading as discs.
  float lobes = current(sprayAt*1.7+sprayOwn.xy*31.)*.34+current(sprayAt*3.9+sprayOwn.zw*17.)*.16;
  float puff = pow(1.-smoothstep(.10,1.,reach+lobes),1.4)*smoothstep(0.,.14,age)*pow(1.-age,1.2), bead = 1.-smoothstep(.15,1.,reach);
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
