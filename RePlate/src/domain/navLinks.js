// Links that hand the current leg off to a real maps app. Pure: no React, no
// clock, no storage. Coordinates are the app's { latitude, longitude }; the
// destination may also be a journeyTarget ({ location, address }) or a plain
// address string, so callers can pass whatever they already have.

import { toPoint } from "./geo";

const GOOGLE_BASE = "https://www.google.com/maps/dir/";
const APPLE_BASE = "https://maps.apple.com/";

function asText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function coords(point) {
  const readable = toPoint(point);
  if (!readable) return null;

  return `${readable.latitude},${readable.longitude}`;
}

// A destination is usable when it has coordinates or an address to search for.
function readDestination(destination) {
  if (!destination) return null;

  if (typeof destination === "string") {
    const address = asText(destination);
    return address ? { point: null, address } : null;
  }

  const point =
    coords(destination.location) ??
    coords(destination);
  const address = asText(destination.address);

  if (!point && !address) return null;

  return { point, address: address || null };
}

function readOrigin(origin) {
  return coords(origin);
}

function googleQuery({ origin, destination, mode }) {
  const place = readDestination(destination);
  if (!place) return null;

  const parts = ["api=1"];
  const from = readOrigin(origin);
  if (from) parts.push(`origin=${from}`);
  parts.push(
    `destination=${
      place.point ?? encodeURIComponent(place.address)
    }`,
  );
  parts.push(`travelmode=${encodeURIComponent(asText(mode) || "driving")}`);

  return `${GOOGLE_BASE}?${parts.join("&")}`;
}

export function buildGoogleMapsUrl({ origin, destination, mode = "driving" } = {}) {
  return googleQuery({ origin, destination, mode });
}

export function buildAppleMapsUrl({ origin, destination } = {}) {
  const place = readDestination(destination);
  if (!place) return null;

  const parts = [];
  const from = readOrigin(origin);
  if (from) parts.push(`saddr=${from}`);
  parts.push(`daddr=${place.point ?? encodeURIComponent(place.address)}`);
  parts.push("dirflg=d");

  return `${APPLE_BASE}?${parts.join("&")}`;
}

// iPadOS reports a Mac user agent with touch, so both signals are checked.
export function preferredProvider() {
  if (typeof navigator === "undefined" || !navigator) return "google";

  const userAgent = asText(navigator.userAgent);
  const platform = asText(navigator.platform);
  const touchPoints = Number(navigator.maxTouchPoints) || 0;

  const isIPadOS = /Macintosh|MacIntel/i.test(userAgent) && touchPoints > 1;

  if (/iPhone|iPad|iPod/i.test(userAgent)) return "apple";
  if (isIPadOS || /iPad|iPhone|iPod/i.test(platform)) return "apple";

  return "google";
}
