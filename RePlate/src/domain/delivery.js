export const DELIVERY_STATUS = Object.freeze({
  AVAILABLE: "available",
  ACCEPTED: "accepted",
  PICKED_UP: "picked-up",
  DELIVERED: "delivered",
});

const DELIVERY_TRANSITIONS = Object.freeze({
  [DELIVERY_STATUS.ACCEPTED]: DELIVERY_STATUS.PICKED_UP,
  [DELIVERY_STATUS.PICKED_UP]: DELIVERY_STATUS.DELIVERED,
});

export function isApprovedVolunteer(profile) {
  return profile?.role === "volunteer" && profile?.status === "approved";
}

export function normalizeArea(area = "") {
  return area.trim().toLocaleLowerCase();
}

// Deliveries whose area fields were never filled in must stay visible. Hiding
// them would strand real deliveries, so an unknown area matches every volunteer.
export function hasKnownArea(delivery) {
  return [delivery?.pickupArea, delivery?.deliveryArea].some(
    (area) => typeof area === "string" && area.trim() !== "",
  );
}

// Coordinates are a location too: a delivery pinned on the map must never be
// filtered out just because its area text is missing.
export function hasKnownLocation(delivery) {
  return Boolean(
    getPickupCoordinates(delivery) || getDropoffCoordinates(delivery),
  );
}

export function isDeliveryNearVolunteer(delivery, volunteerArea) {
  const normalizedVolunteerArea = normalizeArea(volunteerArea);
  if (!normalizedVolunteerArea) return true;
  if (!hasKnownArea(delivery)) return true;

  const matchesArea = [delivery?.pickupArea, delivery?.deliveryArea]
    .map((area) => normalizeArea(area ?? ""))
    .some(
      (area) =>
        area &&
        (area.includes(normalizedVolunteerArea) ||
          normalizedVolunteerArea.includes(area)),
    );
  if (matchesArea) return true;

  // A pinned delivery can be matched on the map, so area text that merely
  // disagrees with the volunteer area must not hide it.
  return hasKnownLocation(delivery);
}

export function sortByPickupTime(deliveries) {
  return [...deliveries].sort((first, second) =>
    String(first.pickupWindowStart ?? "").localeCompare(
      String(second.pickupWindowStart ?? ""),
    ),
  );
}

export function getNextDeliveryStatus(currentStatus) {
  return DELIVERY_TRANSITIONS[currentStatus] ?? null;
}

export function deliveryStatusLabel(status) {
  const labels = {
    [DELIVERY_STATUS.ACCEPTED]: "Accepted",
    [DELIVERY_STATUS.PICKED_UP]: "Picked up",
    [DELIVERY_STATUS.DELIVERED]: "Delivered",
  };

  return labels[status] ?? status;
}

function toFiniteNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function withinRange(value, minimum, maximum) {
  return value >= minimum && value <= maximum;
}

export function readCoordinates(source) {
  if (!source || typeof source !== "object") return null;

  const latitude = toFiniteNumber(source.latitude);
  const longitude = toFiniteNumber(source.longitude);

  if (latitude === null || longitude === null) return null;
  if (!withinRange(latitude, -90, 90)) return null;
  if (!withinRange(longitude, -180, 180)) return null;

  return { latitude, longitude };
}

export function getPickupCoordinates(delivery) {
  if (!delivery) return null;

  return (
    readCoordinates(delivery.pickupLocation) ??
    readCoordinates(delivery.pickupCoordinates) ??
    readCoordinates({
      latitude: delivery.pickupLatitude,
      longitude: delivery.pickupLongitude,
    })
  );
}

export function getDropoffCoordinates(delivery) {
  if (!delivery) return null;

  return (
    readCoordinates(delivery.deliveryLocation) ??
    readCoordinates(delivery.deliveryCoordinates) ??
    readCoordinates(delivery.dropoffLocation) ??
    readCoordinates({
      latitude: delivery.deliveryLatitude,
      longitude: delivery.deliveryLongitude,
    }) ??
    readCoordinates({
      latitude: delivery.dropoffLatitude,
      longitude: delivery.dropoffLongitude,
    })
  );
}
