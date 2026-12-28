// Which level of detail a tree, a barrel or the like is drawn at. As in Unity and Unreal it goes by how large it is on the screen, and not by the distance
// alone: that also counts how high it is and how wide the camera sees. No imports, so tests can read it.

/** Down to which size each is drawn near and at middle detail: its height as a part of the height of the picture. */
export const TREES = [.38,.19], GOODS = [.06,.022];
/** Trees of a dense wood, where a hundred of them stand in the picture and their crowns reach up to the camera. */
export const FOREST = [1.3,.4];
const SLACK = 1.12; // it loses detail only a little later than it gains it, so that it does not flicker between two levels
export const FADE = 350; // ms in which one level dissolves into the next

/** The finest level that anything is drawn at, 0 for all of them: the player's choice, see js/ui/settings-menu.js. It counts for creatures and statuses too. */
export let finest = 0;
export const setFinest = (level) => { finest = level; };

/**
 * How close the camera comes to a point in a whole turn round its `focus` {x, z}: as long as it only turns, that stays the same. It is never more than
 * the distance itself. Without a focus it is the distance.
 */
export function closest(eye,at,focus) {
  const across = focus ? Math.hypot(eye.x-focus.x,eye.z-focus.z)-Math.hypot(at.x-focus.x,at.z-focus.z) : Math.hypot(at.x-eye.x,at.z-eye.z);
  return Math.hypot(across,at.y-eye.y);
}
/** The part of the height of the picture that something `high` metres high takes up. `lens` is 1/tan(half of the vertical field of view), which is element 5 of a projection matrix. */
export const shareOf = (high,away,lens) => high*lens/(2*Math.max(away,.01));
/** 0 for near, 1 for middle and 2 for far. `was` is the level until now, or -1, and `nearer` whether the camera has come closer since: then nothing loses detail. `from` is one of the lists above. */
export function detailOf(share,was,nearer,[near,middle] = TREES) {
  const level = share*(was===0 ? SLACK : 1)>near ? 0 : share*(was>=0 && was<2 ? SLACK : 1)>middle ? 1 : 2;
  return Math.max(finest,nearer && was>=0 ? Math.min(level,was) : level);
}
