// Relisting an expired listing only rewrites its pickup window and re-marks it
// available. Pickup times are stored as timezone-less local "YYYY-MM-DDTHH:mm"
// strings, the same shape the create and edit forms write.

// Lets a business submit a window that started up to a minute ago without the
// form rejecting it because of clock jitter between render and submit.
export const RELIST_CLOCK_TOLERANCE_MS = 60 * 1000;

function hasValue(value) {
  return typeof value === "string" && value.trim() !== "";
}

function parseLocalDateTime(value) {
  if (!hasValue(value)) return null;

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function toTimestamp(value, fallback) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date.getTime();
}

export function validateRelistWindow(window = {}, now = new Date()) {
  const { pickupStartTime, pickupEndTime } = window ?? {};
  const start = parseLocalDateTime(pickupStartTime);
  const end = parseLocalDateTime(pickupEndTime);
  const errors = {};
  let message = "";

  const fail = (key, text) => {
    errors[key] = text;
    if (!message) message = text;
  };

  // Rule order is the order the messages surface in.
  if (!hasValue(pickupStartTime)) {
    fail("start", "Choose a new pickup start time.");
  } else if (!start) {
    fail("start", "Enter a valid pickup start date and time.");
  }

  if (!hasValue(pickupEndTime)) {
    fail("end", "Choose a new pickup end time.");
  } else if (!end) {
    fail("end", "Enter a valid pickup end date and time.");
  }

  if (start && end && end.getTime() <= start.getTime()) {
    fail("window", "Pickup end time must be later than the start time.");
  }

  const nowMs = toTimestamp(now, Date.now());

  if (start && start.getTime() < nowMs - RELIST_CLOCK_TOLERANCE_MS) {
    fail("start", "Pickup start time must not be in the past.");
  }

  if (end && end.getTime() <= nowMs) {
    fail("end", "Pickup end time must be in the future.");
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    message: message || "",
  };
}

// Fields the relist dialog can change. Identity, ownership and pickup-snapshot
// fields (businessId, createdAt, updatedAt, businessName, pickupAddress,
// pickupArea, pickupLocation) are deliberately absent: a relist never writes
// them, so they cannot be smuggled in through the editable object either.
export const RELIST_EDITABLE_FIELDS = Object.freeze([
  "foodName",
  "quantity",
  "description",
  "allergens",
  "noAllergens",
  "preparedDate",
  "handlingNotes",
  "image",
]);

// Absent and empty count as the same value, so a legacy listing is not rewritten
// with empty defaults when the business only picks a new pickup window.
const EMPTY_VALUE_BY_FIELD = Object.freeze({
  foodName: "",
  quantity: 0,
  description: "",
  allergens: [],
  noAllergens: false,
  preparedDate: "",
  handlingNotes: "",
  image: "",
});

function valuesMatch(left, right) {
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right)) return false;
    return (
      left.length === right.length &&
      left.every((item, index) => item === right[index])
    );
  }

  return left === right;
}

// Exactly what a relist writes: the new pickup window, the available status and
// only those editable fields that actually differ from what the listing already
// stores. Unchanged values stay out of the payload so a relist never rewrites
// them, and no value is invented here.
export function buildRelistPayload(
  listing,
  { pickupStartTime, pickupEndTime } = {},
  editableFields = {},
) {
  const changes = editableFields ?? {};
  // Without the original listing there is nothing to compare against, so only
  // undefined/null values count as unchanged and everything else is written.
  const hasListing = listing !== null && listing !== undefined;

  const payload = {
    pickupStartTime: typeof pickupStartTime === "string" ? pickupStartTime : "",
    pickupEndTime: typeof pickupEndTime === "string" ? pickupEndTime : "",
    status: "available",
  };

  RELIST_EDITABLE_FIELDS.forEach((field) => {
    if (!Object.prototype.hasOwnProperty.call(changes, field)) return;

    const next = changes[field];
    if (next === undefined || next === null) return;

    const current = hasListing
      ? listing[field] ?? EMPTY_VALUE_BY_FIELD[field]
      : undefined;

    if (field === "quantity") {
      const numeric = Number(next);
      if (!Number.isFinite(numeric) || valuesMatch(numeric, current)) return;
      payload.quantity = numeric;
      return;
    }

    if (valuesMatch(next, current)) return;
    payload[field] = Array.isArray(next) ? [...next] : next;
  });

  return payload;
}
