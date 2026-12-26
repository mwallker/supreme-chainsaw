// Lava: the rivers, the lakes, the streams on a hill and what falls from there have one paint.

/**
 * A glowing body with paler streams in it, which run with the current, meet and part again, and close in redder patches. The streams are where a
 * wide random field is zero: such lines never end, and they get broad and bright where two of them meet. Two layers of it move at different
 * speeds, so that they change on their way.
 */
export const molten = /* glsl */ `
  uniform sampler2D waveTile;
  float foldOf(vec2 p) { return (texture2D(waveTile,p).b*2.-1.)*2.78; } // about -2 to 2, 0 on average
  // 'q' is metres across and along the current, and 'gone' how far each layer has moved. x is the field of the streams, y one for what is finer,
  // and z tells where the skin has cooled.
  vec3 foldsAt(vec2 q, vec2 gone) {
    vec2 one = vec2(q.x,q.y-gone.x), two = vec2(q.x,q.y-gone.y);
    float a = foldOf(one*vec2(.56,.170)), b = foldOf(two*vec2(-.71,.205)+vec2(.37,.53)), c = foldOf(one*vec2(1.55,.47)+vec2(.2,.7));
    return vec3(.66*a+.66*b+.24*c,.62*b-.55*a+.55*c,foldOf(one*vec2(.33,.17)+vec2(.61,.28))+.30*c);
  }
  // From 0, a cooled skin, over red and orange to 1, the palest yellow. The tones lie beside each other like strokes of a brush, with soft edges.
  float heatOf(vec3 folds, float warm) {
    float far = abs(folds.x)-.25*warm, wide = max(.05,.135+.075*folds.y+.08*warm), soft = fwidth(folds.x), ragged = .10*folds.y;
    float heat = .66+.05*folds.y+.10*warm;
    heat = mix(heat,.56+.06*warm,smoothstep(.40,.60+soft,far+ragged));
    heat = mix(heat,.42+.06*warm,smoothstep(.78,1.00+soft,far-ragged));
    heat = mix(heat,.27+.10*warm,smoothstep(1.32,1.56+soft,far+ragged));
    float lace = (1.-smoothstep(.05,.24+soft,abs(folds.y-.35)))*smoothstep(.45,.8,far);
    heat = mix(heat,.69+.1*warm,.75*lace);
    heat = mix(heat,.86+.08*warm,1.-smoothstep(wide*.8,wide*1.9+soft,far));
    heat = mix(heat,.965+.1*warm,1.-smoothstep(wide*.25,wide*.85+soft,far));
    float skin = folds.z-1.2*warm;
    heat = mix(heat,.80,.6*smoothstep(1.60,1.74,skin));
    return mix(heat,.10+.09*folds.y+.05*folds.x,smoothstep(1.76,1.94,skin));
  }
  vec3 glowOf(float heat) {
    const vec3 skin = vec3(.150,.034,.016), red = vec3(.335,.052,.016), ember = vec3(.545,.063,.014), orange = vec3(1.0,.072,.006),
      amber = vec3(1.22,.155,.012), gold = vec3(1.45,.255,.020), pale = vec3(1.80,.400,.030);
    vec3 c = mix(skin,red,smoothstep(.0,.20,heat));
    c = mix(c,ember,smoothstep(.20,.40,heat));
    c = mix(c,orange,smoothstep(.40,.60,heat));
    c = mix(c,amber,smoothstep(.60,.78,heat));
    c = mix(c,gold,smoothstep(.78,.90,heat));
    return mix(c,pale,smoothstep(.90,1.,heat))*(1.+.35*max(0.,heat-1.));
  }
`;

export const lavaHead = (waves) => /* glsl */ `
  uniform float flowTime;
  uniform sampler2D bed, course;
  uniform vec4 region, fallAt;
  ${waves}
  ${molten}
`;

export const lavaFlow = /* glsl */ `
  #include <normal_fragment_begin>
  vec2 p = cameraPosition.xz-(vViewPosition*mat3(viewMatrix)).xz, uv = (p-region.xy)/region.zw;
  float depth = .5-texture2D(bed,uv).r;
  vec4 way = texture2D(course,uv); // metres along and across the current, whether there is one, and metres to the bank
  // A river moves on. In a lake the layers go past each other, and it churns where it is.
  vec3 folds = foldsAt(way.yx,flowTime*(way.z>.5 ? vec2(.125,.092) : vec2(.028,-.024)));
  // A stream follows every bank and goes round every stone.
  float beside = 1.-smoothstep(.04,.17,depth+.03*folds.y);
  folds.x = mix(folds.x,(depth-.060-.025*folds.y)*14.,beside);
  // What falls in heats it up and sends out rings.
  vec2 away = p-fallAt.xy;
  away.x -= clamp(away.x,-fallAt.z,fallAt.z);
  float far = length(away), beaten = fallAt.w*exp(-far*1.25);
  folds.x = mix(folds.x,1.35*sin(far*7.5-flowTime*1.7+1.5*folds.x+.4*folds.y),clamp(1.1*beaten,0.,.62));
  float warm = 1.3*beaten+.10*smoothstep(.15,.8,way.w)-.35*(1.-smoothstep(.0,.035,depth));
  diffuseColor = vec4(0.,0.,0.,1.);
  totalEmissiveRadiance += glowOf(heatOf(folds,warm));
`;
