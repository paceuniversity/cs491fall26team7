import { useEffect, useRef, useState } from "react";
import { DELIVERY_STATUS } from "../domain/delivery";
import { formatDistance, toPoint } from "../domain/geo";
import { REQUEST_METHOD, REQUEST_STATUS } from "../domain/requests";
import { formatArrivalTime } from "../domain/route";
import { subscribeBusinessDeliveries } from "../services/deliveryService";
import { fetchRoute } from "../services/routeService";
import RequestThumb from "./RequestThumb";
import "./CourierTracking.css";

// Mapbox GL is a heavy dependency: like the other map surfaces, the map only
// loads when a live delivery actually renders one.
import MapSurface from "./MapSurface";

const MAX_CARDS = 3;

// Only a delivery a volunteer has taken on is worth tracking. "available" rows
// are still waiting for a volunteer, so the list below never shows one.
const TRACKED_STATUSES = Object.freeze([
  DELIVERY_STATUS.ACCEPTED,
  DELIVERY_STATUS.PICKED_UP,
  DELIVERY_STATUS.DELIVERED,
]);

// A new position is only worth another route lookup once the driver has moved
// far enough for the estimate to actually change.
const REFETCH_THRESHOLD_METRES = 30;
const METRES_PER_DEGREE = 111320;

// The dashboard can hand over a Map or a plain id -> request object; both are
// accepted so the caller is free to build whichever is cheaper.
function linkedRequestOf(requestById, requestId) {
  if (!requestId || !requestById) return null;
  if (typeof requestById.get === "function") {
    return requestById.get(requestId) ?? null;
  }

  return requestById[requestId] ?? null;
}

// A delivery is tracked only when it is linked to a delivery request that
// belongs to this business: a missing or foreign link is never shown.
function isTrackedDelivery(delivery, businessId, requestById) {
  if (!delivery || !TRACKED_STATUSES.includes(delivery.status)) return false;

  const request = linkedRequestOf(requestById, delivery.requestId);
  if (!request) return false;
  if (request.method !== REQUEST_METHOD.DELIVERY) return false;

  return request.businessId === businessId;
}

function statusCopy(delivery, request) {
  if (delivery.status === DELIVERY_STATUS.ACCEPTED) {
    return request?.status === REQUEST_STATUS.VOLUNTEER_ASSIGNED
      ? "Driver picking up"
      : "Driver assigned";
  }

  if (delivery.status === DELIVERY_STATUS.PICKED_UP) {
    return delivery.volunteerLocation ? "On the way" : "Picked up";
  }

  if (delivery.status === DELIVERY_STATUS.DELIVERED) return "Delivered";

  // Defensive only: available rows are filtered out before they reach a card.
  if (delivery.status === DELIVERY_STATUS.AVAILABLE) return "Waiting for a volunteer";

  return "";
}

function servingsCopy(quantity) {
  const count = Number(quantity);
  if (!Number.isFinite(count) || count <= 0) return "";

  return count === 1 ? "1 serving" : `${count} servings`;
}

function driverCopy(delivery) {
  const name =
    typeof delivery.volunteerName === "string" ? delivery.volunteerName.trim() : "";

  return name ? `Driver: ${name}` : "Driver: assigned";
}

// Straight-line metres between two fixes. Cheap on purpose: it only decides
// whether a new measurement is worth asking for.
function movedMetres(from, to) {
  if (!from || !to) return Number.POSITIVE_INFINITY;

  const latitudeDelta = to.latitude - from.latitude;
  const longitudeDelta = to.longitude - from.longitude;

  return Math.hypot(latitudeDelta, longitudeDelta) * METRES_PER_DEGREE;
}

function CourierCard({ delivery, request, now }) {
  const pickupPoint = toPoint(delivery.pickupLocation);
  const dropoffPoint = toPoint(delivery.deliveryLocation);
  const livePoint = toPoint(delivery.volunteerLocation);

  // The driver's shared position is the real start of the trip; until they
  // share one the food is still at the pickup address.
  const startPoint = livePoint ?? pickupPoint;

  const startLatitude = startPoint?.latitude ?? null;
  const startLongitude = startPoint?.longitude ?? null;
  const dropoffLatitude = dropoffPoint?.latitude ?? null;
  const dropoffLongitude = dropoffPoint?.longitude ?? null;
  const canMeasure =
    startLatitude !== null &&
    startLongitude !== null &&
    dropoffLatitude !== null &&
    dropoffLongitude !== null;

  const [routeState, setRouteState] = useState(null);

  // Remembers the pair a measurement was asked for, so a re-render (or a few
  // metres of drift) cannot trigger a second lookup.
  const measuredRef = useRef(null);

  useEffect(() => {
    if (!canMeasure) return undefined;

    const measured = measuredRef.current;
    if (
      measured &&
      measured.dropoffLatitude === dropoffLatitude &&
      measured.dropoffLongitude === dropoffLongitude &&
      movedMetres(measured, { latitude: startLatitude, longitude: startLongitude }) <=
        REFETCH_THRESHOLD_METRES
    ) {
      return undefined;
    }

    const controller = new AbortController();
    let active = true;

    (async () => {
      const route = await fetchRoute(
        { latitude: startLatitude, longitude: startLongitude },
        { latitude: dropoffLatitude, longitude: dropoffLongitude },
        { signal: controller.signal },
      );
      if (!active) return;

      measuredRef.current = {
        latitude: startLatitude,
        longitude: startLongitude,
        dropoffLatitude,
        dropoffLongitude,
      };
      // A null route is stored too: it means "no estimate for these pins", so a
      // previous card's measurement is never reused.
      setRouteState({ dropoffLatitude, dropoffLongitude, route });
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [canMeasure, dropoffLatitude, dropoffLongitude, startLatitude, startLongitude]);

  const route =
    routeState &&
    routeState.dropoffLatitude === dropoffLatitude &&
    routeState.dropoffLongitude === dropoffLongitude
      ? routeState.route
      : null;

  const durationSeconds = Number.isFinite(route?.durationSeconds)
    ? route.durationSeconds
    : null;
  const arrivalTime =
    durationSeconds === null ? "" : formatArrivalTime(now, durationSeconds);
  const remainingDistance = Number.isFinite(route?.distanceMeters)
    ? formatDistance(route.distanceMeters / 1000)
    : "";
  // No usable time means no estimate line at all: the card never invents one.
  const etaCopy = arrivalTime
    ? [`ETA ${arrivalTime}`, remainingDistance].filter(Boolean).join(" · ")
    : "";

  const foodName = request?.foodName || delivery.foodSummary || "Food request";
  const servings = servingsCopy(request?.quantity ?? delivery.quantity);
  const hasMapPin = Boolean(pickupPoint || dropoffPoint || livePoint);

  return (
    <article className="courier-tracking-card">
      <div className="courier-tracking-card-head">
        <RequestThumb
          request={request ?? delivery}
          size={88}
          className="courier-tracking-thumb"
        />

        <div className="courier-tracking-card-text">
          <p className="courier-tracking-food">{foodName}</p>
          {servings && <p className="courier-tracking-servings">{servings}</p>}
          <p className="courier-tracking-driver">{driverCopy(delivery)}</p>
        </div>
      </div>

      <p className="courier-tracking-status">{statusCopy(delivery, request)}</p>

      {etaCopy && <p className="courier-tracking-eta">{etaCopy}</p>}

      {hasMapPin ? (
        <div className="courier-tracking-map">
            <MapSurface
              pickup={delivery.pickupLocation}
              dropoff={delivery.deliveryLocation}
              live={delivery.volunteerLocation}
              title="Courier tracking"
            />
        </div>
      ) : (
        <p className="courier-tracking-note">
          Map unavailable until the addresses are set.
        </p>
      )}

      {!delivery.volunteerLocation && (
        <p className="courier-tracking-note">
          Live location unavailable — the driver hasn't shared their location yet.
        </p>
      )}
    </article>
  );
}

export default function CourierTracking({ businessId, requestById, now = new Date() }) {
  const [deliveries, setDeliveries] = useState([]);

  useEffect(() => {
    if (!businessId) return undefined;

    let active = true;

    const unsubscribe = subscribeBusinessDeliveries(
      businessId,
      (nextDeliveries) => {
        if (!active) return;
        setDeliveries(Array.isArray(nextDeliveries) ? nextDeliveries : []);
      },
      () => {
        // A failed subscription simply stops updating the list; whatever was
        // already shown stays, and there is no spinner to turn off.
      },
    );

    return () => {
      active = false;
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, [businessId]);

  const tracked = businessId
    ? deliveries.filter((delivery) =>
        isTrackedDelivery(delivery, businessId, requestById),
      )
    : [];

  // Nothing live means nothing at all: no empty shell, no spinner.
  if (tracked.length === 0) return null;

  // The service already sorts newest first, so the incoming order is kept.
  const shown = tracked.slice(0, MAX_CARDS);

  return (
    <section className="courier-tracking" aria-labelledby="courier-tracking-title">
      <header className="courier-tracking-head">
        <h2 className="courier-tracking-title" id="courier-tracking-title">
          Live deliveries
        </h2>
        <span className="courier-tracking-count">{tracked.length}</span>
      </header>

      <div className="courier-tracking-grid">
        {shown.map((delivery, index) => (
          <CourierCard
            key={delivery.id ?? delivery.requestId ?? index}
            delivery={delivery}
            request={linkedRequestOf(requestById, delivery.requestId)}
            now={now}
          />
        ))}
      </div>
    </section>
  );
}
