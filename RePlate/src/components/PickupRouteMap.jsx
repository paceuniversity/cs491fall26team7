// The map the pickup route view already draws, in one component with two
// sizes: "inline" for an order card, "dialog" for the large route view.
//
// Pickup runs from the recipient's own position to the business; delivery runs
// from the business to the recipient with the volunteer's live fix on it. One
// position request per mount (never a watcher), one route lookup per pair of
// points from the shared directions cache, and the geometry that lookup
// returned is handed to the map as `routeGeometry`.
//
// Either end may be an address with no pin: the geocoder fills that in behind a
// reserved box, so the map appears when the coordinates land instead of the card
// jumping or waiting on a blank. No position means no line: the business pin and
// the enable-location prompt only.

import { requestCategory, requestIsDelivery } from "../domain/requests";
import useGeocodedPoint from "../hooks/useGeocodedPoint";
import useLocationSharing from "../hooks/useLocationSharing";
import useRoadRoute from "../hooks/useRoadRoute";
import useVolunteerPresence from "../hooks/useVolunteerPresence";
import LocationToggle from "./LocationToggle";
import MapSurface from "./MapSurface";
import "./PickupRouteMap.css";

const VOLUNTEER_WAITING_COPY = "Waiting for the volunteer's location…";
const ADDRESS_MISSING_COPY = "This address could not be found on the map.";

function summaryOf(route) {
  if (route?.status !== "ready" || !route.summary) return "";

  return `${route.summary}${
    route.arrival ? ` · arrive about ${route.arrival}` : ""
  }`;
}

export default function PickupRouteMap({
  request,
  variant = "inline",
  // Gestures are off by default on the card (a tap opens the large view) and on
  // in the dialog. A surface that is already large can ask for them explicitly.
  interactive,
  onEnlarge,
  className = "",
  // The dialog prints the hand-off links under the map and needs the resolved
  // points for them; nothing else uses a footer.
  renderFooter,
}) {
  const dialog = variant === "dialog";
  const delivery = requestIsDelivery(request);

  const business = useGeocodedPoint(
    request?.pickupLocation,
    request?.pickupAddress || request?.pickupArea,
  );
  const dropoff = useGeocodedPoint(
    request?.deliveryLocation,
    request?.deliveryAddress,
  );
  // The recipient's own dot is opt-in: the map never asks for permission on its
  // own, and stopping clears the watcher.
  const sharing = useLocationSharing(request?.recipientId);
  const viewer = sharing.position;
  // A delivery order carries the volunteer's shared fix; a pickup has none.
  const presence = useVolunteerPresence(request, {
    enabled: delivery && requestCategory(request?.status) === "active",
  });

  const businessPoint = business.point;
  const dropoffPoint = delivery ? dropoff.point : null;
  const from = delivery ? businessPoint : viewer;
  const to = delivery ? dropoffPoint : businessPoint;
  const route = useRoadRoute(from, to);

  const waiting =
    (!businessPoint && business.status === "loading") ||
    (delivery && !dropoffPoint && dropoff.status === "loading");
  const missing =
    (!businessPoint && business.status !== "loading") ||
    (delivery && !dropoffPoint && dropoff.status !== "loading");

  const businessName = request?.businessName || "the business";
  const summary = summaryOf(route);
  const showsRoute = Boolean(from && to);

  // The card's map is a tap target, not a map to steer: no drag, no wheel, no
  // double-click zoom, so every tap opens the large view. The dialog is the
  // opposite: fully interactive, wheel zoom included.
  const gestures = interactive ?? dialog;
  const mapProps = {
    interactive: gestures,
    scrollWheelZoom: dialog,
    showRouteSummary: false,
    routeGeometry: route?.points,
  };

  if (delivery) {
    Object.assign(mapProps, {
      pickup: businessPoint,
      dropoff: dropoffPoint,
      live: presence.point ?? undefined,
      viewer: viewer ?? undefined,
      pickupLabel: "Pickup",
      dropoffLabel: "Drop-off",
      title: "Delivery route",
    });
  } else if (viewer) {
    Object.assign(mapProps, {
      pickup: viewer,
      dropoff: businessPoint,
      viewer,
      showPickupPin: false,
      dropoffLabel: "Pickup",
      title: `Route from you to ${businessName}`,
    });
  } else {
    Object.assign(mapProps, {
      pickup: businessPoint,
      pickupLabel: "Pickup",
      center: businessPoint,
      zoom: 15,
      title: `Pickup map for ${businessName}`,
    });
  }

  const mapSurface = <MapSurface {...mapProps} />;

  const footer = renderFooter?.({
    origin: viewer,
    destination: businessPoint,
    businessName,
  });

  // No usable ends at all: a card keeps its address text and drops the block,
  // while the dialog says why the map is empty and keeps the hand-off links.
  if (missing) {
    if (!dialog) return null;

    return (
      <div
        className={[
          "pickup-route-map",
          "pickup-route-map--dialog",
          className,
        ]
          .filter(Boolean)
          .join(" ")}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="pickup-route-map-placeholder" role="status">
          {ADDRESS_MISSING_COPY}
        </div>
        {footer}
      </div>
    );
  }

  return (
    <div
      className={[
        "pickup-route-map",
        dialog ? "pickup-route-map--dialog" : "pickup-route-map--inline",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      // The card around an inline map is a button of its own. A tap anywhere on
      // the block stops there and goes straight to the large map, so the order
      // window is never an intermediate step.
      onClick={(event) => {
        event.stopPropagation();
        if (!dialog && onEnlarge) onEnlarge();
      }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {waiting ? (
        <div className="pickup-route-map-placeholder" role="status">
          Finding {delivery ? "this order" : "the pickup"} on the map…
        </div>
      ) : gestures || !onEnlarge ? (
        mapSurface
      ) : (
        <button
          type="button"
          className="pickup-route-map-open"
          aria-label={`Open the large map for ${businessName}`}
          onClick={(event) => {
            // The card around this map opens its own window; the map opens the
            // large route view instead.
            event.stopPropagation();
            onEnlarge();
          }}
        >
          {mapSurface}
        </button>
      )}

      {summary && (
        <p className="pickup-route-map-summary" role="status">
          <i className="bi bi-signpost-2" aria-hidden="true"></i>
          {summary}
        </p>
      )}

      {showsRoute && route?.status === "unavailable" && (
        <p className="pickup-route-map-unavailable" role="status">
          Route unavailable, showing a direct line.
        </p>
      )}

      {delivery && !presence.point && !waiting && (
        <p className="pickup-route-map-waiting" role="status">
          <i className="bi bi-hourglass-split" aria-hidden="true"></i>
          {VOLUNTEER_WAITING_COPY}
        </p>
      )}


      {onEnlarge && (
        <div className="pickup-route-map-actions">
          <button
            type="button"
            className="pickup-route-map-enlarge"
            onClick={(event) => {
              event.stopPropagation();
              onEnlarge();
            }}
          >
            <i className="bi bi-arrows-fullscreen" aria-hidden="true"></i>
            Enlarge map
          </button>
        </div>
      )}

      <LocationToggle
        status={sharing.status}
        enabled={sharing.enabled}
        onEnable={sharing.enable}
        onDisable={sharing.disable}
      />

      {footer}
    </div>
  );
}
