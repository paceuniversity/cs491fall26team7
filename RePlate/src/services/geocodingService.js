import {
  buildLocationFromPhotonFeature,
  composeAddressLine,
} from "../domain/businessLocation";
import { MAPBOX_ACCESS_KEY } from "../domain/mapboxConfig";
import { hasUsableMapboxKey } from "./directionsService";

// Photon (photon.komoot.io) is free, open data and key-less: no API key,
// account or billing is involved.
const PHOTON_ENDPOINT = "https://photon.komoot.io/api/";
const MIN_QUERY_LENGTH = 3;
const DEFAULT_LIMIT = 5;

function labelFor(feature, location) {
  const properties =
    feature?.properties && typeof feature.properties === "object"
      ? feature.properties
      : {};
  const name = typeof properties.name === "string" ? properties.name.trim() : "";
  const region = [location.state, location.zip].filter(Boolean).join(" ");
  const namePart =
    name && name.toLowerCase() !== location.street.toLowerCase() ? name : "";

  return [namePart, location.street, location.city, region]
    .filter(Boolean)
    .filter((part, index, parts) => parts.indexOf(part) === index)
    .join(", ");
}

export async function searchAddresses(query, { signal, limit = DEFAULT_LIMIT } = {}) {
  const trimmed = typeof query === "string" ? query.trim() : "";
  if (trimmed.length < MIN_QUERY_LENGTH) return [];

  const safeLimit =
    Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : DEFAULT_LIMIT;

  const response = await fetch(
    `${PHOTON_ENDPOINT}?q=${encodeURIComponent(trimmed)}&limit=${safeLimit}&lang=en&countrycode=US`,
    signal ? { signal } : undefined,
  );

  if (!response.ok) {
    throw new Error("Address search is unavailable right now.");
  }

  const data = await response.json();
  const features = Array.isArray(data?.features) ? data.features : [];

  return features
    .map((feature, index) => {
      const location = buildLocationFromPhotonFeature(feature);
      if (!location) return null;

      const properties = feature?.properties ?? {};
      const id = [properties.osm_type, properties.osm_id, index]
        .filter((part) => part !== undefined && part !== null && part !== "")
        .join("-");

      return {
        id: id || `photon-${index}`,
        label: labelFor(feature, location) || composeAddressLine(location),
        location,
      };
    })
    .filter(Boolean);
}

// ---------------------------------------------------------------------------
// Address -> one point, for an order saved from a listing that never had a pin.
// Mapbox Geocoding answers it in the browser with the same public key the maps
// use, so the request carries the page's own Referer and nothing else.
//
// A session asks at most once per distinct address: answers are cached for five
// minutes, identical concurrent lookups share one request, and every failure
// resolves to null so a caller can fall back to the address text.
// ---------------------------------------------------------------------------

const MAPBOX_GEOCODING_BASE = "https://api.mapbox.com/geocoding/v5/mapbox.places/";
const GEOCODE_CACHE_TTL_MS = 5 * 60 * 1000;
const GEOCODE_CACHE_LIMIT = 50;
// Addresses and named places; a street name alone would be too coarse to pin.
const GEOCODE_SEARCH_TYPES = "address,poi";

// Identical to the directions service: a GET with no custom headers, so no
// preflight can drop the Referer the key's URL restrictions check.
const GEOCODE_FETCH_OPTIONS = Object.freeze({
  method: "GET",
  mode: "cors",
  credentials: "omit",
  referrerPolicy: "strict-origin-when-cross-origin",
  cache: "no-store",
});

// key -> { value, expires }
const geocodeCache = new Map();
// key -> Promise<result | null>, so a burst of cards shares one request.
const geocodeInFlight = new Map();

export function clearGeocodeCache() {
  geocodeCache.clear();
  geocodeInFlight.clear();
}

// Case, padding and doubled spaces are not different addresses.
export function normalizeAddress(address) {
  return typeof address === "string"
    ? address.trim().replace(/\s+/g, " ").toLocaleLowerCase()
    : "";
}

function readGeocodeCache(key) {
  const entry = geocodeCache.get(key);
  if (!entry) return null;

  if (entry.expires <= Date.now()) {
    geocodeCache.delete(key);
    return null;
  }

  return entry;
}

function rememberGeocode(key, value) {
  if (geocodeCache.size >= GEOCODE_CACHE_LIMIT) {
    const oldest = geocodeCache.keys().next().value;
    geocodeCache.delete(oldest);
  }

  geocodeCache.set(key, { value, expires: Date.now() + GEOCODE_CACHE_TTL_MS });
}

function buildGeocodeUrl(address, key) {
  const query = encodeURIComponent(address.trim().replace(/\s+/g, " "));

  return `${MAPBOX_GEOCODING_BASE}${query}.json?limit=1&types=${GEOCODE_SEARCH_TYPES}&access_token=${encodeURIComponent(key)}`;
}

// Mapbox answers `center: [longitude, latitude]`, the reverse of the app's point
// shape. Anything that is not two finite numbers is not an answer.
export function parseGeocode(body) {
  const feature = Array.isArray(body?.features) ? body.features[0] : null;
  const center = Array.isArray(feature?.center) ? feature.center : [];
  const longitude = Number(center[0]);
  const latitude = Number(center[1]);

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (latitude < -90 || latitude > 90) return null;
  if (longitude < -180 || longitude > 180) return null;

  return {
    latitude,
    longitude,
    placeName:
      typeof feature.place_name === "string" ? feature.place_name : "",
    relevance: Number.isFinite(feature.relevance) ? feature.relevance : null,
  };
}

export async function geocodeAddress(
  address,
  { fetchImpl = globalThis.fetch, key = MAPBOX_ACCESS_KEY } = {},
) {
  const readable = typeof address === "string" ? address.trim() : "";
  if (!readable) return null;
  if (!hasUsableMapboxKey(key)) return null;
  if (typeof fetchImpl !== "function") return null;

  const addressKey = normalizeAddress(readable);
  const cached = readGeocodeCache(addressKey);
  if (cached) return cached.value;

  let pending = geocodeInFlight.get(addressKey);
  if (!pending) {
    pending = (async () => {
      try {
        const response = await fetchImpl(
          buildGeocodeUrl(readable, key),
          GEOCODE_FETCH_OPTIONS,
        );
        if (!response?.ok) return null;

        let body = null;
        try {
          body = await response.json();
        } catch {
          return null;
        }

        const result = parseGeocode(body);
        if (result) rememberGeocode(addressKey, result);

        return result;
      } catch {
        return null;
      }
    })();

    geocodeInFlight.set(addressKey, pending);
    pending.finally(() => geocodeInFlight.delete(addressKey));
  }

  return pending;
}
