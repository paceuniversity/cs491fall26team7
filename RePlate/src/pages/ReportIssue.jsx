import { useState } from "react";
import { collection, addDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "../firebase";
import { reportCategoriesFor } from "../domain/reportCategories";
import "./ReportIssue.css";

function ReportIssue({ profile, setPage }) {
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [referenceId, setReferenceId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const allowedRoles = ["recipient", "business", "volunteer"];
  const categories = reportCategoriesFor(profile?.role);
  const selectedCategory = categories.some((option) => option.id === category)
    ? category
    : "";

  async function handleSubmit(e) {
    e.preventDefault();

    setError("");
    setSuccess("");

    if (
      !auth.currentUser ||
      auth.currentUser.uid !== profile?.uid ||
      !allowedRoles.includes(profile?.role)
    ) {
      setError("You are not authorized to submit a report.");
      return;
    }

    if (!category || !description.trim()) {
      setError("Please complete all required fields.");
      return;
    }

    setLoading(true);

    try {
      await addDoc(collection(db, "reports"), {
        reporterId: auth.currentUser.uid,
        reporterRole: profile.role,
        category: category,
        description: description.trim(),
        referenceId: referenceId.trim(),
        status: "pending",
        createdAt: serverTimestamp(),
      });

      setSuccess(
        "Your report has been submitted successfully. An administrator will review it.",
      );

      setCategory("");
      setDescription("");
      setReferenceId("");
    } catch (err) {
      console.error("Error submitting report:", err);
      setError("Unable to submit your report. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  if (!profile || !allowedRoles.includes(profile.role)) {
    return (
      <div className="report-container">
        <h1>Report an Issue</h1>
        <p>
          You must be signed in with an eligible account to submit a report.
        </p>

        <button className="report-submit" onClick={() => setPage("home")}>
          Return Home
        </button>
      </div>
    );
  }

  return (
    <div className="report-container">
      <div className="report-header">
        <i className="bi bi-exclamation-triangle"></i>
        <h1>Report an Issue</h1>

        <p>
          Help us maintain a safe and reliable food-sharing community. Please
          provide details about the issue you experienced.
        </p>
      </div>

      {error && (
        <div className="report-error" role="alert">
          {error}
        </div>
      )}

      {success && (
        <div className="report-success" role="status">
          {success}
        </div>
      )}

      <form className="report-form" onSubmit={handleSubmit}>
        <label htmlFor="category">Report Category *</label>

        <select
          id="category"
          value={selectedCategory}
          onChange={(e) => setCategory(e.target.value)}
          required
        >
          <option value="">Select a category</option>
          {categories.map((option) => (
            <option key={option.id} value={option.id} title={option.description}>
              {option.label}
            </option>
          ))}
        </select>

        <label htmlFor="referenceId">
          Listing, Request, or Delivery ID (Optional)
        </label>

        <input
          id="referenceId"
          type="text"
          placeholder="Enter a reference ID if available"
          value={referenceId}
          maxLength={200}
          onChange={(e) => setReferenceId(e.target.value)}
        />

        <label htmlFor="description">Description *</label>

        <textarea
          id="description"
          placeholder="Please describe what happened..."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={6}
          maxLength={2000}
          required
        />

        <small className="report-character-count">
          {description.length}/2000 characters
        </small>

        <p className="report-privacy">
          <i className="bi bi-shield-lock"></i> Your report will be reviewed by
          authorized administrators.
        </p>

        <button type="submit" className="report-submit" disabled={loading}>
          {loading ? "Submitting..." : "Submit Report"}
        </button>

        <button
          type="button"
          className="report-cancel"
          onClick={() => setPage("home")}
        >
          Return Home
        </button>
      </form>
    </div>
  );
}

export default ReportIssue;
