import { canAccessPage } from "../domain/Permissions";

export default function RoleRoute({ profile, page, setPage, children }) {
  if (!canAccessPage(profile, page)) {
    return (
      <main className="container py-5 text-center">
        <h1>Access Denied</h1>

        <p role="alert">You do not have permission to access this page.</p>

        <button
          type="button"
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