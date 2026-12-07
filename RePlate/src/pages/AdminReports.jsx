import { useState, useEffect } from "react";
import { collection, query, orderBy, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";
import "./AdminReports.css";

const categoryLabels = {
  theft: "Theft or Missing Food",
  misuse: "Misuse or Misconduct",
  food_safety: "Food Safety Concern",
  delivery: "Delivery Concern",
  inaccurate_listing: "Inaccurate Listing",
  other: "Other",
};

function AdminReports() {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");

  useEffect(() => {
    const reportsQuery = query(
      collection(db, "reports"),
      orderBy("createdAt", "desc"),
    );

    const unsubscribe = onSnapshot(
      reportsQuery,
      (snapshot) => {
        const reportList = snapshot.docs.map((reportDoc) => ({
          ...reportDoc.data(),
          id: reportDoc.id,
        }));

        setReports(reportList);
        setError("");
        setLoading(false);
      },
      (err) => {
        console.error("Error loading reports:", err);
        setReports([]);
        setError("Unable to load incident reports.");
        setLoading(false);
      },
    );

    return unsubscribe;
  }, []);

  const filteredReports = reports.filter(
    (report) => categoryFilter === "all" || report.category === categoryFilter,
  );

  const pendingReports = reports.filter(
    (report) => report.status === "pending",
  );

  return (
    <section className="admin-content-card">
      <h2>Incident Reports</h2>

      <p>View issues reported by recipients, businesses, and volunteers.</p>

      <div className="incident-stats">
        <div className="incident-stat">
          <i className="bi bi-flag"></i>
          <h3>Total Reports</h3>
          <strong>{reports.length}</strong>
        </div>

        <div className="incident-stat">
          <i className="bi bi-clock-history"></i>
          <h3>Pending Reports</h3>
          <strong>{pendingReports.length}</strong>
        </div>
      </div>

      <div className="incident-filter">
        <label htmlFor="categoryFilter">Filter by Category</label>

        <select
          id="categoryFilter"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
        >
          <option value="all">All Categories</option>

          {Object.entries(categoryLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <p className="admin-error" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <p>Loading incident reports...</p>
      ) : error ? null : (
        <div className="incident-list">
          {filteredReports.length === 0 && <p>No incident reports found.</p>}

          {filteredReports.map((report) => (
            <article className="incident-card" key={report.id}>
              <div className="incident-card-header">
                <h3>{categoryLabels[report.category] || report.category}</h3>

                <span className="incident-status">
                  {report.status || "pending"}
                </span>
              </div>

              <div className="incident-details">
                <p>
                  <strong>Reported by:</strong> {report.reporterRole}
                </p>

                <p>
                  <strong>Reporter ID:</strong> {report.reporterId}
                </p>

                <p>
                  <strong>Report ID:</strong> {report.id}
                </p>

                <p>
                  <strong>Reference ID:</strong>{" "}
                  {report.referenceId || "Not provided"}
                </p>

                <p>
                  <strong>Submitted:</strong>{" "}
                  {report.createdAt?.toDate().toLocaleString() ||
                    "Processing..."}
                </p>
              </div>

              <div className="incident-description">
                <strong>Description</strong>
                <p>{report.description}</p>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

export default AdminReports;
