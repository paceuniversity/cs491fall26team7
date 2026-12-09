// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import Navbar from "./NavBar";
import { ROLES, canAccessPage } from "./domain/Permissions";

// The bottom bar shows one tab per page a role actually needs. The labels below
// are the visible contract; the page ids are read back off the component by
// clicking each tab, so this test cannot drift from NAV_ITEMS by hand.

const RECIPIENT = { uid: "recipient-1", role: ROLES.RECIPIENT };
const BUSINESS = { uid: "business-1", role: ROLES.BUSINESS };
const VOLUNTEER = { uid: "volunteer-1", role: ROLES.VOLUNTEER };
const ADMIN = { uid: "admin-1", role: ROLES.ADMIN };

const EXPECTED = [
  {
    name: "recipient",
    profile: RECIPIENT,
    labels: [
      "Home",
      "Browse Food",
      "My Orders",
      "Eligibility Verification",
      "Accessibility Preferences",
      "Delivery Messages",
      "Report an Issue",
    ],
    pages: [
      "home",
      "browse",
      "my-requests",
      "eligibility",
      "preferences",
      "delivery-messages",
      "report-issue",
    ],
  },
  {
    name: "business",
    profile: BUSINESS,
    labels: ["Home", "Orders", "Food Listings", "Report an Issue"],
    pages: [
      "home",
      "business-dashboard",
      "business-listings",
      "report-issue",
    ],
  },
  {
    name: "volunteer",
    profile: VOLUNTEER,
    labels: ["Home", "Volunteer Deliveries", "Navigation", "Report an Issue"],
    pages: [
      "home",
      "volunteer-deliveries",
      "volunteer-navigation",
      "report-issue",
    ],
  },
  {
    name: "admin",
    profile: ADMIN,
    labels: ["Home", "Admin Dashboard"],
    pages: ["home", "admin"],
  },
];

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// Renders the bar, then clicks every tab to learn which page it navigates to.
function renderNav(profile, page = "home") {
  const setPage = vi.fn();
  render(<Navbar page={page} setPage={setPage} profile={profile} />);

  const buttons = screen.getAllByRole("button");
  // US47 splits each label into a desktop and a phone span; the visible
  // contract is still the full label.
  const labels = buttons.map(
    (button) =>
      button.querySelector(".nav-label-desktop")?.textContent ??
      button.textContent,
  );
  const pages = buttons.map((button) => {
    setPage.mockClear();
    fireEvent.click(button);

    expect(setPage).toHaveBeenCalledTimes(1);

    const [pageId] = setPage.mock.calls[0];
    expect(typeof pageId).toBe("string");

    return pageId;
  });

  return { labels, pages, buttons };
}

describe("NavBar", () => {
  for (const { name, profile, labels, pages } of EXPECTED) {
    it(`shows ${name} exactly the tabs they need, in order`, () => {
      const rendered = renderNav(profile);

      expect(rendered.labels).toEqual(labels);
      expect(rendered.pages).toEqual(pages);
    });

    it(`never offers ${name} a tab the route guard would deny`, () => {
      const { pages } = renderNav(profile);

      for (const pageId of pages) {
        expect({ pageId, allowed: canAccessPage(profile, pageId) }).toEqual({
          pageId,
          allowed: true,
        });
      }
    });
  }

  it("still shows Home to a signed-out visitor", () => {
    const { labels, pages } = renderNav(null);

    expect(labels).toEqual(["Home"]);
    expect(pages).toEqual(["home"]);
    expect(canAccessPage(null, "home")).toBe(true);
  });

  it("hides every signed-in tab from a signed-out visitor", () => {
    const { pages } = renderNav(null);
    const signedInOnly = EXPECTED.flatMap(({ pages: rolePages }) =>
      rolePages.filter((pageId) => canAccessPage(null, pageId) === false),
    );

    for (const pageId of signedInOnly) {
      expect(pages).not.toContain(pageId);
    }
  });

  it("offers the Navigation tab to volunteers only, with the teal active state", () => {
    const { unmount } = render(
      <Navbar
        page="volunteer-navigation"
        setPage={vi.fn()}
        profile={VOLUNTEER}
      />,
    );

    const tab = screen.getByRole("button", { name: "Navigation" });

    expect(tab).toHaveClass("active");
    expect(tab.querySelector("i")).toHaveClass("bi-bicycle");
    // The deliveries tab is the shopping bag, and the labels stay put.
    expect(
      screen
        .getByRole("button", { name: "Volunteer Deliveries" })
        .querySelector("i"),
    ).toHaveClass("bi-bag");

    unmount();

    for (const profile of [RECIPIENT, BUSINESS, ADMIN, null]) {
      const view = render(
        <Navbar page="home" setPage={vi.fn()} profile={profile} />,
      );

      expect(
        screen.queryByRole("button", { name: "Navigation" }),
      ).toBeNull();
      view.unmount();
    }
  });

  it("puts My Orders in the recipient bar and routes to it", () => {
    const setPage = vi.fn();
    render(<Navbar page="home" setPage={setPage} profile={RECIPIENT} />);

    const tab = screen.getByRole("button", { name: "My Orders" });

    expect(tab.querySelector("i")).toHaveClass("bi-receipt");
    fireEvent.click(tab);
    expect(setPage).toHaveBeenCalledWith("my-requests");
  });

  it("calls setPage with the page id of the clicked entry", () => {
    const setPage = vi.fn();
    render(
      <Navbar page="home" setPage={setPage} profile={RECIPIENT} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Browse Food" }));

    expect(setPage).toHaveBeenCalledWith("browse");
  });

  it("marks the current page as active", () => {
    render(<Navbar page="browse" setPage={vi.fn()} profile={RECIPIENT} />);

    expect(screen.getByRole("button", { name: "Browse Food" })).toHaveClass(
      "active",
    );
    expect(screen.getByRole("button", { name: "Home" })).not.toHaveClass(
      "active",
    );
  });

  // The business tab carries a live count of the orders waiting. The pill holds
  // the number, and the tab itself spells the count out so a screen reader
  // hears "Orders, 3 pending" rather than the tab name followed by a stray
  // "3 pending orders".
  describe("pending order badge", () => {
    it("shows the count in a pill on the Orders tab", () => {
      render(
        <Navbar
          page="home"
          setPage={vi.fn()}
          profile={BUSINESS}
          badges={{ "business-dashboard": 3 }}
        />,
      );

      const ordersTab = screen.getByRole("button", {
        name: "Orders, 3 pending",
      });
      const badge = ordersTab.querySelector(".bottom-nav-badge");

      expect(badge).not.toBeNull();
      expect(badge).toHaveTextContent("3");
      expect(badge).toHaveAccessibleName("3 pending orders");
    });

    // Orders and Food Listings are two tabs on the same business dashboard, but
    // only Orders counts work waiting on the business: Food Listings must stay
    // clean even while a count is showing.
    it("keeps the pill on Orders and off Food Listings", () => {
      const setPage = vi.fn();
      const { container } = render(
        <Navbar
          page="business-dashboard"
          setPage={setPage}
          profile={BUSINESS}
          badges={{ "business-dashboard": 3 }}
        />,
      );

      const listingsTab = screen.getByRole("button", { name: "Food Listings" });

      expect(listingsTab.querySelector(".bottom-nav-badge")).toBeNull();
      expect(container.querySelectorAll(".bottom-nav-badge")).toHaveLength(1);

      fireEvent.click(listingsTab);

      expect(setPage).toHaveBeenCalledWith("business-listings");
    });

    it("shows no pill for a zero count or a missing entry", () => {
      const { container, rerender } = render(
        <Navbar
          page="home"
          setPage={vi.fn()}
          profile={BUSINESS}
          badges={{ "business-dashboard": 0 }}
        />,
      );

      expect(container.querySelector(".bottom-nav-badge")).toBeNull();
      expect(
        screen.getByRole("button", { name: "Orders" }),
      ).toBeInTheDocument();

      rerender(<Navbar page="home" setPage={vi.fn()} profile={BUSINESS} />);

      expect(container.querySelector(".bottom-nav-badge")).toBeNull();
      expect(
        screen.getByRole("button", { name: "Orders" }),
      ).toBeInTheDocument();
    });

    it("only ever badges the business bar", () => {
      for (const profile of [RECIPIENT, VOLUNTEER, ADMIN, null]) {
        const { container, unmount } = render(
          <Navbar
            page="home"
            setPage={vi.fn()}
            profile={profile}
            badges={{ "business-dashboard": 3 }}
          />,
        );

        expect(container.querySelector(".bottom-nav-badge")).toBeNull();
        expect(screen.queryByText("3")).toBeNull();

        unmount();
      }
    });
  });
});
