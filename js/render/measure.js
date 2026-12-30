// What the drawing code tells about where the time of a frame goes. By itself all of it does nothing, so that the renderer loads no tool:
// the performance panel hands in its FrameCost with measureWith(), see mountFps() in ui/fps.js.

/** What the processor is busy with, as `frameCost.stage()` takes it. STAGE_NAMES in frame-cost.js names them in this order. */
export const STAGE = { REST: 0, SIMULATION: 1, LAND: 2, CREATURES: 3, SURFACES: 4, EFFECTS: 5, SHADOWS: 6, SCENE: 7, SMOOTHING: 8, INTERFACE: 9, MINIMAP: 10, PANEL: 11, VIEW: 12, PAINT: 13 };

const idle = { mark: () => 0, stage: () => STAGE.REST, did() {} };
/** See FrameCost in frame-cost.js for what these do when somebody measures. */
export let frameCost = idle;
export const measureWith = (cost) => { frameCost = cost; };
