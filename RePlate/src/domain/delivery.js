export const DELIVERY_STATUS = Object.freeze({
  AVAILABLE: "available",
  ACCEPTED: "accepted",
  PICKED_UP: "picked-up",
  DELIVERED: "delivered",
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
