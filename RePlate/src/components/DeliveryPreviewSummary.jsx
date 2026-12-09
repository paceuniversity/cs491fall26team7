import { useEffect, useRef, useState } from "react";
import {
  getDropoffCoordinates,
  getPickupCoordinates,
} from "../domain/delivery";
import { remainingSummary } from "../domain/volunteerJourney";
import { fetchRoute } from "../services/routeService";
import "./DeliveryPreviewSummary.css";

// The business -> recipient drive, shown before a volunteer accepts. Exactly one
// request per delivery: the key of the last lookup lives in a ref, so a
// re-render or a parent update cannot ask again (directionsService also caches
// the answer for 30 seconds).
export default function DeliveryPreviewSummary({ delivery }) {
  const deliveryRef = useRef(delivery);
  const requestedRef = useRef(null);
  const [state, setState] = useState({ status: "loading", route: null, at: null });

  const business = getPickupCoordinates(delivery);
  const recipient = getDropoffCoordinates(delivery);
  const key = [
    typeof delivery?.id === "string" ? delivery.id : "",
    business?.latitude ?? "",
    business?.longitude ?? "",
    recipient?.latitude ?? "",
    recipient?.longitude ?? "",
  ].join("|");

  // Keep the latest delivery reachable from the fetch effect without making
  // that effect depend on a fresh object every render.
  useEffect(() => {
    deliveryRef.current = delivery;
  });

  useEffect(() => {
    if (requestedRef.current === key) return undefined;
    requestedRef.current = key;

    const latest = deliveryRef.current;
    const from = getPickupCoordinates(latest);
    const to = getDropoffCoordinates(latest);
    if (!from || !to) {
      setState({ status: "unavailable", route: null, at: null });
      return undefined;
    }

    let cancelled = false;
    const controller = new AbortController();
    setState({ status: "loading", route: null, at: null });

    Promise.resolve(fetchRoute(from, to, { signal: controller.signal }))
      .then((route) => {
        if (cancelled) return;

        setState(
          route
            ? { status: "ready", route, at: new Date() }
            : { status: "unavailable", route: null, at: null },
        );
      })
      .catch(() => {
        if (cancelled) return;
        setState({ status: "unavailable", route: null, at: null });
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [key]);

  if (state.status === "loading") {
    return (
      <p
        className="delivery-preview-summary delivery-preview-summary--loading"
        role="status"
      >
        <span className="delivery-preview-shimmer" aria-hidden="true" />
        <span className="delivery-preview-loading-text">
          Calculating the drive…
        </span>
      </p>
    );
  }

  const summary =
    state.status === "ready" ? remainingSummary(state.route, state.at ?? new Date()) : null;

  if (!summary || summary.summary === "") {
    return (
      <p
        className="delivery-preview-summary delivery-preview-summary--muted"
        role="status"
      >
        Route unavailable
      </p>
    );
  }

  return (
    <p
      className={
        summary.complete
          ? "delivery-preview-summary"
          : "delivery-preview-summary delivery-preview-summary--muted"
      }
      role="status"
    >
      <i className="bi bi-signpost-2" aria-hidden="true"></i>
      {summary.summary}
    </p>
  );
}
