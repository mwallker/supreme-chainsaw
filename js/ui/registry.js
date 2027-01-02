// The components of the HUD and the menus by their name, for the campaign and for ui-components.html alike. A component's module
// registers itself here when it is imported; js/ui/components.js imports them all.

const registered = new Map();

/** Dark glass or light, for what stands over the scene. */
export const HUD_DARK = true;

/** `create(options)` builds one and returns what controls it. */
export function registerComponent(id, create) {
  if (registered.has(id)) throw new Error(`Component "${id}" is registered twice`);
  registered.set(id, create);
}

export function createComponent(id, options) {
  const create = registered.get(id);
  if (!create) throw new Error(`No component "${id}": is its module listed in js/ui/components.js?`);
  return create(options);
}
