import { describe, expect, it } from "vitest";
import { canAccessPage, ROLES } from "./Permissions";

describe("Role-Based Access Control — US46", () => {
  const recipient = { role: ROLES.RECIPIENT };
  const business = { role: ROLES.BUSINESS };
  const volunteer = { role: ROLES.VOLUNTEER };
  const admin = { role: ROLES.ADMIN };

  it("allows recipients to browse food", () => {
    expect(canAccessPage(recipient, "browse")).toBe(true);
  });

  it("prevents recipients from accessing business listings", () => {
    expect(canAccessPage(recipient, "business-dashboard")).toBe(false);
  });

  it("allows businesses to manage listings", () => {
    expect(canAccessPage(business, "business-dashboard")).toBe(true);
  });

  it("prevents businesses from accessing recipient eligibility", () => {
    expect(canAccessPage(business, "eligibility")).toBe(false);
  });

  it("allows volunteers to access delivery pages", () => {
    expect(canAccessPage(volunteer, "volunteer-deliveries")).toBe(true);
  });

  it("prevents recipients from accessing volunteer deliveries", () => {
    expect(canAccessPage(recipient, "volunteer-deliveries")).toBe(false);
  });

  it("allows administrators to access the admin dashboard", () => {
    expect(canAccessPage(admin, "admin")).toBe(true);
  });

  it("denies admin access to all other roles", () => {
    for (const profile of [recipient, business, volunteer]) {
      expect(canAccessPage(profile, "admin")).toBe(false);
    }
  });

  it("allows all registered roles to access account settings", () => {
    for (const profile of [recipient, business, volunteer, admin]) {
      expect(canAccessPage(profile, "account-settings")).toBe(true);
    }
  });

  it("allows authorized users to report issues", () => {
    for (const profile of [recipient, business, volunteer]) {
      expect(canAccessPage(profile, "report-issue")).toBe(true);
    }
  });

  it("denies restricted pages to unauthenticated users", () => {
    expect(canAccessPage(null, "admin")).toBe(false);
    expect(canAccessPage(null, "browse")).toBe(false);
  });

  it("allows unauthenticated users to access public pages", () => {
    expect(canAccessPage(null, "home")).toBe(true);
    expect(canAccessPage(null, "login")).toBe(true);
    expect(canAccessPage(null, "register")).toBe(true);
  });

  it("denies unknown roles", () => {
    expect(canAccessPage({ role: "unknown" }, "admin")).toBe(false);
  });

  it("denies unknown pages by default", () => {
    expect(canAccessPage(admin, "unknown-page")).toBe(false);
  });
});
