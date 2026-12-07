// Driving directions from the public OSRM demo server. It is free, needs no API
// key or billing account, and is used read-only. The demo server is rate
// limited, so callers must treat any failure as "no route" and fall back to the
// straight line between the two pins.

export const OSRM_ROUTE_BASE =
  "https://router.project-osrm.org/route/v1/driving";

const COORDINATE_DECIMALS = 5;

function hasFiniteCoordinates(point) {
  return (
    Boolean(point) &&
    Number.isFinite(point.latitude) &&
    Number.isFinite(point.longitude)
  );
}

function formatCoordinate(value) {
  return value.toFixed(COORDINATE_DECIMALS);
}

export function buildRouteUrl(pickup, dropoff) {
  if (!hasFiniteCoordinates(pickup) || !hasFiniteCoordinates(dropoff)) {
    return null;
  }

  const from = `${formatCoordinate(pickup.longitude)},${formatCoordinate(pickup.latitude)}`;
  const to = `${formatCoordinate(dropoff.longitude)},${formatCoordinate(dropoff.latitude)}`;

  return `${OSRM_ROUTE_BASE}/${from};${to}?overview=full&geometries=geojson`;
}

function toLatLonPair(pair) {
  if (!Array.isArray(pair) || pair.length < 2) return null;

  const [longitude, latitude] = pair;
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return null;
  if (latitude < -90 || latitude > 90) return null;
  if (longitude < -180 || longitude > 180) return null;

  return [latitude, longitude];
}

// OSRM returns GeoJSON [longitude, latitude] pairs; Leaflet wants [lat, lng].
export function parseOsrmRoute(payload) {
  if (!payload || payload.code !== "Ok") return null;

  const route = Array.isArray(payload.routes) ? payload.routes[0] : null;
  if (!route) return null;

  const coordinates = route.geometry?.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length < 2) return null;

  const points = [];
  for (const pair of coordinates) {
    const point = toLatLonPair(pair);
    if (!point) return null;
    points.push(point);
  }

  return {
    points,
    distanceMeters: Number.isFinite(route.distance) ? route.distance : null,
    durationSeconds: Number.isFinite(route.duration) ? route.duration : null,
  };
}

function formatDistance(meters) {
  if (!Number.isFinite(meters) || meters < 0) return "";

  const rounded = Math.round(meters);
  if (rounded < 1000) return `${rounded} m`;

  return `${(meters / 1000).toFixed(1)} km`;
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "";

  const minutes = Math.max(1, Math.round(seconds / 60));
  return `${minutes} min drive`;
}

// Always says "drive" so nobody reads the time as a walking or transit estimate.
export function formatRouteSummary(distanceMeters, durationSeconds) {
  const parts = [formatDistance(distanceMeters), formatDuration(durationSeconds)]
    .filter(Boolean);

  return parts.join(" · ");
}
