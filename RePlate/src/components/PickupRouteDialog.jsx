// The pickup route, large: where the recipient is now, the business, and the
// road between them. The map itself is PickupRouteMap in its "dialog" form, so
// this view and the order card cannot drift apart.

import { useEffect, useRef } from "react";
import { toPoint } from "../domain/geo";
import NavigateWithCard from "./NavigateWithCard";
import PickupRouteMap from "./PickupRouteMap";
import "./PickupRouteDialog.css";

const FOCUSABLE_SELECTOR = [
  "button:not([disabled])",
  "[href]",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

export default function PickupRouteDialog({ request, onClose = () => {} }) {
  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);

  // The view opens for a pin or for an address the map can geocode; the map's
  // own states cover everything after that.
  const address = request?.pickupAddress || request?.pickupArea || "";
  const open =
    Boolean(request) &&
    (Boolean(toPoint(request?.pickupLocation)) || Boolean(address));

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return undefined;

    const opener = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusTimer = window.setTimeout(() => dialogRef.current?.focus(), 0);

    // Capture phase: this dialog can open on top of the order window, and the
    // top dialog is the one Escape closes.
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

    document.addEventListener("keydown", handleKeyDown, true);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", handleKeyDown, true);
      document.body.style.overflow = previousOverflow;
      opener?.focus?.({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;

  const businessName = request.businessName || "the business";

  return (
    <div className="pickup-route-overlay">
      <button
        type="button"
        className="pickup-route-backdrop"
        aria-label="Close the route window"
        tabIndex={-1}
        onClick={() => onClose()}
      />

      <div
        ref={dialogRef}
        className="pickup-route-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pickup-route-title"
        tabIndex={-1}
      >
        <div className="pickup-route-topbar">
          <h2 id="pickup-route-title">Route to {businessName}</h2>
          <button
            type="button"
            className="pickup-route-close"
            aria-label="Close route"
            onClick={() => onClose()}
          >
            <i className="bi bi-x-lg" aria-hidden="true"></i>
          </button>
        </div>

        <p className="pickup-route-address">
          <i className="bi bi-geo-alt" aria-hidden="true"></i>
          {address || "Pickup address not set"}
        </p>

        <div className="pickup-route-body">
          <PickupRouteMap
            request={request}
            variant="dialog"
            renderFooter={({ origin, destination }) => (
              <NavigateWithCard
                destination={{
                  label: `Pickup at ${businessName}`,
                  address,
                  ...(destination
                    ? {
                        latitude: destination.latitude,
                        longitude: destination.longitude,
                      }
                    : {}),
                }}
                origin={origin}
              />
            )}
          />
        </div>
      </div>
    </div>
  );
}
