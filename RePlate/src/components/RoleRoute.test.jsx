// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import RoleRoute from "./RoleRoute";
import { canAccessPage } from "../domain/Permissions";

// jsdom serves modules over http URLs, so read the source from the project root.
const roleRouteSource = readFileSync("src/components/RoleRoute.jsx", "utf8");

const RECIPIENT = { uid: "recipient-1", role: "recipient" };
const ADMIN = { uid: "admin-1", role: "admin" };

function renderRoute({ profile = RECIPIENT, page, setPage = vi.fn() } = {}) {
  const view = render(
    <RoleRoute profile={profile} page={page} setPage={setPage}>
      <p>Protected content</p>
    </RoleRoute>,
  );

  return { setPage, ...view };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("RoleRoute", () => {
  it("renders children when the profile may open the page", () => {
    const { setPage } = renderRoute({ page: "browse" });

    expect(screen.getByText("Protected content")).toBeInTheDocument();
    expect(setPage).not.toHaveBeenCalled();
  });

  it("renders nothing and redirects home for a disallowed page", () => {
    const { setPage } = renderRoute({ page: "admin" });

    expect(screen.queryByText("Protected content")).not.toBeInTheDocument();
    expect(setPage).toHaveBeenCalledTimes(1);
    expect(setPage).toHaveBeenCalledWith("home");
  });

  it("allows public pages without a profile", () => {
    const { setPage } = renderRoute({ profile: null, page: "login" });

    expect(screen.getByText("Protected content")).toBeInTheDocument();
    expect(setPage).not.toHaveBeenCalled();
  });

  it("redirects a signed-out visitor away from a protected page", () => {
    const { setPage } = renderRoute({ profile: null, page: "browse" });

    expect(screen.queryByText("Protected content")).not.toBeInTheDocument();
    expect(setPage).toHaveBeenCalledTimes(1);
    expect(setPage).toHaveBeenCalledWith("home");
  });

  it("does not redirect while already on the target page", () => {
    const { setPage } = renderRoute({ page: "home" });

    expect(screen.getByText("Protected content")).toBeInTheDocument();
    expect(setPage).not.toHaveBeenCalled();
  });

  it("renders an admin-only page for an admin", () => {
    renderRoute({ profile: ADMIN, page: "admin" });

    expect(screen.getByText("Protected content")).toBeInTheDocument();
  });

  it("matches the tested policy in domain/Permissions", () => {
    const cases = [
      [RECIPIENT, "browse"],
      [RECIPIENT, "admin"],
      [RECIPIENT, "business-dashboard"],
      [RECIPIENT, "my-requests"],
      [{ role: "business" }, "my-requests"],
      [null, "my-requests"],
      [ADMIN, "admin"],
      [null, "login"],
      [null, "browse"],
    ];

    for (const [profile, page] of cases) {
      const setPage = vi.fn();
      render(
        <RoleRoute profile={profile} page={page} setPage={setPage}>
          <p>Parity</p>
        </RoleRoute>,
      );

      expect(canAccessPage(profile, page)).toBe(
        screen.queryByText("Parity") !== null,
      );
      cleanup();
    }
  });

  it("renders My Orders for a recipient", () => {
    const { setPage } = renderRoute({ page: "my-requests" });

    expect(screen.getByText("Protected content")).toBeInTheDocument();
    expect(setPage).not.toHaveBeenCalled();
  });

  it("redirects a business profile away from My Orders", () => {
    const { setPage } = renderRoute({
      profile: { uid: "business-1", role: "business" },
      page: "my-requests",
    });

    expect(screen.queryByText("Protected content")).not.toBeInTheDocument();
    expect(setPage).toHaveBeenCalledWith("home");
  });

  it("redirects a signed-out visitor away from My Orders", () => {
    const { setPage } = renderRoute({ profile: null, page: "my-requests" });

    expect(screen.queryByText("Protected content")).not.toBeInTheDocument();
    expect(setPage).toHaveBeenCalledWith("home");
  });

  it("has no policy copy of its own and imports the single tested policy", () => {
    expect(roleRouteSource).toContain(
      'import { canAccessPage } from "../domain/Permissions";',
    );
    expect(roleRouteSource).not.toContain("PAGE_PERMISSIONS");
    expect(roleRouteSource).not.toContain("PUBLIC_PAGES");
    expect(roleRouteSource).not.toContain("export const ROLES");
    expect(roleRouteSource).not.toContain("export function canAccessPage");
    expect(roleRouteSource).not.toContain("eslint-disable");
  });
});
