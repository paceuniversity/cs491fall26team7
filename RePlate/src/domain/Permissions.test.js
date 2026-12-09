import { describe, expect, it } from "vitest";
import { ALL_ROLES, canAccessPage, ROLES } from "./Permissions";

describe("Role-Based Access Control — US46", () => {
  const recipient = { role: ROLES.RECIPIENT };
  const business = { role: ROLES.BUSINESS };
  const volunteer = { role: ROLES.VOLUNTEER };
  const admin = { role: ROLES.ADMIN };

  it("allows recipients to browse food", () => {
    expect(canAccessPage(recipient, "browse")).toBe(true);
  });

  it("allows recipients to open My Orders", () => {
    expect(canAccessPage(recipient, "my-requests")).toBe(true);
    expect(canAccessPage(business, "my-requests")).toBe(false);
    expect(canAccessPage(volunteer, "my-requests")).toBe(false);
    expect(canAccessPage(null, "my-requests")).toBe(false);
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

  it("keeps the navigation page volunteer-only", () => {
    expect(canAccessPage(volunteer, "volunteer-navigation")).toBe(true);
    expect(canAccessPage(recipient, "volunteer-navigation")).toBe(false);
    expect(canAccessPage(business, "volunteer-navigation")).toBe(false);
    expect(canAccessPage(admin, "volunteer-navigation")).toBe(false);
    expect(canAccessPage(null, "volunteer-navigation")).toBe(false);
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

  it("keeps accessibility preferences recipient-only", () => {
    expect(canAccessPage(recipient, "preferences")).toBe(true);
    expect(canAccessPage(business, "preferences")).toBe(false);
    expect(canAccessPage(volunteer, "preferences")).toBe(false);
    expect(canAccessPage(admin, "preferences")).toBe(false);
    expect(canAccessPage(null, "preferences")).toBe(false);
  });
});

// The full page matrix: every page the app can route to, checked for every
// role in the policy plus a signed-out visitor. Written as a table so a future
// change to the policy — or a new page nobody granted to anyone — fails loudly.
const ALL_PAGES = [
  "home",
  "browse",
  "eligibility",
  "my-requests",
  "preferences",
  "account-settings",
  "business-dashboard",
  "business-listings",
  "volunteer-training",
  "volunteer-deliveries",
  "volunteer-navigation",
  "admin",
  "report-issue",
  "login",
  "register",
  "business",
  "volunteer",
  "forgot-password",
];

// Pages every visitor may open, signed in or not.
const PUBLIC = [
  "home",
  "login",
  "register",
  "business",
  "volunteer",
  "forgot-password",
];

const MATRIX = [
  {
    name: "recipient",
    profile: { uid: "recipient-1", role: ROLES.RECIPIENT },
    allowed: [
      ...PUBLIC,
      "browse",
      "eligibility",
      "my-requests",
      "preferences",
      "account-settings",
      "report-issue",
    ],
  },
  {
    name: "business",
    profile: { uid: "business-1", role: ROLES.BUSINESS },
    allowed: [
      ...PUBLIC,
      "business-dashboard",
      "business-listings",
      "account-settings",
      "report-issue",
    ],
  },
  {
    name: "volunteer",
    profile: { uid: "volunteer-1", role: ROLES.VOLUNTEER },
    allowed: [
      ...PUBLIC,
      "volunteer-training",
      "volunteer-deliveries",
      "volunteer-navigation",
      "account-settings",
      "report-issue",
    ],
  },
  {
    name: "admin",
    profile: { uid: "admin-1", role: ROLES.ADMIN },
    allowed: [...PUBLIC, "admin", "account-settings"],
  },
  {
    name: "signed-out visitor",
    profile: null,
    allowed: PUBLIC,
  },
];

describe("Role-Based Access Control — full page matrix", () => {
  it("covers every page the app can route to", () => {
    expect(new Set(ALL_PAGES).size).toBe(ALL_PAGES.length);
    expect(ALL_ROLES).toEqual([
      ROLES.RECIPIENT,
      ROLES.BUSINESS,
      ROLES.VOLUNTEER,
      ROLES.ADMIN,
    ]);
  });

  for (const { name, profile, allowed } of MATRIX) {
    it(`gives ${name} exactly the expected pages`, () => {
      const actual = ALL_PAGES.filter((page) =>
        canAccessPage(profile, page),
      ).sort();
      const expected = [...allowed].sort();

      expect(actual).toEqual(expected);

      // The same comparison, page by page, so a failure names the page.
      for (const page of ALL_PAGES) {
        expect({
          page,
          allowed: canAccessPage(profile, page),
        }).toEqual({ page, allowed: expected.includes(page) });
      }
    });
  }

  it("gives every page in the matrix to at least one visitor", () => {
    const reachable = new Set(
      MATRIX.flatMap(({ profile }) =>
        ALL_PAGES.filter((page) => canAccessPage(profile, page)),
      ),
    );

    // A page nobody may open is either a forgotten grant or a stale test entry.
    expect([...reachable].sort()).toEqual([...ALL_PAGES].sort());
  });
});
