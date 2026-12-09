// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import HomePage from "./HomePage";

const PROFILE = {
  uid: "recipient-1",
  role: "recipient",
  firstName: "Maya",
};

function renderHome(overrides = {}) {
  const setPage = vi.fn();
  const view = render(<HomePage setPage={setPage} profile={null} {...overrides} />);

  return { setPage, ...view };
}

let alertSpy;

beforeEach(() => {
  alertSpy = vi.spyOn(window, "alert").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  alertSpy.mockRestore();
});

describe("HomePage navigation", () => {
  it("shows signed-out actions and hides the account icon", () => {
    renderHome();

    const banner = screen.getByRole("banner");
    expect(within(banner).getByRole("button", { name: "Log in" })).toBeInTheDocument();
    expect(
      within(banner).getByRole("button", { name: "Get started" }),
    ).toBeInTheDocument();
    expect(
      within(banner).queryByRole("button", { name: "Account settings" }),
    ).not.toBeInTheDocument();
  });

  it("shows the account icon for a signed-in visitor and routes to settings", async () => {
    const user = userEvent.setup();
    const { setPage } = renderHome({ profile: PROFILE });

    const banner = screen.getByRole("banner");
    expect(
      within(banner).queryByRole("button", { name: "Log in" }),
    ).not.toBeInTheDocument();
    expect(
      within(banner).queryByRole("button", { name: "Get started" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Join RePlate" }),
    ).not.toBeInTheDocument();

    await user.click(
      within(banner).getByRole("button", { name: "Account settings" }),
    );

    expect(setPage).toHaveBeenCalledWith("account-settings");
  });

  it("sends a signed-out visitor from Browse food to registration", async () => {
    const user = userEvent.setup();
    const { setPage } = renderHome();

    const nav = screen.getByRole("navigation", { name: "Homepage sections" });
    await user.click(within(nav).getByRole("button", { name: "Browse food" }));
    expect(setPage).toHaveBeenCalledWith("register");

    const footer = screen.getByRole("contentinfo");
    await user.click(within(footer).getByRole("button", { name: "Browse food" }));
    expect(setPage).toHaveBeenLastCalledWith("register");
  });

  it("sends a signed-in recipient from Browse food to the browse page", async () => {
    const user = userEvent.setup();
    const { setPage } = renderHome({ profile: PROFILE });

    const nav = screen.getByRole("navigation", { name: "Homepage sections" });
    await user.click(within(nav).getByRole("button", { name: "Browse food" }));
    expect(setPage).toHaveBeenCalledWith("browse");

    const footer = screen.getByRole("contentinfo");
    await user.click(within(footer).getByRole("button", { name: "Browse food" }));
    expect(setPage).toHaveBeenLastCalledWith("browse");
  });

  it("routes the footer links to their pages", async () => {
    const user = userEvent.setup();
    const { setPage } = renderHome();

    const footer = screen.getByRole("contentinfo");
    await user.click(within(footer).getByRole("button", { name: "Get started" }));
    expect(setPage).toHaveBeenCalledWith("register");
    await user.click(
      within(footer).getByRole("button", { name: "For businesses" }),
    );
    expect(setPage).toHaveBeenCalledWith("business");
    await user.click(within(footer).getByRole("button", { name: "Log in" }));
    expect(setPage).toHaveBeenCalledWith("login");
  });

  it("keeps the section scroll links on the page without changing pages", async () => {
    const user = userEvent.setup();
    const { setPage } = renderHome();

    const nav = screen.getByRole("navigation", { name: "Homepage sections" });
    await user.click(within(nav).getByRole("button", { name: "How it works" }));
    await user.click(within(nav).getByRole("button", { name: "Our mission" }));

    expect(setPage).not.toHaveBeenCalled();
  });
});

describe("HomePage hero", () => {
  it("routes the hero calls to action", async () => {
    const user = userEvent.setup();
    const { setPage } = renderHome();

    const hero = screen.getByRole("region", { name: /surplus food/i });

    await user.click(
      within(hero).getByRole("button", { name: "Explore available food" }),
    );
    expect(setPage).toHaveBeenCalledWith("register");

    await user.click(within(hero).getByRole("button", { name: "Get started" }));
    expect(setPage).toHaveBeenCalledWith("register");

    await user.click(
      within(hero).getByRole("button", { name: /I run a business/i }),
    );
    expect(setPage).toHaveBeenCalledWith("business");
  });

  it("does not invite a signed-in recipient to run a business", () => {
    renderHome({ profile: PROFILE });

    const hero = screen.getByRole("region", { name: /surplus food/i });

    expect(
      within(hero).queryByRole("button", { name: /I run a business/i }),
    ).toBeNull();
  });

  it("keeps the business invite on the signed-out lander", () => {
    renderHome();

    const hero = screen.getByRole("region", { name: /surplus food/i });

    expect(
      within(hero).getByRole("button", { name: /I run a business/i }),
    ).toBeInTheDocument();
  });

  it("sends a signed-in recipient from the hero CTA to the browse page", async () => {
    const user = userEvent.setup();
    const { setPage } = renderHome({ profile: PROFILE });

    const hero = screen.getByRole("region", { name: /surplus food/i });
    await user.click(
      within(hero).getByRole("button", { name: "Explore available food" }),
    );

    expect(setPage).toHaveBeenCalledWith("browse");
  });

  it("renders the preview rows without invented statistics", () => {
    renderHome();

    expect(screen.getByText("Surplus bread and produce")).toBeInTheDocument();
    expect(screen.getByText("Free to request")).toBeInTheDocument();
    expect(screen.getByText("Pickup or local delivery")).toBeInTheDocument();
  });
});

describe("HomePage sections", () => {
  it("lists exactly three steps in order", () => {
    renderHome();

    const steps = screen.getAllByRole("listitem");
    const stepCards = steps.filter((item) =>
      item.classList.contains("home-step-card"),
    );

    expect(stepCards).toHaveLength(3);
    expect(
      within(stepCards[0]).getByRole("heading", {
        name: "Businesses share surplus",
      }),
    ).toBeInTheDocument();
    expect(
      within(stepCards[1]).getByRole("heading", {
        name: "Neighbours request it",
      }),
    ).toBeInTheDocument();
    expect(
      within(stepCards[2]).getByRole("heading", {
        name: "Collect or deliver",
      }),
    ).toBeInTheDocument();
  });

  it("renders the mission and footer content", () => {
    renderHome();

    expect(
      screen.getByRole("heading", { name: "Less waste, more belonging." }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("RePlate is built as a community project."),
    ).toBeInTheDocument();

    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByText("RePlate")).toBeInTheDocument();
    expect(
      within(footer).getByText(String(new Date().getFullYear())),
    ).toBeInTheDocument();
    expect(
      within(footer).getByText(
        "Sharing surplus food with the community, for free.",
      ),
    ).toBeInTheDocument();
  });
});

describe("HomePage role cards", () => {
  it("routes each visitor role card to its sign-up page", async () => {
    const user = userEvent.setup();
    const { setPage } = renderHome();

    const roles = screen.getByRole("region", { name: "Join RePlate" });

    await user.click(
      within(roles).getByRole("button", { name: /^Community members/ }),
    );
    expect(setPage).toHaveBeenCalledWith("register");

    await user.click(within(roles).getByRole("button", { name: /^Businesses/ }));
    expect(setPage).toHaveBeenCalledWith("business");

    await user.click(within(roles).getByRole("button", { name: /^Volunteers/ }));
    expect(setPage).toHaveBeenCalledWith("volunteer");
  });
});

describe("HomePage behaviour", () => {
  it("never calls alert", async () => {
    const user = userEvent.setup();
    renderHome();

    for (const button of screen.getAllByRole("button")) {
      await user.click(button);
    }

    expect(alertSpy).not.toHaveBeenCalled();
  });
});
