export const PHASES = Object.freeze({
  UPCOMING: "upcoming",
  ACTIVE: "active",
  EXPIRED: "expired",
  UNKNOWN: "unknown",
});

export const COUNTDOWN_WARNING_MS = 24 * 60 * 60 * 1000;

const MINUTE_MS = 60 * 1000;

function isValidDate(value) {
  return value instanceof Date && !Number.isNaN(value.getTime());
}

function fromTimestampLike(value) {
  if (typeof value.toDate === "function") {
    const converted = value.toDate();
    return isValidDate(converted) ? converted : null;
  }

  if (typeof value.seconds === "number" && Number.isFinite(value.seconds)) {
    const nanoseconds =
      typeof value.nanoseconds === "number" && Number.isFinite(value.nanoseconds)
        ? value.nanoseconds
        : 0;
    const date = new Date(value.seconds * 1000 + nanoseconds / 1e6);
    return isValidDate(date) ? date : null;
  }

  return null;
}

// Accepts datetime-local strings (local wall clock), ISO strings, Date,
// finite epoch milliseconds, and Firestore Timestamp-like objects.
// Returns a valid Date or null and never throws.
export function parseListingDate(value) {
  try {
    if (value === undefined || value === null) return null;
    if (value instanceof Date) return isValidDate(value) ? value : null;
    if (typeof value === "number") {
      if (!Number.isFinite(value)) return null;
      const date = new Date(value);
      return isValidDate(date) ? date : null;
    }
    if (typeof value === "object") return fromTimestampLike(value);
    if (typeof value !== "string") return null;

    const text = value.trim();
    if (!text) return null;

    const date = new Date(text);
    return isValidDate(date) ? date : null;
  } catch {
    return null;
  }
}

export function getPickupBounds(listing) {
  return {
    start: parseListingDate(listing?.pickupStartTime),
    end: parseListingDate(listing?.pickupEndTime),
  };
}

export function getEffectiveEnd(bounds) {
  if (bounds?.end) return bounds.end;
  if (bounds?.start) return bounds.start;
  return null;
}

export function isExpired(listing, now = new Date()) {
  const bounds = getPickupBounds(listing);
  const effectiveEnd = getEffectiveEnd(bounds);
  if (!effectiveEnd) return false;
  return now > effectiveEnd;
}

export function getListingPhase(listing, now = new Date()) {
  const bounds = getPickupBounds(listing);
  const start = bounds.start;
  const effectiveEnd = getEffectiveEnd(bounds);

  if (!start && !effectiveEnd) return PHASES.UNKNOWN;
  if (start && now < start) return PHASES.UPCOMING;
  if (!effectiveEnd) return PHASES.UNKNOWN;
  if (now > effectiveEnd) return PHASES.EXPIRED;
  return PHASES.ACTIVE;
}

export function getCountdown(listing, now = new Date()) {
  const phase = getListingPhase(listing, now);
  const bounds = getPickupBounds(listing);
  const effectiveEnd = getEffectiveEnd(bounds);

  if (!effectiveEnd || phase === PHASES.UNKNOWN) {
    return {
      phase,
      end: null,
      remainingMs: 0,
      remainingMinutes: 0,
      isWarning: false,
      isExpired: false,
    };
  }

  const isExpiredPhase = phase === PHASES.EXPIRED;
  const remainingMs = isExpiredPhase
    ? 0
    : Math.max(0, effectiveEnd.getTime() - now.getTime());

  return {
    phase,
    end: effectiveEnd,
    remainingMs,
    remainingMinutes: Math.ceil(remainingMs / MINUTE_MS),
    isWarning: remainingMs > 0 && remainingMs <= COUNTDOWN_WARNING_MS,
    isExpired: isExpiredPhase,
  };
}

export function formatCountdown(remainingMs) {
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return "";
  if (remainingMs < MINUTE_MS) return "<1m";

  const totalMinutes = Math.ceil(remainingMs / MINUTE_MS);
  if (totalMinutes < 60) return `${totalMinutes}m`;

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${String(minutes).padStart(2, "0")}m`;
}

export function summarizeListings(listings, now = new Date()) {
  const summary = {
    total: 0,
    upcoming: 0,
    active: 0,
    expired: 0,
    unknown: 0,
    expiringSoon: 0,
  };

  if (!Array.isArray(listings)) return summary;

  for (const listing of listings) {
    summary.total += 1;

    const countdown = getCountdown(listing, now);
    summary[countdown.phase] += 1;
    if (countdown.isWarning) summary.expiringSoon += 1;
  }

  return summary;
}
