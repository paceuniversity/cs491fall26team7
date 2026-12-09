// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  getAssignedDeliveries,
  shareVolunteerLocation,
  updateDeliveryStatus,
} from "../services/deliveryService";
import { fetchRoute } from "../services/directionsService";
import { fetchRoute as planFetchRoute } from "../services/routeService";
import VolunteerNavigationPage from "./VolunteerNavigationPage";

vi.mock("../services/deliveryService", () => ({
  getAssignedDeliveries: vi.fn(),
  shareVolunteerLocation: vi.fn(),
  updateDeliveryStatus: vi.fn(),
}));

vi.mock("../services/directionsService", () => ({
  fetchRoute: vi.fn(),
}));

// The planner plans through routeService (its own cache), so it needs a
// deterministic answer too.
vi.mock("../services/routeService", () => ({
  fetchRoute: vi.fn(),
}));

const { deliveryRouteMapMock, mapMounts } = vi.hoisted(() => ({
  deliveryRouteMapMock: vi.fn(),
  // Every mount of a map component. A live position update must change props,
  // never unmount and recreate the map.
  mapMounts: { count: 0 },
}));

vi.mock("../components/DeliveryRouteMap.jsx", async () => {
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

function mapCalls() {
  return deliveryRouteMapMock.mock.calls.map(([props]) => props);
}

function lastMapProps() {
  const calls = mapCalls();
  return calls.length ? calls[calls.length - 1] : null;
}

const PROFILE = {
  uid: "volunteer-1",
  role: "volunteer",
  status: "approved",
  area: "10010",
};

const FROM = { latitude: 40.82, longitude: -73.94 };

const ACCEPTED = {
  id: "delivery-1",
  status: "accepted",
  volunteerId: "volunteer-1",
  foodSummary: "Grocery box",
  businessName: "Green Leaf Cafe",
  pickupAddress: "12 Main St",
  pickupWindowStart: "2026-11-10T17:00:00.000Z",
  pickupLocation: { latitude: 40.7411, longitude: -73.9897 },
  recipientName: "Alex Doe",
  deliveryAddress: "9 Elm St",
  deliveryLocation: { latitude: 40.71, longitude: -73.95 },
};

const PICKED_UP = { ...ACCEPTED, status: "picked-up" };

const SECOND = {
  ...ACCEPTED,
  id: "delivery-2",
  businessName: "Sunrise Bakery",
  foodSummary: "Bread tray",
  pickupAddress: "88 Oak Ave",
  pickupLocation: { latitude: 40.75, longitude: -74.0 },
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

function installGeolocation({ fail = false } = {}) {
  const clearWatch = vi.fn();
  const watchPosition = vi.fn((success, error) => {
    if (fail) {
      error({ code: 1, message: "Permission denied" });
      return 42;
    }

    success({ coords: { latitude: FROM.latitude, longitude: FROM.longitude } });
    return 42;
  });

  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: { watchPosition, clearWatch },
  });

  return { watchPosition, clearWatch };
}

function myMapMounts() {
  return mapMounts.count;
}

function renderPage(props = {}) {
  return render(<VolunteerNavigationPage profile={PROFILE} {...props} />);
}

beforeEach(() => {
  // A defined, harmless geolocation by default: a late effect from one test's
  // render must never meet an uninstalled global in the next one.
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: { watchPosition: vi.fn(() => 0), clearWatch: vi.fn() },
  });
  vi.mocked(getAssignedDeliveries).mockResolvedValue([]);
  vi.mocked(updateDeliveryStatus).mockImplementation(async (id, volunteerId, status) => ({
    ...ACCEPTED,
    id,
    volunteerId,
    status,
  }));
  vi.mocked(shareVolunteerLocation).mockResolvedValue({});
  vi.mocked(fetchRoute).mockResolvedValue(ROUTE);
  vi.mocked(planFetchRoute).mockResolvedValue(ROUTE);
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

describe("VolunteerNavigationPage empty state", () => {
  it("explains there is nothing to navigate and offers the deliveries page", async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();

    renderPage({ onNavigate });

    expect(
      await screen.findByText("Nothing to navigate right now"),
    ).toBeInTheDocument();
    expect(document.querySelector(".journey-panel")).toBeNull();

    await user.click(
      screen.getByRole("button", { name: "Go to Volunteer Deliveries" }),
    );

    expect(onNavigate).toHaveBeenCalledWith("volunteer-deliveries");
  });
});

describe("VolunteerNavigationPage stages", () => {
  it("shows stage one, then stage two at the recipient after pickup", async () => {
    const user = userEvent.setup();
    installGeolocation();
    vi.mocked(getAssignedDeliveries).mockResolvedValue([{ ...ACCEPTED }]);

    renderPage();

    expect(await screen.findByText("Stage 1 of 2")).toBeInTheDocument();
    expect(screen.getByText("Heading to pickup")).toBeInTheDocument();
    expect(
      await screen.findByText("Green Leaf Cafe · 12 Main St"),
    ).toBeInTheDocument();
    // The summary row waits for the first route, then names distance, drive
    // time and the clock time the volunteer would arrive.
    expect(
      await screen.findByText(/5.2 km · 12 min drive · arrive by/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Mark as picked up" }));

    expect(updateDeliveryStatus).toHaveBeenCalledWith(
      "delivery-1",
      "volunteer-1",
      "picked-up",
    );
    expect(await screen.findByText("Stage 2 of 2")).toBeInTheDocument();
    expect(screen.getByText("Delivering to the recipient")).toBeInTheDocument();
    expect(screen.getByText("Alex Doe · 9 Elm St")).toBeInTheDocument();
  });

  it("drops a delivered delivery, stops tracking and falls back to the empty state", async () => {
    const user = userEvent.setup();
    const { clearWatch } = installGeolocation();
    vi.mocked(getAssignedDeliveries).mockResolvedValue([{ ...PICKED_UP }]);

    renderPage();

    await user.click(
      await screen.findByRole("button", { name: "Mark as delivered" }),
    );

    expect(
      await screen.findByText("Nothing to navigate right now"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Stage 2 of 2")).toBeNull();
    expect(screen.queryByText("Grocery box")).toBeNull();
    await waitFor(() => expect(clearWatch).toHaveBeenCalledWith(42));
  });
});

describe("VolunteerNavigationPage loading and provider", () => {
  it("shows a skeleton before the assigned deliveries arrive", async () => {
    let release;
    vi.mocked(getAssignedDeliveries).mockImplementation(
      () => new Promise((resolve) => {
        release = resolve;
      }),
    );

    const view = renderPage();

    await waitFor(() =>
      expect(view.container.querySelector(".navigation-skeleton")).not.toBeNull(),
    );
    expect(screen.getByText("Loading your active deliveries…")).toBeInTheDocument();

    release([]);

    await waitFor(() =>
      expect(view.container.querySelector(".navigation-skeleton")).toBeNull(),
    );
    expect(
      await screen.findByText("Nothing to navigate right now"),
    ).toBeInTheDocument();
  });

  it("shows the multi-stop route plan above the stage card", async () => {
    installGeolocation();
    vi.mocked(getAssignedDeliveries).mockResolvedValue([{ ...ACCEPTED }]);

    const view = renderPage();

    await screen.findByText("Stage 1 of 2");

    const planner = await waitFor(() => {
      const element = view.container.querySelector(".volunteer-route");
      expect(element).not.toBeNull();
      return element;
    });

    // The planner keeps its list and numbers but no map and no content-free
    // heading: the journey panel's map is the only one on this page.
    expect(within(planner).queryByRole("heading")).toBeNull();
    expect(
      within(planner).getByText(/stops? · /),
    ).toBeInTheDocument();
    expect(view.container.querySelector(".volunteer-route-map")).toBeNull();
    expect(myMapMounts()).toBe(1);
  });

  it("pins the action bar with a safe-area class and both actions", async () => {
    installGeolocation();
    vi.mocked(getAssignedDeliveries).mockResolvedValue([{ ...ACCEPTED }]);

    const view = renderPage();

    const bar = await waitFor(() => {
      const element = view.container.querySelector(".journey-actions--page");
      expect(element).not.toBeNull();
      return element;
    });

    expect(
      within(bar).getByRole("button", { name: "Mark as picked up" }),
    ).toBeInTheDocument();

    const css = readFileSync("src/pages/VolunteerNavigationPage.css", "utf8");
    expect(css).toMatch(
      /\.journey-actions--page\s*\{[^}]*env\(safe-area-inset-bottom\)/,
    );
    expect(css).toMatch(/\.journey-actions--page\s*\{[^}]*position:\s*sticky/);
  });

  it("shows the OSRM note only when the fallback drew the route", async () => {
    installGeolocation();
    vi.mocked(getAssignedDeliveries).mockResolvedValue([{ ...ACCEPTED }]);
    vi.mocked(fetchRoute).mockResolvedValue({ ...ROUTE, provider: "osrm" });

    const view = renderPage();

    expect(await screen.findByText("Routing via OSRM")).toBeInTheDocument();
    expect(
      await screen.findByText("Route: 3 points · 5.2 km · OSRM"),
    ).toBeInTheDocument();
    // A fallback that answered is not a failure: no key error on the card.
    expect(screen.queryByText(/Map routing key rejected/)).toBeNull();

    view.unmount();
    vi.mocked(fetchRoute).mockResolvedValue({ ...ROUTE, provider: "mapbox" });

    renderPage();

    expect(
      await screen.findByText("Route: 3 points · 5.2 km · Mapbox"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Routing via OSRM")).toBeNull();
  });
});

describe("VolunteerNavigationPage delivery selector", () => {
  it("switches the tracked delivery with one watcher at a time", async () => {
    const user = userEvent.setup();
    const { watchPosition, clearWatch } = installGeolocation();
    vi.mocked(getAssignedDeliveries).mockResolvedValue([
      { ...ACCEPTED },
      { ...SECOND },
    ]);

    renderPage();

    expect(
      await screen.findByText("Green Leaf Cafe · 12 Main St"),
    ).toBeInTheDocument();
    expect(watchPosition).toHaveBeenCalledTimes(1);

    const bakeryChip = screen.getByRole("button", { name: /Sunrise Bakery/ });
    expect(bakeryChip).toHaveAttribute("aria-pressed", "false");

    await user.click(bakeryChip);

    expect(
      await screen.findByText("Sunrise Bakery · 88 Oak Ave"),
    ).toBeInTheDocument();
    expect(bakeryChip).toHaveAttribute("aria-pressed", "true");

    // The previous watch was cleared before the next one started.
    await waitFor(() => expect(clearWatch).toHaveBeenCalledWith(42));
    expect(watchPosition).toHaveBeenCalledTimes(2);
  });

  it("opens on the delivery a card asked for", async () => {
    installGeolocation();
    vi.mocked(getAssignedDeliveries).mockResolvedValue([
      { ...ACCEPTED },
      { ...SECOND },
    ]);

    renderPage({ focusDeliveryId: "delivery-2" });

    expect(
      await screen.findByText("Sunrise Bakery · 88 Oak Ave"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Sunrise Bakery · 88 Oak Ave"),
    ).toBeInTheDocument();
  });

  it("offers to turn location back on after a denial", async () => {
    const user = userEvent.setup();
    const { watchPosition } = installGeolocation({ fail: true });
    vi.mocked(getAssignedDeliveries).mockResolvedValue([{ ...ACCEPTED }]);

    renderPage();

    expect(await screen.findByText("Location blocked")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Enable location" }));

    await waitFor(() => expect(watchPosition).toHaveBeenCalledTimes(2));
  });
});

describe("VolunteerNavigationPage fullscreen map", () => {
  async function openNavigationMap() {
    const geolocation = installGeolocation();
    vi.mocked(getAssignedDeliveries).mockResolvedValue([{ ...ACCEPTED }]);

    const view = renderPage();

    await waitFor(() => {
      const props = lastMapProps();
      expect(props?.routeGeometry?.length).toBeGreaterThan(0);
    });

    return { ...view, ...geolocation };
  }

  it("opens a modal dialog from the map and closes it with Escape", async () => {
    const user = userEvent.setup();
    await openNavigationMap();

    expect(screen.queryByRole("dialog")).toBeNull();

    await user.click(
      screen.getByRole("button", { name: "Open fullscreen navigation map" }),
    );

    const dialog = screen.getByRole("dialog", {
      name: /Heading to pickup/,
    });

    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(within(dialog).getByText("Stage 1 of 2")).toBeInTheDocument();
    expect(
      within(dialog).getByText("Green Leaf Cafe · 12 Main St"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "Close navigation map" }),
    ).toBeInTheDocument();
    // The compact HUD repeats distance, drive time and arrival clock.
    expect(within(dialog).getByText(/5.2 km · 12 min drive · arrive by/))
      .toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // Focus goes back to the map control that opened the dialog.
    expect(
      screen.getByRole("button", { name: "Open fullscreen navigation map" }),
    ).toHaveFocus();
  });

  it("closes when the backdrop is clicked but not when the dialog is", async () => {
    const user = userEvent.setup();
    const { container } = await openNavigationMap();

    await user.click(
      screen.getByRole("button", { name: "Open fullscreen navigation map" }),
    );

    const dialog = screen.getByRole("dialog", { name: /Heading to pickup/ });
    await user.click(dialog);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    const backdrop = container.querySelector(".journey-fullscreen");
    expect(backdrop).not.toBeNull();
    fireEvent.click(backdrop);

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("draws the same geometry as the panel without a second route lookup", async () => {
    const user = userEvent.setup();
    await openNavigationMap();

    const inline = lastMapProps();
    expect(fetchRoute).toHaveBeenCalledTimes(1);

    await user.click(
      screen.getByRole("button", { name: "Open fullscreen navigation map" }),
    );

    await waitFor(() => {
      const overlay = lastMapProps();
      expect(overlay.routeGeometry).toEqual(inline.routeGeometry);
      expect(overlay.coveredGeometry).toEqual(inline.coveredGeometry);
      expect(overlay.remainingOpacity).toBe(inline.remainingOpacity);
      expect(overlay.live).toEqual(inline.live);
      expect(overlay.interactive).toBe(true);
      expect(overlay.scrollWheelZoom).toBe(true);
      expect(overlay.showProximityRing).toBe(false);
    });

    // Opening the large view never asks the Directions API again.
    expect(fetchRoute).toHaveBeenCalledTimes(1);
  });

  it("follows the volunteer without recreating the fullscreen map", async () => {
    const user = userEvent.setup();
    const { watchPosition } = await openNavigationMap();

    const mountsBeforeExpand = mapMounts.count;

    await user.click(
      screen.getByRole("button", { name: "Open fullscreen navigation map" }),
    );

    const dialog = screen.getByRole("dialog", { name: /Heading to pickup/ });
    // Opening mounts exactly one more map and rebuilds none of the others.
    expect(mapMounts.count).toBe(mountsBeforeExpand + 1);

    const rendersBefore = deliveryRouteMapMock.mock.calls.length;
    const [reportPosition] = watchPosition.mock.calls[0];

    act(() => {
      reportPosition({
        coords: { latitude: FROM.latitude + 0.001, longitude: FROM.longitude },
      });
    });

    await waitFor(() => {
      const overlay = lastMapProps();
      expect(overlay.live?.latitude).toBeCloseTo(FROM.latitude + 0.001, 6);
    });

    // The marker moved through props; nothing was unmounted and rebuilt.
    expect(mapMounts.count).toBe(mountsBeforeExpand + 1);
    expect(deliveryRouteMapMock.mock.calls.length).toBeGreaterThan(rendersBefore);
    expect(
      within(dialog).getByRole("button", { name: "Close navigation map" }),
    ).toBeInTheDocument();
  });
});

describe("VolunteerNavigationPage map hand-off", () => {
  it("sits after the journey card and follows the stage with the live origin", async () => {
    const user = userEvent.setup();
    installGeolocation();
    vi.mocked(getAssignedDeliveries).mockResolvedValue([{ ...ACCEPTED }]);

    const view = renderPage();

    await screen.findByText(/5\.2 km · 12 min drive · arrive by/);

    const main = view.container.querySelector("main");
    const journey = main.querySelector(".journey-panel");
    const card = main.querySelector(".navigate-with");

    expect(card).not.toBeNull();
    expect(
      journey.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      within(card).getByText("Pickup: Green Leaf Cafe — 12 Main St"),
    ).toBeInTheDocument();

    const google = within(card).getByRole("link", { name: /Google Maps/ });
    expect(google.getAttribute("href")).toBe(
      "https://www.google.com/maps/dir/?api=1&origin=40.82,-73.94&destination=40.7411,-73.9897&travelmode=driving",
    );
    expect(
      within(card).getByRole("link", { name: /Apple Maps/ }).getAttribute("href"),
    ).toBe(
      "https://maps.apple.com/?saddr=40.82,-73.94&daddr=40.7411,-73.9897&dirflg=d",
    );

    await user.click(
      screen.getByRole("button", { name: "Mark as picked up" }),
    );

    // Stage two: the card now hands off the recipient, in the same place.
    await waitFor(() =>
      expect(
        within(card).getByText("Drop-off: Alex Doe"),
      ).toBeInTheDocument(),
    );
    expect(google.getAttribute("href")).toBe(
      "https://www.google.com/maps/dir/?api=1&origin=40.82,-73.94&destination=40.71,-73.95&travelmode=driving",
    );
  });

  it("omits the origin until there is a live position", async () => {
    vi.mocked(getAssignedDeliveries).mockResolvedValue([{ ...ACCEPTED }]);

    const view = renderPage();

    await screen.findByText("Stage 1 of 2");

    const card = view.container.querySelector(".navigate-with");
    const google = within(card).getByRole("link", { name: /Google Maps/ });

    expect(google.getAttribute("href")).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=40.7411,-73.9897&travelmode=driving",
    );
  });
});

describe("VolunteerNavigationPage top row", () => {
  it("shows the shared logo and account control above the hero", async () => {
    const user = userEvent.setup();
    vi.mocked(getAssignedDeliveries).mockResolvedValue([]);

    const view = renderPage();
    const topbar = view.container.querySelector(".navigation-topbar");

    expect(topbar).not.toBeNull();
    expect(topbar.querySelector(".replate-logo")).not.toBeNull();
    expect(
      within(topbar).getByRole("button", { name: "Account menu" }),
    ).toBeInTheDocument();
    expect(
      topbar.compareDocumentPosition(
        view.container.querySelector(".navigation-hero"),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await user.click(
      within(topbar).getByRole("button", { name: "Account menu" }),
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});

describe("VolunteerNavigationPage reading order", () => {
  it("puts each fact once, in a delivery-app order", async () => {
    installGeolocation();
    vi.mocked(getAssignedDeliveries).mockResolvedValue([{ ...ACCEPTED }]);

    const view = renderPage();
    await screen.findByText(/5\.2 km · 12 min drive · arrive by/);

    const text = view.container.querySelector("main").textContent;
    const order = [
      "RePlate volunteer",
      "Navigation",
      "Stage 1 of 2",
      "Heading to pickup",
      "Green Leaf Cafe · 12 Main St",
      "Live position on",
      "stops ·",
      "Mark as picked up",
      "Navigate with",
      "Pickup window",
    ];

    let cursor = -1;
    for (const needle of order) {
      const at = text.indexOf(needle, cursor + 1);
      expect(at, `missing or out of order: ${needle}`).toBeGreaterThan(cursor);
      cursor = at;
    }

    // Each fact once: the stage chip is not repeated in the panel header, and
    // the removed leftovers stay removed.
    expect(text.match(/Stage 1 of 2/g)).toHaveLength(1);
    expect(text).not.toMatch(/Recommended route/);
    expect(text).not.toMatch(/Open in Maps/);
    expect(text).not.toMatch(/Area not specified/);
  });
});

describe("VolunteerNavigationPage layout", () => {
  const css = readFileSync("src/pages/VolunteerNavigationPage.css", "utf8");

  it("keeps a real height under the map at every flex level", () => {
    // The zero-height canvas bug came from a percentage chain with min-content
    // parents: the stage, the map frame and the map itself all release it.
    expect(css).toMatch(
      /\.navigation-stage\s*\{[^}]*min-height:\s*0;/,
    );
    expect(css).toMatch(
      /\.journey-map-frame\s*\{[^}]*flex:\s*1 1 auto;[^}]*min-height:\s*0;/,
    );
    expect(css).toMatch(
      /\.delivery-map\s*\{[^}]*min-height:\s*0;/,
    );
    // The canvas always has a floor, whatever the viewport height is.
    expect(css).toMatch(
      /\.delivery-map-canvas,[\s\S]*?min-height:\s*min\(320px,\s*55vh\);/,
    );
  });

  it("keeps the fullscreen HUD readable and reachable on a phone", () => {
    const panelCss = readFileSync(
      "src/components/VolunteerJourneyPanel.css",
      "utf8",
    );

    // Safe areas at every edge of the overlay, and the same at the bottom bar.
    expect(panelCss).toMatch(
      /\.journey-fullscreen\s*\{[\s\S]*?env\(safe-area-inset-top\)/,
    );
    expect(panelCss).toMatch(
      /\.journey-fullscreen-foot\s*\{[\s\S]*?env\(safe-area-inset-bottom\)/,
    );
    // A soft dark gradient under the HUD text over the map.
    expect(panelCss).toMatch(
      /\.journey-fullscreen-hud\s*\{[\s\S]*?linear-gradient\(/,
    );
    // One-handed exit at the bottom as well as the top-right button.
    expect(panelCss).toMatch(/\.journey-fullscreen-close-bottom\s*\{/);
  });
});
