// Food-request lifecycle shared by the recipient, business and volunteer views.
//
// Deliberately there is no "out for delivery" status: the volunteer flow only
// moves available -> accepted -> picked-up -> delivered, and a delivery request
// becomes volunteer_assigned the moment a volunteer accepts it.

import { distanceKm } from "./geo";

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

// My Requests tabs. Declined requests sit in "cancelled": a decline is a closed,
// negative outcome, so it must never look active.
export const REQUEST_TABS = Object.freeze([
  Object.freeze({ id: "active", label: "Active" }),
  Object.freeze({ id: "completed", label: "Completed" }),
  Object.freeze({ id: "cancelled", label: "Cancelled" }),
]);

const REQUEST_CATEGORY = Object.freeze({
  [REQUEST_STATUS.PENDING]: "active",
  [REQUEST_STATUS.ACCEPTED]: "active",
  [REQUEST_STATUS.PREPARING]: "active",
  [REQUEST_STATUS.READY]: "active",
  [REQUEST_STATUS.AWAITING_VOLUNTEER]: "active",
  [REQUEST_STATUS.VOLUNTEER_ASSIGNED]: "active",
  [REQUEST_STATUS.PICKED_UP]: "active",
  [REQUEST_STATUS.DELIVERED]: "completed",
  [REQUEST_STATUS.COMPLETED]: "completed",
  [REQUEST_STATUS.CANCELLED]: "cancelled",
  [REQUEST_STATUS.DECLINED]: "cancelled",
});

// Only statuses the app really writes become steps. Unknown statuses fall back
// to "active" so a request can never disappear from every tab.
const PICKUP_PROGRESS_STEPS = Object.freeze([
  Object.freeze({ key: "submitted", label: "Submitted", statuses: [REQUEST_STATUS.PENDING] }),
  Object.freeze({ key: "accepted", label: "Accepted", statuses: [REQUEST_STATUS.ACCEPTED] }),
  Object.freeze({ key: "preparing", label: "Preparing", statuses: [REQUEST_STATUS.PREPARING] }),
  Object.freeze({ key: "ready", label: "Ready", statuses: [REQUEST_STATUS.READY] }),
  Object.freeze({ key: "completed", label: "Completed", statuses: [REQUEST_STATUS.COMPLETED] }),
]);

const DELIVERY_PROGRESS_STEPS = Object.freeze([
  Object.freeze({ key: "submitted", label: "Submitted", statuses: [REQUEST_STATUS.PENDING] }),
  Object.freeze({ key: "accepted", label: "Accepted", statuses: [REQUEST_STATUS.ACCEPTED] }),
  Object.freeze({ key: "preparing", label: "Preparing", statuses: [REQUEST_STATUS.PREPARING] }),
  Object.freeze({
    key: "ready",
    label: "Ready",
    statuses: [REQUEST_STATUS.READY, REQUEST_STATUS.AWAITING_VOLUNTEER],
  }),
  Object.freeze({
    key: "volunteer_assigned",
    label: "Volunteer assigned",
    statuses: [REQUEST_STATUS.VOLUNTEER_ASSIGNED],
  }),
  Object.freeze({ key: "picked_up", label: "Picked up", statuses: [REQUEST_STATUS.PICKED_UP] }),
  Object.freeze({ key: "delivered", label: "Delivered", statuses: [REQUEST_STATUS.DELIVERED] }),
]);

const CANCELLED_STEP = Object.freeze({
  key: "cancelled",
  label: "Cancelled",
  state: "current",
});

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

// A pickup needs a window the recipient can turn up in, so a listing saved
// without one can only be delivered.
export function hasPickupWindow(listing) {
  const window = (value) => (typeof value === "string" ? value.trim() : "");

  return Boolean(
    window(listing?.pickupStartTime) || window(listing?.pickupEndTime),
  );
}

// Which method a request window opens on. The header toggle is the intent; when
// the listing or the account cannot honour it, the window starts on the only
// valid option and carries the reason, so it never opens on a disabled choice.
export function initialRequestMethod({ mode, listing, deliveryAllowed } = {}) {
  const pickupPossible = hasPickupWindow(listing);

  if (mode === "delivery" && deliveryAllowed) {
    return { method: REQUEST_METHOD.DELIVERY, note: "" };
  }

  if (mode === "delivery") {
    return {
      method: REQUEST_METHOD.PICKUP,
      note: "Free delivery isn't available for this order, so pickup is selected.",
    };
  }

  if (pickupPossible) return { method: REQUEST_METHOD.PICKUP, note: "" };

  if (deliveryAllowed) {
    return {
      method: REQUEST_METHOD.DELIVERY,
      note: "This listing has no pickup window, so free delivery is selected.",
    };
  }

  return {
    method: REQUEST_METHOD.PICKUP,
    note: "This listing has no pickup window yet.",
  };
}

// Recipient-facing wording. Business/admin/volunteer surfaces keep the detailed
// requestStatusLabel; recipients only ever see three kinds of message.
const RECIPIENT_STATUS_COPY = Object.freeze({
  delivery: Object.freeze({
    [REQUEST_STATUS.PENDING]: "Preparing your order",
    [REQUEST_STATUS.ACCEPTED]: "Preparing your order",
    [REQUEST_STATUS.PREPARING]: "Preparing your order",
    [REQUEST_STATUS.READY]: "Preparing your order",
    [REQUEST_STATUS.AWAITING_VOLUNTEER]: "Preparing your order",
    [REQUEST_STATUS.VOLUNTEER_ASSIGNED]: "Heading your way",
    [REQUEST_STATUS.PICKED_UP]: "Heading your way",
    [REQUEST_STATUS.DELIVERED]: "Delivered",
    [REQUEST_STATUS.COMPLETED]: "Delivered",
    [REQUEST_STATUS.CANCELLED]: "Cancelled",
    [REQUEST_STATUS.DECLINED]: "Cancelled",
  }),
  pickup: Object.freeze({
    [REQUEST_STATUS.PENDING]: "Preparing your order",
    [REQUEST_STATUS.ACCEPTED]: "Preparing your order",
    [REQUEST_STATUS.PREPARING]: "Preparing your order",
    [REQUEST_STATUS.READY]: "Ready for pickup",
    [REQUEST_STATUS.COMPLETED]: "Picked up",
    [REQUEST_STATUS.DELIVERED]: "Picked up",
    [REQUEST_STATUS.VOLUNTEER_ASSIGNED]: "Picked up",
    [REQUEST_STATUS.PICKED_UP]: "Picked up",
    [REQUEST_STATUS.CANCELLED]: "Cancelled",
    [REQUEST_STATUS.DECLINED]: "Cancelled",
  }),
});

const RECIPIENT_DEFAULT_STATUS = "Preparing your order";
const RECIPIENT_ALMOST_THERE_STATUS = "Almost here!";

// How close the volunteer has to be to the dropoff before a picked-up delivery
// reads "Almost here!". Only a rendering threshold: no request status stores it.
export const ALMOST_THERE_THRESHOLD_METERS = 500;

// Metres between two coordinate pairs, or null when either point is unusable.
function distanceMeters(first, second) {
  const km = distanceKm(first, second);
  if (typeof km !== "number" || !Number.isFinite(km)) return null;
  return km * 1000;
}

// A picked-up delivery whose volunteer is nearly at the dropoff. Derived from the
// stored locations only: no clock, no Firestore, no new status.
export function isAlmostThere(request, thresholdMeters = ALMOST_THERE_THRESHOLD_METERS) {
  if (!request || typeof request !== "object") return false;
  if (!requestIsDelivery(request)) return false;
  if (request.status !== REQUEST_STATUS.PICKED_UP) return false;
  if (typeof thresholdMeters !== "number" || !Number.isFinite(thresholdMeters)) {
    return false;
  }

  const meters = distanceMeters(request.volunteerLocation, request.deliveryLocation);
  return meters !== null && meters <= thresholdMeters;
}

// A delivery request always names the delivery document (or a volunteer). Older
// documents can be missing `method`, write it in another case ("Delivery"), or
// carry the delivery document's own name ("deliveryRequest"), and without this
// inference a finished delivery fell back to the pickup wording ("Picked up")
// and pickup steps with no Delivered step at all.
function deliveryEvidence(request) {
  return Boolean(
    request &&
      typeof request === "object" &&
      (request.deliveryRequestId ||
        request.volunteerId ||
        request.deliveryLocation ||
        request.deliveryAddress ||
        // Only the delivery flow ever writes this status.
        request.status === REQUEST_STATUS.DELIVERED),
  );
}

// Method strings are compared loosely: "Delivery", "delivery ", "delivery-request"
// and "deliveryRequest" all mean the same thing to a recipient.
function normalizeRequestMethod(value) {
  const text =
    typeof value === "string"
      ? value.trim().toLowerCase().replace(/[\s_-]/g, "")
      : "";

  if (text === "delivery" || text === "deliveryrequest") {
    return REQUEST_METHOD.DELIVERY;
  }
  if (text === "pickup" || text === "collection") return REQUEST_METHOD.PICKUP;

  return "";
}

// The single source both the label and the steps read, so a card and its track
// dialog can never disagree about whether an order is a delivery.
export function requestIsDelivery(request, method) {
  const explicit = normalizeRequestMethod(
    typeof request === "string" ? method : request?.method,
  );

  if (explicit === REQUEST_METHOD.DELIVERY) return true;
  if (explicit === REQUEST_METHOD.PICKUP) return false;

  return deliveryEvidence(request);
}

function methodOf(request, method) {
  return requestIsDelivery(request, method)
    ? REQUEST_METHOD.DELIVERY
    : REQUEST_METHOD.PICKUP;
}

// Accepts a request object, or a bare status plus its method.
export function recipientStatusLabel(request, method) {
  const status = typeof request === "string" ? request : request?.status;
  const requestMethod = methodOf(request, method);
  const copy =
    requestMethod === REQUEST_METHOD.DELIVERY
      ? RECIPIENT_STATUS_COPY.delivery
      : RECIPIENT_STATUS_COPY.pickup;

  // "Almost here!" needs the volunteer and dropoff coordinates, which the bare
  // (status, method) pair cannot carry: the pair keeps the "Heading your way"
  // copy, only a full request object can upgrade it.
  if (isAlmostThere(request)) return RECIPIENT_ALMOST_THERE_STATUS;

  return copy[status] ?? RECIPIENT_DEFAULT_STATUS;
}

// Simplified steps a recipient sees. The last one is the outcome itself, so a
// finished order still lights a dash instead of looking stuck one step short.
const RECIPIENT_STEPS = Object.freeze({
  delivery: Object.freeze([
    Object.freeze({ key: "preparing", label: "Preparing your order" }),
    Object.freeze({ key: "heading", label: "Heading your way" }),
    Object.freeze({ key: "almost-there", label: "Almost here!" }),
    Object.freeze({ key: "delivered", label: "Delivered" }),
  ]),
  pickup: Object.freeze([
    Object.freeze({ key: "preparing", label: "Preparing your order" }),
    Object.freeze({ key: "ready", label: "Ready for pickup" }),
    Object.freeze({ key: "picked-up", label: "Picked up" }),
  ]),
});

// Index of the "Almost here!" step in the delivery list.
const DELIVERY_ALMOST_THERE_STEP = 2;

// Which step each status has reached, per method. A missing status falls back to
// the first step so an order is never drawn as finished by accident.
const RECIPIENT_STEP_INDEX = Object.freeze({
  delivery: Object.freeze({
    [REQUEST_STATUS.PENDING]: 0,
    [REQUEST_STATUS.ACCEPTED]: 0,
    [REQUEST_STATUS.PREPARING]: 0,
    [REQUEST_STATUS.READY]: 0,
    [REQUEST_STATUS.AWAITING_VOLUNTEER]: 0,
    [REQUEST_STATUS.VOLUNTEER_ASSIGNED]: 1,
    [REQUEST_STATUS.PICKED_UP]: 1,
    [REQUEST_STATUS.DELIVERED]: 3,
    [REQUEST_STATUS.COMPLETED]: 3,
  }),
  pickup: Object.freeze({
    [REQUEST_STATUS.PENDING]: 0,
    [REQUEST_STATUS.ACCEPTED]: 0,
    [REQUEST_STATUS.PREPARING]: 0,
    [REQUEST_STATUS.READY]: 1,
    [REQUEST_STATUS.AWAITING_VOLUNTEER]: 1,
    [REQUEST_STATUS.VOLUNTEER_ASSIGNED]: 2,
    [REQUEST_STATUS.PICKED_UP]: 2,
    [REQUEST_STATUS.DELIVERED]: 2,
    [REQUEST_STATUS.COMPLETED]: 2,
  }),
});

// Every step the order has finished is complete. The last step doubles as the
// outcome itself, so a current last step counts as complete too - unless the
// order stopped because it was cancelled or declined, where "Cancelled" is a
// dead end rather than a finish.
function withCompletion(steps, status) {
  const lastIndex = steps.length - 1;

  return steps.map((step, index) => ({
    ...step,
    complete:
      step.state === "done" ||
      (step.state === "current" &&
        index === lastIndex &&
        status !== REQUEST_STATUS.CANCELLED &&
        status !== REQUEST_STATUS.DECLINED),
  }));
}

export function recipientProgressSteps(request) {
  if (!request) return [];

  const method = methodOf(request);
  const steps = RECIPIENT_STEPS[method];

  if (
    request.status === REQUEST_STATUS.CANCELLED ||
    request.status === REQUEST_STATUS.DECLINED
  ) {
    // We never know how far a cancelled order got, so only the first step reads
    // done; the outcome gets its own current step instead of a fake finish.
    return withCompletion(
      [
        ...steps.map((step, index) => ({
          key: step.key,
          label: step.label,
          state: index === 0 ? "done" : "upcoming",
        })),
        { key: "cancelled", label: "Cancelled", state: "current" },
      ],
      request.status,
    );
  }

  // A picked-up delivery only moves on to "Almost here!" once the volunteer is
  // close to the dropoff; otherwise it stays on "Heading your way".
  const reached =
    requestIsDelivery(request) &&
    request.status === REQUEST_STATUS.PICKED_UP &&
    isAlmostThere(request)
      ? DELIVERY_ALMOST_THERE_STEP
      : (RECIPIENT_STEP_INDEX[method][request.status] ?? 0);

  return withCompletion(
    steps.map((step, index) => ({
      key: step.key,
      label: step.label,
      state:
        index < reached ? "done" : index === reached ? "current" : "upcoming",
    })),
    request.status,
  );
}

export function requestCategory(status) {
  return REQUEST_CATEGORY[status] ?? "active";
}

export function groupRequestsByCategory(requests) {
  const groups = { active: [], completed: [], cancelled: [] };
  const list = Array.isArray(requests) ? requests : [];

  list.forEach((request) => {
    groups[requestCategory(request?.status)].push(request);
  });

  return groups;
}

// The tracker never invents steps: every entry maps to a status the app writes.
export function requestProgressSteps(request) {
  if (!request) return [];

  const steps =
    request.method === REQUEST_METHOD.DELIVERY
      ? DELIVERY_PROGRESS_STEPS
      : PICKUP_PROGRESS_STEPS;
  const status = request.status;
  const reached = steps.findIndex((step) => step.statuses.includes(status));

  if (status === REQUEST_STATUS.CANCELLED || status === REQUEST_STATUS.DECLINED) {
    // We cannot know how far a cancelled or declined request got, but it was at
    // least submitted, so that step reads done and the outcome reads current.
    return [
      ...steps.map((step, index) => ({
        key: step.key,
        label: step.label,
        state: index === 0 ? "done" : "upcoming",
      })),
      { ...CANCELLED_STEP },
    ];
  }

  const currentIndex = reached === -1 ? 0 : reached;

  return steps.map((step, index) => ({
    key: step.key,
    label: step.label,
    state:
      index < currentIndex
        ? "done"
        : index === currentIndex
          ? "current"
          : "upcoming",
  }));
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

  // My Requests shows the food photo, so a real image survives the snapshot.
  const image = asText(listing?.image).trim();
  if (image) snapshot.image = image;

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
