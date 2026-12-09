import { ALL_ROLES, ROLES, canAccessPage } from "./domain/Permissions";
import "./NavBar.css";

// US46: Role-based navigation
// US47: Responsive navigation labels

// "Home" is a public page, so it stays visible to a signed-out visitor. Every
// other entry only shows for the roles listed on it. Roles come from the policy
// module so the bar can never spell a role the guard has never heard of.
const PUBLIC_NAV_ROLES = ALL_ROLES;

const NAV_ITEMS = [
  {
    page: "home",
    label: "Home",
    shortLabel: "Home",
    icon: "bi-house",
    roles: PUBLIC_NAV_ROLES,
    public: true,
  },
  {
    page: "business-dashboard",
    label: "Orders",
    shortLabel: "Orders",
    icon: "bi-receipt",
    roles: [ROLES.BUSINESS],
  },
  {
    page: "business-listings",
    label: "Food Listings",
    shortLabel: "Listings",
    icon: "bi-basket",
    roles: [ROLES.BUSINESS],
  },
  {
    page: "browse",
    label: "Browse Food",
    shortLabel: "Browse",
    icon: "bi-search",
    roles: [ROLES.RECIPIENT],
  },
  {
    page: "my-requests",
    label: "My Orders",
    shortLabel: "Orders",
    icon: "bi-receipt",
    roles: [ROLES.RECIPIENT],
  },
  {
    page: "eligibility",
    label: "Eligibility Verification",
    shortLabel: "Eligibility",
    icon: "bi-person-check",
    roles: [ROLES.RECIPIENT],
  },
  {
    page: "preferences",
    label: "Accessibility Preferences",
    shortLabel: "Preferences",
    icon: "bi-universal-access",
    roles: [ROLES.RECIPIENT],
  },
  {
    page: "delivery-messages",
    label: "Delivery Messages",
    shortLabel: "Messages",
    icon: "bi-chat-left-text",
    roles: [ROLES.RECIPIENT],
  },
  {
    page: "volunteer-deliveries",
    label: "Volunteer Deliveries",
    shortLabel: "Deliveries",
    icon: "bi-bag",
    roles: [ROLES.VOLUNTEER],
  },
  {
    page: "volunteer-navigation",
    label: "Navigation",
    shortLabel: "Navigation",
    icon: "bi-bicycle",
    roles: [ROLES.VOLUNTEER],
  },
  {
    page: "report-issue",
    label: "Report an Issue",
    shortLabel: "Report",
    icon: "bi-exclamation-triangle",
    roles: [ROLES.RECIPIENT, ROLES.BUSINESS, ROLES.VOLUNTEER],
  },
  {
    page: "admin",
    label: "Admin Dashboard",
    shortLabel: "Admin",
    icon: "bi-shield-lock",
    roles: [ROLES.ADMIN],
  },
];

// First gate: does this role get the tab at all (public tabs are open to
// everyone, including a signed-out visitor with no profile)?
function isListedForProfile(profile, item) {
  if (item.public) {
    return true;
  }

  return item.roles.includes(profile?.role);
}

// A badge is only ever a count of things waiting, so anything that is not a
// positive whole number (missing key, 0, negative, NaN) simply shows no pill.
function badgeCountFor(badges, pageId) {
  const count = badges?.[pageId];

  return Number.isInteger(count) && count > 0 ? count : 0;
}

function Navbar({ page, setPage, profile, badges = {} }) {
  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      {/* Second gate: the tested route policy, so the bar can never offer a
          page the route guard would bounce the user away from. */}
      {NAV_ITEMS.filter(
        (item) =>
          isListedForProfile(profile, item) &&
          canAccessPage(profile, item.page),
      ).map((item) => {
        const badgeCount = badgeCountFor(badges, item.page);

        // When a count is showing, the tab states it itself ("Orders, 3
        // pending") so the pill's own label is not read out as a second,
        // confusing name after the tab label.
        return (
          <button
            key={item.page}
            type="button"
            className={page === item.page ? "active" : ""}
            aria-label={
              badgeCount > 0
                ? `${item.label}, ${badgeCount} pending`
                : item.label
            }
            aria-current={page === item.page ? "page" : undefined}
            onClick={() => setPage(item.page)}
          >
            <i className={`bi ${item.icon}`} aria-hidden="true"></i>

            <span className="bottom-nav-label-row">
              {/* US47: the full label on wide screens, the short one on phones. */}
              <span className="bottom-nav-label nav-label-desktop">
                {item.label}
              </span>
              <span className="bottom-nav-label nav-label-mobile">
                {item.shortLabel || item.label}
              </span>
              {badgeCount > 0 && (
                <span
                  className="bottom-nav-badge"
                  aria-label={`${badgeCount} pending orders`}
                >
                  {badgeCount}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </nav>
  );
}

export default Navbar;
