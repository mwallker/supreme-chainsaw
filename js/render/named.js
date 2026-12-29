// Meshes say what they belong to with their name, as "Group/thing": the performance panel lists the draw calls by it, see draw-list.js.

/** A name for `sourceOf` from the id of something: "burning_tree" becomes "Burning tree". */
export const named = (group, id) => {
  const words = String(id).replace(/[_-]+/g, ' ');
  return `${group}/${words[0].toUpperCase()}${words.slice(1)}`;
};
