// Which of an effect and a waterfall hides the other. Both are see-through, so the depth buffer cannot tell. While a waterfall is in view,
// everything given to add() is drawn twice: first what is further from the camera than the waterfall, then the waterfall, then what is nearer.
// The cut is made at each pixel, so a blast can stand on both sides, and flames and particles that share a draw call are told apart.
import * as THREE from 'three';

/** x: 1 draws what is nearer than y metres from the camera, -1 what is further, 0 everything. Set just before each draw call. */
export const FALL_CUT = { value: new THREE.Vector2() };
const head = 'uniform vec2 fallCut;\n';

/** Lets the shader of a material leave out one side. `depth` is the distance of a pixel, in GLSL. A shader that knows fallCut already cuts itself. */
export function cuttable(material, depth = '1./gl_FragCoord.w') {
  if (material.userData.fallCut) return material;
  material.userData.fallCut = true;
  const cut = (source) => head + source.replace(/void\s+main\s*\(\s*(void)?\s*\)\s*\{/, `$&\n  if (fallCut.x != 0. && (${depth} >= fallCut.y) == (fallCut.x > 0.)) discard;`);
  if (material.isShaderMaterial) {
    material.uniforms.fallCut = FALL_CUT;
    if (!material.fragmentShader.includes('fallCut')) material.fragmentShader = cut(material.fragmentShader);
    return material;
  }
  const own = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, gl) => {
    own.call(material, shader, gl);
    shader.uniforms.fallCut = FALL_CUT;
    shader.fragmentShader = cut(shader.fragmentShader);
  };
  material.customProgramCacheKey = () => key + '|fall-cut';
  return material;
}

const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };

/** The same object once more, with all its data, drawn before the waterfall. */
function farSide(mesh, cut) {
  const twin = Object.create(mesh, { id: { value: new THREE.Object3D().id } });
  const own = (name, value) => Object.defineProperty(twin, name, { value, writable: true, configurable: true, enumerable: true });
  own('parent', null); own('children', []); own('castShadow', false); own('raycast', () => {});
  own('matrixAutoUpdate', false); own('matrixWorldAutoUpdate', false); // it stands where the other one does
  own('renderOrder', -3.2 + mesh.renderOrder * .01); // over the ground and its surfaces, under the waterfall
  own('onBeforeRender', (gl, scene, camera, geometry, material) => cut.side(-1, material));
  Object.defineProperty(twin, 'visible', { get: () => mesh.count !== 0 && shown(mesh) });
  Object.defineProperty(twin, 'material', { get: () => mesh.material, set() {} }); // the views of the performance panel change it on the other one
  return twin;
}

export class FallCut {
  #twins = new Map(); #active = false; #depth = 0;
  constructor(scene) {
    this.far = new THREE.Group();
    this.far.name = 'Effects/Behind a waterfall';
    this.far.visible = false;
    scene.add(this.far);
  }
  side(way, material) {
    FALL_CUT.value.set(this.#active ? way : 0, this.#depth);
    if (material.isShaderMaterial) material.uniformsNeedUpdate = true;
  }
  /** Tells where the waterfall is, in every frame: metres from the camera along its view, or null while none is in view. */
  set depth(value) {
    this.#active = this.far.visible = value !== null;
    this.#depth = value ?? 0;
  }
  /** Sorts something see-through by its distance. Its material must be cuttable(). */
  add(mesh) {
    if (this.#twins.has(mesh)) return;
    const twin = farSide(mesh, this);
    mesh.onBeforeRender = (gl, scene, camera, geometry, material) => this.side(1, material);
    this.#twins.set(mesh, twin);
    this.far.add(twin);
  }
  remove(mesh) {
    this.#twins.get(mesh)?.removeFromParent();
    this.#twins.delete(mesh);
  }
}
