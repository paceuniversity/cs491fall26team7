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

export function isDeliveryNearVolunteer(delivery, volunteerArea) {
  const normalizedVolunteerArea = normalizeArea(volunteerArea);
  if (!normalizedVolunteerArea) return true;

  return [delivery.pickupArea, delivery.deliveryArea]
    .map(normalizeArea)
    .some(
      (area) =>
        area &&
        (area.includes(normalizedVolunteerArea) ||
          normalizedVolunteerArea.includes(area)),
    );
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
