import { useEffect, useState } from "react";
import {
  recipientProgressSteps,
  recipientStatusLabel,
  requestIsDelivery,
  requestCategory,
} from "../domain/requests";
import { toPoint } from "../domain/geo";
import { formatArrivalTime } from "../domain/route";
import { fetchRoute } from "../services/routeService";
import { subscribeRecipientRequests } from "../services/requestService";
import ActiveOrderPickupMap from "./ActiveOrderPickupMap";
import LazyMount from "./LazyMount";
import OrderTrackDialog from "./OrderTrackDialog";
import RequestThumb from "./RequestThumb";
import "./ActiveOrderTracker.css";

const PREFERRED_DELIVERY_STATUSES = new Set([
  "volunteer_assigned",
  "picked_up",
  "ready",
  "awaiting_volunteer",
]);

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

function newestFirst(requests) {
  return requests
    .map((request, index) => ({ request, index, time: toSortableTime(request.createdAt) }))
    .sort((first, second) => {
      if (first.time === null && second.time === null) return first.index - second.index;
      if (first.time === null) return 1;
      if (second.time === null) return -1;
      if (first.time === second.time) return first.index - second.index;
      return second.time - first.time;
    })
    .map((entry) => entry.request);
}

// A delivery that a volunteer is already handling wins, otherwise the newest
// active request is the "current order".
function pickActiveRequest(requests) {
  const active = (Array.isArray(requests) ? requests : []).filter(
    (request) => requestCategory(request?.status) === "active",
  );
  if (active.length === 0) return null;

  const inProgressDeliveries = active.filter(
    (request) =>
      requestIsDelivery(request) &&
      PREFERRED_DELIVERY_STATUSES.has(request.status),
  );

  return newestFirst(
    inProgressDeliveries.length > 0 ? inProgressDeliveries : active,
  )[0];
}

// The route belongs to a pair of pins, so a measurement is only reused for the
// exact coordinates it was fetched for.
function routeKeyOf(pickupLatitude, pickupLongitude, dropoffLatitude, dropoffLongitude) {
  if (
    pickupLatitude === null ||
    pickupLongitude === null ||
    dropoffLatitude === null ||
    dropoffLongitude === null
  ) {
    return null;
  }

  return `${pickupLatitude},${pickupLongitude};${dropoffLatitude},${dropoffLongitude}`;
}

// Holds the card's footprint while the first snapshot is on its way, so the page
// never jumps when the real card replaces it.
function ActiveOrderSkeleton() {
  return (
    <section className="active-order active-order--skeleton" role="status">
      <span className="active-order-skeleton-label">Loading your current order</span>

      <div className="active-order-body">
        <div className="active-order-main">
          <div
            className="active-order-skeleton-bar active-order-skeleton-bar--headline"
            aria-hidden="true"
          />
          <div
            className="active-order-skeleton-bar active-order-skeleton-bar--eta"
            aria-hidden="true"
          />
          <div className="active-order-dashes" aria-hidden="true">
            <span className="active-order-dash active-order-dash--upcoming" />
            <span className="active-order-dash active-order-dash--upcoming" />
            <span className="active-order-dash active-order-dash--upcoming" />
          </div>
        </div>

        <div className="active-order-aside" aria-hidden="true">
          <div className="active-order-aside-text">
            <div
              className="active-order-skeleton-bar active-order-skeleton-bar--title"
            />
            <div
              className="active-order-skeleton-bar active-order-skeleton-bar--business"
            />
          </div>
          <div className="active-order-skeleton-photo" />
        </div>
      </div>
    </section>
  );
}

export default function ActiveOrderTracker({
  profile,
  onNavigate = () => {},
  now = new Date(),
}) {
  const [requests, setRequests] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  useEffect(() => {
    if (!profile?.uid) return undefined;

    const unsubscribe = subscribeRecipientRequests(
      profile.uid,
      (nextRequests) => {
        setRequests(Array.isArray(nextRequests) ? nextRequests : []);
        setLoaded(true);
      },
      () => setLoaded(true),
    );

    return () => {
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, [profile?.uid]);

  const request = loaded ? pickActiveRequest(requests) : null;

  // Primitive coordinates only: a new snapshot must not restart the fetch just
  // because it carries a fresh location object.
  const pickup = toPoint(request?.pickupLocation);
  const dropoff = toPoint(request?.deliveryLocation);
  const pickupLatitude = pickup?.latitude ?? null;
  const pickupLongitude = pickup?.longitude ?? null;
  const dropoffLatitude = dropoff?.latitude ?? null;
  const dropoffLongitude = dropoff?.longitude ?? null;
  const routeKey = routeKeyOf(
    pickupLatitude,
    pickupLongitude,
    dropoffLatitude,
    dropoffLongitude,
  );

  const [routeState, setRouteState] = useState(null);

  useEffect(() => {
    if (!routeKey) return undefined;

    const controller = new AbortController();
    let active = true;

    (async () => {
      const route = await fetchRoute(
        { latitude: pickupLatitude, longitude: pickupLongitude },
        { latitude: dropoffLatitude, longitude: dropoffLongitude },
        { signal: controller.signal },
      );
      if (!active) return;

      // A null route is still stored: it means "no estimate for these pins", so
      // the previous order's measurement is never reused.
      setRouteState({ key: routeKey, route });
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [
    dropoffLatitude,
    dropoffLongitude,
    pickupLatitude,
    pickupLongitude,
    routeKey,
  ]);

  if (!request) {
    // One snapshot is still on its way: hold the footprint with a skeleton so
    // the page does not jump when the card appears. Once loading has finished
    // with no active order there is nothing to show.
    return loaded || !profile?.uid ? null : <ActiveOrderSkeleton />;
  }

  const steps = recipientProgressSteps(request);
  const route = routeState && routeState.key === routeKey ? routeState.route : null;
  const arrivalTime = route ? formatArrivalTime(now, route.durationSeconds) : "";
  // The card only promises a time; the distance and drive length stay in the map's
  // own route chip, which is a different surface.
  const arrivalCopy = arrivalTime ? `Estimated arrival ${arrivalTime}` : "";

  const delivery = requestIsDelivery(request);
  const pickupWhere = request.pickupAddress || request.pickupArea || "";
  // Shows where the food comes from (pickup) or goes to (delivery), and nothing
  // at all when the request has no address: the card never invents one.
  const addressCopy = delivery
    ? request.deliveryAddress
      ? `Delivering to ${request.deliveryAddress}`
      : ""
    : pickupWhere
      ? `Pickup at ${pickupWhere}`
      : "";

  const headline = recipientStatusLabel(request);
  const foodName = request.foodName || "Food request";
  const businessName = request.businessName || "Local business";
  const cardLabel = `Open order: ${foodName} from ${businessName}, ${headline}`;

  function openDialog() {
    setIsDialogOpen(true);
  }

  function handleCardKeyDown(event) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    openDialog();
  }

  return (
    <>
      <section
        className="active-order"
        role="button"
        tabIndex={0}
        aria-haspopup="dialog"
        aria-expanded={isDialogOpen}
        aria-label={cardLabel}
        onClick={openDialog}
        onKeyDown={handleCardKeyDown}
      >
        <div className="active-order-body">
          <div className="active-order-main">
            <p className="active-order-headline">{headline}</p>

            {arrivalCopy && <p className="active-order-eta">{arrivalCopy}</p>}

            {addressCopy && (
              <p className="active-order-pickup">{addressCopy}</p>
            )}

            <div className="active-order-progress">
              <div className="active-order-dashes" aria-hidden="true">
                {steps.map((step) => (
                  <span
                    key={step.key}
                    className={`active-order-dash active-order-dash--${step.state}`}
                  />
                ))}
              </div>
              <ol className="active-order-step-names" aria-label="Order progress">
                {steps.map((step) => (
                  <li key={step.key}>{step.label}</li>
                ))}
              </ol>
            </div>
          </div>

          <div className="active-order-aside">
            <div className="active-order-aside-text">
              <p className="active-order-food">{foodName}</p>
              <p className="active-order-business">{businessName}</p>
            </div>
            <RequestThumb request={request} />
          </div>
        </div>

        {/* Pickup orders get the ambient map; a delivery keeps the card exactly
            as it was (its route lives in the order window). */}
        {!delivery && (
          <LazyMount className="active-order-map-mount">
            <ActiveOrderPickupMap request={request} />
          </LazyMount>
        )}
      </section>

      {isDialogOpen && (
        <OrderTrackDialog
          request={request}
          profile={profile}
          onClose={() => setIsDialogOpen(false)}
          onNavigate={onNavigate}
        />
      )}
    </>
  );
}
