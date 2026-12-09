// Ordering maths for a volunteer run: turn a set of accepted deliveries into a
// pickup/delivery stop list, order that list greedily (respecting the rule that
// a delivery can only happen after its own pickup), improve it with 2-opt, and
// summarise the result. Everything here is pure: no network, no React, no clock
// beyond the `now` a caller passes in.

import { distanceKm, toPoint } from "./geo";

const PICKUP = "pickup";
const DELIVERY = "delivery";

// A 2-opt sweep over a hand-sized stop list converges in one or two passes; the
// cap only exists so a pathological input cannot spin.
const MAX_OPTIMIZE_PASSES = 8;

function asText(value) {
  return typeof value === "string" ? value.trim() : "";
}

// geo.js measures in kilometres; the route domain talks in metres.
export function haversineMeters(first, second) {
  const km = distanceKm(first, second);

  return km === null ? null : km * 1000;
}

function compareTieBreak(first, second) {
  const byAssignment = String(first.assignmentId).localeCompare(
    String(second.assignmentId),
  );
  if (byAssignment !== 0) return byAssignment;

  if (first.kind === second.kind) return 0;

  return first.kind === PICKUP ? -1 : 1;
}

// A delivery may only appear after its own pickup. Cheap enough to re-check
// after every candidate reversal.
export function isPrecedenceValid(order) {
  const collected = new Set();

  for (const stop of order) {
    if (stop.kind === PICKUP) {
      collected.add(stop.assignmentId);
      continue;
    }
    if (!collected.has(stop.assignmentId)) return false;
  }

  return true;
}

function totalDistance(order, startPoint, distanceMeters) {
  let total = 0;
  let previous = startPoint;

  for (const stop of order) {
    if (previous) {
      const metres = distanceMeters(previous, stop.location);
      if (Number.isFinite(metres)) total += metres;
    }
    previous = stop.location;
  }

  return total;
}

function centroidOf(stops) {
  if (stops.length === 0) return null;

  const sum = stops.reduce(
    (accumulator, stop) => ({
      latitude: accumulator.latitude + stop.location.latitude,
      longitude: accumulator.longitude + stop.location.longitude,
    }),
    { latitude: 0, longitude: 0 },
  );

  return {
    latitude: sum.latitude / stops.length,
    longitude: sum.longitude / stops.length,
  };
}

function nearestStop(candidates, point, distanceMeters) {
  let best = candidates[0];
  let bestDistance = point ? distanceMeters(point, best.location) : null;

  for (const candidate of candidates.slice(1)) {
    const metres = point ? distanceMeters(point, candidate.location) : null;

    if (bestDistance === null || !Number.isFinite(bestDistance)) {
      if (metres !== null && Number.isFinite(metres)) {
        best = candidate;
        bestDistance = metres;
        continue;
      }
    }

    if (metres === null || !Number.isFinite(metres)) continue;
    if (metres < bestDistance) {
      best = candidate;
      bestDistance = metres;
      continue;
    }
    if (metres === bestDistance && compareTieBreak(candidate, best) < 0) {
      best = candidate;
      bestDistance = metres;
    }
  }

  return best;
}

export function buildRouteStops(assignments) {
  const list = Array.isArray(assignments) ? assignments : [];
  const stops = [];
  const unscheduled = [];

  for (const assignment of list) {
    const assignmentId = String(assignment?.id ?? "");
    const pickup = toPoint(assignment?.pickupLocation);
    const delivery = toPoint(assignment?.deliveryLocation);

    if (!pickup) {
      unscheduled.push({
        assignmentId,
        reason: "missing-pickup-coordinates",
      });
      continue;
    }
    if (!delivery) {
      unscheduled.push({
        assignmentId,
        reason: "missing-delivery-coordinates",
      });
      continue;
    }

    // The pickup is pushed first, so every assignment's own precedence rule
    // holds before optimisation ever runs.
    stops.push({
      assignmentId,
      kind: PICKUP,
      location: pickup,
      title: asText(assignment?.businessName) || asText(assignment?.foodSummary) || "Pickup",
      address: asText(assignment?.pickupAddress),
      windowStart: asText(assignment?.pickupWindowStart),
    });
    stops.push({
      assignmentId,
      kind: DELIVERY,
      location: delivery,
      title: asText(assignment?.foodSummary) || "Delivery",
      address: asText(assignment?.deliveryAddress),
    });
  }

  return { stops, unscheduled };
}

export function optimizeStopOrder(
  stops,
  origin,
  { distanceMeters = haversineMeters } = {},
) {
  const list = (Array.isArray(stops) ? stops : []).filter(
    (stop) => stop && stop.location,
  );
  if (list.length === 0) return [];

  const measure = typeof distanceMeters === "function" ? distanceMeters : haversineMeters;
  const start = toPoint(origin);
  const remaining = [...list];
  const order = [];
  const collected = new Set();
  let previous = start;

  if (!start) {
    // Without a volunteer position the run begins at the pickup closest to the
    // middle of the work, which keeps the walk centred on the map the board
    // already shows.
    const pickups = remaining.filter((stop) => stop.kind === PICKUP);
    const seed = nearestStop(pickups, centroidOf(list), measure);

    if (seed) {
      remaining.splice(remaining.indexOf(seed), 1);
      order.push(seed);
      collected.add(seed.assignmentId);
      previous = seed.location;
    }
  }

  while (remaining.length > 0) {
    const candidates = remaining.filter(
      (stop) => stop.kind === PICKUP || collected.has(stop.assignmentId),
    );
    if (candidates.length === 0) break;

    const next = nearestStop(candidates, previous, measure);
    remaining.splice(remaining.indexOf(next), 1);
    order.push(next);
    if (next.kind === PICKUP) collected.add(next.assignmentId);
    previous = next.location;
  }

  return improveWithTwoOpt(order, start ?? order[0]?.location ?? null, measure);
}

function improveWithTwoOpt(order, startPoint, distanceMeters) {
  let best = [...order];
  let bestTotal = totalDistance(best, startPoint, distanceMeters);

  for (let pass = 0; pass < MAX_OPTIMIZE_PASSES; pass += 1) {
    let improved = false;

    for (let first = 0; first < best.length - 1; first += 1) {
      for (let last = first + 1; last < best.length; last += 1) {
        const candidate = [
          ...best.slice(0, first),
          ...best.slice(first, last + 1).reverse(),
          ...best.slice(last + 1),
        ];

        // Reversing a segment can pull a delivery ahead of its pickup, so an
        // invalid candidate is discarded before it can cost a measurement.
        if (!isPrecedenceValid(candidate)) continue;

        const total = totalDistance(candidate, startPoint, distanceMeters);
        if (total < bestTotal) {
          best = candidate;
          bestTotal = total;
          improved = true;
        }
      }
    }

    if (!improved) break;
  }

  return best;
}

export function summarizePlan(orderedStops, legs, { now = Date.now() } = {}) {
  const list = Array.isArray(orderedStops) ? orderedStops : [];
  const legList = Array.isArray(legs) ? legs : [];
  const start = Number.isFinite(now) ? now : Date.now();

  let elapsedSeconds = 0;
  let totalMeters = 0;
  let complete = true;

  const stops = list.map((stop, index) => {
    const leg = legList[index] ?? null;
    const legDistanceMeters = Number.isFinite(leg?.distanceMeters)
      ? Math.round(leg.distanceMeters)
      : null;
    const legDurationSeconds = Number.isFinite(leg?.durationSeconds)
      ? Math.round(leg.durationSeconds)
      : null;

    if (legDistanceMeters === null) complete = false;
    else totalMeters += legDistanceMeters;

    // A missing duration adds nothing to the clock but still marks the plan as
    // an estimate rather than a measurement.
    if (legDurationSeconds === null) complete = false;
    else elapsedSeconds += legDurationSeconds;

    return {
      ...stop,
      legDistanceMeters,
      legDurationSeconds,
      arrivesAt: start + elapsedSeconds * 1000,
    };
  });

  return {
    stops,
    totalMeters,
    totalSeconds: elapsedSeconds,
    complete,
  };
}

export function describeStop(stop, index) {
  const verb = stop?.kind === DELIVERY ? "Deliver to" : "Pick up at";
  const place =
    asText(stop?.address) ||
    asText(stop?.title) ||
    (stop?.kind === DELIVERY ? "the delivery address" : "the pickup location");
  const position = Number.isFinite(index) ? ` (order ${index + 1})` : "";

  return `${verb} ${place}${position}`;
}
