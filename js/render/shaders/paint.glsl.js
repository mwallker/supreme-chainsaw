// The painted look: the passes that turn a finished frame into a painting, see ../paint-filter.js.

export const paintVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }`;

// Which way the picture changes at each point (structure tensor), at half size.
export const paintFlow = /* glsl */ `
uniform sampler2D frame; uniform vec2 px; varying vec2 vUv;
vec3 at(float x, float y) { return texture2D(frame, vUv + vec2(x, y) * px).rgb; }
void main() {
  vec3 a = at(-1., -1.), b = at(1., -1.), c = at(-1., 1.), d = at(1., 1.);
  vec3 dx = (b + d - a - c) * .25 + (at(1., 0.) - at(-1., 0.)) * .5;
  vec3 dy = (c + d - a - b) * .25 + (at(0., 1.) - at(0., -1.)) * .5;
  gl_FragColor = vec4(dot(dx, dx), dot(dy, dy), dot(dx, dy), 1.);
}`;

export const paintBlur = /* glsl */ `
uniform sampler2D flow; uniform vec2 dir; varying vec2 vUv;
void main() {
  vec4 sum = texture2D(flow, vUv) * .204;
  sum += (texture2D(flow, vUv + dir * 1.41) + texture2D(flow, vUv - dir * 1.41)) * .304;
  sum += (texture2D(flow, vUv + dir * 3.29) + texture2D(flow, vUv - dir * 3.29)) * .094;
  gl_FragColor = sum;
}`;

// Anisotropic Kuwahara filter: average eight slices of an ellipse laid along the shape, and keep the calmest slices.
// Texture melts into dabs while the borders between things stay sharp.
export const paintDabs = /* glsl */ `
uniform sampler2D frame, flow; uniform vec2 px; uniform float radius, stretch; varying vec2 vUv;
void main() {
  vec3 g = texture2D(flow, vUv).xyz;
  float root = sqrt(max(0., (g.x - g.y) * (g.x - g.y) + 4. * g.z * g.z));
  float major = .5 * (g.x + g.y + root);
  // the direction along the shape is the eigenvector of the smaller change
  vec2 along = g.x > g.y ? vec2(-g.z, major - g.y) : vec2(major - g.x, -g.z);
  along = dot(along, along) > 1e-12 ? normalize(along) : vec2(1., 0.);
  float lean = root / (g.x + g.y + 1e-4) * stretch;
  mat2 shape = mat2(along * (1. + lean), vec2(-along.y, along.x) / (1. + lean));
  vec3 centre = texture2D(frame, vUv).rgb;
  vec4 total = vec4(0.);
  for (int k = 0; k < 8; k++) {
    float turn = float(k) * .78539816;
    vec3 mean = centre * .6, square = centre * centre * .6;
    float weight = .6;
    for (int i = 0; i < TAPS; i++) {
      // One tap near the centre, then pairs further out.
      float ring = floor(float(i + 1) * .5), side = i == 0 ? 0. : mod(float(i), 2.) * 2. - 1.;
      float far = (ring + .65) / (RINGS + .65), spread = turn + side * .27;
      float w = exp(-1.4 * far * far);
      vec3 c = texture2D(frame, vUv + shape * vec2(cos(spread), sin(spread)) * far * radius * px).rgb;
      mean += c * w; square += c * c * w; weight += w;
    }
    mean /= weight;
    vec3 spreadOut = abs(square / weight - mean * mean);
    float calm = 1. / (1. + pow(900. * (spreadOut.r + spreadOut.g + spreadOut.b), 3.));
    total += vec4(mean, 1.) * (calm + 1e-7);
  }
  gl_FragColor = vec4(total.rgb / total.a, 1.);
}`;

// The colours of a biome over the finished picture, see `grade` in ../../data/palettes.js. The tints leave the brightness as it is, and black black.
const GRADE = /* glsl */ `
uniform float grade, gradeColour, gradeContrast; uniform vec3 gradeShade, gradeLight;
vec3 bend(vec3 c, float contrast) { // away from a middle grey or towards it. Black and white stay, so nothing is cut off
  const float MID = .4;
  vec3 dark = MID * pow(c / MID, vec3(contrast)), pale = 1. - (1. - MID) * pow((1. - c) / (1. - MID), vec3(contrast));
  return mix(dark, pale, step(MID, c));
}
vec3 graded(vec3 c) {
  if (grade <= 0.) return c;
  float light = dot(c, vec3(.299, .587, .114));
  vec3 to = mix(vec3(light), c, gradeColour) * mix(gradeShade, gradeLight, smoothstep(.12, .65, light));
  to = bend(clamp(to, 0., 1.), gradeContrast);
  // Fire, poison and marks on the ground say something by their colour: what is that strong keeps its own.
  float strong = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  to = mix(to, c, smoothstep(.45, .75, strong));
  // Less than one step of the screen, so that smooth dark ground does not fall into bands.
  return to + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255.;
}`;

// The grade by itself, for a picture without the painted look.
export const paintGrade = /* glsl */ `
uniform sampler2D frame; varying vec2 vUv;
${GRADE}
void main() { gl_FragColor = vec4(graded(texture2D(frame, vUv).rgb), 1.); }`;

export const paintFinish = /* glsl */ `
uniform sampler2D frame, painted; uniform vec2 px;
uniform float amount, detail, outline, relief, steps, richness, warmth, contrast; varying vec2 vUv;
${GRADE}
const vec3 LUMA = vec3(.299, .587, .114);
vec3 at(float x, float y) { return texture2D(painted, vUv + vec2(x, y) * px).rgb; }
void main() {
  vec3 raw = texture2D(frame, vUv).rgb, c = texture2D(painted, vUv).rgb;
  vec3 a = at(-1., -1.), b = at(1., -1.), d = at(-1., 1.), e = at(1., 1.);
  vec3 l = at(-1., 0.), r = at(1., 0.), u = at(0., -1.), v = at(0., 1.);
  vec3 dx = (b + e - a - d) * .25 + (r - l) * .5, dy = (d + e - a - b) * .25 + (v - u) * .5;
  // Bring back what the dabs swallowed: strong marks such as blades, petals and tile edges return, weak texture stays painted.
  vec3 lost = raw - c;
  c += lost * smoothstep(.015, .11, length(lost) / (.3 + dot(c, LUMA))) * detail; // in the dark, less is needed to stand out
  float light = dot(c, LUMA);

  // Broad steps of light with a soft border between them.
  float level = light * 7., base = floor(level);
  float stepped = (base + smoothstep(.25, .75, level - base)) / 7.;
  c *= mix(1., (stepped + .02) / (light + .02), steps * (1. - smoothstep(.6, .8, light))); // flames keep their hot cores

  // Thick paint: the edges of dabs catch light from the upper left.
  c *= 1. + clamp(dot(vec2(dot(dx, LUMA), dot(dy, LUMA)), vec2(.7, -.7)) * 2.5, -.25, .25) * relief;

  // Ink takes the colour of what it borders. Flames and glows stay free of it.
  float edge = sqrt(dot(dx, dx) + dot(dy, dy));
  float bright = max(max(dot(l, LUMA), dot(r, LUMA)), max(dot(u, LUMA), dot(v, LUMA)));
  float ink = smoothstep(.1, .38, edge) * (1. - smoothstep(.72, .95, bright)) * outline;
  // Thin highlights, such as glints on water, get none: past them it is dark again.
  vec2 rise = vec2(dot(dx, LUMA), dot(dy, LUMA));
  rise /= length(rise) + 1e-5;
  float low = dot(at(-rise.x * 1.5, -rise.y * 1.5), LUMA), high = dot(at(rise.x * 1.5, rise.y * 1.5), LUMA);
  float beyond = min(dot(at(rise.x * 4., rise.y * 4.), LUMA), dot(at(rise.x * 6., rise.y * 6.), LUMA));
  ink *= smoothstep(.15, .6, (beyond - low) / max(high - low, .02));
  c = mix(c, c * c * vec3(.4, .32, .36), min(ink, 1.));

  // Fuller colour, and warm light and cool shade where the biome has no grade of its own.
  light = dot(c, LUMA);
  c = mix(vec3(light), c, 1. + .45 * richness);
  c += mix(vec3(-.018, -.004, .03), vec3(.03, .012, -.022), smoothstep(.12, .65, light)) * warmth;
  c = mix(c, c * c * (3. - 2. * c), .3 * richness);
  c = clamp(c, 0., 1.);

  c = bend(c, contrast);
  gl_FragColor = vec4(graded(mix(raw, c, amount)), 1.);
}`;
