import { readCoordinates } from "./delivery";

export const EMPTY_BUSINESS_LOCATION = Object.freeze({
  formattedAddress: "",
  street: "",
  unit: "",
  city: "",
  state: "",
  zip: "",
  latitude: null,
  longitude: null,
});

function asText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function joinParts(parts) {
  const seen = new Set();

  return parts
    .map(asText)
    .filter((part) => {
      if (!part || seen.has(part)) return false;
      seen.add(part);
      return true;
    })
    .join(", ");
}

export function normalizeStoredLocation(value) {
  if (value == null) return null;

  // Legacy business profiles only stored a flat address string.
  if (typeof value === "string") {
    const formattedAddress = value.trim();
    return formattedAddress
      ? { ...EMPTY_BUSINESS_LOCATION, formattedAddress }
      : null;
  }

  if (typeof value !== "object" || Array.isArray(value)) return null;

  const formattedAddress = asText(value.formattedAddress);
  const street = asText(value.street);
  const unit =
    asText(value.unit) || asText(value.apartment) || asText(value.suite);
  const city = asText(value.city);
  const state = asText(value.state);
  const zip = asText(value.zip);
  const coordinates = readCoordinates(value);

  if (!formattedAddress && !street && !city) return null;

  return {
    formattedAddress,
    street,
    unit,
    city,
    state,
    zip,
    latitude: coordinates ? coordinates.latitude : null,
    longitude: coordinates ? coordinates.longitude : null,
  };
}

export function hasCoordinates(location) {
  return Boolean(readCoordinates(location));
}

export function composeAddressLine(value) {
  const location = value || {};
  const region = [asText(location.state), asText(location.zip)]
    .filter(Boolean)
    .join(" ");

  return [asText(location.street), asText(location.unit), asText(location.city), region]
    .filter(Boolean)
    .join(", ");
}

export function buildLocationFromPhotonFeature(feature) {
  if (!feature || typeof feature !== "object") return null;

  const properties =
    feature.properties && typeof feature.properties === "object"
      ? feature.properties
      : {};
  const coordinates = Array.isArray(feature.geometry?.coordinates)
    ? feature.geometry.coordinates
    : [];

  // Photon returns GeoJSON order: [longitude, latitude].
  const point = readCoordinates({
    latitude: coordinates[1],
    longitude: coordinates[0],
  });
  if (!point) return null;

  const name = asText(properties.name);
  const housenumber = asText(properties.housenumber);
  const streetName = asText(properties.street);
  const street =
    housenumber && streetName
      ? `${housenumber} ${streetName}`
      : streetName || name;
  const city =
    asText(properties.city) ||
    asText(properties.locality) ||
    asText(properties.county);
  const state = asText(properties.state);
  const zip = asText(properties.postcode);
  const region = [state, zip].filter(Boolean).join(" ");
  const formattedAddress = joinParts([street, city, region]);

  if (!formattedAddress) return null;

  return {
    formattedAddress,
    street,
    unit: "",
    city,
    state,
    zip,
    latitude: point.latitude,
    longitude: point.longitude,
  };
}

export function locationToForm(location) {
  const normalized = normalizeStoredLocation(location);
  const emptyForm = { street: "", unit: "", city: "", state: "", zip: "" };
  if (!normalized) return emptyForm;

  const hasStructuredParts = Boolean(
    normalized.street || normalized.city || normalized.state || normalized.zip,
  );

  return {
    street: hasStructuredParts
      ? normalized.street
      : normalized.formattedAddress,
    unit: normalized.unit,
    city: normalized.city,
    state: normalized.state,
    zip: normalized.zip,
  };
}

export function describeLocation(location) {
  const normalized = normalizeStoredLocation(location);
  if (!normalized) return { line1: "", line2: "" };

  const region = [normalized.state, normalized.zip]
    .filter(Boolean)
    .join(" ");

  return {
    line1: normalized.street || normalized.formattedAddress,
    line2: [normalized.unit, normalized.city, region]
      .filter(Boolean)
      .join(", "),
  };
}

export function listingPickupSnapshot(location, businessName) {
  const normalized = normalizeStoredLocation(location);
  if (!normalized) return {};

  const snapshot = {};
  const name = asText(businessName);
  if (name) snapshot.businessName = name;

  const pickupAddress =
    normalized.formattedAddress || composeAddressLine(normalized);
  if (pickupAddress) snapshot.pickupAddress = pickupAddress;

  snapshot.pickupArea = normalized.zip || normalized.city || "";

  if (hasCoordinates(normalized)) {
    snapshot.pickupLocation = {
      latitude: normalized.latitude,
      longitude: normalized.longitude,
    };
  }

  return snapshot;
}
