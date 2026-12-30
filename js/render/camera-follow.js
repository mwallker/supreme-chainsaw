// Where the camera looks. It glides after a point of support: in a fight whoever has the turn, otherwise the player's own character. No imports
// of the renderer: it is told where things are, and moves `cam` ({ x, y }, world x and z).
import { spring } from './spring.js';

const FOLLOW = 0.32; // s behind a character who walks
const PAN = 0.1; // s behind the hand that moves the camera
const NEAR = 0.45, FAR = 0.75, PER_METRE = 0.012; // s: how long the point it follows takes to go over to another character, by how far away that is
const CUT = 45; // m: further than that it does not fly, it is there
const JUMP = 6; // m in one frame: the character was put somewhere else
const REST = 0.002; // m

/**
 * The creature the camera belongs to. In a fight it is whoever has the turn. A turn that is skipped (someone dead, down or gone) does not
 * move the camera: it stays with `before`, the id of the last one.
 */
export function whoseView({ combat, entities }, me, before) {
  if (!combat?.order.includes(me.id)) return me;
  const now = entities[combat.active];
  if (now && !now.dead && !now.downed && (now.kind !== me.kind || now.id === me.id || now.online)) return now;
  return entities[before] || me;
}

export class CameraFollow {
  constructor() { this.reset(); }
  /** Forgets everything: the next frame begins at the character. */
  reset() {
    this.id = this.last = null;
    this.look = null; // a place the player has chosen to look at, [x, z], instead of the character
    this.goal = null; // the point it follows
    this.from = null; // where that was when it left for somewhere else, on the way for `gone` of `long` seconds
    this.gone = this.long = 0;
    this.vx = this.vz = 0;
    this.hand = false; // the camera is being moved by hand
  }
  /** Goes back to the character. */
  home() { this.look = null; this.leave(); }
  lookAt(x, z) { this.look = [x, z]; this.hand = false; this.leave(); }
  leave() { this.from = this.goal; this.gone = this.long = 0; }
  pan(cam, dx, dz) {
    const [x, z] = this.look || [cam.x, cam.y];
    this.look = [x + dx, z + dz];
    this.hand = true;
    this.from = null;
  }
  /**
   * One frame. `who` is { id, x, z }, `panning` says that the player is moving the camera or has just done so, `seen` that the character is on
   * the screen, and `own` that it is the player's. A view moved away by hand stays until the next turn, or until the player's own character
   * walks where it can be seen. The closer the view, the closer the camera stays behind.
   */
  update(cam, who, dt, { panning = false, seen = true, own = true, zoom = 1 } = {}) {
    const { last } = this, moved = last && this.id === who.id ? Math.hypot(who.x - last[0], who.z - last[1]) : 0;
    let cut = !last || moved > JUMP;
    if (last && this.id !== who.id && !(panning && this.look)) this.home();
    if (!panning) this.hand = false;
    if (cut) this.look = null;
    else if (this.look && moved > 1e-5 && seen && own && !panning) this.home();
    this.id = who.id; this.last = [who.x, who.z];
    const [x, z] = this.look || this.last;
    if (Math.hypot(x - cam.x, z - cam.y) > CUT) cut = true;
    if (cut) { cam.x = x; cam.y = z; this.goal = [x, z]; this.from = null; this.vx = this.vz = 0; return; }
    const was = this.goal;
    if (this.from) { // on the way to somebody else: it sets off gently, too
      this.long ||= Math.min(FAR, NEAR + PER_METRE * Math.hypot(x - this.from[0], z - this.from[1]));
      this.gone += dt;
      const k = Math.min(1, this.gone / this.long), part = k * k * (3 - 2 * k);
      this.goal = [this.from[0] + (x - this.from[0]) * part, this.from[1] + (z - this.from[1]) * part];
      if (k === 1) this.from = null;
    } else this.goal = [x, z];
    const [gx, gz] = this.goal, time = this.hand ? PAN : FOLLOW / Math.max(1, zoom);
    if (!this.from && Math.hypot(gx - cam.x, gz - cam.y) < REST && Math.hypot(this.vx, this.vz) < REST) { cam.x = gx; cam.y = gz; this.vx = this.vz = 0; return; }
    // where the goal was in the middle of the frame, or it would lead more the longer a frame takes
    [cam.x, this.vx] = spring(cam.x, this.vx, (gx + was[0]) / 2, time, dt);
    [cam.y, this.vz] = spring(cam.y, this.vz, (gz + was[1]) / 2, time, dt);
  }
}
