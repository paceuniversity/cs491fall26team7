import React from "react";
import { canAccessPage } from "./domain/Permissions";
import "./NavBar.css";

// US46: Role-based navigation

const NAV_ITEMS = [
  {
    page: "home",
    label: "Home",
    icon: "bi-house",
  },
  {
    page: "business-dashboard",
    label: "Food Listings",
    icon: "bi-basket",
  },
  {
    page: "browse",
    label: "Browse Food",
    icon: "bi-search",
  },
  {
    page: "eligibility",
    label: "Eligibility Verification",
    icon: "bi-person-check",
  },
  {
    page: "preferences",
    label: "Accessibility Preferences",
    icon: "bi-universal-access",
  },
  {
    page: "delivery-messages",
    label: "Delivery Messages",
    icon: "bi-chat-left-text",
  },
  {
    page: "volunteer-deliveries",
    label: "Volunteer Deliveries",
    icon: "bi-bicycle",
  },
  {
    page: "report-issue",
    label: "Report an Issue",
    icon: "bi-exclamation-triangle",
  },
  {
    page: "admin",
    label: "Admin Dashboard",
    icon: "bi-shield-lock",
  },
];

function Navbar({ page, setPage, profile }) {
  return (
    <nav className="bottom-nav">
      {NAV_ITEMS.filter((item) => canAccessPage(profile, item.page)).map(
        (item) => (
          <button
            key={item.page}
            type="button"
            className={page === item.page ? "active" : ""}
            onClick={() => setPage(item.page)}
          >
            <i className={`bi ${item.icon}`}></i>
            {item.label}
          </button>
        ),
      )}
    </nav>
  );
}

export default Navbar;
