import { canAccessPage } from "../domain/Permissions";

export default function RoleRoute({ profile, page, setPage, children }) {
  if (!canAccessPage(profile, page)) {
    return (
      <main className="container py-5 text-center">
        <h1>Access Denied</h1>

        <p role="alert">You do not have permission to access this page.</p>

        <button
          className="btn btn-primary"
          onClick={() => setPage(profile ? "home" : "login")}
        >
          {profile ? "Return Home" : "Log In"}
        </button>
      </main>
    );
  }

  return children;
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