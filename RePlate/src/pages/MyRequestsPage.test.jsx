// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MyRequestsPage from "./MyRequestsPage";
import {
  cancelRequest,
  subscribeRecipientRequests,
} from "../services/requestService";
import { fetchRoute } from "../services/routeService";
import { clearRecentRoutes } from "../hooks/useRoadRoute";
import { resetLocationSharing } from "../hooks/useLocationSharing";
import { geocodeAddress } from "../services/geocodingService";

vi.mock("../firebase", () => ({
  auth: { currentUser: { uid: "recipient-1" } },
  db: {},
}));

// The shared thumbnail may look a listing photo up; these tests only care that
// a request without its own image falls back to the placeholder.
vi.mock("firebase/firestore", () => ({
  doc: vi.fn(() => ({ __type: "listing" })),
  getDoc: vi.fn(() =>
    Promise.resolve({ exists: () => false, data: () => ({}) }),
  ),
  onSnapshot: vi.fn(() => () => {}),
}));

vi.mock("firebase/auth", () => ({
  onAuthStateChanged: vi.fn((_auth, callback) => {
    callback({ uid: "recipient-1" });
    return () => {};
  }),
}));

vi.mock("../services/requestService", () => ({
  subscribeRecipientRequests: vi.fn(),
  cancelRequest: vi.fn(),
}));

const { orderTrackDialogMock } = vi.hoisted(() => ({
  orderTrackDialogMock: vi.fn(() => (
    <div data-testid="order-track-dialog" role="dialog" aria-label="Order" />
  )),
}));

vi.mock("../components/OrderTrackDialog", () => ({
  default: orderTrackDialogMock,
}));

const { pickupRouteDialogMock } = vi.hoisted(() => ({
  pickupRouteDialogMock: vi.fn(() => (
    <div data-testid="pickup-route-dialog" role="dialog" aria-label="Route" />
  )),
}));

vi.mock("../components/PickupRouteDialog", () => ({
  default: pickupRouteDialogMock,
}));

const { pickupMapMock } = vi.hoisted(() => ({
  pickupMapMock: vi.fn((props) => (
    <div data-testid="pickup-map">{props.title}</div>
  )),
}));

// The lazy map surface resolves to this module; loading the real one would pull
// Mapbox GL into a page test that only cares about which props it receives.
vi.mock("../components/DeliveryRouteMap.jsx", () => ({
  default: pickupMapMock,
}));

// The inline map only routes once a position exists, and jsdom has none.
vi.mock("../services/routeService", () => ({
  fetchRoute: vi.fn().mockResolvedValue(null),
}));

// Address-only cards resolve their pin through the geocoder.
vi.mock("../services/geocodingService", () => ({
  geocodeAddress: vi.fn().mockResolvedValue(null),
}));


const PROFILE = { uid: "recipient-1", role: "recipient", firstName: "Maya" };

function request(overrides = {}) {
  return {
    id: "request-1",
    foodName: "Prepared sandwiches",
    businessName: "Green Leaf Cafe",
    quantity: 2,
    method: "pickup",
    status: "pending",
    pickupAddress: "12 Main St",
    createdAt: 300,
    ...overrides,
  };
}

let listener = null;

beforeEach(() => {
  clearRecentRoutes();
  resetLocationSharing();
  listener = null;
  geocodeAddress.mockResolvedValue(null);
  subscribeRecipientRequests.mockImplementation((_uid, onNext) => {
    listener = onNext;
    return () => {
      listener = null;
    };
  });
  cancelRequest.mockResolvedValue({ status: "cancelled" });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderPage(overrides = {}) {
  const onNavigate = vi.fn();
  const view = render(
    <MyRequestsPage profile={PROFILE} onNavigate={onNavigate} {...overrides} />,
  );

  return { onNavigate, ...view };
}

function emit(requests) {
  act(() => {
    listener?.(requests);
  });
}

function tab(name) {
  return screen.getByRole("tab", { name: new RegExp(`^${name}`) });
}

describe("MyRequestsPage shell", () => {
  it("renders one shared header with the summary and segmented tabs", () => {
    const { container } = renderPage();

    act(() => {
      listener?.([
        request({ id: "a1" }),
        request({ id: "a2" }),
        request({ id: "c1", status: "completed" }),
      ]);
    });

    const header = container.querySelector(".my-requests-header");
    const intro = container.querySelector(".my-requests-intro");
    const tabs = screen.getByRole("tablist", { name: "Request categories" });

    // The top row is only the logo and the account control…
    expect(container.querySelectorAll(".my-requests-header")).toHaveLength(1);
    expect(header.querySelector(".replate-logo")).not.toBeNull();
    expect(
      header.querySelector('button[aria-label="Account menu"]'),
    ).not.toBeNull();
    expect(within(header).queryByRole("heading")).toBeNull();

    // …and the title, subtitle and totals sit in their own block below it,
    // above the segmented control.
    expect(
      screen.getByRole("heading", { level: 1, name: "My orders" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Track every request you have made to local businesses."),
    ).toBeInTheDocument();
    expect(screen.getByText("2 active")).toBeInTheDocument();
    expect(screen.getByText("1 completed")).toBeInTheDocument();
    expect(tabs).toHaveClass("my-requests-tablist");
    expect(
      intro.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("opens the shared account menu from the header", async () => {
    const user = userEvent.setup();

    renderPage();
    await user.click(screen.getByRole("button", { name: "Account menu" }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});

describe("MyRequestsPage delivery status matrix", () => {
  const evidence = {
    deliveryAddress: "9 Elm St",
    deliveryLocation: { latitude: 40.71, longitude: -73.95 },
    volunteerId: "v1",
    volunteerName: "Maya",
    deliveryRequestId: "d1",
  };

  const cases = [
    ["delivery method", { ...evidence, method: "delivery", status: "completed" }, "Delivered"],
    ["no method, full evidence", { ...evidence, method: undefined, status: "completed" }, "Delivered"],
    ["capitalised method", { method: "Delivery", status: "completed" }, "Delivered"],
    ["deliveryRequest method", { method: "deliveryRequest", status: "completed" }, "Delivered"],
    ["dash-cased method", { method: "delivery-request", status: "completed" }, "Delivered"],
    ["address-only evidence", { deliveryAddress: "9 Elm St", method: undefined, status: "completed" }, "Delivered"],
    ["delivered status", { ...evidence, method: "delivery", status: "delivered" }, "Delivered"],
    ["bare delivered status", { method: undefined, status: "delivered" }, "Delivered"],
    [
      "pickup completed",
      { method: "pickup", status: "completed" },
      "Picked up",
    ],
  ];

  it.each(cases)(
    "prints the right chip and last step for %s",
    async (label, fields, expected) => {
      const user = userEvent.setup();

      renderPage();
      emit([request({ id: "fx", foodName: "Fixture food", ...fields })]);

      await user.click(tab("Completed"));

      const card = screen.getByText("Fixture food").closest("li");
      const steps = Array.from(
        card.querySelectorAll(".my-request-step-label"),
      ).map((step) => step.textContent);

      expect(card.querySelector(".my-request-status")).toHaveTextContent(expected);
      expect(steps.at(-1)).toBe(expected);
      expect(steps).toEqual(
        expected === "Delivered"
          ? ["Preparing your order", "Heading your way", "Almost here!", "Delivered"]
          : ["Preparing your order", "Ready for pickup", "Picked up"],
      );
      expect(label).toBeTruthy();
    },
  );
});

describe("MyRequestsPage delivered status", () => {
  it("reads a finished delivery as Delivered on the card and its step", async () => {
    const user = userEvent.setup();

    renderPage();
    emit([
      request({
        id: "d1",
        foodName: "Soup delivery",
        method: "delivery",
        status: "delivered",
        deliveryAddress: "9 Elm St",
      }),
      request({
        id: "d2",
        foodName: "Pie delivery",
        method: "delivery",
        status: "completed",
        deliveryAddress: "5 Pine St",
      }),
    ]);

    await user.click(tab("Completed"));

    const soup = screen.getByText("Soup delivery").closest("li");
    const pie = screen.getByText("Pie delivery").closest("li");

    expect(soup.querySelector(".my-request-status")).toHaveTextContent(
      "Delivered",
    );
    expect(pie.querySelector(".my-request-status")).toHaveTextContent(
      "Delivered",
    );
    // The final progress step is Delivered too, not a generic completion.
    expect(
      Array.from(soup.querySelectorAll(".my-request-step-label")).map(
        (label) => label.textContent,
      ),
    ).toContain("Delivered");
  });
});

describe("MyRequestsPage subscriptions and tabs", () => {
  it("subscribes for the signed-in recipient only", () => {
    renderPage();

    expect(subscribeRecipientRequests).toHaveBeenCalledTimes(1);
    expect(subscribeRecipientRequests).toHaveBeenCalledWith(
      "recipient-1",
      expect.any(Function),
      expect.any(Function),
    );
  });

  it("shows a loading skeleton until the first snapshot", () => {
    renderPage();

    expect(screen.getByText("Loading your requests...")).toBeInTheDocument();
    expect(
      screen.queryByRole("tablist", { name: "Request categories" }),
    ).not.toBeInTheDocument();
  });

  it("counts requests per tab and never mixes categories", () => {
    renderPage();
    emit([
      request({ id: "a1", status: "pending" }),
      request({ id: "a2", status: "volunteer_assigned", method: "delivery" }),
      request({ id: "c1", status: "completed" }),
      request({ id: "x1", status: "cancelled" }),
      request({ id: "x2", status: "declined" }),
    ]);

    expect(tab("Active")).toHaveTextContent("2");
    expect(tab("Completed")).toHaveTextContent("1");
    expect(tab("Cancelled")).toHaveTextContent("2");

    const panel = screen.getByRole("tabpanel");
    expect(panel).toHaveAttribute("aria-labelledby", "my-requests-tab-active");
    expect(panel.querySelectorAll(".my-request-card")).toHaveLength(2);
  });

  it("switches to the completed and cancelled tabs", async () => {
    const user = userEvent.setup();
    renderPage();
    emit([
      request({ id: "a1", foodName: "Active soup" }),
      request({ id: "c1", foodName: "Completed pie", status: "completed" }),
      request({ id: "x1", foodName: "Cancelled bread", status: "cancelled" }),
    ]);

    await user.click(tab("Completed"));
    expect(tab("Completed")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Completed pie")).toBeInTheDocument();
    expect(screen.queryByText("Active soup")).not.toBeInTheDocument();

    await user.click(tab("Cancelled"));
    expect(screen.getByText("Cancelled bread")).toBeInTheDocument();
    expect(screen.queryByText("Completed pie")).not.toBeInTheDocument();
  });

  it("orders requests newest first within a tab", () => {
    renderPage();
    emit([
      request({ id: "old", foodName: "Older soup", createdAt: 100 }),
      request({ id: "new", foodName: "Newer soup", createdAt: 300 }),
    ]);

    const cards = document.querySelectorAll(".my-request-card");
    expect(within(cards[0]).getByText("Newer soup")).toBeInTheDocument();
    expect(within(cards[1]).getByText("Older soup")).toBeInTheDocument();
  });
});

describe("MyRequestsPage empty states", () => {
  it("shows the page-level empty state with no requests at all", async () => {
    const user = userEvent.setup();
    const { onNavigate } = renderPage();
    emit([]);

    expect(screen.getByText("No requests yet")).toBeInTheDocument();
    await user.click(document.querySelector(".my-requests-primary"));
    expect(onNavigate).toHaveBeenCalledWith("browse");
  });

  it("shows per-tab copy", async () => {
    const user = userEvent.setup();
    const { onNavigate } = renderPage();
    emit([request({ id: "c1", status: "completed" })]);

    await user.click(tab("Active"));
    expect(
      screen.getByText("You don't have any active requests."),
    ).toBeInTheDocument();
    expect(screen.getByText(/Request food from a nearby business/)).toBeInTheDocument();

    await user.click(document.querySelector(".my-requests-primary"));
    expect(onNavigate).toHaveBeenCalledWith("browse");

    await user.click(tab("Cancelled"));
    expect(
      screen.getByText("You don't have any cancelled requests."),
    ).toBeInTheDocument();

    await user.click(tab("Completed"));
    expect(screen.getByText("Prepared sandwiches")).toBeInTheDocument();
    expect(document.querySelectorAll(".my-request-card")).toHaveLength(1);
  });
});

describe("MyRequestsPage cards", () => {
  it("renders a pending pickup card with a working cancel action", async () => {
    const user = userEvent.setup();
    renderPage();
    emit([request({ id: "request-9", status: "pending" })]);

    const card = document.querySelector(".my-request-card");
    expect(within(card).getByText("Prepared sandwiches")).toBeInTheDocument();
    expect(within(card).getByText("Green Leaf Cafe")).toBeInTheDocument();
    expect(within(card).getByText(/2 servings/)).toBeInTheDocument();
    expect(within(card).getByText(/Pickup/)).toBeInTheDocument();
    expect(
      within(card).getByText("Preparing your order", {
        selector: ".my-request-status",
      }),
    ).toBeInTheDocument();
    expect(within(card).getByText("12 Main St")).toBeInTheDocument();

    await user.click(within(card).getByRole("button", { name: "Cancel request" }));

    expect(cancelRequest).toHaveBeenCalledWith("request-9", "recipient-1");
    expect(screen.queryByTestId("order-track-dialog")).not.toBeInTheDocument();
  });

  it("opens the order window when the card is clicked", async () => {
    const user = userEvent.setup();
    renderPage();
    emit([request({ id: "request-9", status: "ready" })]);

    const card = document.querySelector(".my-request-card");
    await user.click(card);

    expect(screen.getByTestId("order-track-dialog")).toBeInTheDocument();
    expect(orderTrackDialogMock.mock.calls.at(-1)[0].request).toMatchObject({
      id: "request-9",
    });
  });

  it("hides cancel for completed requests", () => {
    renderPage();
    emit([request({ id: "c1", status: "completed" })]);

    const panel = screen.getByRole("tabpanel");
    expect(
      within(panel).queryByRole("button", { name: "Cancel request" }),
    ).not.toBeInTheDocument();
  });

  it("keeps the cancel action for a preparing request", async () => {
    const user = userEvent.setup();
    renderPage();
    emit([request({ id: "request-9", status: "preparing" })]);

    const card = document.querySelector(".my-request-card");
    const cancel = within(card).getByRole("button", { name: "Cancel request" });

    expect(
      within(card).queryByText("This order can no longer be cancelled."),
    ).not.toBeInTheDocument();

    await user.click(cancel);

    expect(cancelRequest).toHaveBeenCalledWith("request-9", "recipient-1");
  });

  it("explains the locked state on a ready request instead of offering cancel", () => {
    renderPage();
    emit([request({ id: "r1", status: "ready" })]);

    const card = document.querySelector(".my-request-card");
    expect(
      within(card).queryByRole("button", { name: "Cancel request" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getAllByText("This order can no longer be cancelled."),
    ).toHaveLength(1);
    expect(document.querySelectorAll(".my-request-locked")).toHaveLength(1);
  });

  it("explains the locked state on a picked up request", () => {
    renderPage();
    emit([request({ id: "p1", method: "delivery", status: "picked_up" })]);

    const card = document.querySelector(".my-request-card");
    expect(
      within(card).queryByRole("button", { name: "Cancel request" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getAllByText("This order can no longer be cancelled."),
    ).toHaveLength(1);
  });

  it("shows neither cancel nor the locked line for a completed request", async () => {
    const user = userEvent.setup();
    renderPage();
    emit([request({ id: "c1", status: "completed" })]);

    await user.click(tab("Completed"));

    const card = document.querySelector(".my-request-card");
    expect(
      within(card).queryByRole("button", { name: "Cancel request" }),
    ).not.toBeInTheDocument();
    expect(
      within(card).queryByText("This order can no longer be cancelled."),
    ).not.toBeInTheDocument();
  });

  it("shows cancel and no locked line for a pending request", () => {
    renderPage();
    emit([request({ id: "request-9", status: "pending" })]);

    const card = document.querySelector(".my-request-card");
    expect(
      within(card).getByRole("button", { name: "Cancel request" }),
    ).toBeInTheDocument();
    expect(
      within(card).queryByText("This order can no longer be cancelled."),
    ).not.toBeInTheDocument();
  });

  it("shows the volunteer line for delivery requests", () => {
    renderPage();
    emit([
      request({
        id: "d1",
        method: "delivery",
        status: "volunteer_assigned",
        deliveryAddress: "5 Pine St",
        volunteerName: "Maya Chen",
      }),
      request({
        id: "d2",
        method: "delivery",
        status: "awaiting_volunteer",
        deliveryAddress: "7 Pine St",
        volunteerId: "volunteer-2",
      }),
    ]);

    expect(screen.getByText("5 Pine St")).toBeInTheDocument();
    expect(screen.getByText("Volunteer: Maya Chen")).toBeInTheDocument();

    const volunteerLines = document.querySelectorAll(".my-request-volunteer");
    expect(volunteerLines).toHaveLength(2);
    expect(volunteerLines[1]).toHaveTextContent("Volunteer assigned");
    expect(screen.getAllByText(/Free delivery/).length).toBeGreaterThan(0);
  });

  it("shows a placeholder thumbnail when the request has no image", () => {
    renderPage();
    emit([request({ id: "no-image" })]);

    expect(document.querySelector("img.my-request-thumb")).toBeNull();
    expect(
      document.querySelector(".my-request-thumb.request-thumb--placeholder"),
    ).toBeInTheDocument();
  });

  it("renders the real image when the request has one", () => {
    renderPage();
    emit([request({ id: "with-image", image: "data:image/png;base64,abc" })]);

    const image = document.querySelector("img.my-request-thumb");
    expect(image).toHaveAttribute("src", "data:image/png;base64,abc");
  });
});

describe("MyRequestsPage progress tracker", () => {
  it("reaches the awaiting volunteer step without completing volunteer steps", () => {
    renderPage();
    emit([
      request({
        id: "d1",
        method: "delivery",
        status: "awaiting_volunteer",
        volunteerId: "volunteer-1",
      }),
    ]);

    expect(
      screen.getByText("Preparing your order", { selector: ".my-request-status" }),
    ).toBeInTheDocument();

    const steps = Array.from(
      document.querySelectorAll(".my-request-step"),
    ).map((step) => `${step.className.split("--")[1]} :: ${step.textContent}`);

    expect(steps).toEqual([
      "current :: Preparing your order",
      "upcoming :: Heading your way",
      "upcoming :: Almost here!",
      "upcoming :: Delivered",
    ]);
  });

  it("marks every delivery step done for a delivered request", async () => {
    const user = userEvent.setup();
    renderPage();
    emit([
      request({
        id: "d2",
        method: "delivery",
        status: "delivered",
        volunteerName: "Maya Chen",
      }),
    ]);

    await user.click(tab("Completed"));

    const steps = Array.from(document.querySelectorAll(".my-request-step"));
    expect(steps).toHaveLength(4);
    expect(steps.slice(0, 3).every((step) => step.className.includes("--done"))).toBe(
      true,
    );
    expect(steps[3].className).toContain("--current");

    // The finished order keeps its last step current, so that step has to tick
    // too: four ticks across four steps.
    expect(
      document.querySelectorAll(".my-request-step-dot .bi-check-lg"),
    ).toHaveLength(4);
    expect(
      steps[3].querySelector(".my-request-step-dot .bi-check-lg"),
    ).not.toBeNull();
  });

  it("ticks all three steps of a collected pickup", () => {
    renderPage();
    emit([request({ id: "p1", method: "pickup", status: "picked_up" })]);

    const steps = Array.from(document.querySelectorAll(".my-request-step"));
    expect(steps).toHaveLength(3);
    expect(steps[2].className).toContain("--current");
    expect(
      document.querySelectorAll(".my-request-step-dot .bi-check-lg"),
    ).toHaveLength(3);
  });

  it("leaves the current step unticked while an order is still in progress", () => {
    renderPage();
    emit([request({ id: "d5", method: "delivery", status: "preparing" })]);

    const steps = Array.from(document.querySelectorAll(".my-request-step"));
    expect(steps).toHaveLength(4);

    const current = steps.filter((step) =>
      step.className.includes("--current"),
    );
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent("Preparing your order");
    expect(current[0].querySelector(".bi-check-lg")).toBeNull();
    expect(
      document.querySelectorAll(".my-request-step-dot .bi-check-lg"),
    ).toHaveLength(0);
  });

  it("shows a finished tracker for completed requests and none for cancelled", async () => {
    const user = userEvent.setup();
    renderPage();
    emit([
      request({ id: "c1", status: "completed" }),
      request({ id: "x1", status: "cancelled" }),
    ]);

    await user.click(tab("Completed"));
    const completedSteps = Array.from(
      document.querySelectorAll(".my-request-step"),
    );
    expect(completedSteps).toHaveLength(3);
    expect(completedSteps[2].className).toContain("--current");

    await user.click(tab("Cancelled"));
    expect(document.querySelector(".my-request-progress")).toBeNull();
  });
});

describe("MyRequestsPage errors", () => {
  it("announces a subscription error", () => {
    renderPage();

    act(() => {
      const [, , onError] = subscribeRecipientRequests.mock.calls[0];
      onError(new Error("permission-denied"));
    });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Your requests could not be loaded right now.",
    );
  });

  it("shows a per-card error when cancelling fails", async () => {
    const user = userEvent.setup();
    cancelRequest.mockRejectedValueOnce(new Error("This listing is no longer available."));
    renderPage();
    emit([request({ id: "request-9" })]);

    await user.click(screen.getByRole("button", { name: "Cancel request" }));

    expect(
      await screen.findByText("This listing is no longer available."),
    ).toBeInTheDocument();
  });
});

describe("MyRequestsPage inline route map", () => {
  const PICKUP_POINT = { latitude: 40.7411, longitude: -73.9897 };
  const DROPOFF_POINT = { latitude: 40.73, longitude: -73.97 };
  const VOLUNTEER_POINT = { latitude: 40.72, longitude: -73.96 };
  const RECIPIENT_POINT = { latitude: 40.7001, longitude: -73.9001 };
  const ROUTE_POINTS = [
    [40.7001, -73.9001],
    [40.72, -73.94],
    [40.7411, -73.9897],
  ];

  function deliveryRequest(overrides = {}) {
    return request({
      id: "d1",
      method: "delivery",
      status: "awaiting_volunteer",
      pickupLocation: PICKUP_POINT,
      deliveryLocation: DROPOFF_POINT,
      volunteerLocation: VOLUNTEER_POINT,
      deliveryAddress: "9 Elm St",
      ...overrides,
    });
  }

  function lastMapProps() {
    const calls = pickupMapMock.mock.calls;
    return calls.length ? calls[calls.length - 1][0] : null;
  }

  // Location is opt-in on every recipient map: the button starts the watch.
  function installWatch() {
    const watch = { success: null, watchPosition: vi.fn(), clearWatch: vi.fn() };
    watch.watchPosition.mockImplementation((onSuccess) => {
      watch.success = onSuccess;
      return 3;
    });
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        watchPosition: watch.watchPosition,
        clearWatch: watch.clearWatch,
      },
    });

    return watch;
  }

  afterEach(() => {
    delete navigator.geolocation;
  });

  it("draws a live, interactive route map under the tracker, no click needed", async () => {
    const user = userEvent.setup();
    const watch = installWatch();
    fetchRoute.mockResolvedValueOnce({
      distanceMeters: 2100,
      durationSeconds: 480,
      points: ROUTE_POINTS,
    });

    renderPage();
    emit([request({ id: "p1", pickupLocation: PICKUP_POINT })]);

    // The map is on the card itself: nothing was clicked and nothing opened.
    expect(await screen.findByTestId("pickup-map")).toBeInTheDocument();
    expect(orderTrackDialogMock).not.toHaveBeenCalled();
    expect(pickupRouteDialogMock).not.toHaveBeenCalled();

    const card = screen.getByText("Prepared sandwiches").closest("li");
    // The recipient's own dot is opt-in; one click starts the watch.
    await user.click(
      within(card).getByRole("button", { name: "Enable location" }),
    );
    act(() => watch.success({ coords: RECIPIENT_POINT }));

    await waitFor(() =>
      expect(lastMapProps()?.routeGeometry).toEqual(ROUTE_POINTS),
    );

    const steps = card.querySelector(".my-request-progress");
    const mapBlock = card.querySelector(".pickup-route-map");

    expect(
      steps.compareDocumentPosition(mapBlock) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    expect(lastMapProps()).toMatchObject({
      pickup: RECIPIENT_POINT,
      dropoff: PICKUP_POINT,
      viewer: RECIPIENT_POINT,
      showPickupPin: false,
      dropoffLabel: "Pickup",
      routeGeometry: ROUTE_POINTS,
      scrollWheelZoom: false,
    });
    // The recipient is the blue viewer dot, never the teal volunteer dot.
    expect(lastMapProps().live).toBeUndefined();
    // The inline map takes no gestures: every tap opens the large view.
    expect(lastMapProps().interactive).toBe(false);
    expect(lastMapProps().scrollWheelZoom).toBe(false);
    expect(lastMapProps().variant ?? "navigation").not.toBe("minimal");

    expect(card.querySelector(".pickup-route-map").textContent).toContain(
      "2.1 km · 8 min drive · arrive about",
    );

    // One card, one map.
    expect(screen.getAllByTestId("pickup-map")).toHaveLength(1);
  });

  it("draws the delivery route beneath the progress steps too", async () => {
    renderPage();
    emit([deliveryRequest()]);

    expect(await screen.findByTestId("pickup-map")).toBeInTheDocument();

    const card = screen.getByText("Prepared sandwiches").closest("li");
    const steps = card.querySelector(".my-request-progress");
    const mapBlock = card.querySelector(".pickup-route-map");

    expect(
      steps.compareDocumentPosition(mapBlock) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    const mapProps = lastMapProps();
    expect(mapProps).toMatchObject({
      pickup: PICKUP_POINT,
      dropoff: DROPOFF_POINT,
      live: VOLUNTEER_POINT,
      pickupLabel: "Pickup",
      dropoffLabel: "Drop-off",
      scrollWheelZoom: false,
    });
    expect(mapProps.variant ?? "navigation").not.toBe("minimal");
    // The card's map is a tap target, not a map to steer.
    expect(mapProps.interactive).toBe(false);
    // No position is needed: a delivery route runs business -> recipient.
    expect(
      screen.queryByText(
        "Share your location to see the route from where you are.",
      ),
    ).not.toBeInTheDocument();
  });

  it("keeps the business pin and no line until location is enabled", async () => {
    installWatch();
    renderPage();
    emit([request({ id: "p1", pickupLocation: PICKUP_POINT })]);

    await screen.findByTestId("pickup-map");

    const mapProps = lastMapProps();
    expect(mapProps).toMatchObject({
      pickup: PICKUP_POINT,
      pickupLabel: "Pickup",
      center: PICKUP_POINT,
    });
    expect(mapProps.dropoff).toBeUndefined();
    expect(mapProps.viewer).toBeUndefined();
    expect(mapProps.routeGeometry).toBeUndefined();
    expect(fetchRoute).not.toHaveBeenCalled();
    expect(mapProps.variant ?? "navigation").not.toBe("minimal");

    const card = screen.getByText("Prepared sandwiches").closest("li");
    expect(
      within(card).getByRole("button", { name: "Enable location" }),
    ).toBeInTheDocument();
  });

  it("prints the route summary inside the map block", async () => {
    fetchRoute.mockResolvedValueOnce({
      distanceMeters: 2100,
      durationSeconds: 480,
      points: ROUTE_POINTS,
    });
    renderPage();
    emit([deliveryRequest()]);

    const summary = await screen.findByText(
      /2\.1 km · 8 min drive · arrive about/,
    );
    const card = screen.getByText("Prepared sandwiches").closest("li");

    expect(card.querySelector(".pickup-route-map").contains(summary)).toBe(true);
  });

  it("opens the enlarged map straight from a pickup map tap", async () => {
    const user = userEvent.setup();
    renderPage();
    emit([request({ id: "p1", pickupLocation: PICKUP_POINT })]);

    const card = screen.getByText("Prepared sandwiches").closest("li");
    await user.click(
      within(card).getByRole("button", {
        name: "Open the large map for Green Leaf Cafe",
      }),
    );

    // One step: the route dialog, and no order window at all.
    expect(screen.getByTestId("pickup-route-dialog")).toBeInTheDocument();
    expect(screen.queryByTestId("order-track-dialog")).not.toBeInTheDocument();
    expect(pickupRouteDialogMock).toHaveBeenCalledTimes(1);
    expect(pickupRouteDialogMock.mock.calls[0][0]).toMatchObject({
      request: expect.objectContaining({ id: "p1" }),
    });
    // The click stopped before the card's own handler ran.
    expect(orderTrackDialogMock).not.toHaveBeenCalled();
  });

  it("opens the enlarged map from a tap anywhere on the block", async () => {
    const user = userEvent.setup();
    renderPage();
    emit([request({ id: "p1", pickupLocation: PICKUP_POINT })]);

    const card = screen.getByText("Prepared sandwiches").closest("li");
    const block = card.querySelector(".pickup-route-map");
    await user.click(block);

    expect(pickupRouteDialogMock).toHaveBeenCalledTimes(1);
    expect(orderTrackDialogMock).not.toHaveBeenCalled();
  });

  it("opens the enlarged map from the keyboard", async () => {
    const user = userEvent.setup();
    renderPage();
    emit([request({ id: "p1", pickupLocation: PICKUP_POINT })]);

    const card = screen.getByText("Prepared sandwiches").closest("li");
    within(card)
      .getByRole("button", { name: "Open the large map for Green Leaf Cafe" })
      .focus();

    await user.keyboard("{Enter}");

    expect(pickupRouteDialogMock).toHaveBeenCalledTimes(1);
    expect(orderTrackDialogMock).not.toHaveBeenCalled();
  });

  it("still opens the order window from the card heading", async () => {
    const user = userEvent.setup();
    renderPage();
    emit([request({ id: "p1", pickupLocation: PICKUP_POINT })]);

    const card = screen.getByText("Prepared sandwiches").closest("li");
    await user.click(within(card).getByRole("heading", { level: 3 }));

    expect(screen.getByTestId("order-track-dialog")).toBeInTheDocument();
    expect(orderTrackDialogMock).toHaveBeenCalledTimes(1);
    expect(pickupRouteDialogMock).not.toHaveBeenCalled();
  });

  it("opens the order window when a delivery card's map is tapped", async () => {
    const user = userEvent.setup();
    renderPage();
    emit([deliveryRequest()]);

    const card = screen.getByText("Prepared sandwiches").closest("li");
    await user.click(
      within(card).getByRole("button", {
        name: "Open the large map for Green Leaf Cafe",
      }),
    );

    expect(screen.getByTestId("order-track-dialog")).toBeInTheDocument();
    expect(screen.queryByTestId("pickup-route-dialog")).not.toBeInTheDocument();
    expect(orderTrackDialogMock).toHaveBeenCalledTimes(1);
    expect(orderTrackDialogMock.mock.calls[0][0]).toMatchObject({
      request: expect.objectContaining({ id: "d1" }),
    });
    expect(pickupRouteDialogMock).not.toHaveBeenCalled();
  });

  it("opens the larger route view from Enlarge map", async () => {
    const user = userEvent.setup();
    renderPage();
    emit([request({ id: "p1", pickupLocation: PICKUP_POINT })]);

    await user.click(
      await screen.findByRole("button", { name: "Enlarge map" }),
    );

    expect(pickupRouteDialogMock).toHaveBeenCalledTimes(1);
    expect(pickupRouteDialogMock.mock.calls[0][0]).toMatchObject({
      request: expect.objectContaining({ id: "p1" }),
    });
    expect(orderTrackDialogMock).not.toHaveBeenCalled();
  });

  it("opens the order window from a delivery card's Enlarge map", async () => {
    const user = userEvent.setup();
    renderPage();
    emit([deliveryRequest()]);

    await user.click(
      await screen.findByRole("button", { name: "Enlarge map" }),
    );

    expect(screen.getByTestId("order-track-dialog")).toBeInTheDocument();
    expect(screen.queryByTestId("pickup-route-dialog")).not.toBeInTheDocument();
    expect(orderTrackDialogMock).toHaveBeenCalledTimes(1);
    expect(orderTrackDialogMock.mock.calls[0][0]).toMatchObject({
      request: expect.objectContaining({ id: "d1" }),
    });
    expect(pickupRouteDialogMock).not.toHaveBeenCalled();
  });

  it("keeps the address text when a pickup has neither a pin nor an address", async () => {
    renderPage();
    emit([
      request({
        id: "p2",
        pickupLocation: undefined,
        pickupAddress: undefined,
        pickupArea: undefined,
      }),
    ]);

    expect(screen.getByText("Pickup address not set")).toBeInTheDocument();
    expect(screen.queryByTestId("pickup-map")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Enlarge map" }),
    ).not.toBeInTheDocument();
    expect(pickupMapMock).not.toHaveBeenCalled();
  });

  it("keeps the address text when a delivery has no drop-off end", async () => {
    renderPage();
    emit([
      deliveryRequest({
        deliveryLocation: undefined,
        deliveryAddress: undefined,
      }),
    ]);

    expect(screen.getByText("Delivery address not set")).toBeInTheDocument();
    expect(screen.queryByTestId("pickup-map")).not.toBeInTheDocument();
    expect(pickupMapMock).not.toHaveBeenCalled();
  });

  it("draws the map for an address-only order once geocoding lands", async () => {
    geocodeAddress.mockResolvedValue({
      latitude: 40.641587,
      longitude: -73.96322,
      placeName: "1610 Cortelyou Road, Brooklyn, New York 11226",
    });

    renderPage();
    emit([
      request({
        id: "p5",
        status: "ready",
        pickupLocation: undefined,
        pickupAddress: "1610 Cortelyou Road, Brooklyn, NY 11226",
      }),
    ]);

    expect(
      screen.getByText("1610 Cortelyou Road, Brooklyn, NY 11226"),
    ).toBeInTheDocument();
    expect(await screen.findByTestId("pickup-map")).toBeInTheDocument();
    expect(geocodeAddress).toHaveBeenCalledWith(
      "1610 Cortelyou Road, Brooklyn, NY 11226",
    );

    const card = screen.getByText("Prepared sandwiches").closest("li");
    const steps = card.querySelector(".my-request-progress");
    const mapBlock = card.querySelector(".pickup-route-map");
    expect(
      steps.compareDocumentPosition(mapBlock) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    expect(lastMapProps()).toMatchObject({
      pickup: { latitude: 40.641587, longitude: -73.96322 },
      pickupLabel: "Pickup",
      center: { latitude: 40.641587, longitude: -73.96322 },
    });
  });

  it("falls back to the address text when geocoding fails", async () => {
    renderPage();
    emit([
      request({
        id: "p6",
        pickupLocation: undefined,
        pickupAddress: "12 Nowhere Lane",
      }),
    ]);

    expect(screen.getByText("12 Nowhere Lane")).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Enlarge map" }),
      ).not.toBeInTheDocument(),
    );
    expect(geocodeAddress).toHaveBeenCalledWith("12 Nowhere Lane");
    expect(screen.queryByTestId("pickup-map")).not.toBeInTheDocument();
  });

  it("offers no route for a cancelled pickup", async () => {
    const user = userEvent.setup();
    renderPage();
    emit([
      request({
        id: "p3",
        status: "cancelled",
        pickupLocation: PICKUP_POINT,
      }),
    ]);

    await user.click(tab("Cancelled"));

    expect(screen.getByText("Prepared sandwiches")).toBeInTheDocument();
    expect(screen.queryByTestId("pickup-map")).not.toBeInTheDocument();
    expect(pickupMapMock).not.toHaveBeenCalled();
  });

  it("offers no route for a cancelled delivery", async () => {
    const user = userEvent.setup();
    renderPage();
    emit([deliveryRequest({ status: "cancelled" })]);

    await user.click(tab("Cancelled"));

    expect(screen.getByText("Prepared sandwiches")).toBeInTheDocument();
    expect(screen.queryByTestId("pickup-map")).not.toBeInTheDocument();
    expect(pickupMapMock).not.toHaveBeenCalled();
  });

  it.each(["preparing", "ready", "picked_up"])(
    "renders the inline map for a %s pickup order in the Active tab",
    async (status) => {
      renderPage();
      emit([request({ id: "p-active", status, pickupLocation: PICKUP_POINT })]);

      expect(await screen.findByTestId("pickup-map")).toBeInTheDocument();
      expect(screen.getByRole("tab", { name: /^Active/ })).toHaveAttribute(
        "aria-selected",
        "true",
      );
    },
  );

  it("keeps the map and every live row on an active card", async () => {
    renderPage();
    emit([deliveryRequest()]);

    const map = await screen.findByTestId("pickup-map");
    const card = screen.getByText("Prepared sandwiches").closest("li");
    const steps = card.querySelector(".my-request-progress");

    expect(
      steps.compareDocumentPosition(map) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(card.querySelector(".pickup-route-map")).not.toBeNull();
    expect(card.querySelector(".my-request-volunteer")).toHaveTextContent(
      /Volunteer/,
    );
    expect(within(card).getByText("9 Elm St")).toBeInTheDocument();
    expect(within(card).getByText(/2 servings/)).toBeInTheDocument();
    // The recipient-facing copy, not the business-side status.
    expect(card.querySelector(".my-request-status")).toHaveTextContent(
      "Preparing your order",
    );
    expect(card.querySelector(".location-toggle")).not.toBeNull();
  });

  it("builds no map instance for the Completed or Cancelled tabs", async () => {
    const user = userEvent.setup();
    renderPage();
    emit([
      request({ id: "c1", status: "completed", pickupLocation: PICKUP_POINT }),
      request({ id: "x1", status: "cancelled", pickupLocation: PICKUP_POINT }),
    ]);

    await user.click(tab("Completed"));
    await user.click(tab("Cancelled"));

    expect(pickupMapMock).not.toHaveBeenCalled();
  });

  it("adds no map instance when switching to a finished tab", async () => {
    const user = userEvent.setup();
    renderPage();
    emit([
      request({ id: "a1", status: "preparing", pickupLocation: PICKUP_POINT }),
      request({ id: "c1", status: "completed", pickupLocation: PICKUP_POINT }),
    ]);

    await screen.findByTestId("pickup-map");
    const built = pickupMapMock.mock.calls.length;
    expect(built).toBeGreaterThan(0);

    await user.click(tab("Completed"));

    expect(pickupMapMock.mock.calls.length).toBe(built);
  });
});

describe("MyRequestsPage finished cards are lean", () => {
  const PICKUP_POINT = { latitude: 40.7411, longitude: -73.9897 };
  const DROPOFF_POINT = { latitude: 40.73, longitude: -73.97 };

  function finished(overrides = {}) {
    return request({
      id: "f1",
      method: "delivery",
      pickupLocation: PICKUP_POINT,
      deliveryLocation: DROPOFF_POINT,
      pickupAddress: "12 Main St",
      deliveryAddress: "9 Elm St",
      volunteerName: "Maya Chen",
      quantity: 2,
      ...overrides,
    });
  }

  it("keeps a completed card to the essentials, with no map", async () => {
    const user = userEvent.setup();
    renderPage();
    emit([finished({ status: "completed" })]);

    await user.click(tab("Completed"));

    const card = screen.getByText("Prepared sandwiches").closest("li");

    // Nothing live: no map, no volunteer, no location control.
    expect(card.querySelector('[data-testid="pickup-map"]')).toBeNull();
    expect(card.querySelector(".pickup-route-map")).toBeNull();
    expect(card.querySelector(".my-request-map")).toBeNull();
    expect(card.querySelector(".my-request-volunteer")).toBeNull();
    expect(within(card).queryByText(/Volunteer:/)).not.toBeInTheDocument();
    expect(card.querySelector(".location-toggle")).toBeNull();
    expect(within(card).queryByRole("button", { name: "Enable location" })).toBeNull();
    expect(within(card).queryByRole("button", { name: "Stop sharing" })).toBeNull();
    expect(within(card).queryByText(/km ·/)).not.toBeInTheDocument();

    // What a finished order still says at a glance.
    expect(card.querySelector("h3")).toHaveTextContent("Prepared sandwiches");
    expect(card).toHaveTextContent("Green Leaf Cafe");
    expect(card.querySelector(".my-request-status")).toHaveTextContent(
      "Delivered",
    );
    expect(card).toHaveTextContent("2 servings");
    expect(card).toHaveTextContent("Free delivery");
    expect(card).toHaveTextContent(/Requested/);
    expect(within(card).getByText("9 Elm St")).toBeInTheDocument();
  });

  it("keeps a cancelled card just as lean", async () => {
    const user = userEvent.setup();
    renderPage();
    emit([finished({ id: "x1", status: "cancelled" })]);

    await user.click(tab("Cancelled"));

    const card = screen.getByText("Prepared sandwiches").closest("li");

    expect(card.querySelector('[data-testid="pickup-map"]')).toBeNull();
    expect(card.querySelector(".pickup-route-map")).toBeNull();
    expect(card.querySelector(".my-request-map")).toBeNull();
    expect(card.querySelector(".my-request-volunteer")).toBeNull();
    expect(card.querySelector(".location-toggle")).toBeNull();
    // A cancelled order never showed the tracker; it still does not.
    expect(card.querySelector(".my-request-progress")).toBeNull();

    expect(card.querySelector("h3")).toHaveTextContent("Prepared sandwiches");
    expect(card.querySelector(".my-request-status")).toHaveTextContent(
      "Cancelled",
    );
    expect(card).toHaveTextContent("Free delivery");
    expect(card).toHaveTextContent(/Requested/);
    expect(within(card).getByText("9 Elm St")).toBeInTheDocument();
  });
});

describe("MyRequestsPage lazy map mount", () => {
  const PICKUP_POINT = { latitude: 40.7411, longitude: -73.9897 };

  class FakeObserver {
    static instances = [];

    constructor(callback, options) {
      this.callback = callback;
      this.options = options;
      this.observed = [];
      this.disconnected = false;
      FakeObserver.instances.push(this);
    }

    observe(node) {
      this.observed.push(node);
    }

    disconnect() {
      this.disconnected = true;
    }

    trigger(isIntersecting = true) {
      this.callback(
        this.observed.map((target) => ({ isIntersecting, target })),
        this,
      );
    }
  }

  const originalObserver = window.IntersectionObserver;

  beforeEach(() => {
    FakeObserver.instances = [];
    window.IntersectionObserver = FakeObserver;
  });

  afterEach(() => {
    if (originalObserver === undefined) {
      delete window.IntersectionObserver;
    } else {
      window.IntersectionObserver = originalObserver;
    }
  });

  it("defers the map until the observer reports intersection", async () => {
    renderPage();
    emit([request({ id: "p1", pickupLocation: PICKUP_POINT })]);

    expect(FakeObserver.instances).toHaveLength(1);
    expect(FakeObserver.instances[0].options).toMatchObject({
      rootMargin: "300px 0px",
    });
    expect(screen.queryByTestId("pickup-map")).not.toBeInTheDocument();

    act(() => FakeObserver.instances[0].trigger(true));

    expect(await screen.findByTestId("pickup-map")).toBeInTheDocument();
    // Seen once is enough: the observer is dropped, the map stays.
    expect(FakeObserver.instances[0].disconnected).toBe(true);
    expect(FakeObserver.instances).toHaveLength(1);

    act(() => FakeObserver.instances[0].trigger(false));
    expect(screen.getByTestId("pickup-map")).toBeInTheDocument();
  });

  it("mounts immediately when the browser has no observer", async () => {
    delete window.IntersectionObserver;

    renderPage();
    emit([request({ id: "p1", pickupLocation: PICKUP_POINT })]);

    expect(await screen.findByTestId("pickup-map")).toBeInTheDocument();
    expect(pickupMapMock).toHaveBeenCalled();
  });
});
