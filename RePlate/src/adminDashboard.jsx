import { useState, useEffect } from "react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "./firebase";
import VolunteerApproval from "./pages/VolunteerApproval";
import ManualEligibilityReview from "./pages/ManualEligibilityReview";
import "./adminDashboard.css";

function AdminDashboard({ setPage }) {
  const [users, setUsers] = useState([]);
  const [activeTab, setActiveTab] = useState("overview");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function fetchUsers() {
      try {
        const snapshot = await getDocs(collection(db, "users"));

        const userList = snapshot.docs.map((userDoc) => ({
          id: userDoc.id,
          ...userDoc.data(),
        }));

        setUsers(userList);
      } catch (err) {
        console.error("Error fetching users:", err);
        setError("Unable to load user accounts.");
      } finally {
        setLoading(false);
      }
    }

    fetchUsers();
  }, []);

  const recipients = users.filter((user) => user.role === "recipient");

  const businesses = users.filter((user) => user.role === "business");

  const volunteers = users.filter((user) => user.role === "volunteer");

  const pendingEligibility = users.filter(
    (user) => user.eligibility?.status === "pending-review",
  );

  const filteredUsers = users.filter((user) => {
    const query = search.toLowerCase();

    return (
      (user.name || "").toLowerCase().includes(query) ||
      (user.email || "").toLowerCase().includes(query) ||
      (user.role || "").toLowerCase().includes(query)
    );
  });

  return (
    <div className="admin-layout">
      {/* SIDEBAR */}
      <aside className="admin-sidebar">
        <h2 className="admin-brand">
          Re<span>Plate</span>
        </h2>

        <p className="admin-sidebar-label">ADMINISTRATION</p>

        <nav className="admin-navigation">
          <button
            className={activeTab === "overview" ? "active" : ""}
            onClick={() => setActiveTab("overview")}
          >
            <i className="bi bi-grid"></i>
            Overview
          </button>

          <button
            className={activeTab === "users" ? "active" : ""}
            onClick={() => setActiveTab("users")}
          >
            <i className="bi bi-people"></i>
            User Accounts
          </button>

          <button
            className={activeTab === "volunteers" ? "active" : ""}
            onClick={() => setActiveTab("volunteers")}
          >
            <i className="bi bi-person-check"></i>
            Volunteer Approvals
          </button>

          <button
            className={activeTab === "eligibility" ? "active" : ""}
            onClick={() => setActiveTab("eligibility")}
          >
            <i className="bi bi-shield-check"></i>
            Eligibility Reviews
          </button>

          <button
            className={activeTab === "incidents" ? "active" : ""}
            onClick={() => setActiveTab("incidents")}
          >
            <i className="bi bi-exclamation-triangle"></i>
            Incident Reports
          </button>
        </nav>
      </aside>

      {/* MAIN CONTENT */}
      <main className="admin-main">
        <div className="admin-topbar">
          <div>
            <h1>Admin Dashboard</h1>
            <p>Manage the RePlate community.</p>
          </div>

          <div className="admin-indicator">
            <i className="bi bi-shield-lock"></i>
            Administrator
          </div>
        </div>

        {error && (
          <p className="admin-error" role="alert">
            {error}
          </p>
        )}

        {/* OVERVIEW */}
        {activeTab === "overview" && (
          <>
            <h2>Overview</h2>

            <div className="admin-stats">
              <div className="admin-stat-card">
                <i className="bi bi-people"></i>
                <h3>Total Users</h3>
                <strong>{users.length}</strong>
              </div>

              <div className="admin-stat-card">
                <i className="bi bi-person-heart"></i>
                <h3>Recipients</h3>
                <strong>{recipients.length}</strong>
              </div>

              <div className="admin-stat-card">
                <i className="bi bi-shop"></i>
                <h3>Businesses</h3>
                <strong>{businesses.length}</strong>
              </div>

              <div className="admin-stat-card">
                <i className="bi bi-person-check"></i>
                <h3>Volunteers</h3>
                <strong>{volunteers.length}</strong>
              </div>

              <div className="admin-stat-card">
                <i className="bi bi-clock-history"></i>
                <h3>Pending Eligibility</h3>
                <strong>{pendingEligibility.length}</strong>
              </div>
            </div>
          </>
        )}

        {/* USER ACCOUNTS */}
        {activeTab === "users" && (
          <section className="admin-content-card">
            <h2>User Accounts</h2>
            <p>View registered RePlate users.</p>

            <input
              className="admin-search"
              type="search"
              placeholder="Search by name, email, or role..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />

            {loading ? (
              <p>Loading accounts...</p>
            ) : (
              <div className="admin-user-list">
                {filteredUsers.map((user) => (
                  <div className="admin-user-card" key={user.id}>
                    <div className="admin-user-avatar">
                      <i className="bi bi-person"></i>
                    </div>

                    <div className="admin-user-details">
                      <h3>{user.name || "Unnamed User"}</h3>
                      <p>{user.email || "No email"}</p>
                    </div>

                    <span className="admin-role-badge">
                      {user.role || "Unknown"}
                    </span>
                  </div>
                ))}

                {filteredUsers.length === 0 && <p>No users found.</p>}
              </div>
            )}
          </section>
        )}

        {/* VOLUNTEER APPROVALS */}
        {activeTab === "volunteers" && <VolunteerApproval />}

        {/* ELIGIBILITY REVIEWS */}
        {activeTab === "eligibility" && <ManualEligibilityReview />}

        {/* INCIDENT REPORTS */}
        {activeTab === "incidents" && (
          <section className="admin-content-card">
            <h2>Incident Reports</h2>
            <p>
              Incident reporting and investigation will be available after US29
              and US30 are implemented.
            </p>
          </section>
        )}
      </main>
    </div>
  );
}

export default AdminDashboard;
