// The recipient's one explicit control for their own position: ask for it, see
// that it is on or off, or stop sharing. Every recipient map uses the same
// wording, and a browser-level refusal is explained rather than retried blindly.

import "./LocationToggle.css";

const BLOCKED_COPY =
  "Location is blocked for this site. Allow it in your browser settings, then try again.";
const OFF_COPY =
  "Location is off. Allow location access to see yourself on the map.";

export default function LocationToggle({
  status,
  enabled,
  onEnable,
  onDisable,
  className = "",
}) {
  const active = status === "active";
  const checking = status === "checking";
  const blocked = status === "denied";
  const refused =
    status === "unavailable" || status === "unsupported";

  return (
    <div className={["location-toggle", className].filter(Boolean).join(" ")}>
      {(blocked || refused) && !enabled && (
        <p className="location-toggle-note" role="status">
          <i className="bi bi-geo-alt" aria-hidden="true"></i>
          {blocked ? BLOCKED_COPY : OFF_COPY}
        </p>
      )}

      {active || checking ? (
        <span className="location-toggle-state">
          <i
            className={checking ? "bi bi-arrow-repeat" : "bi bi-broadcast"}
            aria-hidden="true"
          ></i>
          {checking ? "Finding your location…" : "Location on"}
        </span>
      ) : null}

      {!enabled && status === "off" && (
        <span className="location-toggle-state location-toggle-state--off">
          <i className="bi bi-geo-alt" aria-hidden="true"></i>
          Location off
        </span>
      )}

      {enabled ? (
        <button
          type="button"
          className="location-toggle-stop"
          onClick={(event) => {
            event.stopPropagation();
            onDisable();
          }}
        >
          Stop sharing
        </button>
      ) : (
        <button
          type="button"
          className="location-toggle-enable"
          onClick={(event) => {
            event.stopPropagation();
            onEnable();
          }}
        >
          Enable location
        </button>
      )}
    </div>
  );
}
