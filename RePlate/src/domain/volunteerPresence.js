// Whether a shared volunteer fix is still worth drawing. Pure: the caller
// passes the clock in, so nothing here reads time during a render.

import { toPoint } from "./geo";

// A volunteer shares every ~20 s; two minutes of silence is a frozen dot.
export const VOLUNTEER_STALE_AFTER_MS = 2 * 60 * 1000;

export function toMillis(value) {
  if (value == null) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.getTime() : null;
  }
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
  }
  if (typeof value.toMillis === "function") {
    const millis = value.toMillis();
    return Number.isFinite(millis) ? millis : null;
  }
  if (typeof value.seconds === "number") {
    return Number.isFinite(value.seconds) ? value.seconds * 1000 : null;
  }
  return null;
}

// `location` is the document's volunteerLocation: { latitude, longitude,
// updatedAt }. No point means nothing was ever shared; a point with a missing
// timestamp is shown (there is nothing to judge it by).
export function readPresence(location, now = Date.now()) {
  const point = toPoint(location);
  if (!point) return { point: null, sharedAt: null, stale: false };

  const sharedAt = toMillis(location?.updatedAt);
  const stale = sharedAt !== null && now - sharedAt > VOLUNTEER_STALE_AFTER_MS;

  return { point, sharedAt, stale };
}
