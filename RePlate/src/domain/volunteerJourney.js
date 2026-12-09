// What a volunteer needs to know about one delivery: where the next leg goes,
// how far that is, and what may be shown before they accept it. Pure: no
// network, no React, no clock beyond the `now` a caller passes in.

import {
  DELIVERY_STATUS,
  getDropoffCoordinates,
  getPickupCoordinates,
} from "./delivery";
import { distanceKm, toPoint } from "./geo";
import { formatArrivalTime, formatRouteSummary } from "./route";

const PICKUP = "pickup";
const DELIVERY = "delivery";

// Metres in one degree of latitude on the sphere geo.js measures on.
const METRES_PER_DEGREE = (2 * Math.PI * 6371000) / 360;

function asText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function isToRecipient(delivery) {
  return delivery?.status === DELIVERY_STATUS.PICKED_UP;
}

// The leg the volunteer is on: the business while the delivery is accepted,
// the recipient once it has been picked up.
export function journeyTarget(delivery) {
  if (isToRecipient(delivery)) {
    const location = getDropoffCoordinates(delivery);
    if (!location) return null;

    const address =
      asText(delivery?.deliveryAddress) || asText(delivery?.deliveryArea);
    const recipient = asText(delivery?.recipientName);

    return {
      kind: DELIVERY,
      location,
      address,
      label: `Deliver to ${recipient || address || "recipient"}`,
    };
  }

  const location = getPickupCoordinates(delivery);
  if (!location) return null;

  const address =
    asText(delivery?.pickupAddress) || asText(delivery?.pickupArea);
  const business =
    asText(delivery?.businessName) || asText(delivery?.business) || "the business";

  return {
    kind: PICKUP,
    location,
    address,
    label: `Pick up at ${business}`,
  };
}

// Why `journeyTarget` gave up, so a card can say which pin is missing.
export function journeyTargetReason(delivery) {
  const toRecipient = isToRecipient(delivery);
  const location = toRecipient
    ? getDropoffCoordinates(delivery)
    : getPickupCoordinates(delivery);

  if (location) return null;

  return toRecipient ? "missing-delivery-coordinates" : "missing-pickup-coordinates";
}

// Distance, duration and arrival for a route. A missing duration never becomes
// invented minutes: the summary simply leaves it out and says it is incomplete.
export function remainingSummary(route, now = new Date()) {
  const distanceMeters = route?.distanceMeters;
  const durationSeconds = route?.durationSeconds;

  // Both labels come from the shared formatter: distance alone carries no
  // travel mode, duration alone is always "drive".
  const distanceLabel = formatRouteSummary(distanceMeters, null);
  const durationLabel = formatRouteSummary(null, durationSeconds);
  const arriveByLabel =
    durationLabel === "" ? "" : formatArrivalTime(now, durationSeconds);

  const parts = [
    distanceLabel,
    durationLabel,
    arriveByLabel === "" ? "" : `arrive by ${arriveByLabel}`,
  ].filter(Boolean);

  return {
    distanceLabel,
    durationLabel,
    arriveByLabel,
    summary: parts.join(" · "),
    complete: Boolean(distanceLabel && durationLabel && arriveByLabel),
  };
}

// The only recipient information a volunteer may see before accepting: the
// area, never the street address, name or contact details.
export function publicRecipientLabel(delivery) {
  return asText(delivery?.deliveryArea) || "Delivery area not specified";
}

// The two pins of the preview route: where the food is and where it is going.
export function previewStops(delivery) {
  return {
    business: getPickupCoordinates(delivery),
    recipient: getDropoffCoordinates(delivery),
  };
}

// Route points arrive as [lat, lng] pairs, the app's convention; a plain point
// object is accepted too so the helper is easy to test.
function readRoutePoint(value) {
  if (Array.isArray(value)) {
    const [latitude, longitude] = value;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

    return toPoint({ latitude, longitude });
  }

  return toPoint(value);
}

function metresBetween(first, second) {
  const km = distanceKm(first, second);

  return km === null ? null : km * 1000;
}

// A local flat projection is plenty here: the segments are tens of metres long,
// and the error over that distance is far below the 80 m threshold.
function toLocalMetres(point, origin) {
  const latitudeRadians = (origin.latitude * Math.PI) / 180;

  return {
    x:
      (point.longitude - origin.longitude) *
      METRES_PER_DEGREE *
      Math.cos(latitudeRadians),
    y: (point.latitude - origin.latitude) * METRES_PER_DEGREE,
  };
}

function distanceToSegment(point, start, end) {
  const from = toLocalMetres(point, start);
  const a = { x: 0, y: 0 };
  const b = toLocalMetres(end, start);
  const lengthSquared = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;

  if (lengthSquared === 0) return metresBetween(point, start);

  let ratio =
    ((from.x - a.x) * (b.x - a.x) + (from.y - a.y) * (b.y - a.y)) /
    lengthSquared;
  ratio = Math.min(1, Math.max(0, ratio));

  const closestX = a.x + (b.x - a.x) * ratio;
  const closestY = a.y + (b.y - a.y) * ratio;

  return Math.hypot(from.x - closestX, from.y - closestY);
}

// How far a position is from a drawn route, in metres: the smallest distance to
// any of its segments. Null when there is nothing to measure against.
export function distanceFromRoute(position, points) {
  const from = toPoint(position);
  if (!from) return null;

  const route = (Array.isArray(points) ? points : [])
    .map(readRoutePoint)
    .filter(Boolean);
  if (route.length === 0) return null;
  if (route.length === 1) return metresBetween(from, route[0]);

  let closest = Number.POSITIVE_INFINITY;
  for (let index = 0; index < route.length - 1; index += 1) {
    const distance = distanceToSegment(from, route[index], route[index + 1]);
    if (distance !== null && distance < closest) closest = distance;
  }

  return Number.isFinite(closest) ? closest : null;
}

// Arrived means inside the threshold, so exactly on the line counts.
export function arrivalState(position, target, { metres = 60 } = {}) {
  const from = toPoint(position);
  const destination = toPoint(target);
  if (!from || !destination) return null;
  if (typeof metres !== "number" || !Number.isFinite(metres) || metres < 0) {
    return null;
  }

  const distanceMeters = metresBetween(from, destination);
  if (distanceMeters === null) return null;

  return { distanceMeters, arrived: distanceMeters <= metres };
}

// Within FADE_START_METERS of the destination the line still ahead starts to
// dim, so the whole route is visibly faded as the traveller closes in.
export const FADE_START_METERS = 200;
export const REMAINING_MIN_OPACITY = 0.45;

// 1.0 at 200 m and further, easing linearly to 0.45 at the destination.
export function remainingOpacityAt(distanceMeters) {
  if (!Number.isFinite(distanceMeters)) return 1;
  if (distanceMeters >= FADE_START_METERS) return 1;

  const closed = Math.max(0, distanceMeters);

  return (
    REMAINING_MIN_OPACITY +
    (1 - REMAINING_MIN_OPACITY) * (closed / FADE_START_METERS)
  );
}

// The route split at the volunteer's projection onto the nearest segment:
// `covered` is everything already behind them (ending at that projection) and
// `remaining` starts there and runs to the destination, so a map can fade what
// was driven and keep the road ahead at full strength. Both are [lat, lng]
// polylines. Documented edges:
//   * no usable position -> { covered: [], remaining: <the route as given> }
//   * no points           -> { covered: [], remaining: [] }
//   * a single point      -> { covered: [], remaining: [that point] }
//   * beyond the last segment (arrived) -> { covered: <the whole route>,
//     remaining: [] }
export function splitRoute(position, points) {
  const route = (Array.isArray(points) ? points : [])
    .map(readRoutePoint)
    .filter(Boolean);
  const normalized = route.map((point) => [point.latitude, point.longitude]);
  const from = toPoint(position);

  if (!from) return { covered: [], remaining: normalized };
  if (route.length === 0) return { covered: [], remaining: [] };
  if (route.length === 1) return { covered: [], remaining: normalized };

  let best = null;
  for (let index = 0; index < route.length - 1; index += 1) {
    const start = route[index];
    const end = route[index + 1];
    const fromLocal = toLocalMetres(from, start);
    const edge = toLocalMetres(end, start);
    const lengthSquared = edge.x ** 2 + edge.y ** 2;
    const ratio =
      lengthSquared === 0
        ? 0
        : (fromLocal.x * edge.x + fromLocal.y * edge.y) / lengthSquared;
    const clamped = Math.min(1, Math.max(0, ratio));

    const distance = Math.hypot(
      fromLocal.x - edge.x * clamped,
      fromLocal.y - edge.y * clamped,
    );

    if (!best || distance < best.distance) {
      best = { index, ratio, clamped, distance };
    }
  }

  // Beyond the last segment: there is no route left to draw, and everything
  // counts as covered (the map draws it all faded).
  if (best.index === route.length - 2 && best.ratio > 1) {
    return { covered: normalized, remaining: [] };
  }

  const start = route[best.index];
  const end = route[best.index + 1];
  const projected = [
    start.latitude + (end.latitude - start.latitude) * best.clamped,
    start.longitude + (end.longitude - start.longitude) * best.clamped,
  ];

  return {
    covered: [...normalized.slice(0, best.index), projected],
    remaining: [projected, ...normalized.slice(best.index + 1)],
  };
}

// The part of the route still ahead of the volunteer: the position is projected
// onto the nearest segment and everything behind that projection is dropped, so
// the drawn line starts exactly where they are. Same [lat, lng] shape as the
// input; [] when there is nothing left (or nothing to measure against).
export function remainingRoute(position, points) {
  if (!toPoint(position)) return [];

  const { remaining } = splitRoute(position, points);

  return remaining.length >= 2 ? remaining : [];
}
