// A live position for the one surface that follows the recipient while they
// move: watchPosition, not a one-shot fix, cleared the moment the card goes
// away, and retryable after a refusal.

import { useCallback, useEffect, useState } from "react";
import { toPoint } from "../domain/geo";

export const LIVE_POSITION_OPTIONS = Object.freeze({
  enableHighAccuracy: true,
  maximumAge: 5000,
  timeout: 20000,
});

export function supportsWatchPosition() {
  return Boolean(
    typeof navigator !== "undefined" &&
      navigator?.geolocation &&
      typeof navigator.geolocation.watchPosition === "function",
  );
}

function isDenied(geoError) {
  return geoError?.code === 1 || geoError?.code === "PERMISSION_DENIED";
}

export default function useLivePosition({ enabled = true } = {}) {
  const [position, setPosition] = useState(null);
  const [status, setStatus] = useState(() =>
    !enabled ? "idle" : supportsWatchPosition() ? "idle" : "unsupported",
  );
  // Bumping this starts a new watch, which is how a denial is retried.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled || !supportsWatchPosition()) return undefined;

    const geolocation = navigator.geolocation;
    let cancelled = false;

    const watchId = geolocation.watchPosition(
      (result) => {
        if (cancelled) return;

        const point = toPoint(result?.coords);
        if (!point) return;

        setPosition(point);
        setStatus("active");
      },
      (error) => {
        if (cancelled) return;
        setStatus(isDenied(error) ? "denied" : "unavailable");
      },
      LIVE_POSITION_OPTIONS,
    );

    return () => {
      cancelled = true;
      geolocation.clearWatch?.(watchId);
    };
  }, [attempt, enabled]);

  const retry = useCallback(() => {
    setStatus(supportsWatchPosition() ? "idle" : "unsupported");
    setAttempt((current) => current + 1);
  }, []);

  return { position, status, retry };
}
