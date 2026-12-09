// Turns a volunteer's accepted deliveries into one ordered, measured run.
// Ordering lives in domain/routePlan.js; this service only adds the network legs
// (sequentially, so a five-stop plan costs five requests, not five at once) and
// a small cache so re-renders do not ask Directions again.

import { toPoint } from "../domain/geo";
import {
  buildRouteStops,
  haversineMeters,
  optimizeStopOrder,
  summarizePlan,
} from "../domain/routePlan";
import { fetchRoute as defaultFetchRoute } from "./routeService";

const CACHE_LIMIT = 20;
const legCache = new Map();

export function clearRoutePlanCache() {
  legCache.clear();
}

function compactPoint(location) {
  return `${location.latitude.toFixed(4)},${location.longitude.toFixed(4)}`;
}

// The ordered stops and the origin are all the legs depend on.
function signatureOf(order, origin) {
  const originPart = origin ? compactPoint(origin) : "origin:none";
  const stopParts = order.map(
    (stop) => `${stop.assignmentId}:${stop.kind}:${compactPoint(stop.location)}`,
  );

  return [originPart, ...stopParts].join("|");
}

function rememberLegs(signature, plan) {
  if (legCache.size >= CACHE_LIMIT) {
    const oldest = legCache.keys().next().value;
    legCache.delete(oldest);
  }

  legCache.set(signature, plan);
}

// The drawn shape is made only from legs that actually came back as driving
// geometry, one piece per leg. A leg with no geometry is left out entirely: it
// must never be replaced with a straight segment between the two stops, because
// that line reads as a road route on the map. Consecutive duplicate points are
// collapsed so a piece never doubles back on itself.
function buildGeometry(segments) {
  const lines = [];

  for (const segment of segments) {
    if (!Array.isArray(segment) || segment.length < 2) continue;

    const line = [];
    for (const point of segment) {
      if (!Array.isArray(point) || point.length < 2) continue;

      const [latitude, longitude] = point;
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;

      const last = line[line.length - 1];
      if (last && last[0] === latitude && last[1] === longitude) continue;
      line.push([latitude, longitude]);
    }

    if (line.length >= 2) lines.push(line);
  }

  return lines;
}

async function requestLegs({ order, origin, fetchRoute }) {
  const legs = [];
  const segments = [];
  let measuredMeters = 0;
  let previous = origin;

  for (const stop of order) {
    if (!previous) {
      // No volunteer position yet, so the first leg cannot be measured at all.
      legs.push(null);
      previous = stop.location;
      continue;
    }

    let route = null;
    if (typeof fetchRoute === "function") {
      try {
        route = await fetchRoute(previous, stop.location);
      } catch {
        route = null;
      }
    }

    if (route && Number.isFinite(route.distanceMeters)) {
      legs.push({
        distanceMeters: route.distanceMeters,
        durationSeconds: Number.isFinite(route.durationSeconds)
          ? route.durationSeconds
          : null,
      });
      segments.push(Array.isArray(route.points) ? route.points : null);
      if (Array.isArray(route.points) && route.points.length >= 2) {
        measuredMeters += route.distanceMeters;
      }
    } else {
      // A failed leg keeps the plan usable with straight-line metres, and is
      // left without a duration on purpose: a made-up time would make an
      // estimate look measured, so the missing duration is what marks the plan
      // incomplete. The previous legs keep their real numbers.
      const fallback = haversineMeters(previous, stop.location);
      legs.push({
        distanceMeters: Number.isFinite(fallback) ? fallback : null,
        durationSeconds: null,
      });
      segments.push(null);
    }

    previous = stop.location;
  }

  return { legs, segments, measuredMeters };
}

export async function planVolunteerRoute({
  assignments,
  origin,
  fetchRoute = defaultFetchRoute,
  now = Date.now(),
} = {}) {
  const { stops, unscheduled } = buildRouteStops(assignments);
  if (stops.length === 0) return null;

  const start = toPoint(origin);
  const order = optimizeStopOrder(stops, start);
  const signature = signatureOf(order, start);
  const generatedAt = Number.isFinite(now) ? now : Date.now();

  let cached = legCache.get(signature);
  if (!cached) {
    const requested = await requestLegs({ order, origin: start, fetchRoute });
    const lines = buildGeometry(requested.segments);
    cached = {
      legs: requested.legs,
      // One polyline per measured leg. Flattened `geometry` is kept for callers
      // that only need the points, never for drawing across a gap.
      lines,
      geometry: lines.flat(),
      unroutedLegs: requested.segments.filter(
        (segment) => !Array.isArray(segment) || segment.length < 2,
      ).length,
      drawnMeters: requested.measuredMeters,
    };
    rememberLegs(signature, cached);
  }

  // The cache holds the measured legs and their shape, never the clock: arrival
  // times are recomputed for whoever asks, so a cached plan is not stale about
  // "now".
  const summary = summarizePlan(order, cached.legs, { now: generatedAt });

  return {
    order,
    stops: summary.stops,
    totalMeters: summary.totalMeters,
    totalSeconds: summary.totalSeconds,
    complete: summary.complete,
    unscheduled,
    origin: start,
    generatedAt,
    lines: cached.lines,
    geometry: cached.geometry,
    unroutedLegs: cached.unroutedLegs,
    drawnMeters: cached.drawnMeters,
  };
}
