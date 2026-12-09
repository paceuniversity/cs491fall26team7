// Geography helpers for distance sorting. Pure maths, no map library and no
// network access, so they stay testable in a plain node environment.

const EARTH_RADIUS_KM = 6371;

function readCoordinate(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

// Accepts { latitude, longitude } and { lat, lng } shapes.
export function toPoint(point) {
  if (!point || typeof point !== "object") return null;

  const latitude = readCoordinate(point.latitude ?? point.lat);
  const longitude = readCoordinate(point.longitude ?? point.lng ?? point.lon);
  if (latitude === null || longitude === null) return null;
  if (latitude < -90 || latitude > 90) return null;
  if (longitude < -180 || longitude > 180) return null;

  return { latitude, longitude };
}

function toRadians(degrees) {
  return (degrees * Math.PI) / 180;
}

export function distanceKm(first, second) {
  const from = toPoint(first);
  const to = toPoint(second);
  if (!from || !to) return null;

  const latitudeDelta = toRadians(to.latitude - from.latitude);
  const longitudeDelta = toRadians(to.longitude - from.longitude);
  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(toRadians(from.latitude)) *
      Math.cos(toRadians(to.latitude)) *
      Math.sin(longitudeDelta / 2) ** 2;

  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

function toDegrees(radians) {
  return (radians * 180) / Math.PI;
}

// A closed ring of [lng, lat] pairs, `steps` segments long (so steps + 1
// points), every vertex `radiusMeters` from the centre along a great circle.
// The same sphere as distanceKm, so the two agree to a few metres; a missing
// centre, a radius that is not a positive number, or fewer than 3 steps gives
// null rather than a degenerate polygon.
export function circlePolygon(center, radiusMeters, steps = 64) {
  const point = toPoint(center);
  if (!point) return null;
  if (typeof radiusMeters !== "number" || !Number.isFinite(radiusMeters)) {
    return null;
  }
  if (radiusMeters <= 0) return null;
  if (!Number.isInteger(steps) || steps < 3) return null;

  const angular = radiusMeters / 1000 / EARTH_RADIUS_KM;
  const latitude = toRadians(point.latitude);
  const longitude = toRadians(point.longitude);
  const ring = [];

  for (let index = 0; index < steps; index += 1) {
    const bearing = (index / steps) * 2 * Math.PI;
    const vertexLatitude = Math.asin(
      Math.sin(latitude) * Math.cos(angular) +
        Math.cos(latitude) * Math.sin(angular) * Math.cos(bearing),
    );
    const vertexLongitude =
      longitude +
      Math.atan2(
        Math.sin(bearing) * Math.sin(angular) * Math.cos(latitude),
        Math.cos(angular) - Math.sin(latitude) * Math.sin(vertexLatitude),
      );

    ring.push([
      toDegrees(vertexLongitude),
      toDegrees(vertexLatitude),
    ]);
  }

  // Close it exactly: GeoJSON polygons need the first vertex repeated.
  ring.push([ring[0][0], ring[0][1]]);

  return ring;
}

export function formatDistance(km) {
  if (typeof km !== "number" || !Number.isFinite(km) || km < 0) return "";

  if (km < 1) {
    const metres = Math.round((km * 1000) / 10) * 10;
    return `${metres} m`;
  }

  return `${km.toFixed(1)} km`;
}

// Stable: items without a usable point keep their relative order at the end, and
// the input array is never mutated.
export function sortByDistance(items, origin, getPoint = (item) => item) {
  const list = Array.isArray(items) ? items : [];

  return list
    .map((item, index) => ({
      item,
      index,
      km: distanceKm(getPoint(item), origin),
    }))
    .sort((first, second) => {
      if (first.km === null && second.km === null) return first.index - second.index;
      if (first.km === null) return 1;
      if (second.km === null) return -1;
      if (first.km === second.km) return first.index - second.index;
      return first.km - second.km;
    })
    .map((entry) => entry.item);
}

// Metres per degree on the sphere `distanceKm` measures on, plus the shrinking
// east-west degree at a latitude.
const METRES_PER_DEGREE_LAT = (2 * Math.PI * 6371000) / 360;

// A smooth crescent between two points: a quadratic Bezier whose control point
// bulges `bend` times the straight distance to one deterministic side (the left
// of the A->B direction). Returns `steps + 1` [lat, lng] pairs, or null when an
// endpoint is unusable, the points coincide, or the shape parameters are not
// finite positives.
export function curvedArc(from, to, { bend = 0.22, steps = 24 } = {}) {
  const start = toPoint(from);
  const end = toPoint(to);
  if (!start || !end) return null;
  if (!Number.isFinite(bend)) return null;
  if (!Number.isFinite(steps)) return null;

  const count = Math.floor(steps);
  if (count < 1) return null;

  const middleLatitude = (start.latitude + end.latitude) / 2;
  const scaleX =
    METRES_PER_DEGREE_LAT *
    Math.cos((middleLatitude * Math.PI) / 180);
  const scaleY = METRES_PER_DEGREE_LAT;

  const dx = (end.longitude - start.longitude) * scaleX;
  const dy = (end.latitude - start.latitude) * scaleY;
  const distance = Math.hypot(dx, dy);
  if (!Number.isFinite(distance) || distance === 0) return null;

  // Left of travel: rotating (dx, dy) by +90 degrees. The bulge is therefore
  // always on the same side of the same pair of points.
  const normalX = -dy / distance;
  const normalY = dx / distance;
  const controlX = dx / 2 + normalX * bend * distance;
  const controlY = dy / 2 + normalY * bend * distance;

  const points = [];
  for (let index = 0; index <= count; index += 1) {
    const t = index / count;
    const inverse = 1 - t;
    const x = 2 * inverse * t * controlX + t * t * dx;
    const y = 2 * inverse * t * controlY + t * t * dy;

    points.push([start.latitude + y / scaleY, start.longitude + x / scaleX]);
  }

  // The endpoints are the caller's own coordinates, untouched by rounding.
  points[0] = [start.latitude, start.longitude];
  points[count] = [end.latitude, end.longitude];

  return points;
}
