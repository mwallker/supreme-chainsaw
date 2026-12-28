// Nothing far away from the point that the camera looks at is animated: trees and plants stand still in the wind, creatures keep their pose, what
// their statuses throw into the air is left out, and the smoke of chimneys stops. How far that is, is said here and nowhere else.

/** Metres from the point that the camera looks at, along the ground. */
export const STILL_FROM = 40;
/** The wind dies down over the last metres before that, so that no line shows where it ends. */
export const STILL_EASE = 5;

/** Whether what stands at (x, z) is too far away to be animated. `cam` is that of the renderer, where y is the z of the world. */
export const isStill = ({ cam }, x, z) => (x - cam.x) ** 2 + (z - cam.y) ** 2 > STILL_FROM ** 2;
