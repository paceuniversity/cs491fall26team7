// Route display helpers. The driving directions themselves live in
// domain/mapboxDirections and services/directionsService; this module only
// formats what those return, so a card never has to know the router.

function formatDistance(meters) {
  if (!Number.isFinite(meters) || meters < 0) return "";

  const rounded = Math.round(meters);
  if (rounded < 1000) return `${rounded} m`;

  return `${(meters / 1000).toFixed(1)} km`;
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "";

  const minutes = Math.max(1, Math.round(seconds / 60));
  return `${minutes} min drive`;
}

// "drive" belongs to the duration, so it only appears when there is one: a
// distance on its own never claims a travel mode.
export function formatRouteSummary(distanceMeters, durationSeconds) {
  const parts = [formatDistance(distanceMeters), formatDuration(durationSeconds)]
    .filter(Boolean);

  return parts.join(" · ");
}

const CLOCK_FORMAT = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
});

const MILLISECONDS_PER_MINUTE = 60 * 1000;

// Accepts a Date, an epoch number, an ISO string or a Firestore timestamp so
// callers never have to normalise the clock first.
function toInstant(now) {
  if (now instanceof Date) {
    const time = now.getTime();
    return Number.isFinite(time) ? time : null;
  }
  if (typeof now === "number") return Number.isFinite(now) ? now : null;
  if (typeof now === "string") {
    const parsed = Date.parse(now);
    return Number.isNaN(parsed) ? null : parsed;
  }
  if (now && typeof now.toMillis === "function") {
    const millis = now.toMillis();
    return Number.isFinite(millis) ? millis : null;
  }
  if (now && typeof now.seconds === "number") {
    return Number.isFinite(now.seconds) ? now.seconds * 1000 : null;
  }

  return null;
}

// Local clock time the driver is expected to arrive. Minutes are rounded up so
// the promised minute is never earlier than the real arrival, and an unusable
// duration yields "" instead of a guess.
export function formatArrivalTime(now, durationSeconds) {
  if (!Number.isFinite(durationSeconds) || durationSeconds < 0) return "";

  const start = toInstant(now);
  if (start === null) return "";

  const arrival = start + durationSeconds * 1000;
  const roundedUp =
    Math.ceil(arrival / MILLISECONDS_PER_MINUTE) * MILLISECONDS_PER_MINUTE;

  return CLOCK_FORMAT.format(new Date(roundedUp));
}
