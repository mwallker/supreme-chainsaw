// Springs that come to rest without swinging over. The solution is exact, so the same second looks the same at 30 and at 144 pictures.

/**
 * One step of `dt` seconds from `at`, which moves with `speed`, to `goal`. `time` is about how long it lags behind a goal that keeps moving.
 * It starts and stops gently. Returns [at, speed].
 */
export function spring(at, speed, goal, time, dt) {
  const w = 2 / time, x = at - goal, k = (speed + w * x) * dt, e = Math.exp(-w * dt);
  return [goal + (x + k) * e, (speed - w * k) * e];
}

/** The same for an angle in radians: it takes the shorter way round. */
export function springAngle(at, speed, goal, time, dt) {
  const d = goal - at;
  return spring(at, speed, at + Math.atan2(Math.sin(d), Math.cos(d)), time, dt);
}
