import { useEffect, useState } from "react";
import {
  DELIVERY_STATUS,
  deliveryStatusLabel,
  getNextDeliveryStatus,
  isApprovedVolunteer,
} from "../domain/delivery";
import {
  acceptDeliveryRequest,
  getAssignedDeliveries,
  getAvailableDeliveryOpportunities,
  updateDeliveryStatus,
} from "../services/deliveryService";
import "./VolunteerDeliveries.css";

function formatPickupTime(value) {
  if (!value) return "Not provided";

  const date = typeof value.toDate === "function" ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);

  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export default function VolunteerDeliveries({ profile }) {
  const [opportunities, setOpportunities] = useState([]);
  const [assignedDeliveries, setAssignedDeliveries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [acceptingId, setAcceptingId] = useState("");
  const [updatingId, setUpdatingId] = useState("");
  const [refreshCount, setRefreshCount] = useState(0);

  const userId = profile?.uid;
  const role = profile?.role;
  const approvalStatus = profile?.status;
  const volunteerArea = profile?.area ?? "";

  useEffect(() => {
    let active = true;

    async function loadOpportunities() {
      if (!userId || role !== "volunteer" || approvalStatus !== "approved") {
        if (active) setLoading(false);
        return;
      }

      setLoading(true);
      setError("");
      try {
        const [availableDeliveries, volunteerDeliveries] = await Promise.all([
          getAvailableDeliveryOpportunities(volunteerArea),
          getAssignedDeliveries(userId),
        ]);
        if (active) {
          setOpportunities(availableDeliveries);
          setAssignedDeliveries(volunteerDeliveries);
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

    loadOpportunities();
    return () => {
      active = false;
    };
  }, [approvalStatus, refreshCount, role, userId, volunteerArea]);

  async function handleAccept(delivery) {
    setAcceptingId(delivery.id);
    setError("");
    setMessage("");

    try {
      const acceptedDelivery = await acceptDeliveryRequest(delivery.id, userId);
      setOpportunities((currentOpportunities) =>
        currentOpportunities.filter(
          (opportunity) => opportunity.id !== delivery.id,
        ),
      );
      setAssignedDeliveries((currentDeliveries) => [
        ...currentDeliveries,
        acceptedDelivery,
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
      } else {
        setAssignedDeliveries((currentDeliveries) =>
          currentDeliveries.map((assignedDelivery) =>
            assignedDelivery.id === delivery.id
              ? updatedDelivery
              : assignedDelivery,
          ),
        );
      }

      setMessage(
        `${delivery.foodSummary || "The delivery"} is now ${deliveryStatusLabel(nextStatus).toLocaleLowerCase()}.`,
      );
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

  return (
    <main className="volunteer-deliveries">
      <div className="deliveries-heading">
        <div>
          <h1>Volunteer delivery opportunities</h1>
          <p>
            Available deliveries near{" "}
            <strong>{volunteerArea || "your service area"}</strong>.
          </p>
        </div>
        <button type="button" onClick={() => setRefreshCount((count) => count + 1)}>
          Refresh
        </button>
      </div>

      {loading && <p role="status">Loading available deliveries...</p>}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}

      <section aria-labelledby="assigned-deliveries-title">
        <h2 id="assigned-deliveries-title">My assigned deliveries</h2>
        {!loading && !error && assignedDeliveries.length === 0 && (
          <p>You do not have an active assigned delivery.</p>
        )}

        <div className="delivery-grid">
          {assignedDeliveries.map((delivery) => {
            const nextStatus = getNextDeliveryStatus(delivery.status);
            return (
              <article className="delivery-card" key={delivery.id}>
                <h3>{delivery.foodSummary || "Food delivery"}</h3>
                <p className="delivery-status">
                  Status: {deliveryStatusLabel(delivery.status)}
                </p>
                <dl>
                  <div>
                    <dt>Pickup area</dt>
                    <dd>{delivery.pickupArea || "Not provided"}</dd>
                  </div>
                  <div>
                    <dt>Delivery area</dt>
                    <dd>{delivery.deliveryArea || "Not provided"}</dd>
                  </div>
                </dl>
                {nextStatus && (
                  <button
                    type="button"
                    disabled={Boolean(updatingId)}
                    onClick={() => handleStatusUpdate(delivery)}
                  >
                    {updatingId === delivery.id
                      ? "Updating..."
                      : nextStatus === DELIVERY_STATUS.PICKED_UP
                        ? "Mark as picked up"
                        : "Mark as delivered"}
                  </button>
                )}
              </article>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="available-deliveries-title">
        <h2 id="available-deliveries-title">Available deliveries</h2>
      {!loading && !error && opportunities.length === 0 && (
        <p role="status">
          There are no available delivery opportunities in your area right now.
        </p>
      )}

      <div className="delivery-grid" aria-label="Available deliveries">
        {opportunities.map((delivery) => (
          <article className="delivery-card" key={delivery.id}>
            <h2>{delivery.foodSummary || "Food delivery"}</h2>
            <dl>
              <div>
                <dt>Quantity</dt>
                <dd>{delivery.quantity || "Not provided"}</dd>
              </div>
              <div>
                <dt>Pickup area</dt>
                <dd>{delivery.pickupArea || "Not provided"}</dd>
              </div>
              <div>
                <dt>Delivery area</dt>
                <dd>{delivery.deliveryArea || "Not provided"}</dd>
              </div>
              <div>
                <dt>Pickup time</dt>
                <dd>{formatPickupTime(delivery.pickupWindowStart)}</dd>
              </div>
            </dl>
            <button
              type="button"
              disabled={Boolean(acceptingId)}
              onClick={() => handleAccept(delivery)}
            >
              {acceptingId === delivery.id ? "Accepting..." : "Accept delivery"}
            </button>
          </article>
        ))}
      </div>
      </section>
    </main>
  );
}
