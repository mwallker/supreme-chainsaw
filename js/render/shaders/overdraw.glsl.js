// The view of the layers that are drawn over each other, see overdraw.js.

/** One layer more: the smallest step of a channel with 8 bits. */
export const layerFragment = /* glsl */ `void main() { gl_FragColor = vec4(1./255.); }`;

export const screenVertex = /* glsl */ `
varying vec2 at;
void main() { at = uv; gl_Position = vec4(position.xy,0.,1.); }`;

/** The number of layers as a colour. `stops` are [layers, [r, g, b]] with parts of 1, in rising order. */
export const heatFragment = stops => /* glsl */ `
uniform sampler2D layers;
varying vec2 at;
void main() {
  float n = texture2D(layers,at).r*255.;
  vec3 heat = vec3(${stops[0][1]});
${stops.slice(1).map(([n,rgb],i)=>`  heat = mix(heat,vec3(${rgb}),clamp((n-${stops[i][0].toFixed(1)})/${(n-stops[i][0]).toFixed(1)},0.,1.));`).join('\n')}
  gl_FragColor = vec4(heat,1.);
}`;

export const copyFragment = /* glsl */ `
uniform sampler2D layers;
varying vec2 at;
void main() { gl_FragColor = texture2D(layers,at); }`;
