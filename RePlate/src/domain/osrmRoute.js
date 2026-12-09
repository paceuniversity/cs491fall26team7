// OSRM route URLs and payloads, the fallback when Mapbox Directions refuses
// the request (a rejected key, a blocked origin, a dead network) or answers
// with something that is not a route. Pure: no network, no timers.
//
// The public OSRM demo server speaks the same GeoJSON LineString the app
// already draws, and needs no key, so the map can still show a real road route
// instead of a straight line.

import { toPoint } from "./geo";

export const OSRM_BASE = "https://router.project-osrm.org/route/v1/driving";

// One request may carry 2 to 25 coordinates, same as the Mapbox builder.
const MIN_POINTS = 2;
const MAX_POINTS = 25;
const COORDINATE_DECIMALS = 5;

function wholeOrNull(value) {
  return Number.isFinite(value) ? Math.round(value) : null;
}

// GeoJSON comes back as [lng, lat]; the app's maps and route plan use [lat, lng].
function readLineString(geometry) {
  if (!geometry || geometry.type !== "LineString") return null;

  const coordinates = geometry.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length < 2) return null;

  const points = [];
  for (const pair of coordinates) {
    if (!Array.isArray(pair) || pair.length < 2) return null;

    const [longitude, latitude] = pair;
    if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return null;
    if (latitude < -90 || latitude > 90) return null;
    if (longitude < -180 || longitude > 180) return null;

    points.push([latitude, longitude]);
  }

  return points;
}

export function buildOsrmUrl(points) {
  if (!Array.isArray(points)) return null;
  if (points.length < MIN_POINTS || points.length > MAX_POINTS) return null;

  const coordinates = [];
  for (const value of points) {
    const point = toPoint(value);
    if (!point) return null;

    coordinates.push(
      `${point.longitude.toFixed(COORDINATE_DECIMALS)},${point.latitude.toFixed(COORDINATE_DECIMALS)}`,
    );
  }

  return `${OSRM_BASE}/${coordinates.join(";")}?overview=full&geometries=geojson`;
}

export function parseOsrmRoute(payload) {
  if (!payload || payload.code !== "Ok") return null;

  const route = Array.isArray(payload.routes) ? payload.routes[0] : null;
  if (!route) return null;

  const points = readLineString(route.geometry);
  if (!points) return null;

  const legs = (Array.isArray(route.legs) ? route.legs : []).map((leg) => ({
    distanceMeters: wholeOrNull(leg?.distance),
    durationSeconds: wholeOrNull(leg?.duration),
  }));

  return {
    distanceMeters: wholeOrNull(route.distance),
    durationSeconds: wholeOrNull(route.duration),
    points,
    legs,
    provider: "osrm",
  };
}
