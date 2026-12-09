// One position fix for a surface that only needs to know where the recipient
// is standing. Never a watcher: a request per retry, and nothing at all when
// the caller does not need a position (the delivery route does not).

import { useCallback, useEffect, useState } from "react";

export const POSITION_OPTIONS = Object.freeze({
  enableHighAccuracy: true,
  timeout: 12000,
  maximumAge: 0,
});

export function canReadPosition() {
  return Boolean(
    typeof navigator !== "undefined" &&
      navigator?.geolocation &&
      typeof navigator.geolocation.getCurrentPosition === "function",
  );
}

export default function useOneShotPosition({ enabled = true } = {}) {
  // Bumping this re-runs the request, which is how a denial retries.
  const [attempt, setAttempt] = useState(0);
  const [position, setPosition] = useState(() => ({
    status: !enabled ? "idle" : canReadPosition() ? "checking" : "unavailable",
    origin: null,
  }));

  useEffect(() => {
    if (!enabled || !canReadPosition()) return undefined;

    let active = true;

    navigator.geolocation.getCurrentPosition(
      (result) => {
        if (!active) return;

        const latitude = result?.coords?.latitude;
        const longitude = result?.coords?.longitude;
        const usable =
          Number.isFinite(latitude) &&
          Number.isFinite(longitude) &&
          latitude >= -90 &&
          latitude <= 90 &&
          longitude >= -180 &&
          longitude <= 180;

        setPosition(
          usable
            ? { status: "ready", origin: { latitude, longitude } }
            : { status: "unavailable", origin: null },
        );
      },
      () => {
        if (active) setPosition({ status: "denied", origin: null });
      },
      POSITION_OPTIONS,
    );

    return () => {
      active = false;
    };
  }, [attempt, enabled]);

  const retry = useCallback(() => {
    setPosition({
      status: canReadPosition() ? "checking" : "unavailable",
      origin: null,
    });
    setAttempt((current) => current + 1);
  }, []);

  return { origin: position.origin, status: position.status, retry };
}
