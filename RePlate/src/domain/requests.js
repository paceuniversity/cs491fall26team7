// Food-request lifecycle shared by the recipient, business and volunteer views.
//
// Deliberately there is no "out for delivery" status: the volunteer flow only
// moves available -> accepted -> picked-up -> delivered, and a delivery request
// becomes volunteer_assigned the moment a volunteer accepts it.

export const REQUEST_STATUS = Object.freeze({
  PENDING: "pending",
  ACCEPTED: "accepted",
  DECLINED: "declined",
  PREPARING: "preparing",
  READY: "ready",
  AWAITING_VOLUNTEER: "awaiting_volunteer",
  VOLUNTEER_ASSIGNED: "volunteer_assigned",
  PICKED_UP: "picked_up",
  DELIVERED: "delivered",
  COMPLETED: "completed",
  CANCELLED: "cancelled",
});

export const REQUEST_METHOD = Object.freeze({
  PICKUP: "pickup",
  DELIVERY: "delivery",
});

const REQUEST_STATUS_LABELS = Object.freeze({
  [REQUEST_STATUS.PENDING]: "Pending business approval",
  [REQUEST_STATUS.ACCEPTED]: "Accepted",
  [REQUEST_STATUS.DECLINED]: "Declined",
  [REQUEST_STATUS.PREPARING]: "Preparing",
  [REQUEST_STATUS.READY]: "Ready for pickup",
  [REQUEST_STATUS.AWAITING_VOLUNTEER]: "Awaiting volunteer",
  [REQUEST_STATUS.VOLUNTEER_ASSIGNED]: "Volunteer assigned",
  [REQUEST_STATUS.PICKED_UP]: "Picked up",
  [REQUEST_STATUS.DELIVERED]: "Delivered",
  [REQUEST_STATUS.COMPLETED]: "Completed",
  [REQUEST_STATUS.CANCELLED]: "Cancelled",
});

const BUSINESS_TRANSITIONS = Object.freeze({
  [REQUEST_STATUS.PENDING]: [
    REQUEST_STATUS.ACCEPTED,
    REQUEST_STATUS.DECLINED,
  ],
  [REQUEST_STATUS.ACCEPTED]: [
    REQUEST_STATUS.PREPARING,
    REQUEST_STATUS.DECLINED,
  ],
  [REQUEST_STATUS.PREPARING]: [REQUEST_STATUS.READY],
});

// Delivery statuses (domain/delivery.js) mirrored onto the parent request.
export const VOLUNTEER_SYNC = Object.freeze({
  accepted: REQUEST_STATUS.VOLUNTEER_ASSIGNED,
  "picked-up": REQUEST_STATUS.PICKED_UP,
  delivered: REQUEST_STATUS.DELIVERED,
});

const CANCELLABLE_STATUSES = Object.freeze([
  REQUEST_STATUS.PENDING,
  REQUEST_STATUS.ACCEPTED,
  REQUEST_STATUS.PREPARING,
]);

const CLOSED_STATUSES = Object.freeze([
  REQUEST_STATUS.DECLINED,
  REQUEST_STATUS.CANCELLED,
  REQUEST_STATUS.DELIVERED,
  REQUEST_STATUS.COMPLETED,
]);

const DELIVERY_UNAVAILABLE_COPY = Object.freeze({
  verified: "Free delivery is available to verified eligible recipients.",
  "pending-review":
    "Your eligibility is still under review, so free delivery is not available yet.",
  "not-eligible": "This account is not eligible for free delivery.",
  missing: "Check your eligibility to see whether free delivery is available.",
});

export function requestStatusLabel(status) {
  return REQUEST_STATUS_LABELS[status] ?? "Unknown";
}

export function canBusinessAdvance(status, nextStatus) {
  return (BUSINESS_TRANSITIONS[status] ?? []).includes(nextStatus);
}

export function recipientCanCancel(status) {
  return CANCELLABLE_STATUSES.includes(status);
}

export function isActiveRequest(status) {
  return !CLOSED_STATUSES.includes(status);
}

export function isPickupMethod(method) {
  return method === REQUEST_METHOD.PICKUP;
}

export function isDeliveryMethod(method) {
  return method === REQUEST_METHOD.DELIVERY;
}

export function recipientEligibilityStatus(profile) {
  const rawStatus = profile?.eligibility?.status ?? profile?.eligibilityStatus;

  if (rawStatus === "verified" || rawStatus === "not-eligible") {
    return rawStatus;
  }
  if (rawStatus === "pending" || rawStatus === "pending-review") {
    return "pending-review";
  }
  return "missing";
}

export function canRequestFreeDelivery(profile) {
  return recipientEligibilityStatus(profile) === "verified";
}

// Only verified recipients can request food at all; free delivery is an extra
// option on top of that gate.
export function canRequestFood(profile) {
  return recipientEligibilityStatus(profile) === "verified";
}

const REQUEST_UNAVAILABLE_COPY = Object.freeze({
  "pending-review":
    "Your eligibility is still under review. You'll be able to request food once it's verified.",
  "not-eligible": "Check your eligibility to request free food.",
  missing: "Check your eligibility to request free food.",
});

export function requestUnavailableReason(profile) {
  return (
    REQUEST_UNAVAILABLE_COPY[recipientEligibilityStatus(profile)] ??
    "Your eligibility must be verified before you can request food."
  );
}

export function deliveryUnavailableReason(profile) {
  return DELIVERY_UNAVAILABLE_COPY[recipientEligibilityStatus(profile)];
}

function asQuantity(value) {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === "" ? null : Number(trimmed);
  }
  if (typeof value === "number") return value;
  return null;
}

export function validateRequestQuantity(value, availableQuantity) {
  const errors = {};
  const requested = asQuantity(value);
  const available = asQuantity(availableQuantity);

  if (requested === null || Number.isNaN(requested)) {
    errors.quantity = "Choose how many servings you need.";
  } else if (!Number.isInteger(requested)) {
    errors.quantity = "Enter a whole number of servings.";
  } else if (requested < 1) {
    errors.quantity = "Request at least 1 serving.";
  } else if (available !== null && Number.isFinite(available) && requested > available) {
    errors.quantity =
      available > 0
        ? `Only ${available} servings are available.`
        : "This listing has no servings left.";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    message: errors.quantity ?? "",
  };
}

function asText(value) {
  return typeof value === "string" ? value : "";
}

export function buildRequestSnapshot(listing, options = {}) {
  const { quantity, method, profile, deliveryAddress, now } = options;
  void now;

  const requestMethod = method ?? REQUEST_METHOD.PICKUP;
  const snapshot = {
    recipientId: asText(profile?.uid),
    recipientName: asText(profile?.name) || asText(profile?.firstName),
    recipientEmail: asText(profile?.email),
    businessId: asText(listing?.businessId),
    businessName: asText(listing?.businessName),
    listingId: asText(listing?.id),
    foodName: asText(listing?.foodName),
    description: asText(listing?.description),
    quantity: Number(quantity) || 0,
    method: requestMethod,
    status: REQUEST_STATUS.PENDING,
    pickupStartTime: asText(listing?.pickupStartTime),
    pickupEndTime: asText(listing?.pickupEndTime),
    pickupAddress: asText(listing?.pickupAddress),
    pickupArea: asText(listing?.pickupArea),
    allergens: Array.isArray(listing?.allergens) ? [...listing.allergens] : [],
    noAllergens: Boolean(listing?.noAllergens),
    preparedDate: asText(listing?.preparedDate),
    handlingNotes: asText(listing?.handlingNotes),
    total: "FREE",
    source: "replate",
  };

  if (listing?.pickupLocation && typeof listing.pickupLocation === "object") {
    snapshot.pickupLocation = { ...listing.pickupLocation };
  }

  if (isDeliveryMethod(requestMethod)) {
    // Callers pass either a plain formatted address or a structured location
    // object built from the saved account address.
    const address =
      typeof deliveryAddress === "string"
        ? { formattedAddress: deliveryAddress }
        : deliveryAddress ?? {};
    snapshot.deliveryAddress = asText(address.formattedAddress);
    snapshot.deliveryArea = asText(address.area);

    // Only a usable pin is stored, so volunteers never see a half coordinate.
    const coordinates = address.location;
    if (
      coordinates &&
      typeof coordinates === "object" &&
      Number.isFinite(coordinates.latitude) &&
      Number.isFinite(coordinates.longitude)
    ) {
      snapshot.deliveryLocation = {
        latitude: coordinates.latitude,
        longitude: coordinates.longitude,
      };
    }
  }

  return snapshot;
}
