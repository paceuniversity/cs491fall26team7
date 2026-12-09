import { useEffect, useRef, useState } from "react";
import { REQUEST_STATUS } from "../domain/requests";
import "./NewOrderAlert.css";

// One banner for a business owner who is already looking at their dashboard: it
// counts the food requests that arrived after the page loaded, names a couple of
// them, and keeps chiming until they are dealt with. Requests that were there on
// load are never announced, and an id that has been announced once is never
// announced again - not on the next snapshot, not after a refresh.
const SEEN_STORAGE_KEY = "replate:business-seen-orders";
const CHIME_REPEAT_MS = 2500;
const MAX_NAMED_ORDERS = 2;
const TONE_SECONDS = 0.16;
const TONE_PEAK_GAIN = 0.12;

// Two rising notes, played on oscillators so the banner needs no asset file.
const CHIME_TONES = Object.freeze([
  { frequency: 987.77, delaySeconds: 0 },
  { frequency: 1318.51, delaySeconds: 0.17 },
]);

function rowId(row) {
  return typeof row?.id === "string" && row.id !== "" ? row.id : "";
}

// Only a pending request that can be identified is worth announcing: the id is
// what keeps the banner from firing twice for the same order.
function isPendingRow(row) {
  return (
    row != null &&
    typeof row === "object" &&
    row.status === REQUEST_STATUS.PENDING &&
    rowId(row) !== ""
  );
}

function collectPendingRows(requests) {
  const list = Array.isArray(requests) ? requests : [];
  return list.filter(isPendingRow);
}

// The stored list is only ever a hint: a missing key, corrupt JSON, a non-array
// or a storage that throws (private mode) all mean "nothing seen yet".
function readSeenIds() {
  if (typeof window === "undefined") return [];

  try {
    const raw = window.localStorage.getItem(SEEN_STORAGE_KEY);
    if (!raw) return [];

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed.filter((id) => typeof id === "string" && id !== "");
  } catch {
    return [];
  }
}

function writeSeenIds(ids) {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // A storage that refuses the write must not keep the banner up: the ref in
    // the component already closed it for this session.
  }
}

// Browsers disagree on the vendor prefix, and a build without audio at all must
// still render the banner.
function audioContextConstructor() {
  if (typeof window === "undefined") return null;
  return window.AudioContext || window.webkitAudioContext || null;
}

// Created on demand: a dashboard visit that never sees a new order never pays
// for a context, and a context made without a gesture starts suspended anyway.
function createAudioContext() {
  const AudioContextClass = audioContextConstructor();
  if (!AudioContextClass) return null;

  try {
    return new AudioContextClass();
  } catch {
    return null;
  }
}

function playChime(context) {
  const start = typeof context.currentTime === "number" ? context.currentTime : 0;

  CHIME_TONES.forEach(({ frequency, delaySeconds }) => {
    const at = start + delaySeconds;
    const oscillator = context.createOscillator();
    const gain = context.createGain();

    oscillator.type = "sine";
    oscillator.frequency.value = frequency;

    // A short envelope: an abrupt start on a sine wave clicks.
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(TONE_PEAK_GAIN, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + TONE_SECONDS);

    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(at);
    oscillator.stop(at + TONE_SECONDS + 0.02);
  });
}

function playChimeSafely(context) {
  try {
    playChime(context);
  } catch {
    // A tone that cannot be scheduled is never worth breaking the banner for.
  }
}

function foodName(row) {
  const name = typeof row?.foodName === "string" ? row.foodName.trim() : "";
  return name || "Food request";
}

// At most two names, then a "and N more" tail, so the line stays one line on a
// phone.
function describeOrders(rows) {
  const names = rows.map(foodName);
  const named = names.slice(0, MAX_NAMED_ORDERS);
  const rest = names.length - named.length;

  if (named.length === 0) return "";
  if (rest > 0) return `${named.join(", ")} and ${rest} more`;
  if (named.length === 1) return named[0];
  return `${named[0]} and ${named[1]}`;
}

function countLabel(count) {
  return count === 1 ? "1 new order" : `${count} new orders`;
}

function noteLabel(count) {
  return count === 1
    ? "A recipient is waiting for your reply."
    : "Recipients are waiting for your reply.";
}

// Banners shown one after another must never re-announce the same request.
function mergeRows(current, incoming) {
  const already = new Set(current.map(rowId));
  return [...current, ...incoming.filter((row) => !already.has(rowId(row)))];
}

export default function NewOrderAlert({
  requests,
  onViewOrders,
  onAcknowledge,
}) {
  // `null` means "no snapshot seen yet": the first real one seeds the set
  // instead of alerting, so orders that existed on load stay quiet.
  const knownIdsRef = useRef(null);
  const contextRef = useRef(null);
  const probedRef = useRef(false);

  const [newRows, setNewRows] = useState([]);
  // locked: the browser wants a gesture first; ready: the chime may play;
  // unavailable: this browser has no Web Audio at all.
  const [soundStatus, setSoundStatus] = useState("locked");

  const showing = newRows.length > 0;
  // The visitor has clicked "Enable alert sound" (or the browser let the tone
  // through on its own), so the chime is allowed to play.
  const soundUnlocked = soundStatus === "ready";

  // `requests` is expected to be the live snapshot, or undefined until the
  // first one lands (a dashboard that starts from `[]` should pass undefined
  // until `requestsLoaded`), otherwise the load snapshot looks like an arrival.
  useEffect(() => {
    if (!Array.isArray(requests)) return;

    const pending = collectPendingRows(requests);
    const known = knownIdsRef.current;

    if (known === null) {
      // Everything pending in the first snapshot was already there on load.
      const seeded = new Set(readSeenIds());
      pending.forEach((row) => seeded.add(rowId(row)));
      knownIdsRef.current = seeded;
      return;
    }

    const unseen = pending.filter((row) => !known.has(rowId(row)));
    if (unseen.length === 0) return;

    // Remember them the moment they are announced, not when the banner closes,
    // so a re-render in between cannot double-fire.
    unseen.forEach((row) => known.add(rowId(row)));
    setNewRows((current) => mergeRows(current, unseen));
  }, [requests]);

  // Hand focus back to whatever the owner was using before the banner appeared,
  // but only if the banner is where focus was left.
  useEffect(() => {
    if (!showing || typeof document === "undefined") return undefined;

    const opener = document.activeElement;

    return () => {
      if (typeof document === "undefined") return;

      const active = document.activeElement;
      if (active && active !== document.body) return;
      if (!opener || typeof opener.focus !== "function") return;
      if (opener.isConnected === false) return;

      try {
        opener.focus({ preventScroll: true });
      } catch {
        // Losing the focus restore is not worth a crash.
      }
    };
  }, [showing]);

  // Prepare (or find) the audio context once there is something to chime about.
  // The probe runs once per mounted banner: a browser without Web Audio is asked
  // exactly one question, and an unlocked context is never created twice.
  useEffect(() => {
    if (!showing || probedRef.current) return;
    probedRef.current = true;

    const context = contextRef.current ?? createAudioContext();
    if (!context) {
      setSoundStatus("unavailable");
      return;
    }

    contextRef.current = context;
    // A context that autoplay already allows needs no button at all.
    if (context.state === "running") setSoundStatus("ready");
  }, [showing]);

  // The chime loop: one immediate tone, then one every CHIME_REPEAT_MS, paused
  // while the tab is hidden.
  useEffect(() => {
    if (!showing || !soundUnlocked) return undefined;

    const context = contextRef.current;
    if (!context) return undefined;

    let intervalId = null;

    const play = () => playChimeSafely(context);

    const start = () => {
      if (intervalId !== null) return;
      play();
      intervalId = window.setInterval(play, CHIME_REPEAT_MS);
    };

    const stop = () => {
      if (intervalId === null) return;
      window.clearInterval(intervalId);
      intervalId = null;
    };

    const isHidden = () => typeof document !== "undefined" && document.hidden === true;

    const handleVisibilityChange = () => {
      if (isHidden()) stop();
      else start();
    };

    if (!isHidden()) start();

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibilityChange);
    }

    return () => {
      stop();
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
      }
    };
  }, [showing, soundUnlocked]);

  // A closed context is a released audio device: nothing else may keep it.
  useEffect(
    () => () => {
      const context = contextRef.current;
      contextRef.current = null;
      if (!context) return;

      try {
        context.close?.();
      } catch {
        // Closing a context that is already gone is not worth reporting.
      }
    },
    [],
  );

  function dismiss() {
    const announced = newRows.map(rowId).filter(Boolean);

    if (announced.length > 0) {
      // Union with what an earlier visit stored, so the list only ever grows.
      writeSeenIds(Array.from(new Set([...readSeenIds(), ...announced])));
    }

    setNewRows([]);
    onAcknowledge?.();
  }

  function handleDismiss() {
    dismiss();
  }

  function handleViewOrders() {
    onViewOrders?.();
    dismiss();
  }

  function handleEnableSound() {
    let context = contextRef.current;

    if (!context) {
      context = createAudioContext();
      if (!context) {
        setSoundStatus("unavailable");
        return;
      }
      contextRef.current = context;
    }

    try {
      if (context.state === "suspended") {
        const pendingResume = context.resume?.();
        if (pendingResume && typeof pendingResume.catch === "function") {
          pendingResume.catch(() => {});
        }
      }
    } catch {
      // A browser that refuses the resume simply stays silent.
    }

    setSoundStatus("ready");
  }

  if (!showing) return null;

  const count = newRows.length;

  return (
    <div
      className="new-order-alert-banner"
      role="alert"
      aria-live="assertive"
      aria-atomic="true"
    >
      <span className="new-order-alert-icon" aria-hidden="true">
        <i className="bi bi-bell-fill"></i>
      </span>

      <div className="new-order-alert-body">
        <p className="new-order-alert-count">
          <span className="new-order-alert-dot" aria-hidden="true"></span>
          {countLabel(count)}
        </p>
        <p className="new-order-alert-foods">{describeOrders(newRows)}</p>
        <p className="new-order-alert-note">{noteLabel(count)}</p>
      </div>

      <div className="new-order-alert-actions">
        <button
          type="button"
          className="new-order-alert-primary"
          onClick={handleViewOrders}
        >
          View orders
        </button>
        <button
          type="button"
          className="new-order-alert-dismiss"
          onClick={handleDismiss}
        >
          Dismiss
        </button>
      </div>

      {soundStatus === "unavailable" ? (
        <p className="new-order-alert-sound-note">
          Sound isn&apos;t available in this browser.
        </p>
      ) : null}

      {soundStatus === "locked" ? (
        <button
          type="button"
          className="new-order-alert-enable-sound"
          onClick={handleEnableSound}
        >
          Enable alert sound
        </button>
      ) : null}
    </div>
  );
}
