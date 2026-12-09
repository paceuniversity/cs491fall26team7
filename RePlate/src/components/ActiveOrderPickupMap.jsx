// The ambient map on the current-order card: where the business is and, once a
// position is available, the road from the recipient to it. One-shot position
// only (this card is not a navigation screen), no invented straight line, and
// nothing at all for a completed pickup beyond the pin.

import useGeocodedPoint from "../hooks/useGeocodedPoint";
import useLocationSharing from "../hooks/useLocationSharing";
import useRoadRoute from "../hooks/useRoadRoute";
import LocationToggle from "./LocationToggle";
import MapSurface from "./MapSurface";
import "./ActiveOrderPickupMap.css";

export default function ActiveOrderPickupMap({ request }) {
  // A picked-up order is a finished pickup: the pin says where it came from,
  // and there is no journey left to describe.
  const pickedUp = request?.status === "picked_up";
  const business = useGeocodedPoint(
    request?.pickupLocation,
    request?.pickupAddress || request?.pickupArea,
  );
  // Opt-in only: the card never asks for permission by itself.
  const sharing = useLocationSharing(request?.recipientId);
  const viewer = pickedUp ? null : sharing.position;
  const route = useRoadRoute(
    pickedUp ? null : viewer,
    pickedUp ? null : business.point,
  );

  const waiting = !business.point && business.status === "loading";
  const missing = !business.point && business.status !== "loading";

  // No business pin and no address to find one from: the card keeps its own
  // address line and this block stays out of the way.
  if (missing) return null;

  const address = request?.pickupAddress || request?.pickupArea || "";
  const summary =
    !pickedUp && route?.status === "ready" && route.summary
      ? `${route.summary}${
          route.arrival ? ` · arrive by ${route.arrival}` : ""
        }`
      : "";
  const context = pickedUp
    ? address
      ? `Picked up at ${address}`
      : "Picked up"
    : "";

  const mapProps = {
    interactive: false,
    scrollWheelZoom: false,
  };

  if (!pickedUp && viewer) {
    Object.assign(mapProps, {
      pickup: viewer,
      dropoff: business.point,
      viewer,
      showPickupPin: false,
      dropoffLabel: "Pickup",
      routeGeometry: route?.points,
      showRouteSummary: false,
      title: `Route to ${request?.businessName || "the business"}`,
    });
  } else {
    Object.assign(mapProps, {
      pickup: business.point,
      pickupLabel: "Pickup",
      center: business.point,
      zoom: 15,
      title: `Pickup map for ${request?.businessName || "the business"}`,
    });
  }

  return (
    <div className="active-order-map">
      {waiting ? (
        <div className="active-order-map-placeholder" role="status">
          Finding the pickup on the map…
        </div>
      ) : (
        <MapSurface {...mapProps} />
      )}

      {summary && (
        <p className="active-order-map-summary" role="status">
          <i className="bi bi-signpost-2" aria-hidden="true"></i>
          {summary}
        </p>
      )}

      {context && (
        <p className="active-order-map-context">
          <i className="bi bi-check2-circle" aria-hidden="true"></i>
          {context}
        </p>
      )}

      {!pickedUp && !waiting && (
        <LocationToggle
          status={sharing.status}
          enabled={sharing.enabled}
          onEnable={sharing.enable}
          onDisable={sharing.disable}
        />
      )}
    </div>
  );
}
