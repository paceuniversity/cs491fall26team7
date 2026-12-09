import { useEffect, useMemo, useRef, useState } from "react";
import {
  REQUEST_STATUS,
  REQUEST_TABS,
  groupRequestsByCategory,
  recipientCanCancel,
  recipientProgressSteps,
  recipientStatusLabel,
  requestCategory,
  requestIsDelivery,
} from "../domain/requests";
import {
  cancelRequest,
  subscribeRecipientRequests,
} from "../services/requestService";
import { toPoint } from "../domain/geo";
import AccountMenu from "../components/AccountMenu";
import LazyMount from "../components/LazyMount";
import OrderTrackDialog from "../components/OrderTrackDialog";
import PickupRouteDialog from "../components/PickupRouteDialog";
import PickupRouteMap from "../components/PickupRouteMap";
import RePlateLogo from "../components/RePlateLogo";
import { auth } from "../firebase";
import RequestThumb from "../components/RequestThumb";
import "./MyRequestsPage.css";

const STATUS_VARIANTS = {
  pending: "pending",
  preparing: "pending",
  awaiting_volunteer: "pending",
  accepted: "progress",
  ready: "progress",
  volunteer_assigned: "progress",
  picked_up: "ok",
  delivered: "ok",
  completed: "ok",
  declined: "muted",
  cancelled: "muted",
};

// Statuses that are still in progress but past the cancellation window. Cards
// in these states say so instead of silently dropping the cancel button, so a
// recipient is never left guessing why the action disappeared.
const CANCELLATION_LOCKED_STATUSES = Object.freeze([
  REQUEST_STATUS.READY,
  REQUEST_STATUS.AWAITING_VOLUNTEER,
  REQUEST_STATUS.VOLUNTEER_ASSIGNED,
  REQUEST_STATUS.PICKED_UP,
]);

function isCancellationLocked(status) {
  return CANCELLATION_LOCKED_STATUSES.includes(status);
}

function statusVariant(status) {
  return STATUS_VARIANTS[status] ?? "muted";
}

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

// Newest first; requests without a readable createdAt keep their input order at
// the end instead of jumping around.
function sortNewestFirst(requests) {
  return requests
    .map((request, index) => ({
      request,
      index,
      time: toSortableTime(request.createdAt),
    }))
    .sort((first, second) => {
      if (first.time === null && second.time === null) return first.index - second.index;
      if (first.time === null) return 1;
      if (second.time === null) return -1;
      if (first.time === second.time) return first.index - second.index;
      return second.time - first.time;
    })
    .map((entry) => entry.request);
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

const EMPTY_COPY = {
  active: {
    title: "You don't have any active requests.",
    body: "Request food from a nearby business and it will show up here.",
  },
  completed: {
    title: "Your completed requests will appear here.",
    body: "Once a business hands over your food, the request moves here.",
  },
  cancelled: {
    title: "You don't have any cancelled requests.",
    body: "Requests you cancel or that a business declines move here.",
  },
};

export default function MyRequestsPage({ profile, onNavigate = () => {} }) {
  const [requests, setRequests] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState(REQUEST_TABS[0].id);
  const [busyId, setBusyId] = useState("");
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [cancelErrors, setCancelErrors] = useState({});
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [pickupRouteRequest, setPickupRouteRequest] = useState(null);

  const tabRefs = useRef({});

  useEffect(() => {
    if (!profile?.uid) return undefined;

    const unsubscribe = subscribeRecipientRequests(
      profile.uid,
      (nextRequests) => {
        setRequests(Array.isArray(nextRequests) ? nextRequests : []);
        setLoaded(true);
        setError("");
      },
      () => {
        setError("Your requests could not be loaded right now.");
        setLoaded(true);
      },
    );

    return () => {
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, [profile?.uid]);

  const groups = useMemo(() => groupRequestsByCategory(requests), [requests]);
  const visibleRequests = useMemo(
    () => sortNewestFirst(groups[activeTab] ?? []),
    [groups, activeTab],
  );

  function selectTab(tabId) {
    setActiveTab(tabId);
    tabRefs.current[tabId]?.focus();
  }

  function handleTabKeyDown(event) {
    const currentIndex = REQUEST_TABS.findIndex((tab) => tab.id === activeTab);
    let nextIndex = null;

    if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % REQUEST_TABS.length;
    else if (event.key === "ArrowLeft") {
      nextIndex = (currentIndex - 1 + REQUEST_TABS.length) % REQUEST_TABS.length;
    } else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = REQUEST_TABS.length - 1;

    if (nextIndex === null) return;

    event.preventDefault();
    selectTab(REQUEST_TABS[nextIndex].id);
  }

  async function handleCancel(request) {
    if (!request?.id || !profile?.uid || busyId) return;

    setBusyId(request.id);
    setCancelErrors((current) => ({ ...current, [request.id]: "" }));

    try {
      await cancelRequest(request.id, profile.uid);
    } catch (cancelError) {
      setCancelErrors((current) => ({
        ...current,
        [request.id]:
          cancelError?.message || "That request could not be cancelled.",
      }));
    } finally {
      setBusyId("");
    }
  }

  const hasRequests = requests.length > 0;
  const selectedCount = (groups[activeTab] ?? []).length;
  const emptyCopy = EMPTY_COPY[activeTab];
  const activeCount = groups.active.length;
  const completedCount = groups.completed.length;

  return (
    <main className="my-requests-page">
      <header className="my-requests-header">
        <RePlateLogo className="replate-logo--header" />

        {profile && (
          <button
            type="button"
            className="my-requests-account"
            aria-label="Account menu"
            aria-haspopup="dialog"
            aria-expanded={isAccountMenuOpen}
            onClick={() => setIsAccountMenuOpen(true)}
          >
            <i className="bi bi-person-circle" aria-hidden="true"></i>
          </button>
        )}
      </header>

      <section
        className="my-requests-intro"
        aria-labelledby="my-requests-title"
      >
        <div className="my-requests-intro-text">
          <h1 id="my-requests-title">My orders</h1>
          <p>Track every request you have made to local businesses.</p>
        </div>

        <div className="my-requests-stats" aria-label="Order totals">
          <span className="my-requests-stat my-requests-stat--active">
            {activeCount} active
          </span>
          <span className="my-requests-stat my-requests-stat--completed">
            {completedCount} completed
          </span>
        </div>
      </section>

      {isAccountMenuOpen && (
        <AccountMenu
          user={auth.currentUser}
          profile={profile}
          role="recipient"
          onClose={() => setIsAccountMenuOpen(false)}
          onNavigate={onNavigate}
        />
      )}

      {error && (
        <p className="my-requests-alert" role="alert">
          {error}
        </p>
      )}

      {!loaded ? (
        <div className="my-requests-loading" role="status">
          <span className="my-requests-skeleton" aria-hidden="true"></span>
          <span className="my-requests-skeleton" aria-hidden="true"></span>
          <span className="my-requests-skeleton my-requests-skeleton--short" aria-hidden="true"></span>
          <p>Loading your requests...</p>
        </div>
      ) : !hasRequests ? (
        <div className="my-requests-empty">
          <i className="bi bi-bag" aria-hidden="true"></i>
          <h2>No requests yet</h2>
          <p>When you request food from a business, you can track it here.</p>
          <button
            type="button"
            className="my-requests-primary"
            onClick={() => onNavigate("browse")}
          >
            Browse food
          </button>
        </div>
      ) : (
        <section className="my-requests-panel-wrap" aria-label="Your requests">
          <div
            className="my-requests-tablist"
            role="tablist"
            aria-label="Request categories"
            onKeyDown={handleTabKeyDown}
          >
            {REQUEST_TABS.map((tab) => {
              const selected = tab.id === activeTab;
              const count = (groups[tab.id] ?? []).length;

              return (
                <button
                  key={tab.id}
                  ref={(element) => {
                    tabRefs.current[tab.id] = element;
                  }}
                  type="button"
                  role="tab"
                  id={`my-requests-tab-${tab.id}`}
                  aria-selected={selected}
                  aria-controls="my-requests-panel"
                  tabIndex={selected ? 0 : -1}
                  className={
                    selected
                      ? "my-requests-tab my-requests-tab--selected"
                      : "my-requests-tab"
                  }
                  onClick={() => setActiveTab(tab.id)}
                >
                  {tab.label}
                  <span className="my-requests-tab-count">{count}</span>
                </button>
              );
            })}
          </div>

          <div
            className="my-requests-panel"
            role="tabpanel"
            id="my-requests-panel"
            aria-labelledby={`my-requests-tab-${activeTab}`}
            tabIndex={0}
          >
            <p className="my-requests-count">
              {selectedCount} {selectedCount === 1 ? "request" : "requests"}
            </p>

            {visibleRequests.length === 0 ? (
              <div className="my-requests-empty my-requests-empty--tab">
                <i className="bi bi-receipt" aria-hidden="true"></i>
                <h2>{emptyCopy.title}</h2>
                <p>{emptyCopy.body}</p>
                <button
                  type="button"
                  className="my-requests-primary"
                  onClick={() => onNavigate("browse")}
                >
                  Browse food
                </button>
              </div>
            ) : (
              <ul className="my-requests-grid">
                {visibleRequests.map((request) => {
                  // The map and the live-order rows belong to the Active tab
                  // only: a finished order reads at a glance.
                  const onActiveTab = activeTab === "active";
                  const steps = recipientProgressSteps(request);
                  // Active and freshly completed requests show how far they got;
                  // cancelled/declined requests get their outcome from the pill.
                  const showProgress = requestCategory(request.status) !== "cancelled";
                  const delivery = requestIsDelivery(request);
                  const cardError = cancelErrors[request.id];
                  // A map needs an end for each of its pins, but that end may be
                  // an address the geocoder will turn into one. Cancelled orders
                  // have no route to offer and keep their address text.
                  const known = (point, ...addresses) =>
                    Boolean(toPoint(point)) ||
                    addresses.some(
                      (text) =>
                        typeof text === "string" && text.trim() !== "",
                    );
                  const showRouteMap =
                    onActiveTab &&
                    requestCategory(request.status) !== "cancelled" &&
                    (delivery
                      ? known(
                          request.pickupLocation,
                          request.pickupAddress,
                          request.pickupArea,
                        ) &&
                        known(
                          request.deliveryLocation,
                          request.deliveryAddress,
                        )
                      : known(
                          request.pickupLocation,
                          request.pickupAddress,
                          request.pickupArea,
                        ));

                  return (
                    <li
                      className="my-request-card my-request-card--interactive"
                      key={request.id}
                      role="button"
                      tabIndex={0}
                      aria-haspopup="dialog"
                      onClick={() => setSelectedRequest(request)}
                      onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) return;
                        if (event.key !== "Enter" && event.key !== " ") return;
                        event.preventDefault();
                        setSelectedRequest(request);
                      }}
                    >
                      <RequestThumb
                        request={request}
                        className="my-request-thumb"
                      />

                      <div className="my-request-head">
                        <h3>{request.foodName || "Food request"}</h3>
                        <span
                          className={`my-request-status my-request-status--${statusVariant(request.status)}`}
                        >
                          {recipientStatusLabel(request)}
                        </span>
                      </div>

                      <p className="my-request-business">
                        {request.businessName || "Local business"}
                      </p>

                      <p className="my-request-meta">
                        {quantityLabel(request.quantity)}
                        <span aria-hidden="true"> · </span>
                        {delivery ? "Free delivery" : "Pickup"}
                        <span aria-hidden="true"> · </span>
                        Requested {formatDate(request.createdAt)}
                      </p>

                      {delivery ? (
                        <p className="my-request-meta">
                          <i className="bi bi-geo-alt" aria-hidden="true"></i>
                          {request.deliveryAddress || "Delivery address not set"}
                        </p>
                      ) : (
                        <p className="my-request-meta">
                          <i className="bi bi-geo-alt" aria-hidden="true"></i>
                          {request.pickupAddress || request.pickupArea || "Pickup address not set"}
                        </p>
                      )}

                      {delivery && onActiveTab && (
                        <p className="my-request-meta my-request-volunteer">
                          <i className="bi bi-bicycle" aria-hidden="true"></i>
                          {request.volunteerName
                            ? `Volunteer: ${request.volunteerName}`
                            : "Volunteer assigned"}
                        </p>
                      )}

                      {showProgress && (
                        <ol className="my-request-progress" aria-label="Request progress">
                          {steps.map((step) => (
                            <li
                              key={step.key}
                              className={`my-request-step my-request-step--${step.state}`}
                            >
                              <span className="my-request-step-dot" aria-hidden="true">
                                {step.state === "done" || step.complete ? (
                                  <i className="bi bi-check-lg"></i>
                                ) : null}
                              </span>
                              <span className="my-request-step-label">{step.label}</span>
                            </li>
                          ))}
                        </ol>
                      )}

                      {/* The route belongs under the tracker, not hidden in a
                          dialog: this is the map the recipient acts on. It
                          mounts only as the card nears the viewport. */}
                      {showRouteMap && (
                        <LazyMount className="my-request-map">
                          <PickupRouteMap
                            request={request}
                            variant="inline"
                            onEnlarge={() =>
                              delivery
                                ? setSelectedRequest(request)
                                : setPickupRouteRequest(request)
                            }
                          />
                        </LazyMount>
                      )}

                      {cardError && (
                        <p className="my-request-error" role="alert">
                          {cardError}
                        </p>
                      )}

                      {recipientCanCancel(request.status) && (
                        <button
                          type="button"
                          className="my-request-cancel"
                          onClick={(event) => {
                            event.stopPropagation();
                            handleCancel(request);
                          }}
                          disabled={busyId === request.id}
                        >
                          {busyId === request.id ? "Cancelling..." : "Cancel request"}
                        </button>
                      )}

                      {!recipientCanCancel(request.status) &&
                        isCancellationLocked(request.status) && (
                          <p className="my-request-locked">
                            This order can no longer be cancelled.
                          </p>
                        )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      )}

      {selectedRequest && (
        <OrderTrackDialog
          request={selectedRequest}
          profile={profile}
          onClose={() => setSelectedRequest(null)}
          onNavigate={onNavigate}
        />
      )}

      {pickupRouteRequest && (
        <PickupRouteDialog
          request={pickupRouteRequest}
          onClose={() => setPickupRouteRequest(null)}
        />
      )}
    </main>
  );
}
