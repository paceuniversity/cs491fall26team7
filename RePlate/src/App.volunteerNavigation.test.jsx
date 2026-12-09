// @vitest-environment jsdom
// App-level smoke coverage for the volunteer Navigation section: the bottom nav
// a volunteer actually gets, the page the tab opens, the fullscreen map, and
// the "Open navigation" hand-off from the deliveries page. Everything outside
// the navigation page is mocked so this stays a wiring test, not a Firebase or
// Mapbox test.

import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";
import {
  getAssignedDeliveries,
  getAvailableDeliveryOpportunities,
  getCompletedDeliveries,
  shareVolunteerLocation,
  updateDeliveryStatus,
} from "./services/deliveryService";
import { fetchRoute } from "./services/directionsService";

const { session } = vi.hoisted(() => ({
  session: {
    profile: {
      uid: "volunteer-1",
      role: "volunteer",
      status: "approved",
      name: "Maya Chen",
      area: "10010",
    },
  },
}));

vi.mock("./firebase", () => ({
  auth: { currentUser: { uid: "volunteer-1" } },
  db: {},
}));

vi.mock("firebase/auth", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    onAuthStateChanged: vi.fn((auth, next) => {
      next({ uid: "volunteer-1", email: "maya@example.test" });
      return () => {};
    }),
  };
});

vi.mock("firebase/firestore", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    doc: vi.fn(() => ({})),
    onSnapshot: vi.fn((reference, next) => {
      next({ exists: () => true, data: () => session.profile });
      return () => {};
    }),
  };
});

vi.mock("./services/deliveryService", () => ({
  acceptDeliveryRequest: vi.fn(),
  getAssignedDeliveries: vi.fn(),
  getAvailableDeliveryOpportunities: vi.fn(),
  getCompletedDeliveries: vi.fn(),
  shareVolunteerLocation: vi.fn(),
  updateDeliveryStatus: vi.fn(),
}));

vi.mock("./services/directionsService", () => ({ fetchRoute: vi.fn() }));
vi.mock("./services/routeService", () => ({ fetchRoute: vi.fn() }));

const { deliveryRouteMapMock, mapMounts } = vi.hoisted(() => ({
  deliveryRouteMapMock: vi.fn(),
  mapMounts: { count: 0 },
}));

vi.mock("./components/DeliveryRouteMap.jsx", async () => {
  const { useEffect } = await import("react");

  function MapStub(props) {
    deliveryRouteMapMock(props);
    useEffect(() => {
      mapMounts.count += 1;
    }, []);
    return null;
  }

  return { default: MapStub };
});

const FROM = { latitude: 40.82, longitude: -73.94 };

const ACCEPTED = {
  id: "delivery-1",
  status: "accepted",
  volunteerId: "volunteer-1",
  foodSummary: "Grocery box",
  businessName: "Green Leaf Cafe",
  pickupAddress: "12 Main St",
  pickupLocation: { latitude: 40.7411, longitude: -73.9897 },
  recipientName: "Alex Doe",
  deliveryAddress: "9 Elm St",
  deliveryLocation: { latitude: 40.71, longitude: -73.95 },
};

const ROUTE = {
  distanceMeters: 5200,
  durationSeconds: 720,
  points: [
    [40.82, -73.94],
    [40.78, -73.96],
    [40.7411, -73.9897],
  ],
  legs: [],
};

const originalGeolocation = navigator.geolocation;

function installGeolocation() {
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      watchPosition: vi.fn((success) => {
        success({
          coords: { latitude: FROM.latitude, longitude: FROM.longitude },
        });
        return 42;
      }),
      clearWatch: vi.fn(),
    },
  });
}

async function openApp() {
  const view = render(<App />);
  const nav = await waitFor(() => {
    const element = document.querySelector(".bottom-nav");
    expect(element).not.toBeNull();
    return element;
  });

  return { ...view, nav };
}

function navItems(nav) {
  return [...nav.querySelectorAll("button")].map((button) => ({
    label: button.querySelector(".bottom-nav-label")?.textContent,
    icon: button.querySelector("i")?.className,
    active: button.classList.contains("active"),
  }));
}

beforeEach(() => {
  session.profile = {
    uid: "volunteer-1",
    role: "volunteer",
    status: "approved",
    name: "Maya Chen",
    area: "10010",
  };
  vi.mocked(getAssignedDeliveries).mockResolvedValue([]);
  vi.mocked(getAvailableDeliveryOpportunities).mockResolvedValue([]);
  vi.mocked(getCompletedDeliveries).mockResolvedValue([]);
  vi.mocked(shareVolunteerLocation).mockResolvedValue({});
  vi.mocked(fetchRoute).mockResolvedValue(ROUTE);
  vi.mocked(updateDeliveryStatus).mockImplementation(
    async (id, volunteerId, status) => ({
      ...ACCEPTED,
      id,
      volunteerId,
      status,
    }),
  );
  deliveryRouteMapMock.mockClear();
  mapMounts.count = 0;
});

afterEach(() => {
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: originalGeolocation,
  });
  cleanup();
  vi.clearAllMocks();
});

describe("App: volunteer Navigation section", () => {
  it("gives a volunteer Home, Deliveries, Navigation and Report, in that order", async () => {
    const errors = [];
    const warnings = [];
    const errorSpy = vi.spyOn(console, "error").mockImplementation((...args) => {
      errors.push(args.map(String).join(" "));
    });
    const warnSpy = vi.spyOn(console, "warn").mockImplementation((...args) => {
      warnings.push(args.map(String).join(" "));
    });

    const { nav } = await openApp();

    expect(navItems(nav)).toEqual([
      { label: "Home", icon: "bi bi-house", active: true },
      { label: "Volunteer Deliveries", icon: "bi bi-bag", active: false },
      { label: "Navigation", icon: "bi bi-bicycle", active: false },
      {
        label: "Report an Issue",
        icon: "bi bi-exclamation-triangle",
        active: false,
      },
    ]);

    errorSpy.mockRestore();
    warnSpy.mockRestore();

    // A volunteer bar with no React complaints, keys included.
    expect(errors).toEqual([]);
    expect(warnings).toEqual([]);
  });

  it("opens the Navigation page from the tab and marks the tab active", async () => {
    const user = userEvent.setup();
    const { nav } = await openApp();

    await user.click(screen.getByRole("button", { name: "Navigation" }));

    const main = await screen.findByRole("main");

    expect(main.querySelector("h1")?.textContent).toBe("Navigation");
    expect(screen.getByRole("button", { name: "Navigation" })).toHaveClass(
      "active",
    );
    expect(navItems(nav).filter((item) => item.active)).toHaveLength(1);
    expect(
      await screen.findByText("Nothing to navigate right now"),
    ).toBeInTheDocument();
  });

  it("renders a real delivery and opens the fullscreen map with the same route", async () => {
    installGeolocation();
    vi.mocked(getAssignedDeliveries).mockResolvedValue([{ ...ACCEPTED }]);
    const user = userEvent.setup();

    await openApp();
    await user.click(screen.getByRole("button", { name: "Navigation" }));

    const main = await screen.findByRole("main");
    await waitFor(() =>
      expect(main.textContent).toMatch(/5\.2 km · 12 min drive · arrive by/),
    );

    expect(within(main).getByText("Stage 1 of 2")).toBeInTheDocument();
    expect(within(main).getByText("Heading to pickup")).toBeInTheDocument();
    expect(
      within(main).getByText("Green Leaf Cafe · 12 Main St"),
    ).toBeInTheDocument();
    expect(
      within(main).getByRole("button", { name: "Mark as picked up" }),
    ).toBeInTheDocument();
    expect(
      deliveryRouteMapMock.mock.calls.at(-1)?.[0]?.routeGeometry?.length,
    ).toBeGreaterThan(0);

    const mountsBeforeExpand = mapMounts.count;

    await user.click(
      screen.getByRole("button", { name: "Open fullscreen navigation map" }),
    );

    const dialog = screen.getByRole("dialog", { name: /Heading to pickup/ });

    expect(
      within(dialog).getByText(/5\.2 km · 12 min drive · arrive by/),
    ).toBeInTheDocument();
    expect(dialog.querySelector(".journey-fullscreen-map")).not.toBeNull();
    // Opening adds exactly one map (the overlay) and rebuilds none of the
    // maps already on the page.
    expect(mapMounts.count).toBe(mountsBeforeExpand + 1);
    // The overlay draws the geometry the panel already had, so no new lookup.
    expect(fetchRoute).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("reaches the navigation page from a delivery card's Open navigation button", async () => {
    vi.mocked(getAssignedDeliveries).mockResolvedValue([{ ...ACCEPTED }]);
    const user = userEvent.setup();

    await openApp();
    await user.click(
      screen.getByRole("button", { name: "Volunteer Deliveries" }),
    );

    await user.click(
      await screen.findByRole("button", { name: "Open navigation" }),
    );

    const main = await screen.findByRole("main");
    expect(main.querySelector("h1")?.textContent).toBe("Navigation");
    expect(await screen.findByText("Stage 1 of 2")).toBeInTheDocument();
  });

  it("keeps the Navigation tab and page for an unapproved volunteer", async () => {
    session.profile = { ...session.profile, status: "pending" };
    const user = userEvent.setup();

    const { nav } = await openApp();

    expect(navItems(nav).map((item) => item.label)).toContain("Navigation");

    await user.click(screen.getByRole("button", { name: "Navigation" }));

    expect(
      await screen.findByText("Nothing to navigate right now"),
    ).toBeInTheDocument();
  });
});
