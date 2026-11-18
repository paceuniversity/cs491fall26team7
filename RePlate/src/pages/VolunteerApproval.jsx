import { useEffect, useState } from "react";
import { getPendingVolunteers, setVolunteerStatus } from "../services/volunteerService";

// US24: administrators review volunteers who signed up (status "pending")
// and approve or reject them before they can accept deliveries.
export default function VolunteerApproval() {
  const [volunteers, setVolunteers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    let active = true;
    getPendingVolunteers()
      .then((list) => { if (active) setVolunteers(list); })
      .catch(() => { if (active) setError("Could not load volunteer applications. Please try again."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function decide(volunteer, status) {
    setBusyId(volunteer.uid);
    setError("");
    setMessage("");
    try {
      await setVolunteerStatus(volunteer.uid, status);
      setVolunteers((prev) => prev.filter((v) => v.uid !== volunteer.uid));
      setMessage(`${volunteer.name} was ${status}.`);
    } catch {
      setError("Could not update this volunteer. Please try again.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section aria-labelledby="volunteer-approval-title">
      <h2 id="volunteer-approval-title">Volunteer Applications</h2>

      {message && <p role="status">{message}</p>}
      {error && <p role="alert" className="error">{error}</p>}

      {loading && <p>Loading applications...</p>}

      {!loading && volunteers.length === 0 && !error && (
        <p>No volunteers are waiting for approval.</p>
      )}

      <ul>
        {volunteers.map((v) => (
          <li key={v.uid}>
            <h3>{v.name}</h3>
            <p>Email: {v.email}</p>
            <p>Phone: {v.phone}</p>
            <p>Delivery area: {v.area}</p>
            {v.createdAt?.toDate && (
              <p>Signed up: {v.createdAt.toDate().toLocaleDateString()}</p>
            )}

            <button
              type="button"
              onClick={() => decide(v, "approved")}
              disabled={busyId === v.uid}
              aria-label={`Approve ${v.name}`}
            >
              Approve
            </button>
            <button
              type="button"
              onClick={() => decide(v, "rejected")}
              disabled={busyId === v.uid}
              aria-label={`Reject ${v.name}`}
            >
              Reject
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}