// US17: As a business, I want to receive confirmation when a food donation
// is collected or delivered so that I know its fulfillment status.
import { REQUEST_STATUS, REQUEST_METHOD } from "./requests";

// Statuses that confirm the donation left the business or reached the recipient
export const CONFIRMED_STATUSES = Object.freeze([
  REQUEST_STATUS.PICKED_UP,
  REQUEST_STATUS.DELIVERED,
  REQUEST_STATUS.COMPLETED,
]);

export function isDonationConfirmed(request) {
  return CONFIRMED_STATUSES.includes(request?.status);
}

// Turns Firestore timestamps, strings, or Dates into a Date (or null)
function toDate(value) {
  if (!value) return null;
  if (typeof value.toDate === "function") return value.toDate();
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

// When the confirmation happened (uses the most specific time available)
export function confirmationTime(request) {
  return (
    toDate(request?.deliveredAt) ||
    toDate(request?.pickedUpAt) ||
    toDate(request?.completedAt) ||
    toDate(request?.updatedAt)
  );
}

function servingsText(quantity) {
  const amount = Number(quantity) || 0;
  return `${amount} ${amount === 1 ? "serving" : "servings"}`;
}

// The message the business sees, e.g. "Pasta (3 servings) was delivered to the recipient."
export function confirmationMessage(request) {
  const food = request?.foodName || "Your donation";
  const amount = servingsText(request?.quantity);

  if (request?.status === REQUEST_STATUS.DELIVERED) {
    return `${food} (${amount}) was delivered to the recipient.`;
  }
  if (request?.status === REQUEST_STATUS.PICKED_UP) {
    return `${food} (${amount}) was picked up by a volunteer for delivery.`;
  }
  if (request?.status === REQUEST_STATUS.COMPLETED) {
    return request?.method === REQUEST_METHOD.DELIVERY
      ? `${food} (${amount}) was delivered and completed.`
      : `${food} (${amount}) was collected by the recipient.`;
  }
  return "";
}

// All confirmed donations, newest first
export function getConfirmedDonations(requests = []) {
  return requests
    .filter(isDonationConfirmed)
    .sort(
      (a, b) =>
        (confirmationTime(b)?.getTime() ?? 0) - (confirmationTime(a)?.getTime() ?? 0),
    );
}

// Requests that just became confirmed (or moved from picked up to delivered)
// since the last update, used for the live "just delivered" notice.
export function findNewConfirmations(previousRequests = [], nextRequests = []) {
  const previousStatus = new Map(
    previousRequests.map((request) => [request.id, request.status]),
  );

  return nextRequests.filter(
    (request) =>
      isDonationConfirmed(request) &&
      previousStatus.has(request.id) &&
      previousStatus.get(request.id) !== request.status,
  );
}
