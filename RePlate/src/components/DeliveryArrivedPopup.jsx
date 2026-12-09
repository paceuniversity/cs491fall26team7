import { useEffect, useRef, useState } from "react";
import { REQUEST_STATUS } from "../domain/requests";
import { subscribeRecipientRequests } from "../services/requestService";
import RequestThumb from "./RequestThumb";
import "./DeliveryArrivedPopup.css";

// One "your order has arrived" card, once per finished order, remembered across
// visits so a recipient who already saw it is never told twice.
const DISMISSED_STORAGE_KEY = "replate:dismissed-arrivals";
const ARRIVAL_WINDOW_MS = 24 * 60 * 60 * 1000;

const ARRIVED_STATUSES = [REQUEST_STATUS.DELIVERED, REQUEST_STATUS.COMPLETED];

// Firestore stores a completion time as a Timestamp, but a snapshot can also
// carry a plain number, an ISO string, `{ seconds }` or anything with
// toMillis(). Anything else is "no time at all".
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

function completionTime(request) {
  return toSortableTime(
    request?.deliveredAt ?? request?.completedAt ?? request?.updatedAt,
  );
}

function requestId(request) {
  return typeof request?.id === "string" && request.id !== "" ? request.id : "";
}

// The stored list is only ever a hint: a missing key, corrupt JSON, a non-array
// or a storage that throws (private mode) all mean "nothing dismissed yet".
function readDismissedIds() {
  if (typeof window === "undefined") return [];

  try {
    const raw = window.localStorage.getItem(DISMISSED_STORAGE_KEY);
    if (!raw) return [];

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed.filter((id) => typeof id === "string" && id !== "");
  } catch {
    return [];
  }
}

function persistDismissedIds(ids) {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(DISMISSED_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // A storage that refuses the write must not keep the card on screen: the
    // in-memory list already closed it for this session.
  }
}

// At most one request is worth a card: it has to be finished, finished within
// the last day, readable, identifiable enough to be remembered, and not already
// dismissed. The most recent finish wins so a burst of snapshots cannot make an
// older order jump in front of a newer one.
function pickArrivedRequest(requests, dismissedIds, now) {
  const list = Array.isArray(requests) ? requests : [];
  const dismissed = new Set(dismissedIds);

  let picked = null;
  let pickedTime = null;

  list.forEach((request) => {
    if (!request || typeof request !== "object") return;
    if (!ARRIVED_STATUSES.includes(request.status)) return;

    const id = requestId(request);
    if (!id || dismissed.has(id)) return;

    const time = completionTime(request);
    if (time === null) return;

    // A timestamp a little ahead of this device's clock reads as "just now"
    // rather than disappearing; nothing older than the window is eligible.
    if (now - time > ARRIVAL_WINDOW_MS) return;

    if (pickedTime === null || time > pickedTime) {
      picked = request;
      pickedTime = time;
    }
  });

  return picked;
}

const FOCUSABLE_SELECTOR = [
  "button:not([disabled])",
  "[href]",
  'input:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

// The card owns the dialog behaviour (Esc, focus, scroll lock) so that all of it
// is undone by the same unmount that removes the card from the page.
function DeliveryArrivedCard({ request, onDismiss, onViewOrder }) {
  const cardRef = useRef(null);
  const onDismissRef = useRef(onDismiss);

  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    if (typeof document === "undefined") return undefined;

    const opener = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusTimer = window.setTimeout(() => cardRef.current?.focus(), 0);

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        event.stopPropagation();
        onDismissRef.current?.();
        return;
      }
      if (event.key !== "Tab" || !cardRef.current) return;

      const focusables = Array.from(
        cardRef.current.querySelectorAll(FOCUSABLE_SELECTOR),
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

  return (
    <div className="delivery-arrived-overlay">
      <button
        type="button"
        className="delivery-arrived-backdrop"
        aria-label="Close"
        tabIndex={-1}
        onClick={() => onDismissRef.current?.()}
      />

      <div
        ref={cardRef}
        className="delivery-arrived-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="delivery-arrived-title"
        aria-describedby="delivery-arrived-subtitle"
        tabIndex={-1}
      >
        <button
          type="button"
          className="delivery-arrived-close"
          aria-label="Close popup"
          onClick={() => onDismissRef.current?.()}
        >
          <i className="bi bi-x-lg" aria-hidden="true"></i>
        </button>

        <div className="delivery-arrived-badge-wrap">
          <div className="delivery-arrived-badge" aria-hidden="true">
            <i className="bi bi-check-lg"></i>
          </div>

          <span className="delivery-arrived-confetti" aria-hidden="true">
            <span></span>
            <span></span>
            <span></span>
            <span></span>
            <span></span>
            <span></span>
          </span>
        </div>

        <p className="delivery-arrived-eyebrow">Order delivered</p>

        <h2 id="delivery-arrived-title" className="delivery-arrived-title">
          Your order has arrived
          <span className="delivery-arrived-bang">!</span>
        </h2>

        <p id="delivery-arrived-subtitle" className="delivery-arrived-subtitle">
          Enjoy your meal.
        </p>

        {request.deliveryAddress ? (
          <p className="delivery-arrived-address">
            Delivered to {request.deliveryAddress}
          </p>
        ) : null}

        <div className="delivery-arrived-order">
          <RequestThumb
            request={request}
            size={72}
            className="delivery-arrived-thumb"
          />

          <div className="delivery-arrived-order-text">
            <p className="delivery-arrived-food">
              {request.foodName || "Food request"}
            </p>
            <p className="delivery-arrived-business">
              {request.businessName || "Local business"}
            </p>
          </div>
        </div>

        <div className="delivery-arrived-actions">
          <button
            type="button"
            className="delivery-arrived-primary"
            onClick={() => onDismissRef.current?.()}
          >
            Got it
          </button>
          <button
            type="button"
            className="delivery-arrived-quiet"
            onClick={onViewOrder}
          >
            View order
          </button>
        </div>
      </div>
    </div>
  );
}

export default function DeliveryArrivedPopup({ profile, onNavigate = () => {} }) {
  // Read once, before the first snapshot can arrive, so an order dismissed on an
  // earlier visit never flashes up again.
  const [dismissedIds, setDismissedIds] = useState(readDismissedIds);
  const [arrived, setArrived] = useState(null);

  // The subscription callback runs outside the render it belongs to, so it reads
  // the current dismissals from here instead of from a stale closure.
  const dismissedRef = useRef(dismissedIds);

  useEffect(() => {
    dismissedRef.current = dismissedIds;
  }, [dismissedIds]);

  useEffect(() => {
    if (!profile?.uid) return undefined;

    const unsubscribe = subscribeRecipientRequests(
      profile.uid,
      (rows) => {
        // Once a card is up it stays until the recipient closes it: a later
        // snapshot cannot swap it for another order or re-open a closed one.
        setArrived(
          (current) =>
            current ??
            pickArrivedRequest(rows, dismissedRef.current, Date.now()),
        );
      },
      () => {
        // A snapshot that never arrives just means there is nothing to announce.
      },
    );

    return () => {
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, [profile?.uid]);

  function dismiss() {
    const id = requestId(arrived);
    if (id) {
      const known = dismissedRef.current;
      const next = known.includes(id) ? known : [...known, id];

      dismissedRef.current = next;
      setDismissedIds(next);
      persistDismissedIds(next);
    }

    setArrived(null);
  }

  function handleViewOrder() {
    onNavigate("my-requests");
    dismiss();
  }

  if (!profile?.uid || !arrived) return null;

  return (
    <DeliveryArrivedCard
      request={arrived}
      onDismiss={dismiss}
      onViewOrder={handleViewOrder}
    />
  );
}
