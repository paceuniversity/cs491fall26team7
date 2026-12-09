// Live volunteer position for one delivery. One geolocation watcher at a time,
// keyed by the delivery it belongs to, and Firestore writes kept well apart from
// the (much faster) state updates so the map can move smoothly without hammering
// the database.

import { useCallback, useEffect, useRef, useState } from "react";
import { distanceKm } from "../domain/geo";
import { shareVolunteerLocation } from "../services/deliveryService";

const SHARE_INTERVAL_MS = 20 * 1000;
const SHARE_MIN_MOVE_METERS = 50;

export const LOCATION_WATCH_OPTIONS = Object.freeze({
  enableHighAccuracy: true,
  maximumAge: 5000,
  timeout: 20000,
});

function readNumber(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function isDenied(geoError) {
  return geoError?.code === 1 || geoError?.code === "PERMISSION_DENIED";
}

export default function useVolunteerLocation({
  enabled = false,
  deliveryId = "",
  userId = "",
  share = true,
} = {}) {
  // A fix is remembered together with the delivery it belongs to, so switching
  // delivery never shows the previous volunteer trip's position.
  const [fix, setFix] = useState(null);
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");
  const [lastSharedAt, setLastSharedAt] = useState(null);
  // Bumping this re-runs the watch effect, which is how a denial is retried.
  const [attempt, setAttempt] = useState(0);

  const lastWriteAtRef = useRef(0);
  const lastSharedPointRef = useRef(null);

  const supported =
    typeof navigator !== "undefined" &&
    typeof navigator.geolocation?.watchPosition === "function";

  const requestLocation = useCallback(() => {
    setError("");
    setStatus("idle");
    setAttempt((count) => count + 1);
  }, []);

  useEffect(() => {
    if (!enabled || !supported) return undefined;

    const geolocation = navigator.geolocation;
    let cancelled = false;
    const canShare = Boolean(share && deliveryId && userId);

    function handlePosition(position) {
      if (cancelled) return;

      const latitude = readNumber(position?.coords?.latitude);
      const longitude = readNumber(position?.coords?.longitude);
      if (latitude === null || longitude === null) return;

      const next = {
        latitude,
        longitude,
        accuracy: readNumber(position?.coords?.accuracy),
        updatedAt: Date.now(),
      };

      setFix({ deliveryId, ...next });
      setStatus("active");
      setError("");

      if (!canShare) return;

      // Movement writes at once; otherwise one write per 20 seconds. The write
      // is issued before the promise settles so a slow network cannot stack up
      // several of them for the same spot.
      const now = Date.now();
      const previous = lastSharedPointRef.current;
      const movedMeters = previous
        ? (distanceKm(previous, next) ?? 0) * 1000
        : Number.POSITIVE_INFINITY;
      const dueByTime = now - lastWriteAtRef.current >= SHARE_INTERVAL_MS;
      if (!dueByTime && movedMeters < SHARE_MIN_MOVE_METERS) return;

      lastWriteAtRef.current = now;
      lastSharedPointRef.current = next;
      setLastSharedAt(now);

      Promise.resolve(
        shareVolunteerLocation(deliveryId, userId, { latitude, longitude }),
      ).catch((shareError) => {
        if (cancelled) return;
        setError(shareError?.message || "Your location could not be shared.");
      });
    }

    function handleError(geoError) {
      if (cancelled) return;

      setStatus(isDenied(geoError) ? "denied" : "error");
      setError(geoError?.message || "Location is unavailable.");
    }

    const watchId = geolocation.watchPosition(
      handlePosition,
      handleError,
      LOCATION_WATCH_OPTIONS,
    );

    return () => {
      cancelled = true;
      geolocation.clearWatch?.(watchId);
    };
  }, [attempt, deliveryId, enabled, share, supported, userId]);

  // Derived, not stored: an enabled, supported hook with a running watch is
  // already "active" before the first fix lands.
  const currentStatus = !enabled
    ? "idle"
    : !supported
      ? "unsupported"
      : status === "idle"
        ? "active"
        : status;

  let position = null;
  if (enabled && fix && fix.deliveryId === deliveryId) {
    position = {
      latitude: fix.latitude,
      longitude: fix.longitude,
      accuracy: fix.accuracy,
      updatedAt: fix.updatedAt,
    };
  }

  return {
    position,
    status: currentStatus,
    error,
    requestLocation,
    lastSharedAt: enabled ? lastSharedAt : null,
  };
}
