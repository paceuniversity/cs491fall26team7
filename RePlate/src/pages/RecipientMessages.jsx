import { useEffect, useRef, useState } from "react";
import { COMMUNICATION_PROMPTS } from "../domain/communicationPrompts";
import { friendlyError } from "../domain/userErrors";
import {
  getRecipientActiveDeliveries,
  sendCommunicationPrompt,
} from "../services/communicationService";
import "./RecipientMessages.css";

export default function RecipientMessages({ profile }) {
  const [deliveries, setDeliveries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sendingKey, setSendingKey] = useState("");
  const [refreshCount, setRefreshCount] = useState(0);
  const sendingRef = useRef(false);

  const userId = profile?.uid;
  const role = profile?.role;

  useEffect(() => {
    let active = true;

    async function loadDeliveries() {
      if (!userId || role !== "recipient") {
        if (active) setLoading(false);
        return;
      }

      setLoading(true);
      setError("");
      try {
        const activeDeliveries = await getRecipientActiveDeliveries(userId);
        if (active) setDeliveries(activeDeliveries);
      } catch (loadError) {
        if (active) {
          setError(
            friendlyError(
              loadError,
              "Your deliveries could not be loaded. Check your connection and try again.",
            ),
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
  }, [refreshCount, role, userId]);

  async function handleSend(delivery, prompt) {
    if (sendingRef.current) return;
    sendingRef.current = true;
    setSendingKey(`${delivery.id}:${prompt.id}`);
    setError("");
    setNotice("");

    try {
      await sendCommunicationPrompt(delivery.id, userId, prompt.id);
      setNotice(`${prompt.label} was sent to your volunteer.`);
    } catch (sendError) {
      setError(
        friendlyError(
          sendError,
          "That message could not be sent. Please try again.",
        ),
      );
    } finally {
      sendingRef.current = false;
      setSendingKey("");
    }
  }

  if (!profile || role !== "recipient") {
    return (
      <main className="recipient-messages">
        <h1>Delivery messages</h1>
        <p role="alert">
          Sign in with a recipient account to message your volunteer.
        </p>
      </main>
    );
  }

  return (
    <main className="recipient-messages">
      <div className="messages-heading">
        <div>
          <h1>Delivery messages</h1>
          <p>Send a preset message to the volunteer assigned to your delivery.</p>
        </div>
        <button type="button" onClick={() => setRefreshCount((count) => count + 1)}>
          Refresh
        </button>
      </div>

      {loading && <p role="status">Loading your deliveries...</p>}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}

      {!loading && !error && deliveries.length === 0 && (
        <p>
          You can send a message after a volunteer accepts your delivery.
        </p>
      )}

      <div className="message-grid">
        {deliveries.map((delivery) => (
          <article className="message-card" key={delivery.id}>
            <h2>{delivery.foodSummary || "Food delivery"}</h2>
            <p>
              Volunteer assigned for {delivery.deliveryArea || "your delivery area"}.
            </p>
            <div className="prompt-list">
              {COMMUNICATION_PROMPTS.map((prompt) => {
                const key = `${delivery.id}:${prompt.id}`;
                return (
                  <button
                    key={prompt.id}
                    type="button"
                    disabled={Boolean(sendingKey)}
                    onClick={() => handleSend(delivery, prompt)}
                  >
                    {sendingKey === key ? "Sending..." : prompt.label}
                  </button>
                );
              })}
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}
