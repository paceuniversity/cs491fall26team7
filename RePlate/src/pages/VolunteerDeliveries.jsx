import { lazy, Suspense, useEffect, useState } from "react";
import {
  DELIVERY_STATUS,
  deliveryStatusLabel,
  getDropoffCoordinates,
  getNextDeliveryStatus,
  getPickupCoordinates,
  hasKnownArea,
  isApprovedVolunteer,
} from "../domain/delivery";
import {
  acceptDeliveryRequest,
  getAssignedDeliveries,
  getAvailableDeliveryOpportunities,
  getCompletedDeliveries,
  updateDeliveryStatus,
} from "../services/deliveryService";
import "./VolunteerDeliveries.css";
import AccountMenu from "../components/AccountMenu";
import { auth } from "../firebase";

// Leaflet only loads when a card actually has coordinates, so the map bundle
// never reaches jsdom or users whose deliveries have no pin data.
const DeliveryRouteMap = lazy(() =>
  import("../components/DeliveryRouteMap.jsx"),
);

const PROGRESS_STEPS = [
  { status: DELIVERY_STATUS.ACCEPTED, label: "Accepted" },
  { status: DELIVERY_STATUS.PICKED_UP, label: "Picked up" },
  { status: DELIVERY_STATUS.DELIVERED, label: "Delivered" },
];

function formatPickupTime(value) {
  if (!value) return "Not provided";

  const date = typeof value.toDate === "function" ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);

  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formatPickupWindow(start, end) {
  if (!start && !end) return "Not provided";
  if (!end) return formatPickupTime(start);
  return `${formatPickupTime(start)} to ${formatPickupTime(end)}`;
}

function businessNameOf(delivery) {
  return delivery.businessName || delivery.business || "";
}

function pickupAddressOf(delivery) {
  return delivery.pickupAddress || delivery.pickupArea || "";
}

function dropoffAddressOf(delivery) {
  return delivery.deliveryAddress || delivery.deliveryArea || "";
}

function descriptionOf(delivery) {
  const description =
    delivery.description || delivery.foodDescription || delivery.notes || "";
  return typeof description === "string" ? description.trim() : "";
}

// Explains why a delivery with no area data reached this volunteer's list.
function DeliveryAreaNote({ delivery }) {
  if (hasKnownArea(delivery)) return null;

  return (
    <p className="delivery-area-note">
      <i className="bi bi-info-circle" aria-hidden="true"></i>
      <span>Area not specified</span>
    </p>
  );
}

function buildDirectionsUrl(pickupAddress, dropoffAddress) {
  if (!pickupAddress || !dropoffAddress) return "";

  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(pickupAddress)}&destination=${encodeURIComponent(dropoffAddress)}`;
}

function DeliveryProgress({ status }) {
  const currentIndex = PROGRESS_STEPS.findIndex((step) => step.status === status);

  return (
    <ol className="delivery-progress" aria-label="Delivery progress">
      {PROGRESS_STEPS.map((step, index) => {
        const isDone = currentIndex > index;
        const isCurrent = currentIndex === index;
        const stateClass = isDone
          ? " delivery-progress-step--done"
          : isCurrent
            ? " delivery-progress-step--current"
            : "";

        return (
          <li
            key={step.status}
            className={`delivery-progress-step${stateClass}`}
            aria-current={isCurrent ? "step" : undefined}
          >
            <span className="delivery-progress-dot" aria-hidden="true">
              {isDone ? <i className="bi bi-check-lg"></i> : index + 1}
            </span>
            <span className="delivery-progress-label">{step.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function DeliveryRoute({ delivery }) {
  const businessName = businessNameOf(delivery);
  const pickupAddress = pickupAddressOf(delivery);
  const dropoffAddress = dropoffAddressOf(delivery);
  const directionsUrl = buildDirectionsUrl(pickupAddress, dropoffAddress);

  return (
    <div className="delivery-route">
      <div className="delivery-stop">
        <span className="delivery-stop-icon" aria-hidden="true">
          <i className="bi bi-shop"></i>
        </span>
        <div className="delivery-stop-body">
          <p className="delivery-stop-label">Pickup</p>
          <p className="delivery-stop-value">{pickupAddress || "Not provided"}</p>
          {businessName && <p className="delivery-stop-sub">{businessName}</p>}
        </div>
      </div>

      <span className="delivery-route-connector" aria-hidden="true"></span>

      <div className="delivery-stop">
        <span
          className="delivery-stop-icon delivery-stop-icon--dropoff"
          aria-hidden="true"
        >
          <i className="bi bi-geo-alt"></i>
        </span>
        <div className="delivery-stop-body">
          <p className="delivery-stop-label">Drop-off</p>
          <p className="delivery-stop-value">
            {dropoffAddress || "Not provided"}
          </p>
        </div>
      </div>

      {directionsUrl && (
        <a
          className="delivery-directions"
          href={directionsUrl}
          target="_blank"
          rel="noreferrer"
        >
          <i className="bi bi-box-arrow-up-right" aria-hidden="true"></i>
          Open in Maps
        </a>
      )}
    </div>
  );
}

function DeliveryMap({ delivery }) {
  const pickup = getPickupCoordinates(delivery);
  const dropoff = getDropoffCoordinates(delivery);

  if (!pickup && !dropoff) return null;

  return (
    <Suspense fallback={null}>
      <DeliveryRouteMap
        pickup={pickup}
        dropoff={dropoff}
        title={`Delivery route for ${delivery.foodSummary || "this delivery"}`}
      />
    </Suspense>
  );
}

export default function VolunteerDeliveries({ profile, onNavigate = () => {} }) {
  const [opportunities, setOpportunities] = useState([]);
  const [assignedDeliveries, setAssignedDeliveries] = useState([]);
  const [completedDeliveries, setCompletedDeliveries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [acceptingId, setAcceptingId] = useState("");
  const [updatingId, setUpdatingId] = useState("");
  const [refreshCount, setRefreshCount] = useState(0);
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);

  const userId = profile?.uid;
  const role = profile?.role;
  const approvalStatus = profile?.status;
  const volunteerArea = profile?.area ?? "";
  const volunteerName = profile?.name?.trim() ?? "";
  const firstName = volunteerName ? volunteerName.split(/\s+/)[0] : "volunteer";

  useEffect(() => {
    let active = true;

    async function loadDeliveries() {
      if (!userId || role !== "volunteer" || approvalStatus !== "approved") {
        if (active) setLoading(false);
        return;
      }

      setLoading(true);
      setError("");
      try {
        const [available, assigned, completed] = await Promise.all([
          getAvailableDeliveryOpportunities(volunteerArea),
          getAssignedDeliveries(userId),
          getCompletedDeliveries(userId),
        ]);
        if (active) {
          setOpportunities(available);
          setAssignedDeliveries(assigned);
          setCompletedDeliveries(completed);
        }
      } catch {
        if (active) {
          setError(
            "Delivery opportunities could not be loaded. Check your connection and try again.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadDeliveries();
    return () => {
      active = false;
    };
  }, [approvalStatus, refreshCount, role, userId, volunteerArea]);

  async function handleAccept(delivery) {
    setAcceptingId(delivery.id);
    setError("");
    setMessage("");

    try {
      const acceptedDelivery = await acceptDeliveryRequest(delivery.id, userId, {
        volunteerName,
      });
      setOpportunities((currentOpportunities) =>
        currentOpportunities.filter(
          (opportunity) => opportunity.id !== delivery.id,
        ),
      );
      setAssignedDeliveries((currentDeliveries) => [
        acceptedDelivery,
        ...currentDeliveries,
      ]);
      setMessage(
        `${delivery.foodSummary || "The delivery"} was added to your assigned deliveries.`,
      );
    } catch (acceptError) {
      setError(
        acceptError.message ||
          "This delivery could not be accepted. Refresh and try again.",
      );
    } finally {
      setAcceptingId("");
    }
  }

  async function handleStatusUpdate(delivery) {
    const nextStatus = getNextDeliveryStatus(delivery.status);
    if (!nextStatus) return;

    setUpdatingId(delivery.id);
    setError("");
    setMessage("");

    try {
      const updatedDelivery = await updateDeliveryStatus(
        delivery.id,
        userId,
        nextStatus,
      );

      if (nextStatus === DELIVERY_STATUS.DELIVERED) {
        setAssignedDeliveries((currentDeliveries) =>
          currentDeliveries.filter(
            (assignedDelivery) => assignedDelivery.id !== delivery.id,
          ),
        );
        setCompletedDeliveries((currentCompleted) => [
          updatedDelivery,
          ...currentCompleted.filter(
            (completedDelivery) => completedDelivery.id !== delivery.id,
          ),
        ]);
        setMessage(
          `${delivery.foodSummary || "The delivery"} is now delivered.`,
        );
      } else {
        setAssignedDeliveries((currentDeliveries) =>
          currentDeliveries.map((assignedDelivery) =>
            assignedDelivery.id === delivery.id
              ? updatedDelivery
              : assignedDelivery,
          ),
        );
        setMessage(
          `${delivery.foodSummary || "The delivery"} is now ${deliveryStatusLabel(nextStatus).toLocaleLowerCase()}.`,
        );
      }
    } catch (statusError) {
      setError(
        statusError.message ||
          "The delivery status could not be updated. Refresh and try again.",
      );
    } finally {
      setUpdatingId("");
    }
  }

  if (!profile || role !== "volunteer") {
    return (
      <main className="volunteer-deliveries">
        <h1>Volunteer delivery opportunities</h1>
        <p role="alert">
          Sign in with a volunteer account to view delivery opportunities.
        </p>
      </main>
    );
  }

  if (!isApprovedVolunteer(profile)) {
    return (
      <main className="volunteer-deliveries">
        <h1>Volunteer delivery opportunities</h1>
        <p role="status">
          Your volunteer account must be approved before you can view delivery
          opportunities.
        </p>
      </main>
    );
  }

  const pickedUpCount = assignedDeliveries.filter(
    (delivery) => delivery.status === DELIVERY_STATUS.PICKED_UP,
  ).length;
  const recentCompleted = completedDeliveries.slice(0, 3);

  return (
    <main className="volunteer-deliveries">
      <header className="delivery-hero">
        <div className="delivery-hero-main">
          <p className="delivery-hero-eyebrow">RePlate volunteer</p>
          <h1>Welcome back, {firstName}</h1>
          <p className="delivery-hero-sub">
            {volunteerArea ? (
              <>
                Delivering in <strong>{volunteerArea}</strong>. Pick up surplus
                food and bring it to neighbors who need it.
              </>
            ) : (
              "Pick up surplus food and bring it to neighbors who need it."
            )}
          </p>
        </div>

        <div className="delivery-hero-actions">
          <span className="delivery-chip">
            <i className="bi bi-check-circle-fill" aria-hidden="true"></i>
            Approved volunteer
          </span>
          <button
            type="button"
            className="delivery-refresh"
            onClick={() => setRefreshCount((count) => count + 1)}
            disabled={loading}
          >
            <i className="bi bi-arrow-clockwise" aria-hidden="true"></i>
            {loading ? "Refreshing..." : "Refresh"}
          </button>
          <button
            type="button"
            className="delivery-account-button"
            aria-label="Account menu"
            aria-haspopup="dialog"
            aria-expanded={isAccountMenuOpen}
            onClick={() => setIsAccountMenuOpen(true)}
          >
            <i className="bi bi-person-circle" aria-hidden="true"></i>
          </button>
        </div>
      </header>

      {isAccountMenuOpen && (
        <AccountMenu
          user={auth.currentUser}
          profile={profile}
          role="volunteer"
          onClose={() => setIsAccountMenuOpen(false)}
          onNavigate={onNavigate}
        />
      )}

      {loading && <p role="status">Loading available deliveries...</p>}
      {error && (
        <p className="delivery-alert" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="delivery-message" role="status" aria-live="polite">
          {message}
        </p>
      )}

      <section className="delivery-stats" aria-label="Delivery summary">
        <article className="delivery-stat">
          <span className="delivery-stat-icon" aria-hidden="true">
            <i className="bi bi-box-seam"></i>
          </span>
          <p className="delivery-stat-value">{opportunities.length}</p>
          <h2 className="delivery-stat-label">Available</h2>
          <p className="delivery-stat-hint">Ready to claim</p>
        </article>

        <article className="delivery-stat delivery-stat--accepted">
          <span className="delivery-stat-icon" aria-hidden="true">
            <i className="bi bi-bicycle"></i>
          </span>
          <p className="delivery-stat-value">{assignedDeliveries.length}</p>
          <h2 className="delivery-stat-label">Accepted</h2>
          <p className="delivery-stat-hint">
            {pickedUpCount > 0
              ? `${pickedUpCount} picked up`
              : "None picked up yet"}
          </p>
        </article>

        <article className="delivery-stat delivery-stat--completed">
          <span className="delivery-stat-icon" aria-hidden="true">
            <i className="bi bi-check2-circle"></i>
          </span>
          <p className="delivery-stat-value">{completedDeliveries.length}</p>
          <h2 className="delivery-stat-label">Completed</h2>
          <p className="delivery-stat-hint">Delivered by you</p>
        </article>
      </section>

      <section aria-labelledby="assigned-deliveries-title">
        <h2 id="assigned-deliveries-title">My deliveries</h2>
        {!loading && !error && assignedDeliveries.length === 0 && (
          <p className="delivery-empty">
            You do not have an active assigned delivery.
          </p>
        )}

        <div className="delivery-grid">
          {assignedDeliveries.map((delivery) => {
            const nextStatus = getNextDeliveryStatus(delivery.status);

            return (
              <article
                className="delivery-card delivery-card--assigned"
                key={delivery.id}
              >
                <div className="delivery-card-head">
                  <div>
                    {businessNameOf(delivery) && (
                      <p className="delivery-eyebrow">
                        {businessNameOf(delivery)}
                      </p>
                    )}
                    <h3>{delivery.foodSummary || "Food delivery"}</h3>
                    {delivery.quantity != null && (
                      <p className="delivery-meta">
                        <span className="quantity-label">Quantity</span>
                        <span className="quantity-value">
                          {delivery.quantity}
                        </span>
                      </p>
                    )}
                  </div>
                  <span className="delivery-status">
                    Status: {deliveryStatusLabel(delivery.status)}
                  </span>
                </div>

                <DeliveryProgress status={delivery.status} />

                <DeliveryRoute delivery={delivery} />

                <DeliveryAreaNote delivery={delivery} />

                <p className="delivery-time-row">
                  <i className="bi bi-clock-history" aria-hidden="true"></i>
                  <span>
                    Pickup window:{" "}
                    {formatPickupWindow(
                      delivery.pickupWindowStart,
                      delivery.pickupWindowEnd,
                    )}
                  </span>
                </p>
                {delivery.acceptedAt && (
                  <p className="delivery-time-row">
                    <i className="bi bi-check2" aria-hidden="true"></i>
                    <span>
                      Accepted {formatPickupTime(delivery.acceptedAt)}
                    </span>
                  </p>
                )}
                {delivery.pickedUpAt && (
                  <p className="delivery-time-row">
                    <i className="bi bi-bicycle" aria-hidden="true"></i>
                    <span>
                      Picked up {formatPickupTime(delivery.pickedUpAt)}
                    </span>
                  </p>
                )}

                <DeliveryMap delivery={delivery} />

                {nextStatus && (
                  <div className="delivery-actions">
                    <button
                      type="button"
                      className="delivery-primary"
                      disabled={Boolean(updatingId)}
                      onClick={() => handleStatusUpdate(delivery)}
                    >
                      {updatingId === delivery.id
                        ? "Updating..."
                        : nextStatus === DELIVERY_STATUS.PICKED_UP
                          ? "Mark as picked up"
                          : "Mark as delivered"}
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="available-deliveries-title">
        <h2 id="available-deliveries-title">Available deliveries</h2>
        {!loading && !error && opportunities.length === 0 && (
          <p className="delivery-empty" role="status">
            There are no available delivery opportunities in your area right
            now.
          </p>
        )}

        <div className="delivery-grid" aria-label="Available deliveries">
          {opportunities.map((delivery) => {
            const description = descriptionOf(delivery);

            return (
              <article className="delivery-card" key={delivery.id}>
                {businessNameOf(delivery) && (
                  <p className="delivery-eyebrow">
                    {businessNameOf(delivery)}
                  </p>
                )}
                <h3>{delivery.foodSummary || "Food delivery"}</h3>
                {description && (
                  <p className="delivery-description">{description}</p>
                )}

                {delivery.quantity != null && (
                  <p className="delivery-meta">
                    <span className="quantity-label">Quantity</span>
                    <span className="quantity-value">{delivery.quantity}</span>
                  </p>
                )}

                <DeliveryRoute delivery={delivery} />

                <DeliveryAreaNote delivery={delivery} />

                <p className="delivery-time-row">
                  <i className="bi bi-clock-history" aria-hidden="true"></i>
                  <span>
                    {formatPickupWindow(
                      delivery.pickupWindowStart,
                      delivery.pickupWindowEnd,
                    )}
                  </span>
                </p>

                <DeliveryMap delivery={delivery} />

                <div className="delivery-actions">
                  <button
                    type="button"
                    className="delivery-primary"
                    disabled={acceptingId === delivery.id}
                    onClick={() => handleAccept(delivery)}
                  >
                    {acceptingId === delivery.id
                      ? "Accepting..."
                      : "Accept delivery"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {recentCompleted.length > 0 && (
        <section aria-labelledby="completed-deliveries-title">
          <h2 id="completed-deliveries-title">Recently completed</h2>
          <ul className="delivery-recent">
            {recentCompleted.map((delivery) => (
              <li className="delivery-recent-row" key={delivery.id}>
                <span className="delivery-recent-icon" aria-hidden="true">
                  <i className="bi bi-check2-circle"></i>
                </span>
                <span className="delivery-recent-body">
                  <span className="delivery-recent-name">
                    {delivery.foodSummary || "Food delivery"}
                  </span>
                  <span className="delivery-recent-area">
                    {dropoffAddressOf(delivery) || "Drop-off not provided"}
                  </span>
                </span>
                <span className="delivery-recent-time">
                  {formatPickupTime(
                    delivery.deliveredAt ||
                      delivery.updatedAt ||
                      delivery.pickupWindowStart,
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
