import { useCallback, useEffect, useRef, useState } from "react";
import {
  recipientProgressSteps,
  recipientStatusLabel,
  requestCategory,
  requestIsDelivery,
} from "../domain/requests";
import useGeocodedPoint from "../hooks/useGeocodedPoint";
import useLocationSharing from "../hooks/useLocationSharing";
import useVolunteerPresence from "../hooks/useVolunteerPresence";
import PickupRouteDialog from "./PickupRouteDialog";
import LocationToggle from "./LocationToggle";
import PickupRouteMap from "./PickupRouteMap";
import RequestThumb from "./RequestThumb.jsx";
import "./OrderTrackDialog.css";

// Leaflet stays out of the initial bundle and out of jsdom tests.
import MapSurface from "./MapSurface";

function toSortableTime(value) {
  if (value == null) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (value instanceof Date) {
    const time = value.getTime();
    return Number.isFinite(time) ? time : null;
  }
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
  }
  if (typeof value.toMillis === "function") {
    const millis = value.toMillis();
    return Number.isFinite(millis) ? millis : null;
  }
  if (typeof value.seconds === "number") {
    return Number.isFinite(value.seconds) ? value.seconds * 1000 : null;
  }
  return null;
}

function formatDate(value) {
  const time = toSortableTime(value);
  if (time === null) return "Not recorded";

  return new Date(time).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function quantityLabel(quantity) {
  const servings = Number(quantity) || 0;
  return `${servings} ${servings === 1 ? "serving" : "servings"}`;
}

// A route report belongs to one set of coordinates, so a key of those
// coordinates is what stops one order's route being shown for another.
function routeKeyFor(pickup, dropoff) {
  return [
    pickup?.latitude ?? "",
    pickup?.longitude ?? "",
    dropoff?.latitude ?? "",
    dropoff?.longitude ?? "",
  ].join(",");
}

// Two reports of the same route are worth no re-render at all.
function sameRouteReport(previous, next) {
  if (previous === next) return true;
  if (!previous || !next) return false;

  return (
    previous.distanceMeters === next.distanceMeters &&
    previous.durationSeconds === next.durationSeconds
  );
}

const FOCUSABLE_SELECTOR = [
  "button:not([disabled])",
  "[href]",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

export default function OrderTrackDialog({
  request,
  profile,
  onClose,
  onNavigate = () => {},
}) {
  void profile;

  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);

  // An order saved without a pin still has an address the geocoder can turn
  // into one; the map appears when it lands.
  const pickupLookup = useGeocodedPoint(
    request?.pickupLocation,
    request?.pickupAddress || request?.pickupArea,
  );
  const dropoffLookup = useGeocodedPoint(
    request?.deliveryLocation,
    request?.deliveryAddress,
  );
  const pickupPoint = pickupLookup.point;
  const dropoffPoint = dropoffLookup.point;
  const showMap =
    requestIsDelivery(request) &&
    Boolean(pickupPoint || dropoffPoint);
  // Address-only ends resolve in the background: hold the box with a word
  // rather than the "map appears once addresses are set" message.
  const waitingForMap =
    requestIsDelivery(request) &&
    !pickupPoint &&
    !dropoffPoint &&
    (pickupLookup.status === "loading" || dropoffLookup.status === "loading");
  // A pickup order gets the inline route block instead, unless it was cancelled
  // or has neither a pin nor an address to find one from.
  const showPickupMap =
    !requestIsDelivery(request) &&
    requestCategory(request?.status) !== "cancelled" &&
    Boolean(
      pickupPoint ||
        pickupLookup.status === "loading" ||
        request?.pickupAddress ||
        request?.pickupArea,
    );
  // The reader's own dot is opt-in; the volunteer's dot is read live while the
  // delivery is still active and hidden once their fix goes stale.
  const sharing = useLocationSharing(request?.recipientId);
  const presence = useVolunteerPresence(request, {
    enabled: requestIsDelivery(request) && requestCategory(request?.status) === "active",
  });
  const [isPickupRouteOpen, setIsPickupRouteOpen] = useState(false);
  const mapRouteKey = showMap ? routeKeyFor(pickupPoint, dropoffPoint) : "";

  // undefined = the map has not reported a route yet, an object = the route it
  // found, null = there is no route to show. The key lets a different order
  // start waiting again without an effect.
  const [reportedRoute, setReportedRoute] = useState({
    key: "",
    route: undefined,
  });
  const route =
    reportedRoute.key === mapRouteKey ? reportedRoute.route : undefined;

  // The map reports once per fetch and never from a render, so storing the
  // answer here cannot bounce straight back into it. An identical report keeps
  // the previous state object, so it cannot re-render the map either.
  const handleRoute = useCallback(
    (payload) => {
      setReportedRoute((previous) => {
        const next = payload ?? null;
        if (previous.key === mapRouteKey && sameRouteReport(previous.route, next)) {
          return previous;
        }

        return { key: mapRouteKey, route: next };
      });
    },
    [mapRouteKey],
  );

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (typeof document === "undefined") return undefined;

    const opener = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusTimer = window.setTimeout(() => dialogRef.current?.focus(), 0);

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        event.stopPropagation();
        onCloseRef.current?.();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;

      const focusables = Array.from(
        dialogRef.current.querySelectorAll(FOCUSABLE_SELECTOR),
      );
      if (focusables.length === 0) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      opener?.focus?.({ preventScroll: true });
    };
  }, []);

  if (!request) return null;

  const delivery = requestIsDelivery(request);
  const steps = recipientProgressSteps(request);
  const address = delivery
    ? request.deliveryAddress || "Delivery address not set"
    : request.pickupAddress || request.pickupArea || "Pickup address not set";

  function handleAllOrders() {
    onNavigate("my-requests");
    onClose?.();
  }

  return (
    <div className="order-track-overlay">
      <button
        type="button"
        className="order-track-backdrop"
        aria-label="Close the order window"
        tabIndex={-1}
        onClick={() => onClose?.()}
      />

      <div
        ref={dialogRef}
        className="order-track-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="order-track-title"
        tabIndex={-1}
      >
        <div className="order-track-topbar">
          <span className="order-track-handle" aria-hidden="true"></span>
          <button
            type="button"
            className="order-track-close"
            aria-label="Close order"
            onClick={() => onClose?.()}
          >
            <i className="bi bi-x-lg" aria-hidden="true"></i>
          </button>
        </div>

        <div className="order-track-header">
          <RequestThumb request={request} className="order-track-header-thumb" />

          <div className="order-track-header-text">
            <h2 id="order-track-title">{request.foodName || "Food request"}</h2>
            <p className="order-track-business">
              {request.businessName || "Local business"}
            </p>
          </div>
        </div>

        <p className="order-track-meta">
          {delivery ? "Free delivery" : "Pickup"}
          <span aria-hidden="true"> · </span>
          {quantityLabel(request.quantity)}
          <span aria-hidden="true"> · </span>
          Requested {formatDate(request.createdAt)}
        </p>

        <p className="order-track-status">{recipientStatusLabel(request)}</p>

        <ol className="order-track-steps" aria-label="Order progress">
          {steps.map((step) => (
            <li
              key={step.key}
              className={`order-track-step order-track-step--${step.state}`}
            >
              <span className="order-track-step-dot" aria-hidden="true">
                {step.state === "done" || step.complete ? (
                  <i className="bi bi-check-lg"></i>
                ) : null}
              </span>
              <span className="order-track-step-label">{step.label}</span>
            </li>
          ))}
        </ol>

        <p className="order-track-address">
          <i className="bi bi-geo-alt" aria-hidden="true"></i>
          {address}
        </p>

        {delivery && (
          <p className="order-track-volunteer">
            <i className="bi bi-bicycle" aria-hidden="true"></i>
            {presence.volunteerName || request.volunteerName
              ? `Volunteer: ${presence.volunteerName || request.volunteerName}`
              : "Waiting for a volunteer"}
          </p>
        )}

        {showMap ? (
          <div className="order-track-map">
            <div className="order-track-map-frame">
                <MapSurface
                  pickup={pickupPoint}
                  dropoff={dropoffPoint}
                  live={presence.point ?? undefined}
                  viewer={sharing.position ?? undefined}
                  title="Delivery progress"
                  onRoute={handleRoute}
                />
              {route === undefined && (
                <p className="order-track-route-pending" role="status">
                  Calculating route…
                </p>
              )}
            </div>

            {!presence.point && (
              <p className="order-track-map-waiting" role="status">
                <i className="bi bi-hourglass-split" aria-hidden="true"></i>
                Waiting for the volunteer's location…
              </p>
            )}

            <LocationToggle
              status={sharing.status}
              enabled={sharing.enabled}
              onEnable={sharing.enable}
              onDisable={sharing.disable}
            />
          </div>
        ) : showPickupMap ? (
          <div className="order-track-map">
            <PickupRouteMap
              request={request}
              variant="inline"
              interactive
              onEnlarge={() => setIsPickupRouteOpen(true)}
            />
          </div>
        ) : waitingForMap ? (
          <div className="order-track-map">
            <p className="order-track-map-empty" role="status">
              <i className="bi bi-map" aria-hidden="true"></i>
              Finding this order on the map…
            </p>
          </div>
        ) : delivery ? (
          <div className="order-track-map">
            <p className="order-track-map-empty">
              <i className="bi bi-map" aria-hidden="true"></i>
              Map appears once the pickup and delivery addresses are set.
            </p>
          </div>
        ) : null}

        <div className="order-track-actions">
          <button
            type="button"
            className="order-track-primary"
            onClick={handleAllOrders}
          >
            All orders
          </button>
          <button
            type="button"
            className="order-track-quiet"
            onClick={() => onClose?.()}
          >
            Close
          </button>
        </div>
      </div>

      {isPickupRouteOpen && (
        <PickupRouteDialog
          request={request}
          onClose={() => setIsPickupRouteOpen(false)}
        />
      )}
    </div>
  );
}
