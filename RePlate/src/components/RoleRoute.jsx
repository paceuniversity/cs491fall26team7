import { useEffect } from "react";
import { canAccessPage } from "../domain/Permissions";

// The only page an unauthorised visitor is sent to. Kept as a constant so the
// redirect target and the "already there" guard cannot drift apart.
const REDIRECT_PAGE = "home";

// Pages are gated with the single tested policy in domain/Permissions.js, so the
// nav filter and the route guard can never disagree about a page.
export default function RoleRoute({ profile, page, setPage, children }) {
  const allowed = canAccessPage(profile, page);

  useEffect(() => {
    if (allowed || page === REDIRECT_PAGE) return;
    if (typeof setPage === "function") setPage(REDIRECT_PAGE);
  }, [allowed, page, setPage]);

  return allowed ? children : null;
}
