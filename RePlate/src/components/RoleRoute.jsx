// US46: Role-Based Access Control

export const ROLES = Object.freeze({
  RECIPIENT: "recipient",
  BUSINESS: "business",
  VOLUNTEER: "volunteer",
  ADMIN: "admin",
});

const ALL_ROLES = Object.values(ROLES);

const PUBLIC_PAGES = [
  "home",
  "login",
  "register",
  "business",
  "volunteer",
  "forgot-password",
];

const PAGE_PERMISSIONS = Object.freeze({
  "business-dashboard": [ROLES.BUSINESS],

  browse: [ROLES.RECIPIENT],

  eligibility: [ROLES.RECIPIENT],

  "account-settings": ALL_ROLES,

  preferences: ALL_ROLES,

  "volunteer-training": [ROLES.VOLUNTEER],

  "volunteer-deliveries": [ROLES.VOLUNTEER],

  admin: [ROLES.ADMIN],

  "report-issue": [ROLES.RECIPIENT, ROLES.BUSINESS, ROLES.VOLUNTEER],
});

export function canAccessPage(profile, page) {
  if (PUBLIC_PAGES.includes(page)) {
    return true;
  }

  if (!profile?.role) {
    return false;
  }

  const allowedRoles = PAGE_PERMISSIONS[page] ?? [];

  return allowedRoles.includes(profile.role);
}

// Shows the page only if the user's role is allowed to see it.
// Used in App.jsx: <RoleRoute profile={profile} page={page} setPage={setPage}>...</RoleRoute>
export default function RoleRoute({ profile, page, setPage, children }) {
  if (canAccessPage(profile, page)) {
    return children;
  }

  const notLoggedIn = !profile?.role;

  return (
    <main className="access-denied" role="alert" style={{ textAlign: "center", padding: "60px 20px" }}>
      <h1>{notLoggedIn ? "Please log in" : "Access denied"}</h1>
      <p>
        {notLoggedIn
          ? "You need to log in to view this page."
          : "Your account doesn't have permission to view this page."}
      </p>
      <button
        type="button"
        className="register-button"
        style={{ maxWidth: "260px" }}
        onClick={() => setPage?.(notLoggedIn ? "login" : "home")}
      >
        {notLoggedIn ? "Go to login →" : "Back to home →"}
      </button>
    </main>
  );
}