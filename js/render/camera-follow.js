// Where the camera looks. It glides after a point of support: in a fight whoever has the turn, otherwise the player's own character. No imports
// of the renderer: it is told where things are, and moves `cam` ({ x, y }, world x and z).
import { spring } from './spring.js';

const FOLLOW = 0.32; // s behind a character who walks
const PAN = 0.1; // s behind the hand that moves the camera
const NEAR = 0.45, FAR = 0.8, PER_METRE = 0.015; // s: how gently it goes over to another character, by how far away that one is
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
    this.vx = this.vz = 0;
    this.time = FOLLOW;
    this.hand = false; // the camera is being moved by hand
  }
  /** Goes back to the character. */
  home() { this.look = null; this.time = Math.max(this.time, NEAR); }
  lookAt(x, z) { this.look = [x, z]; this.hand = false; this.time = Math.max(this.time, NEAR); }
  pan(cam, dx, dz) {
    const [x, z] = this.look || [cam.x, cam.y];
    this.look = [x + dx, z + dz];
    this.hand = true;
  }
  /**
   * One frame. `who` is { id, x, z }, `panning` says that the player is moving the camera or has just done so, and `seen` that the character
   * is on the screen. A view moved away by hand stays, until the character walks where it can be seen or another one has the turn.
   */
  update(cam, who, dt, { panning = false, seen = true } = {}) {
    const { last } = this, moved = last && this.id === who.id ? Math.hypot(who.x - last[0], who.z - last[1]) : 0;
    let cut = !last || moved > JUMP;
    if (last && this.id !== who.id) {
      if (!panning) this.look = null;
      this.time = Math.min(FAR, NEAR + PER_METRE * Math.hypot(who.x - cam.x, who.z - cam.y));
    }
    if (!panning) this.hand = false;
    if (cut) this.look = null;
    else if (this.look && moved > 1e-5 && seen && !panning) this.home();
    this.id = who.id; this.last = [who.x, who.z];
    const [x, z] = this.look || [who.x, who.z], far = Math.hypot(x - cam.x, z - cam.y);
    if (far > CUT) cut = true;
    if (cut || (far < REST && Math.hypot(this.vx, this.vz) < REST)) { cam.x = x; cam.y = z; this.vx = this.vz = 0; return; }
    this.time += (FOLLOW - this.time) * (1 - Math.exp(-dt * 1.2));
    const time = this.hand ? PAN : this.time;
    [cam.x, this.vx] = spring(cam.x, this.vx, x, time, dt);
    [cam.y, this.vz] = spring(cam.y, this.vz, z, time, dt);
  }
}
