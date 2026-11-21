import { useEffect, useState } from "react";
import { isApprovedVolunteer } from "../domain/delivery";
import {
  acceptDeliveryRequest,
  getAvailableDeliveryOpportunities,
} from "../services/deliveryService";
import "../Styles/VolunteerDeliveries.css";

function formatPickupTime(value) {
  if (!value) return "Not provided";

  const date =
    typeof value.toDate === "function" ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);

  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export default function VolunteerDeliveries({ profile }) {
  const [opportunities, setOpportunities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [acceptingId, setAcceptingId] = useState("");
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
        const availableDeliveries =
          await getAvailableDeliveryOpportunities(volunteerArea);
        if (active) setOpportunities(availableDeliveries);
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
      await acceptDeliveryRequest(delivery.id, userId);
      setOpportunities((currentOpportunities) =>
        currentOpportunities.filter(
          (opportunity) => opportunity.id !== delivery.id,
        ),
      );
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
        <button
          type="button"
          onClick={() => setRefreshCount((count) => count + 1)}
        >
          Refresh
        </button>
      </div>

      {loading && <p role="status">Loading available deliveries...</p>}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}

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
    </main>
  );
}
