// How one surface spreads over another in the showroom: where the front is, and the film of rain behind it.

export const spreadMask = /* glsl */ `
  uniform sampler2D arrivalMap, spreadNoise;
  uniform vec3 spreadArea;
  uniform float progress, softness, noiseAmount, noiseScale;
  float coverageAt(vec2 p) {
    if (progress >= 1.0) return 1.0;
    if (progress <= 0.0) return 0.0;
    if (progress <= 0.0) return 0.0;
    float arrival = texture2D(arrivalMap,p*0.5+0.5).r;
    vec2 uv = p*noiseScale;
    float grain = 0.7*texture2D(spreadNoise,uv).r
                + 0.3*texture2D(spreadNoise,uv*3.1+0.37).r;
    // Keep source points anchored and the last edge inside the timeline.
    arrival += noiseAmount*(grain-0.5)*min(arrival,1.0-arrival)*1.9;
    float front = mix(-softness,1.0+softness,progress);
    return smoothstep(arrival-softness,arrival+softness,front);
  }
`;

/** The front at a place of the surface that is drawn. */
export const surfaceMask = /* glsl */ `${spreadMask}
  varying vec2 spreadPosition;
  float coverage() {
    return coverageAt((spreadPosition-spreadArea.xy)/spreadArea.z);
  }
`;

export const revealVertex = instanced => /* glsl */ `void main() {
  spreadPosition = ${instanced ? 'instanceMatrix[3].xz' : 'position.xz'};`;

export const revealFragment = (glow, inverse) => /* glsl */ `
void main() {
  shadeSurface();
  float amount = coverage();
  ${glow ? 'gl_FragColor.rgb += hotCoal * (4.0 * amount * (1.0-amount));' : ''}
  gl_FragColor.a *= ${inverse ? '1.0-amount' : 'amount'};
}`;

export const rainVertex = /* glsl */ `
varying vec2 spreadPosition;
varying float wet;
varying vec3 eye;
void main() {
  spreadPosition = position.xz;
  wet = color.a;
  eye = cameraPosition-position;
  gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);
}`;

export const rainFragment = /* glsl */ `
varying float wet;
varying vec3 eye;
uniform float daylight;
uniform sampler2D skyNoise, uField;
uniform vec4 uBox;
void main() {
  // The mesh is a ring of hexagons wider than the puddle. Cut it along the same soft field as every surface.
  float cover = texture2D(uField,(spreadPosition-uBox.xy)/uBox.zw).r*2.0;
  float amount = coverage()*smoothstep(0.35,0.65,cover);
  // A still puddle reflects the sky. Only the wet boundary advances.
  vec3 view = normalize(eye);
  float grazing = 1.0-clamp(view.y,0.0,1.0);
  vec2 reflection = view.xz*0.12;
  float clouds = texture2D(skyNoise,reflection).r;
  vec3 sky = mix(vec3(0.35,0.72,0.86),vec3(0.81,0.94,1.0),
                 0.48*clouds+0.5*grazing);
  float rim = 4.0*amount*(1.0-amount);
  sky += vec3(0.33,0.26,0.16)*rim;
  gl_FragColor = vec4(sky*mix(vec3(0.36,0.48,0.72),vec3(1.0),daylight),
                      wet*amount*(1.05+0.54*grazing+0.3*rim));
}`;
