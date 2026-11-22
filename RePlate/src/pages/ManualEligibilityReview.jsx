import { useEffect, useState } from "react";
import {
  collection,
  getDocs,
  doc,
  updateDoc,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../firebase";
import "./ManualEligibilityReview.css";

export default function ManualEligibilityReview() {
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    async function fetchApplications() {
      try {
        const snapshot = await getDocs(collection(db, "users"));

        const pendingUsers = snapshot.docs
          .map((userDoc) => ({
            id: userDoc.id,
            ...userDoc.data(),
          }))
          .filter(
            (user) =>
              user.role === "recipient" &&
              user.eligibility?.status === "pending-review",
          );

        setApplications(pendingUsers);
      } catch (err) {
        console.error("Error fetching applications:", err);
        setError("Unable to load eligibility applications.");
      } finally {
        setLoading(false);
      }
    }

    fetchApplications();
  }, []);

  async function handleDecision(userId, decision) {
    setProcessingId(userId);
    setError("");
    setSuccess("");

    try {
      const userRef = doc(db, "users", userId);

      await updateDoc(userRef, {
        "eligibility.status": decision,
        "eligibility.reviewedAt": serverTimestamp(),
      });

      setApplications((previous) =>
        previous.filter((user) => user.id !== userId),
      );

      setSuccess(
        decision === "verified"
          ? "Application approved successfully."
          : "Application rejected successfully.",
      );
    } catch (err) {
      console.error("Error reviewing application:", err);
      setError("Unable to update the application.");
    } finally {
      setProcessingId(null);
    }
  }

  return (
    <section className="manual-review-section">
      <div className="manual-review-header">
        <h2>Manual Eligibility Review</h2>
        <p>
          Review pending recipient applications and make eligibility decisions.
        </p>
      </div>

      {loading && <p>Loading applications...</p>}

      {error && (
        <p className="review-error" role="alert">
          {error}
        </p>
      )}

      {success && (
        <p className="review-success" role="status">
          {success}
        </p>
      )}

      {!loading && applications.length === 0 && (
        <p className="no-applications">No pending eligibility applications.</p>
      )}

      <div className="review-list">
        {applications.map((user) => (
          <div className="review-card" key={user.id}>
            <div className="review-card-header">
              <h3>{user.name || "Unnamed recipient"}</h3>
              <span className="review-badge">Pending Review</span>
            </div>

            <p>
              <strong>Email:</strong> {user.email}
            </p>

            <p>
              <strong>Role:</strong> {user.role}
            </p>

            <p>
              <strong>Eligibility Status:</strong> {user.eligibility?.status}
            </p>

            <div className="review-actions">
              <button
                type="button"
                className="approve-button"
                disabled={processingId !== null}
                onClick={() => handleDecision(user.id, "verified")}
              >
                {processingId === user.id ? "Processing..." : "Approve"}
              </button>

              <button
                type="button"
                className="reject-button"
                disabled={processingId !== null}
                onClick={() => handleDecision(user.id, "not-eligible")}
              >
                Reject
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
