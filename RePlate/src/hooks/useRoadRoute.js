// One road route between two points, with the numbers a card prints. Keyed on
// the coordinates, so a parent that rebuilds its point objects every render
// cannot cause a second lookup; aborted when the points change or the surface
// goes away.
//
// A route that just resolved is remembered briefly, so a second surface for the
// same pair of points (the card's map, then the large map it opens) draws the
// very same line without asking the router again.

import { useEffect, useState } from "react";
import { toPoint } from "../domain/geo";
import { formatArrivalTime, formatRouteSummary } from "../domain/route";
import { fetchRoute } from "../services/routeService";

// A card and the view it opens share one answer; a minute is plenty.
const RECENT_TTL_MS = 60 * 1000;
const RECENT_LIMIT = 20;

// key -> { route, at }
const recentRoutes = new Map();

export function clearRecentRoutes() {
  recentRoutes.clear();
}

function readRecent(key) {
  const entry = recentRoutes.get(key);
  if (!entry) return null;

  if (Date.now() - entry.at > RECENT_TTL_MS) {
    recentRoutes.delete(key);
    return null;
  }

  return entry.route;
}

function remember(key, route) {
  if (recentRoutes.size >= RECENT_LIMIT) {
    const oldest = recentRoutes.keys().next().value;
    recentRoutes.delete(oldest);
  }

  recentRoutes.set(key, { route, at: Date.now() });
}

// The clock is read once, when the answer lands: no render looks at it.
function routeReport(route) {
  const durationSeconds = route.durationSeconds;

  return {
    status: "ready",
    points: Array.isArray(route.points) ? route.points : [],
    distanceMeters: route.distanceMeters,
    durationSeconds,
    summary: formatRouteSummary(route.distanceMeters, durationSeconds),
    arrival: formatArrivalTime(new Date(), durationSeconds),
  };
}

function keyOf(fromLatitude, fromLongitude, toLatitude, toLongitude) {
  return [fromLatitude, fromLongitude, toLatitude, toLongitude].join(",");
}

export default function useRoadRoute(fromInput, toInput) {
  const from = toPoint(fromInput);
  const to = toPoint(toInput);
  const fromLatitude = from?.latitude ?? null;
  const fromLongitude = from?.longitude ?? null;
  const toLatitude = to?.latitude ?? null;
  const toLongitude = to?.longitude ?? null;

  const key = keyOf(fromLatitude, fromLongitude, toLatitude, toLongitude);
  // A surface that mounts after the same leg was measured starts with that
  // answer: no request, no flash of an empty line.
  const [reported, setReported] = useState(() => {
    const cached = readRecent(key);

    return cached ? { key, route: cached } : { key: "", route: null };
  });

  useEffect(() => {
    if (fromLatitude === null || toLatitude === null) return undefined;
    // Already answered for this pair, by the cache or by an earlier run.
    if (reported.key === key && reported.route) return undefined;

    const controller = new AbortController();
    let active = true;

    fetchRoute(
      { latitude: fromLatitude, longitude: fromLongitude },
      { latitude: toLatitude, longitude: toLongitude },
      { signal: controller.signal },
    )
      .then((result) => {
        if (!active) return;

        const report = result
          ? routeReport(result)
          : { status: "unavailable" };
        if (report.status === "ready") remember(key, report);

        setReported({ key, route: report });
      })
      .catch(() => {
        if (active) setReported({ key, route: { status: "unavailable" } });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [
    fromLatitude,
    fromLongitude,
    key,
    reported,
    toLatitude,
    toLongitude,
  ]);

  // A report belongs to one pair of points: new points show nothing until their
  // own answer arrives.
  return reported.key === key ? reported.route : null;
}
