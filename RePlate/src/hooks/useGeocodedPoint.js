// A point for a request or listing end: the pin it already has, or else its
// address geocoded once and cached by the service. Resolving never blocks a
// render: the caller gets `status: "loading"` and the point appears later.

import { useEffect, useState } from "react";
import { toPoint } from "../domain/geo";
import { geocodeAddress } from "../services/geocodingService";

export default function useGeocodedPoint(location, address) {
  const direct = toPoint(location);
  const directLatitude = direct?.latitude ?? null;
  const directLongitude = direct?.longitude ?? null;
  const text = typeof address === "string" ? address.trim().replace(/\s+/g, " ") : "";

  // Only an end without its own pin needs a lookup.
  const key = directLatitude === null ? text : "";
  const [reported, setReported] = useState({ key: "", point: null });

  useEffect(() => {
    if (!key) return undefined;

    let active = true;

    geocodeAddress(key)
      .then((result) => {
        if (active) setReported({ key, point: result ?? null });
      })
      .catch(() => {
        if (active) setReported({ key, point: null });
      });

    return () => {
      active = false;
    };
  }, [key]);

  const resolved = reported.key === key ? reported.point : undefined;
  const point =
    directLatitude !== null && directLongitude !== null
      ? { latitude: directLatitude, longitude: directLongitude }
      : (resolved ?? null);

  let status = "ready";
  if (!point) {
    if (!key) status = "none";
    else if (resolved === undefined) status = "loading";
    else status = "unavailable";
  }

  return { point, status };
}
