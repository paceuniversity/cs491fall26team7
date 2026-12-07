import React from "react";
import "./NavBar.css";

function Navbar({ page, setPage, profile }) {
  return (
    <nav className="bottom-nav">
      <button
        className={page === "home" ? "active" : ""}
        onClick={() => setPage("home")}
      >
        <i className="bi bi-house"></i>
        Home
      </button>

      <button
        className={page === "business-dashboard" ? "active" : ""}
        onClick={() => setPage("business-dashboard")}
      >
        <i className="bi bi-basket"></i>
        Food Listings
      </button>

      <button
        className={page === "browse" ? "active" : ""}
        onClick={() => setPage("browse")}
      >
        <i className="bi bi-search"></i>
        Browse Food
      </button>

      <button
        className={page === "eligibility" ? "active" : ""}
        onClick={() => setPage("eligibility")}
      >
        <i className="bi bi-person-check"></i>
        Eligibility Verification
      </button>

      <button
        className={page === "preferences" ? "active" : ""}
        onClick={() => setPage("preferences")}
      >
        <i className="bi bi-universal-access"></i>
        Accessibility Preferences
      </button>

      {profile?.role === "volunteer" && (
        <button
          className={page === "volunteer-deliveries" ? "active" : ""}
          onClick={() => setPage("volunteer-deliveries")}
        >
          <i className="bi bi-bicycle"></i>
          Volunteer Deliveries
        </button>
      )}
      {/* US29: Report Delivery or Food Issues */}
      {["recipient", "business", "volunteer"].includes(profile?.role) && (
        <button
          className={page === "report-issue" ? "active" : ""}
          onClick={() => setPage("report-issue")}
        >
          <i className="bi bi-exclamation-triangle"></i>
          Report an Issue
        </button>
      )}
      {profile?.role === "admin" && (
        <button
          className={page === "admin" ? "active" : ""}
          onClick={() => setPage("admin")}
        >
          <i className="bi bi-shield-lock"></i>
          Admin Dashboard
        </button>
      )}
    </nav>
  );
}

export default Navbar;
