// The recipient's own position, shared only when they ask for it. One session
// for the whole app: the card that turned sharing on and the large map it opens
// show the same "You" dot and the same route from the same origin, and one
// watcher is enough for all of them.
//
// The choice is remembered per user in localStorage, so a refresh brings the
// dot back without asking again. The browser's permission state decides what is
// possible: granted starts immediately, prompt starts only after the stored
// opt-in, denied clears the opt-in and says the browser setting has to change.
// localStorage is treated as optional everywhere (private mode can throw).

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { toPoint } from "../domain/geo";

export const SHARING_OPTIONS = Object.freeze({
  enableHighAccuracy: true,
  maximumAge: 5000,
  timeout: 20000,
});

const STORAGE_PREFIX = "replate:location-optin:";

export function storageKeyFor(userId) {
  return `${STORAGE_PREFIX}${userId}`;
}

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

// Private mode throws on access, quota errors throw on write: neither may break
// the toggle, so every storage call is best-effort.
function safeStorage() {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readStoredOptIn(userId) {
  if (!userId) return false;

  try {
    return safeStorage()?.getItem(storageKeyFor(userId)) === "on";
  } catch {
    return false;
  }
}

function writeStoredOptIn(userId, on) {
  if (!userId) return;

  try {
    const storage = safeStorage();
    if (!storage) return;

    if (on) storage.setItem(storageKeyFor(userId), "on");
    else storage.removeItem(storageKeyFor(userId));
  } catch {
    // Storage refused; the session still works, it just will not survive.
  }
}

const OFF = Object.freeze({
  uid: "",
  enabled: false,
  position: null,
  status: "off",
});

let current = OFF;
let watchId = null;
const listeners = new Set();
// The user whose stored choice has already been restored this page session.
let restoredUid = "";
// The browser's permission status, kept so its change event can be followed.
let permissionStatus = null;

function emit() {
  for (const listener of listeners) listener();
}

function setState(next) {
  current = Object.freeze({ ...OFF, ...next });
  emit();
}

function stopWatch() {
  if (watchId === null) return;

  const geolocation =
    typeof navigator !== "undefined" ? navigator.geolocation : null;
  geolocation?.clearWatch?.(watchId);
  watchId = null;
}

function startWatch(uid) {
  if (watchId !== null || !supportsWatchPosition()) return;

  watchId = navigator.geolocation.watchPosition(
    (result) => {
      const point = toPoint(result?.coords);
      if (!point) return;

      setState({ uid, enabled: true, position: point, status: "active" });
    },
    (error) => {
      stopWatch();
      // A refusal is a choice the browser remembers; forget the opt-in with it.
      if (isDenied(error)) writeStoredOptIn(uid, false);
      setState({
        uid,
        enabled: false,
        position: null,
        status: isDenied(error) ? "denied" : "unavailable",
      });
    },
    SHARING_OPTIONS,
  );
}

function startSharing(uid) {
  setState({ uid, enabled: true, position: null, status: "checking" });
  startWatch(uid);
}

async function queryPermission() {
  try {
    if (
      typeof navigator === "undefined" ||
      !navigator.permissions ||
      typeof navigator.permissions.query !== "function"
    ) {
      return null;
    }

    const status = await navigator.permissions.query({ name: "geolocation" });
    bindPermission(status);
    return status;
  } catch {
    // Unknown permission names, older browsers: fall back to the stored flag.
    return null;
  }
}

function handlePermissionChange() {
  const state = permissionStatus?.state;
  if (state !== "denied") return;

  writeStoredOptIn(current.uid, false);
  stopWatch();
  setState({ uid: current.uid, enabled: false, position: null, status: "denied" });
}

function bindPermission(status) {
  if (!status || permissionStatus === status) return;

  permissionStatus?.removeEventListener?.("change", handlePermissionChange);
  permissionStatus = status;
  status.addEventListener?.("change", handlePermissionChange);
}

// What the stored choice plus the browser's answer mean for this session.
async function restoreSession(uid) {
  if (!uid || restoredUid === uid) return;
  restoredUid = uid;

  const permission = await queryPermission();

  if (permission?.state === "denied") {
    writeStoredOptIn(uid, false);
    setState({ uid, status: "denied" });
    return;
  }

  if (permission?.state === "granted") {
    startSharing(uid);
    return;
  }

  // "prompt" (or no Permissions API): only an earlier opt-in starts the watch.
  if (readStoredOptIn(uid)) startSharing(uid);
}

export async function enableLocationSharing(uid = "") {
  if (!supportsWatchPosition()) {
    setState({ uid, status: "unsupported" });
    return;
  }

  const permission = await queryPermission();

  if (permission?.state === "denied") {
    writeStoredOptIn(uid, false);
    setState({ uid, enabled: false, position: null, status: "denied" });
    return;
  }

  writeStoredOptIn(uid, true);
  startSharing(uid);
}

export function disableLocationSharing() {
  writeStoredOptIn(current.uid, false);
  stopWatch();
  setState({});
}

// Tests start each case from "off"; a real session only stops when it is told
// to or when nothing is displaying it any more.
export function resetLocationSharing() {
  stopWatch();
  current = OFF;
  restoredUid = "";
  permissionStatus?.removeEventListener?.("change", handlePermissionChange);
  permissionStatus = null;
  emit();
}

function subscribe(listener) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
    // Leaving the page stops the watcher; opening the large map does not,
    // because the card behind it is still subscribed.
    if (listeners.size === 0 && current.enabled) {
      stopWatch();
      current = OFF;
      // A later visit may restore the stored choice again.
      restoredUid = "";
    }
  };
}

function getSnapshot() {
  return current;
}

export default function useLocationSharing(userId = "") {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot);

  useEffect(() => {
    if (!userId) return;

    // Opening a surface is what asks "was this left on?"; one answer per user.
    restoreSession(userId);
  }, [userId]);

  const enable = useCallback(
    () => enableLocationSharing(userId || snapshot.uid),
    [snapshot.uid, userId],
  );
  const disable = useCallback(() => disableLocationSharing(), []);

  return {
    position: snapshot.position,
    status: snapshot.status,
    enabled: snapshot.enabled,
    enable,
    disable,
  };
}
