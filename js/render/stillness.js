// Nothing far away from the point that the camera looks at is animated: trees and plants stand still in the wind, creatures keep their pose,
// and flames, smoke and particles hang where they are. All of it is still drawn: only its time stops. How far that is, is said here and nowhere else.

/** From the point that the camera looks at, along the ground: 40 real metres, as a unit of the world stands for 1.5 of them. */
export const STILL_FROM = 40 / 1.5;
/** The wind dies down over the last units before that, so that no line shows where it ends. */
export const STILL_EASE = 5;

/** Whether what stands at (x, z) is too far away to be animated. `cam` is that of the renderer, where y is the z of the world. */
export const isStill = ({ cam }, x, z) => (x - cam.x) ** 2 + (z - cam.y) ** 2 > STILL_FROM ** 2;
