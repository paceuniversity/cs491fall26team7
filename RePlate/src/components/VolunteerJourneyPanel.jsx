// The navigation panel for one assigned delivery: which stage the volunteer is
// on, the drive that is left from their live position, and the one action that
// moves the delivery forward. It never blocks that action on location.

import { useEffect, useId, useRef, useState } from "react";
import {
  DELIVERY_STATUS,
  getDropoffCoordinates,
  getNextDeliveryStatus,
  getPickupCoordinates,
} from "../domain/delivery";
import { distanceKm } from "../domain/geo";
import { describeDirectionsFailure } from "../domain/mapboxDirections";
import {
  arrivalState,
  distanceFromRoute,
  journeyTarget,
  remainingOpacityAt,
  remainingSummary,
  splitRoute,
} from "../domain/volunteerJourney";
import { fetchRoute } from "../services/directionsService";
import MapSurface from "./MapSurface";
import "./VolunteerJourneyPanel.css";

// A new position is only worth another lookup once it would change the answer.
const REFETCH_AFTER_METERS = 40;
const REFETCH_AFTER_MS = 15 * 1000;
const TICK_MS = 15 * 1000;
// Beyond this the volunteer is no longer following the drawn line.
const OFF_ROUTE_METERS = 80;
// How long the "new route" note stays up after an off-route refetch.
const REFRESH_NOTE_MS = 4000;
// The arrival radius for the pickup and the delivery address.
const ARRIVAL_METERS = 60;

function actionLabel(status) {
  if (status === DELIVERY_STATUS.ACCEPTED) return "Mark as picked up";
  if (status === DELIVERY_STATUS.PICKED_UP) return "Mark as delivered";
  return "";
}

// Reading the clock is impure by nature; keeping it in one module-level helper
// means the effect body itself is a set of pure decisions.
function clockNow() {
  return Date.now();
}

function nextLookupNeeded(last, from, to, route) {
  if (!last) return true;

  // A new destination is always a new route, however little the volunteer moved.
  if (
    last.to.latitude !== to.latitude ||
    last.to.longitude !== to.longitude
  ) {
    return true;
  }

  const movedMeters = (distanceKm(last.from, from) ?? 0) * 1000;
  const movedSinceLookup = movedMeters > 0.5;

  // Off the line: worth asking again straight away, without waiting for the
  // clock. Requiring movement since the last lookup stops it looping when the
  // new route is also further away than the threshold.
  if (movedSinceLookup && route?.points?.length >= 2) {
    const offRoute = distanceFromRoute(from, route.points);
    if (offRoute !== null && offRoute > OFF_ROUTE_METERS) return true;
  }

  if (movedMeters >= REFETCH_AFTER_METERS) return true;

  return clockNow() - last.at >= REFETCH_AFTER_MS;
}

export default function VolunteerJourneyPanel({
  delivery,
  position = null,
  locationStatus = "idle",
  onEnableLocation = () => {},
  onAdvance = () => {},
  busy = false,
  onRouteChange,
  // "card" is the compact placeholder card; "page" stretches the same content
  // into a full-height screen where the map owns the free space.
  variant = "card",
  // Optional notification when the fullscreen map opens or closes, so a page
  // can hide the chrome that sits behind the dialog.
  onExpandMap,
  // Pages that already show the stage and destination in their own hero hide
  // this header so the two are never repeated on one screen.
  showHeader = true,
}) {
  const target = journeyTarget(delivery);
  const business = getPickupCoordinates(delivery);
  const recipient = getDropoffCoordinates(delivery);
  const stage =
    delivery?.status === DELIVERY_STATUS.PICKED_UP ? 2 : 1;
  const nextStatus = getNextDeliveryStatus(delivery?.status);

  // Without a device position the route still has to come from somewhere: the
  // business -> recipient trip is the honest fallback the copy promises.
  const origin = position ?? (locationStatus === "unsupported" ? business : null);
  const destination = position
    ? target?.location ?? null
    : locationStatus === "unsupported"
      ? recipient
      : null;

  const originLat = origin?.latitude ?? null;
  const originLng = origin?.longitude ?? null;
  const destLat = destination?.latitude ?? null;
  const destLng = destination?.longitude ?? null;
  const routeReady =
    originLat !== null &&
    originLng !== null &&
    destLat !== null &&
    destLng !== null;

  const [route, setRoute] = useState(null);
  const [resolvedAt, setResolvedAt] = useState(null);
  const [routeStatus, setRouteStatus] = useState("idle");
  const [failure, setFailure] = useState("");
  const [refreshNote, setRefreshNote] = useState(false);
  const [tick, setTick] = useState(0);
  // The fullscreen map is a dialog over the same geometry, never a second
  // lookup: opening it only changes how much of the screen the map gets.
  const [mapExpanded, setMapExpanded] = useState(false);
  const dialogTitleId = useId();

  const mapTriggerRef = useRef(null);
  const mapDialogRef = useRef(null);
  const closeMapRef = useRef(null);

  const lastFetchRef = useRef(null);
  const inFlightRef = useRef(false);
  const onRouteChangeRef = useRef(onRouteChange);

  useEffect(() => {
    onRouteChangeRef.current = onRouteChange;
  }, [onRouteChange]);

  // A heartbeat so the 15 s refetch can happen even when GPS goes quiet.
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.setInterval !== "function") {
      return undefined;
    }

    const timer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      setTick((count) => count + 1);
    }, TICK_MS);

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    // Primitive dependencies: a fresh position object with the same numbers must
    // not tear the request down and start it again.
    if (
      originLat === null ||
      originLng === null ||
      destLat === null ||
      destLng === null
    ) {
      return undefined;
    }
    if (typeof document !== "undefined" && document.hidden) return undefined;

    const from = { latitude: originLat, longitude: originLng };
    const to = { latitude: destLat, longitude: destLng };
    if (inFlightRef.current) return undefined;
    if (!nextLookupNeeded(lastFetchRef.current, from, to, route)) {
      return undefined;
    }

    const offRoute =
      distanceFromRoute(from, route?.points ?? []) ?? 0;
    const wasOffRoute = offRoute > OFF_ROUTE_METERS;

    let cancelled = false;
    let noteTimer = null;
    const controller = new AbortController();
    inFlightRef.current = true;
    lastFetchRef.current = { from, to, at: clockNow() };
    // Keep the last estimate on screen while a refetch runs.
    setRouteStatus((current) => (current === "ready" ? "ready" : "loading"));

    Promise.resolve(
      fetchRoute(from, to, {
        signal: controller.signal,
        onFailure: ({ status }) => {
          if (cancelled) return;
          setFailure(describeDirectionsFailure({ status }));
        },
      }),
    )
      .then((next) => {
        if (cancelled) return;

        if (next) {
          setRoute(next);
          setResolvedAt(new Date());
          setRouteStatus("ready");
          setFailure("");
          onRouteChangeRef.current?.(next);

          if (wasOffRoute) {
            setRefreshNote(true);
            noteTimer = window.setTimeout(() => {
              setRefreshNote(false);
            }, REFRESH_NOTE_MS);
          }
          return;
        }

        setRoute(null);
        setResolvedAt(null);
        setRouteStatus("failed");
        setFailure((current) => current || describeDirectionsFailure({ status: null }));
      })
      .catch(() => {
        if (cancelled) return;
        setRoute(null);
        setResolvedAt(null);
        setRouteStatus("failed");
        setFailure(describeDirectionsFailure({ status: null }));
      });

    return () => {
      cancelled = true;
      inFlightRef.current = false;
      if (noteTimer !== null) window.clearTimeout(noteTimer);
      controller.abort();
    };
  }, [destLat, destLng, originLat, originLng, route, tick]);

  // Fullscreen map: Escape closes it, Tab stays inside it, the page behind does
  // not scroll, and focus goes back to the map afterwards — the same rules the
  // business dashboard's expanded map follows.
  useEffect(() => {
    if (!mapExpanded) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setMapExpanded(false);
        return;
      }
      if (event.key !== "Tab") return;

      const dialog = mapDialogRef.current;
      if (!dialog) return;

      const focusable = Array.from(
        dialog.querySelectorAll(
          'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );

      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    // Read once, while the dialog is opening: by cleanup time the ref may point
    // at a different node (or none, if the delivery finished).
    const trigger = mapTriggerRef.current;
    const focusTimer = window.setTimeout(() => {
      closeMapRef.current?.focus();
    }, 0);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;

      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [mapExpanded]);

  function openFullscreenMap() {
    setMapExpanded(true);
    onExpandMap?.(true);
  }

  function closeFullscreenMap() {
    setMapExpanded(false);
    onExpandMap?.(false);
  }

  const headline =
    stage === 2 ? "Delivering to the recipient" : "Heading to pickup";
  // Stage two names the person as well as the street: the volunteer is looking
  // for a door, and the recipient's name is what is written on it.
  const recipientName =
    typeof delivery?.recipientName === "string"
      ? delivery.recipientName.trim()
      : "";
  const destinationAddress =
    stage === 2
      ? [
          recipientName,
          target?.address ||
            [delivery?.deliveryAddress, delivery?.deliveryArea]
              .filter(Boolean)
              .join(", "),
        ]
          .filter(Boolean)
          .join(" · ")
      : [
          delivery?.businessName || delivery?.business,
          target?.address,
        ]
          .filter(Boolean)
          .join(" · ");

  // Waiting for the first GPS fix on the way to the business: the map is
  // centred on the store and no route is pretend-drawn until a real position
  // makes volunteer -> business meaningful.
  const locating =
    !position &&
    stage === 1 &&
    Boolean(business) &&
    (locationStatus === "active" || locationStatus === "idle");

  const arrival = arrivalState(position, target?.location, {
    metres: ARRIVAL_METERS,
  });
  // Data-driven, not animated: one value per position update.
  const remainingOpacity = arrival
    ? remainingOpacityAt(arrival.distanceMeters)
    : 1;
  const arrived = Boolean(arrival?.arrived);
  // Distance and ETA stay the full route's; only the drawn line shrinks, so it
  // starts at the volunteer and vanishes when they arrive.
  // The live route is split at the volunteer: the part behind them stays on
  // the map faded, the part ahead keeps full strength. On arrival the whole
  // line is faded and nothing remains at full strength.
  const split = route
    ? position
      ? splitRoute(position, route.points)
      : { covered: [], remaining: route.points }
    : null;
  const drawnGeometry = arrived
    ? undefined
    : split && split.remaining.length >= 2
      ? split.remaining
      : undefined;
  const coveredGeometry = arrived
    ? route?.points
    : split && split.covered.length > 0
      ? split.covered
      : undefined;

  const summary =
    routeReady && routeStatus === "ready" && route
      ? remainingSummary(route, resolvedAt ?? new Date())
      : null;

  // A glance-level check that what is on the map is the real thing: the point
  // count of the geometry actually handed to the map, its distance and the
  // provider that answered. OSRM only answers when Mapbox did not.
  const drawnPoints = drawnGeometry?.length ?? 0;
  const providerLabel = route?.provider === "osrm" ? "OSRM" : "Mapbox";
  const usedFallback = route?.provider === "osrm";
  const routeDiagnostic = arrived
    ? "Route: arrived, line cleared"
    : drawnPoints > 0 && summary?.distanceLabel
      ? `Route: ${drawnPoints} points · ${summary.distanceLabel} · ${providerLabel}`
      : routeStatus === "failed"
        ? "Route: direct line (routing failed)"
        : "";
  const showSkeleton = routeReady && routeStatus === "loading" && !route;
  const hasPoints = Boolean(business || recipient);

  return (
    <section
      className={`journey-panel journey-panel--${variant}`}
      aria-label={`Journey for ${delivery?.foodSummary || "this delivery"}`}
    >
      {showHeader && (
        <header className="journey-panel-head">
          <span className={`journey-chip journey-chip--stage-${stage}`}>
            Stage {stage} of 2
          </span>
          <h3>{headline}</h3>
          {destinationAddress && (
            <p className="journey-destination">{destinationAddress}</p>
          )}
        </header>
      )}

      {!hasPoints ? (
        <p className="journey-empty" role="status">
          This delivery has no pins on the map yet, so there is no route to show.
        </p>
      ) : (
        <>
          <div className="journey-route" role="status">
            {locating && (
              <p className="journey-route-line journey-route-line--muted" role="status">
                <i className="bi bi-crosshair" aria-hidden="true"></i>
                Finding your location…
              </p>
            )}
            {showSkeleton && (
              <>
                <span className="journey-skeleton" aria-hidden="true" />
                <span className="journey-sr-only">Calculating the remaining drive…</span>
              </>
            )}
            {arrived && (
              <p className="journey-route-line journey-route-line--arrived">
                <i className="bi bi-check2-circle" aria-hidden="true"></i>
                Arrived
              </p>
            )}
            {!arrived && routeStatus === "ready" && summary && (
              <p className="journey-route-line">
                <i className="bi bi-signpost-2" aria-hidden="true"></i>
                {summary.summary}
              </p>
            )}
            {routeStatus === "failed" && (
              <p className="journey-route-line journey-route-line--muted">
                {failure || describeDirectionsFailure({ status: null })}
              </p>
            )}
            {refreshNote && (
              <p className="journey-refresh-note" role="status">
                New route calculated
              </p>
            )}
          </div>

          <div className="journey-map-frame">
            <MapSurface
              pickup={business}
              dropoff={recipient}
              pickupLabel="Pickup"
              dropoffLabel="Drop-off"
              live={position}
              routeGeometry={drawnGeometry}
              coveredGeometry={coveredGeometry}
              remainingOpacity={remainingOpacity}
              center={locating ? business : undefined}
              zoom={16}
              interactive
              showProximityRing={false}
              title={`Journey for ${delivery?.foodSummary || "this delivery"}`}
            />
            {/* The whole map is the control: a transparent button over it plus a
                visible hint pill, so "click the map" is also a labelled action. */}
            <button
              ref={mapTriggerRef}
              type="button"
              className="journey-map-open"
              aria-label="Open fullscreen navigation map"
              aria-haspopup="dialog"
              onClick={openFullscreenMap}
            >
              <span className="journey-map-open-hint">
                <i className="bi bi-arrows-fullscreen" aria-hidden="true"></i>
                Fullscreen
              </span>
            </button>
          </div>
        </>
      )}

      {arrived && (
        <p className="journey-arrived" role="status">
          <i className="bi bi-geo-alt-fill" aria-hidden="true"></i>
          {stage === 2
            ? "You have arrived at the delivery address"
            : "You have arrived at the pickup"}
        </p>
      )}

      {(locationStatus === "denied" || locationStatus === "error") && (
        <p className="journey-location" role="status">
          <i className="bi bi-geo-alt" aria-hidden="true"></i>
          Location is off. Turn it on to see the drive left from where you are.
          <button
            type="button"
            className="journey-enable"
            onClick={onEnableLocation}
          >
            Enable location
          </button>
        </p>
      )}

      {locationStatus === "unsupported" && (
        <p className="journey-location journey-location--muted" role="status">
          This device cannot share location, so the route starts from the pickup.
        </p>
      )}

      {routeDiagnostic && <p className="journey-diag">{routeDiagnostic}</p>}

      {usedFallback && !arrived && (
        <p className="journey-provider-note">
          <i className="bi bi-shuffle" aria-hidden="true"></i>
          Routing via OSRM
        </p>
      )}

      <div
        className={
          variant === "page"
            ? "journey-actions journey-actions--page"
            : "journey-actions"
        }
      >
        {nextStatus && (
          <button
            type="button"
            className={
              arrived ? "journey-primary journey-primary--arrived" : "journey-primary"
            }
            disabled={Boolean(busy)}
            onClick={() => onAdvance(nextStatus)}
          >
            {busy ? "Updating…" : actionLabel(delivery?.status)}
          </button>
        )}
      </div>

      {mapExpanded && hasPoints && (
        <div
          className="journey-fullscreen"
          onClick={(event) => {
            // Backdrop clicks close; clicks inside the dialog do not.
            if (event.target === event.currentTarget) closeFullscreenMap();
          }}
        >
          <div
            ref={mapDialogRef}
            className="journey-fullscreen-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby={dialogTitleId}
            tabIndex={-1}
          >
            <div className="journey-fullscreen-map">
              <MapSurface
                pickup={business}
                dropoff={recipient}
                pickupLabel="Pickup"
                dropoffLabel="Drop-off"
                live={position}
                routeGeometry={drawnGeometry}
                coveredGeometry={coveredGeometry}
                remainingOpacity={remainingOpacity}
                center={locating ? business : undefined}
                zoom={16}
                interactive
                scrollWheelZoom
                showProximityRing={false}
                title={`Fullscreen journey for ${delivery?.foodSummary || "this delivery"}`}
              />

              {/* The HUD floats over the map on a soft dark gradient so the
                  text stays readable whatever the map is painting under it. */}
              <div className="journey-fullscreen-hud">
                <div className="journey-fullscreen-copy">
                  <span className={`journey-chip journey-chip--stage-${stage}`}>
                    Stage {stage} of 2
                  </span>
                  <h2 id={dialogTitleId}>{headline}</h2>
                  {destinationAddress && (
                    <p className="journey-fullscreen-destination">
                      {destinationAddress}
                    </p>
                  )}
                  <p className="journey-fullscreen-summary">
                    <i className="bi bi-signpost-2" aria-hidden="true"></i>
                    {arrived
                      ? "You have arrived"
                      : summary?.summary || "Calculating the remaining drive…"}
                  </p>
                </div>
                <button
                  ref={closeMapRef}
                  type="button"
                  className="journey-fullscreen-close"
                  aria-label="Close navigation map"
                  onClick={closeFullscreenMap}
                >
                  <i className="bi bi-x-lg" aria-hidden="true"></i>
                </button>
              </div>

              {/* One-handed exit: the same close action within thumb reach at
                  the bottom, with the keyboard hint beside it. */}
              <div className="journey-fullscreen-foot">
                <span className="journey-fullscreen-hint">
                  Live route · Esc to close
                </span>
                <button
                  type="button"
                  className="journey-fullscreen-close-bottom"
                  onClick={closeFullscreenMap}
                >
                  <i className="bi bi-x-circle" aria-hidden="true"></i>
                  Close map
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
