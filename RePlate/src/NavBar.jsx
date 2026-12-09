import React from "react";
import { canAccessPage } from "./domain/Permissions";
import "./NavBar.css";

// US46: Role-based navigation
// US47: Responsive navigation labels

const NAV_ITEMS = [
  {
    page: "home",
    label: "Home",
    shortLabel: "Home",
    icon: "bi-house",
  },
  {
    page: "business-dashboard",
    label: "Food Listings",
    shortLabel: "Listings",
    icon: "bi-basket",
  },
  {
    page: "browse",
    label: "Browse Food",
    shortLabel: "Browse",
    icon: "bi-search",
  },
  {
    page: "eligibility",
    label: "Eligibility Verification",
    shortLabel: "Eligibility",
    icon: "bi-person-check",
  },
  {
    page: "preferences",
    label: "Accessibility Preferences",
    shortLabel: "Preferences",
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
    shortLabel: "Deliveries",
    icon: "bi-bicycle",
  },
  {
    page: "report-issue",
    label: "Report an Issue",
    shortLabel: "Report",
    icon: "bi-exclamation-triangle",
  },
  {
    page: "admin",
    label: "Admin Dashboard",
    shortLabel: "Admin",
    icon: "bi-shield-lock",
  },
];

function Navbar({ page, setPage, profile }) {
  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      {NAV_ITEMS.filter((item) => canAccessPage(profile, item.page)).map(
        (item) => (
          <button
            key={item.page}
            type="button"
            className={page === item.page ? "active" : ""}
            aria-label={item.label}
            aria-current={page === item.page ? "page" : undefined}
            onClick={() => setPage(item.page)}
          >
            <i className={`bi ${item.icon}`} aria-hidden="true"></i>

            <span className="nav-label-desktop">{item.label}</span>

            <span className="nav-label-mobile">{item.shortLabel}</span>
          </button>
        ),
      )}
    </nav>
  );
}

export default Navbar;
