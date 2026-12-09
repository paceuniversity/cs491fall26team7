import { useEffect, useRef, useState } from "react";
import {
  confirmationMessage,
  confirmationTime,
  findNewConfirmations,
  getConfirmedDonations,
} from "../domain/donationConfirmation";
import { requestStatusLabel } from "../domain/requests";
import "./DonationConfirmations.css";

// US17: shows businesses when their donations are picked up or delivered.
// `requests` comes from the Business Dashboard's live request subscription.
export default function DonationConfirmations({ requests = [] }) {
  const [notices, setNotices] = useState([]);
  const previousRef = useRef(null);

  // Live notice when a request becomes picked up / delivered / completed.
  // The first load only sets the starting point, so old donations don't pop up.
  useEffect(() => {
    if (previousRef.current !== null) {
      const fresh = findNewConfirmations(previousRef.current, requests);
      if (fresh.length > 0) {
        setNotices((current) => [
          ...fresh.map((request) => ({
            id: `${request.id}-${request.status}`,
            text: confirmationMessage(request),
          })),
          ...current,
        ]);
      }
    }
    previousRef.current = requests;
  }, [requests]);

  function dismiss(id) {
    setNotices((current) => current.filter((notice) => notice.id !== id));
  }

  const confirmed = getConfirmedDonations(requests);

  return (
    <section className="donation-confirmations" aria-labelledby="donation-confirmations-title">
      <div role="status" aria-live="polite" className="donation-notices">
        {notices.map((notice) => (
          <div className="donation-notice" key={notice.id}>
            <i className="bi bi-check-circle-fill" aria-hidden="true"></i>
            <span>{notice.text}</span>
            <button
              type="button"
              className="donation-notice-close"
              aria-label="Dismiss notification"
              onClick={() => dismiss(notice.id)}
            >
              <span aria-hidden="true">&times;</span>
            </button>
          </div>
        ))}
      </div>

      <h2 id="donation-confirmations-title">Donation confirmations</h2>

      {confirmed.length === 0 ? (
        <p className="donation-empty">
          No donations have been picked up or delivered yet. You'll see a
          confirmation here as soon as one is.
        </p>
      ) : (
        <ul className="donation-list">
          {confirmed.map((request) => {
            const time = confirmationTime(request);
            return (
              <li className="donation-item" key={request.id}>
                <span className={`donation-badge donation-badge--${request.status}`}>
                  {requestStatusLabel(request.status)}
                </span>
                <p className="donation-text">{confirmationMessage(request)}</p>
                {time && (
                  <p className="donation-time">
                    <time dateTime={time.toISOString()}>
                      {time.toLocaleString("en-US", {
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </time>
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}