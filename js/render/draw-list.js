// Where the draw calls of a frame come from, for the performance panel. Everything three.js draws goes through one function of the
// renderer, which is wrapped here. What a mesh belongs to is said by its `name`, or that of the nearest parent that has one, as
// "Group/thing": set it where something is put into the scene. What has no name is listed under "Other", so that gaps show.

/** The names of what is drawn for each kind of thing: a group, and what it is in there. */
export function sourceOf(object) {
  for (let o = object; o; o = o.parent) {
    const at = o.name ? o.name.indexOf('/') : -1;
    if (at > 0) return [o.name.slice(0, at), o.name.slice(at + 1)];
  }
  const material = Array.isArray(object.material) ? object.material[0] : object.material;
  return ['Other', `${object.name || object.type} ${material?.type || ''}`.trim()];
}
/** A name for `sourceOf` from the id of something: "burning_tree" becomes "Burning tree". */
export const named = (group, id) => {
  const words = String(id).replace(/[_-]+/g, ' ');
  return `${group}/${words[0].toUpperCase()}${words.slice(1)}`;
};

const zero = () => ({ calls: 0, shadows: 0, triangles: 0 });
const count = (to, shadow, calls, triangles) => { if (shadow) to.shadows += calls; else { to.calls += calls; to.triangles += triangles; } };

/** Counts what a THREE.WebGLRenderer draws between begin() and end(). `calls` and `triangles` are those of the picture, `shadows` the calls into the shadow map. */
export class DrawList {
  #on = false; #detail = false; #inside = false; #sources = new WeakMap();
  /** `work` counts the shaders (trackGpuWork), and `firstUse(count, source)` is told what was drawn with new ones. */
  constructor(renderer, work = null, firstUse = null) {
    this.total = zero();
    this.things = new Map(); // "Group/thing" → { group, thing, calls, shadows, triangles }, empty unless begin() was asked for it
    const own = renderer.renderBufferDirect, { info } = renderer;
    renderer.renderBufferDirect = (camera, scene, geometry, material, object, part) => {
      // Both sides of a pane are drawn by calling this again from within. `info.aside` is set while something draws over the finished picture.
      if (!this.#on || this.#inside || info.aside) return own.call(renderer, camera, scene, geometry, material, object, part);
      const { calls, triangles } = info.render, used = work?.used;
      this.#inside = true;
      try { own.call(renderer, camera, scene, geometry, material, object, part); } finally { this.#inside = false; }
      if (work && work.used !== used) firstUse(work.used - used, sourceOf(object));
      // The difference and not one: empty meshes come here too, and draw nothing.
      if (info.render.calls !== calls) this.#add(object, scene === null, info.render.calls - calls, info.render.triangles - triangles); // only the shadow map is drawn without a scene
    };
  }
  #add(object, shadow, calls, triangles) {
    count(this.total, shadow, calls, triangles);
    if (!this.#detail) return;
    let source = this.#sources.get(object);
    if (!source) this.#sources.set(object, source = sourceOf(object));
    const key = source.join('/');
    if (!this.things.has(key)) this.things.set(key, { group: source[0], thing: source[1], ...zero() });
    count(this.things.get(key), shadow, calls, triangles);
  }
  /** Start a frame. `detail` also notes where each call comes from. */
  begin(detail = false) {
    this.total = zero();
    this.things.clear();
    this.#on = true;
    this.#detail = detail;
  }
  end() { this.#on = false; }
  /** The groups with their things, most calls first: [{ name, calls, shadows, triangles, things: [{ name, calls, shadows, triangles }] }] */
  groups() {
    const groups = new Map(), order = (a, b) => b.calls + b.shadows - a.calls - a.shadows || (a.name < b.name ? -1 : 1);
    for (const { group, thing, calls, shadows, triangles } of this.things.values()) {
      if (!groups.has(group)) groups.set(group, { name: group, ...zero(), things: [] });
      const g = groups.get(group);
      g.calls += calls; g.shadows += shadows; g.triangles += triangles;
      g.things.push({ name: thing, calls, shadows, triangles });
    }
    for (const g of groups.values()) g.things.sort(order);
    return [...groups.values()].sort(order);
  }
}
