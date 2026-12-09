// Mapbox Directions URLs and payloads. Pure: no network, no timers, so the
// shapes can be asserted directly. The API is strict about query parameters
// (an unknown or ill-typed one is a 422), so the URL carries only documented
// parameters.

import { toPoint } from "./geo";
import { MAPBOX_ACCESS_KEY } from "./mapboxConfig";

export const DIRECTIONS_BASE = "https://api.mapbox.com/directions/v5/mapbox";
export const DEFAULT_PROFILE = "driving-traffic";

// One request may carry 2 to 25 coordinates.
const MIN_POINTS = 2;
const MAX_POINTS = 25;
const COORDINATE_DECIMALS = 5;

function usableProfile(profile) {
  if (typeof profile !== "string") return DEFAULT_PROFILE;

  const trimmed = profile.trim();
  return trimmed === "" ? DEFAULT_PROFILE : trimmed;
}

// Mapbox wants [lng, lat] with fixed precision. `toPoint` accepts both
// { latitude, longitude } and { lat, lng } and rejects anything out of range.
export function buildDirectionsUrl(
  points,
  { profile = DEFAULT_PROFILE, key = MAPBOX_ACCESS_KEY, steps = false } = {},
) {
  if (!Array.isArray(points)) return null;
  if (points.length < MIN_POINTS || points.length > MAX_POINTS) return null;
  if (typeof key !== "string" || key.trim() === "") return null;

  const coordinates = [];
  for (const value of points) {
    const point = toPoint(value);
    if (!point) return null;

    coordinates.push(
      `${point.longitude.toFixed(COORDINATE_DECIMALS)},${point.latitude.toFixed(COORDINATE_DECIMALS)}`,
    );
  }

  // `alternatives=false` keeps the cheapest single route, `steps=false` keeps
  // the geometry to the line itself, and no `annotations` at all is the API's
  // default (it only accepts a list or true, never false).
  const query = [
    "geometries=geojson",
    "overview=full",
    `steps=${steps ? "true" : "false"}`,
    "alternatives=false",
    `access_token=${encodeURIComponent(key.trim())}`,
  ].join("&");

  return `${DIRECTIONS_BASE}/${usableProfile(profile)}/${coordinates.join(";")}?${query}`;
}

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

export function parseDirectionsRoute(payload) {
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
  };
}

// One short sentence a caller can show when a request did not produce a route.
export function describeDirectionsFailure(response) {
  const status = Number.isFinite(response?.status) ? Number(response.status) : null;

  if (status === 401 || status === 403) {
    return "Map routing key rejected for this site.";
  }
  if (status === 429) {
    return "Too many route requests, try again shortly.";
  }
  if (status === 422) {
    return "Could not build a route for those points.";
  }
  if (status === null) return "Route unavailable.";

  return `Route unavailable (HTTP ${status}).`;
}
