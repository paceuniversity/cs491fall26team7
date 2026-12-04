import {
  buildLocationFromPhotonFeature,
  composeAddressLine,
} from "../domain/businessLocation";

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
