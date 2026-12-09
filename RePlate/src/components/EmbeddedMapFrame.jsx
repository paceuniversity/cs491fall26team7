import { useEffect, useRef, useState } from "react";
import "./EmbeddedMapFrame.css";

// The hosted map the business screen shows: a Mapbox-hosted page that renders
// its own basemap and controls. It is a black box to us, so RePlate markers and
// driving routes stay on our own Mapbox GL surfaces elsewhere in the app.
const HOSTED_MAP_URL =
  "https://b9477927-d7ca-45b7-b638-e42bc0a870f5.mapbox.site/";

// A frame that never fires `load` is silent, not slow, so it gets a deadline.
const LOAD_TIMEOUT_MS = 15000;

function isOffline() {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

export default function EmbeddedMapFrame({
  src = HOSTED_MAP_URL,
  title = "RePlate map",
  className = "",
  interactive = true,
}) {
  const [status, setStatus] = useState(() =>
    isOffline() ? "error" : "loading",
  );
  const [attempt, setAttempt] = useState(0);
  const timeoutRef = useRef(null);
  const frameRef = useRef(null);

  useEffect(() => {
    if (status !== "loading") return undefined;

    timeoutRef.current = window.setTimeout(() => {
      setStatus((current) => (current === "loading" ? "error" : current));
    }, LOAD_TIMEOUT_MS);

    return () => {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    };
  }, [attempt, status]);

  // React does not wire `error` on an <iframe>, so the frame is listened to
  // directly. Network failures inside a frame are usually silent, which is why
  // the timeout above matters more than this handler.
  useEffect(() => {
    const node = frameRef.current;
    if (!node) return undefined;

    const handleFrameError = () => setStatus("error");
    node.addEventListener("error", handleFrameError);

    return () => node.removeEventListener("error", handleFrameError);
  }, [attempt, status]);

  function handleRetry() {
    setAttempt((count) => count + 1);
    setStatus(isOffline() ? "error" : "loading");
  }

  const wrapperClass = ["embedded-map", className].filter(Boolean).join(" ");
  const frameClass = [
    "embedded-map-frame",
    interactive ? null : "embedded-map-frame--static",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={wrapperClass}>
      {status === "error" ? (
        <div className="embedded-map-error" role="alert">
          <i className="bi bi-wifi-off" aria-hidden="true"></i>
          <p>The map could not be loaded. Check your connection and try again.</p>
          <button
            type="button"
            className="embedded-map-retry"
            onClick={handleRetry}
          >
            Try again
          </button>
        </div>
      ) : (
        <>
          <iframe
            key={attempt}
            ref={frameRef}
            className={frameClass}
            src={src}
            title={title}
            allow="geolocation"
            allowFullScreen
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            onLoad={() => setStatus("ready")}
          ></iframe>

          {status === "loading" && (
            <div className="embedded-map-skeleton" role="status">
              <span className="embedded-map-skeleton-label">Loading map…</span>
              <span className="embedded-map-skeleton-bar" aria-hidden="true"></span>
              <span
                className="embedded-map-skeleton-bar embedded-map-skeleton-bar--short"
                aria-hidden="true"
              ></span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
