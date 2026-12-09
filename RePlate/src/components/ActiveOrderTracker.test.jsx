// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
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
import ActiveOrderTracker from "./ActiveOrderTracker";
import { subscribeRecipientRequests } from "../services/requestService";
import { fetchRoute } from "../services/routeService";
import { clearRecentRoutes } from "../hooks/useRoadRoute";
import { resetLocationSharing } from "../hooks/useLocationSharing";
import { recipientProgressSteps, recipientStatusLabel } from "../domain/requests";
import { geocodeAddress } from "../services/geocodingService";

vi.mock("../services/requestService", () => ({
  subscribeRecipientRequests: vi.fn(),
}));

vi.mock("../services/routeService", () => ({
  fetchRoute: vi.fn(),
}));

vi.mock("../firebase", () => ({ db: {} }));

const { routeMapMock } = vi.hoisted(() => ({
  routeMapMock: vi.fn((props) => (
    <div data-testid="route-map">{props.title}</div>
  )),
}));

vi.mock("./DeliveryRouteMap.jsx", () => ({
  default: routeMapMock,
}));

// The pickup map resolves addresses through the geocoder; these tests decide.
vi.mock("../services/geocodingService", () => ({
  geocodeAddress: vi.fn().mockResolvedValue(null),
}));

const { getDocMock } = vi.hoisted(() => ({ getDocMock: vi.fn() }));

vi.mock("firebase/firestore", () => ({
  doc: vi.fn((_db, collection, id) => ({ __type: "listing", collection, id })),
  getDoc: getDocMock,
}));

const { orderTrackDialogMock } = vi.hoisted(() => ({
  orderTrackDialogMock: vi.fn(() => (
    <div data-testid="order-track-dialog" role="dialog" aria-label="Order" />
  )),
}));

vi.mock("./OrderTrackDialog", () => ({
  default: orderTrackDialogMock,
}));

const PROFILE = { uid: "recipient-1", role: "recipient" };
const NOW = new Date(2026, 0, 15, 18, 41, 0);
const PICKUP_POINT = { latitude: 40.7411, longitude: -73.9897 };
const DROPOFF_POINT = { latitude: 40.71, longitude: -73.95 };

function request(overrides = {}) {
  return {
    id: "request-1",
    foodName: "Prepared sandwiches",
    businessName: "Green Leaf Cafe",
    quantity: 2,
    method: "pickup",
    status: "pending",
    createdAt: 200,
    ...overrides,
  };
}

function deliveryRequest(overrides = {}) {
  return request({
    id: "d1",
    method: "delivery",
    status: "preparing",
    volunteerName: "Maya Chen",
    pickupLocation: PICKUP_POINT,
    deliveryLocation: DROPOFF_POINT,
    ...overrides,
  });
}

let listener = null;

beforeEach(() => {
  clearRecentRoutes();
  resetLocationSharing();
  listener = null;
  geocodeAddress.mockResolvedValue(null);
  fetchRoute.mockResolvedValue(null);
  getDocMock.mockResolvedValue({ exists: () => false, data: () => ({}) });
  subscribeRecipientRequests.mockImplementation((_uid, onNext) => {
    listener = onNext;
    return () => {
      listener = null;
    };
  });
});

afterEach(() => {
  cleanup();
  delete navigator.geolocation;
  vi.clearAllMocks();
});

// Location on the card is opt-in: the Enable location button starts the watch.
function installWatch() {
  const watch = { success: null, error: null, watchPosition: vi.fn(), clearWatch: vi.fn() };
  watch.watchPosition.mockImplementation((onSuccess, onError) => {
    watch.success = onSuccess;
    watch.error = onError;
    return 5;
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

function lastMapProps() {
  const calls = routeMapMock.mock.calls;
  return calls.length ? calls[calls.length - 1][0] : null;
}

function renderTracker(overrides = {}) {
  const onNavigate = vi.fn();
  render(
    <ActiveOrderTracker
      profile={PROFILE}
      onNavigate={onNavigate}
      now={NOW}
      {...overrides}
    />,
  );

  return { onNavigate };
}

function emit(rows) {
  act(() => {
    listener?.(rows);
  });
}

function headline() {
  return document.querySelector(".active-order-headline")?.textContent ?? null;
}

function dashes() {
  return Array.from(document.querySelectorAll(".active-order-dash"));
}

describe("ActiveOrderTracker", () => {
  it("subscribes for the recipient and holds its footprint with a skeleton", () => {
    renderTracker();

    expect(subscribeRecipientRequests).toHaveBeenCalledWith(
      "recipient-1",
      expect.any(Function),
      expect.any(Function),
    );

    const skeleton = document.querySelector(".active-order--skeleton");
    expect(skeleton).not.toBeNull();
    expect(skeleton).toHaveAttribute("role", "status");
    expect(document.querySelector(".active-order-headline")).toBeNull();
    expect(skeleton.querySelectorAll(".active-order-skeleton-bar")).toHaveLength(4);
    expect(skeleton.querySelectorAll(".active-order-skeleton-photo")).toHaveLength(1);
    expect(skeleton.querySelectorAll(".active-order-dash")).toHaveLength(3);
  });

  it("drops the skeleton for the real card once the first snapshot arrives", () => {
    renderTracker();
    emit([deliveryRequest({ status: "preparing" })]);

    expect(document.querySelector(".active-order--skeleton")).toBeNull();
    expect(headline()).toBe("Preparing your order");
  });

  it("renders nothing for a signed-out visitor instead of a stuck skeleton", () => {
    renderTracker({ profile: null });

    expect(document.querySelector(".active-order")).toBeNull();
    expect(document.querySelector(".active-order--skeleton")).toBeNull();
  });

  it("renders nothing when every request is closed", () => {
    renderTracker();
    emit([
      request({ id: "c1", status: "completed" }),
      request({ id: "x1", status: "cancelled" }),
      request({ id: "d1", method: "delivery", status: "delivered" }),
    ]);

    expect(document.querySelector(".active-order")).toBeNull();
  });

  it("shows the newest active request", () => {
    renderTracker();
    emit([
      request({ id: "old", status: "preparing", createdAt: 100 }),
      request({ id: "new", status: "preparing", createdAt: 300 }),
    ]);

    expect(headline()).toBe("Preparing your order");
    expect(orderTrackDialogMock).not.toHaveBeenCalled();
  });

  it("prefers a delivery a volunteer is already handling", () => {
    renderTracker();
    emit([
      request({ id: "pickup", status: "preparing", createdAt: 400 }),
      deliveryRequest({ id: "delivery", status: "volunteer_assigned", createdAt: 100 }),
    ]);

    expect(headline()).toBe("Heading your way");
  });

  it("uses the simplified recipient wording for the headline", () => {
    renderTracker();

    emit([deliveryRequest({ status: "preparing" })]);
    expect(headline()).toBe("Preparing your order");

    emit([deliveryRequest({ status: "ready" })]);
    expect(headline()).toBe("Preparing your order");

    emit([deliveryRequest({ status: "awaiting_volunteer" })]);
    expect(headline()).toBe("Preparing your order");

    emit([deliveryRequest({ status: "volunteer_assigned" })]);
    expect(headline()).toBe("Heading your way");

    emit([deliveryRequest({ status: "picked_up" })]);
    expect(headline()).toBe("Heading your way");

    emit([request({ id: "p1", method: "pickup", status: "ready" })]);
    expect(headline()).toBe("Ready for pickup");

    // A delivered order leaves the Active tab immediately, so its wording and
    // dash come from the same domain helpers the card renders.
    expect(recipientStatusLabel({ status: "delivered", method: "delivery" })).toBe(
      "Delivered",
    );
  });

  it("puts the estimate for the real route under the headline", async () => {
    fetchRoute.mockResolvedValue({ distanceMeters: 1000, durationSeconds: 180 });
    renderTracker();
    emit([deliveryRequest({ status: "volunteer_assigned" })]);

    await waitFor(() =>
      expect(document.querySelector(".active-order-eta")?.textContent).toBe(
        "Estimated arrival 6:44 PM",
      ),
    );
    expect(document.querySelector(".active-order-eta")?.previousElementSibling).toBe(
      document.querySelector(".active-order-headline"),
    );
    // The route distance and drive length belong to the map chip, not the card.
    expect(screen.queryByText(/1\.0 km/)).not.toBeInTheDocument();
    expect(screen.queryByText(/min drive/)).not.toBeInTheDocument();
    expect(fetchRoute).toHaveBeenCalledWith(
      PICKUP_POINT,
      DROPOFF_POINT,
      expect.objectContaining({ signal: expect.anything() }),
    );
  });

  it("shows no estimate, and never invents one, when there is no route", async () => {
    fetchRoute.mockResolvedValue(null);
    renderTracker();
    emit([deliveryRequest({ status: "volunteer_assigned" })]);

    await waitFor(() => expect(fetchRoute).toHaveBeenCalled());
    expect(document.querySelector(".active-order-eta")).toBeNull();
    expect(screen.queryByText(/Estimated arrival/)).not.toBeInTheDocument();
  });

  it("shows the headline alone when the order has no pins to route between", () => {
    renderTracker();
    emit([request({ id: "p1", method: "pickup", status: "preparing" })]);

    expect(headline()).toBe("Preparing your order");
    expect(fetchRoute).not.toHaveBeenCalled();
    expect(document.querySelector(".active-order-eta")).toBeNull();
  });

  it("keeps the left column to the headline, the estimate and the dashes", () => {
    renderTracker();
    emit([deliveryRequest({ status: "preparing" })]);

    const main = document.querySelector(".active-order-main");
    const parts = Array.from(main.children).map((child) => child.className);

    expect(parts).toEqual(["active-order-headline", "active-order-progress"]);
    expect(main.textContent).not.toContain("Prepared sandwiches");
    expect(main.textContent).not.toContain("Green Leaf Cafe");
    expect(headline()).toBe("Preparing your order");
  });

  it("puts the names before the photo in the right-hand cluster", () => {
    renderTracker();
    emit([deliveryRequest({ status: "preparing" })]);

    const aside = document.querySelector(".active-order-aside");
    expect(aside).not.toBeNull();
    expect(Array.from(aside.children).map((child) => child.className)).toEqual([
      "active-order-aside-text",
      "request-thumb request-thumb--placeholder",
    ]);

    const text = aside.querySelector(".active-order-aside-text");
    const thumb = aside.querySelector(".request-thumb");
    expect(text.compareDocumentPosition(thumb)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(aside.lastElementChild).toBe(thumb);
  });

  it("keeps both names inside the text block", () => {
    renderTracker();
    emit([deliveryRequest({ status: "preparing" })]);

    const text = document.querySelector(".active-order-aside-text");
    expect(Array.from(text.children).map((child) => child.className)).toEqual([
      "active-order-food",
      "active-order-business",
    ]);
    expect(text.textContent).toContain("Prepared sandwiches");
    expect(text.textContent).toContain("Green Leaf Cafe");
    expect(document.querySelector(".active-order-main .active-order-food")).toBeNull();
    expect(
      document.querySelector(".active-order-main .active-order-business"),
    ).toBeNull();
    expect(document.querySelector(".active-order")?.firstElementChild).toBe(
      document.querySelector(".active-order-body"),
    );
  });

  it("shows the food picture when the request has one", () => {
    renderTracker();
    emit([
      deliveryRequest({
        status: "preparing",
        image: "https://example.com/sandwiches.jpg",
      }),
    ]);

    const img = document.querySelector(".request-thumb");
    expect(img.tagName).toBe("IMG");
    expect(img).toHaveAttribute("src", "https://example.com/sandwiches.jpg");
    expect(img).toHaveAttribute("alt", "Prepared sandwiches from Green Leaf Cafe");
    expect(document.querySelector(".request-thumb--placeholder")).toBeNull();
  });

  it("resolves the photo from the listing when the request has none", async () => {
    getDocMock.mockResolvedValue({
      exists: () => true,
      data: () => ({ image: "https://example.com/from-listing.jpg" }),
    });
    renderTracker();
    emit([
      deliveryRequest({ status: "preparing", listingId: "listing-old-request" }),
    ]);

    await waitFor(() =>
      expect(document.querySelector(".request-thumb")?.tagName).toBe("IMG"),
    );
    expect(document.querySelector(".request-thumb")).toHaveAttribute(
      "src",
      "https://example.com/from-listing.jpg",
    );
  });

  it("keeps the basket placeholder when there is no image", () => {
    renderTracker();
    emit([deliveryRequest({ status: "preparing", image: "" })]);

    expect(document.querySelector("img")).toBeNull();
    const placeholder = document.querySelector(
      ".request-thumb.request-thumb--placeholder",
    );
    expect(placeholder).not.toBeNull();
    expect(placeholder).toHaveAttribute("aria-hidden", "true");
    expect(placeholder.querySelector("i.bi-basket")).not.toBeNull();
  });

  it("falls back to the placeholder when the image fails to load", () => {
    renderTracker();
    emit([
      deliveryRequest({
        status: "preparing",
        image: "https://example.com/broken.jpg",
      }),
    ]);

    const img = document.querySelector(".request-thumb");
    expect(img.tagName).toBe("IMG");

    fireEvent.error(img);

    expect(document.querySelector("img")).toBeNull();
    expect(
      document.querySelector(".request-thumb.request-thumb--placeholder"),
    ).not.toBeNull();
    expect(screen.getByText("Prepared sandwiches")).toBeInTheDocument();
  });

  it("names the card after the order it opens", async () => {
    fetchRoute.mockResolvedValue({ distanceMeters: 1000, durationSeconds: 180 });
    renderTracker();
    emit([deliveryRequest({ status: "volunteer_assigned" })]);

    await waitFor(() =>
      expect(document.querySelector(".active-order-eta")).not.toBeNull(),
    );

    const card = document.querySelector(".active-order");
    expect(card.children).toHaveLength(1);
    expect(card.firstElementChild.className).toBe("active-order-body");
    expect(card.querySelector(".active-order-eta")).not.toBeNull();
    expect(card).toHaveAccessibleName(
      "Open order: Prepared sandwiches from Green Leaf Cafe, Heading your way",
    );
    expect(card.querySelectorAll("a, button")).toHaveLength(0);
    expect(screen.queryByText(/Volunteer/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Free delivery/)).not.toBeInTheDocument();
    expect(screen.queryByText(/serving/)).not.toBeInTheDocument();
    expect(document.querySelector(".delivery-map")).toBeNull();
  });

  it("says where a pickup is collected", () => {
    renderTracker();
    emit([
      request({
        id: "p1",
        method: "pickup",
        status: "ready",
        pickupAddress: "12 Main St",
      }),
    ]);

    expect(document.querySelector(".active-order-pickup")?.textContent).toBe(
      "Pickup at 12 Main St",
    );
  });

  it("falls back to the pickup area and then to nothing at all", () => {
    renderTracker();
    emit([request({ id: "p1", status: "ready", pickupArea: "10010" })]);
    expect(document.querySelector(".active-order-pickup")?.textContent).toBe(
      "Pickup at 10010",
    );

    emit([request({ id: "p1", status: "ready" })]);
    expect(document.querySelector(".active-order-pickup")).toBeNull();
  });

  it("says where a delivery is going, and nothing when it has no address", () => {
    renderTracker();
    emit([
      deliveryRequest({ status: "volunteer_assigned", deliveryAddress: "5 Pine St" }),
    ]);
    expect(document.querySelector(".active-order-pickup")?.textContent).toBe(
      "Delivering to 5 Pine St",
    );

    emit([deliveryRequest({ status: "volunteer_assigned" })]);
    expect(document.querySelector(".active-order-pickup")).toBeNull();
    expect(screen.queryByText(/Delivering to/)).not.toBeInTheDocument();
  });

  it("draws one dash per step and lights the reached one", () => {
    renderTracker();

    emit([deliveryRequest({ status: "preparing" })]);
    expect(dashes().map((dash) => dash.className)).toEqual([
      "active-order-dash active-order-dash--current",
      "active-order-dash active-order-dash--upcoming",
      "active-order-dash active-order-dash--upcoming",
      "active-order-dash active-order-dash--upcoming",
    ]);

    emit([deliveryRequest({ status: "volunteer_assigned" })]);
    expect(dashes().map((dash) => dash.className)).toEqual([
      "active-order-dash active-order-dash--done",
      "active-order-dash active-order-dash--current",
      "active-order-dash active-order-dash--upcoming",
      "active-order-dash active-order-dash--upcoming",
    ]);

    emit([request({ id: "p1", method: "pickup", status: "ready" })]);
    expect(dashes()).toHaveLength(3);
    expect(dashes()[1].className).toBe("active-order-dash active-order-dash--current");
  });

  it("says Almost here! and lights the third dash when the volunteer is close", () => {
    renderTracker();
    emit([
      deliveryRequest({
        status: "picked_up",
        volunteerLocation: { latitude: 40.7118, longitude: -73.95 },
      }),
    ]);

    expect(headline()).toBe("Almost here!");
    expect(dashes().map((dash) => dash.className)).toEqual([
      "active-order-dash active-order-dash--done",
      "active-order-dash active-order-dash--done",
      "active-order-dash active-order-dash--current",
      "active-order-dash active-order-dash--upcoming",
    ]);
  });

  it("stays on Heading your way while the volunteer is still far", () => {
    renderTracker();
    emit([
      deliveryRequest({
        status: "picked_up",
        volunteerLocation: { latitude: 40.75, longitude: -73.95 },
      }),
    ]);

    expect(headline()).toBe("Heading your way");
    expect(dashes()[1].className).toBe(
      "active-order-dash active-order-dash--current",
    );
  });

  it("keeps the terminal dash lit for a finished order", () => {
    const delivered = recipientProgressSteps({
      method: "delivery",
      status: "delivered",
    });
    const collected = recipientProgressSteps({ method: "pickup", status: "completed" });

    expect(delivered).toHaveLength(4);
    expect(delivered.at(-1)).toEqual({
      key: "delivered",
      label: "Delivered",
      state: "current",
      complete: true,
    });
    expect(collected).toHaveLength(3);
    expect(collected.at(-1)).toEqual({
      key: "picked-up",
      label: "Picked up",
      state: "current",
      complete: true,
    });
  });

  it("keeps the step names available to screen readers", () => {
    renderTracker();
    emit([deliveryRequest({ status: "ready" })]);

    const names = document.querySelector(".active-order-step-names");
    expect(Array.from(names.querySelectorAll("li")).map((li) => li.textContent)).toEqual([
      "Preparing your order",
      "Heading your way",
      "Almost here!",
      "Delivered",
    ]);
    expect(document.querySelector(".active-order-dashes")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  it("re-fetches the route for new pins and aborts the old request", async () => {
    fetchRoute.mockResolvedValue({ distanceMeters: 1000, durationSeconds: 180 });
    const { unmount } = render(
      <ActiveOrderTracker profile={PROFILE} now={NOW} />,
    );
    emit([deliveryRequest({ status: "volunteer_assigned" })]);
    await waitFor(() => expect(fetchRoute).toHaveBeenCalledTimes(1));

    const firstSignal = fetchRoute.mock.calls[0][2].signal;
    expect(firstSignal.aborted).toBe(false);

    emit([
      deliveryRequest({
        status: "volunteer_assigned",
        deliveryLocation: { latitude: 40.7, longitude: -73.9 },
      }),
    ]);
    await waitFor(() => expect(fetchRoute).toHaveBeenCalledTimes(2));
    expect(firstSignal.aborted).toBe(true);
    expect(fetchRoute.mock.calls[1][1]).toEqual({ latitude: 40.7, longitude: -73.9 });

    const secondSignal = fetchRoute.mock.calls[1][2].signal;
    unmount();
    expect(secondSignal.aborted).toBe(true);
  });

  it("opens the order window on tap", async () => {
    const user = userEvent.setup();
    renderTracker();
    emit([deliveryRequest({ status: "preparing" })]);

    const card = screen.getByRole("button", {
      name: "Open order: Prepared sandwiches from Green Leaf Cafe, Preparing your order",
    });
    expect(card).toHaveAttribute("aria-haspopup", "dialog");
    expect(card).toHaveAttribute("aria-expanded", "false");

    await user.click(card);

    expect(card).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("order-track-dialog")).toBeInTheDocument();
    expect(orderTrackDialogMock.mock.calls.at(-1)[0].request).toMatchObject({
      id: "d1",
    });
  });

  it("opens the order window from the keyboard", async () => {
    const user = userEvent.setup();
    renderTracker();
    emit([deliveryRequest({ status: "preparing" })]);

    const card = screen.getByRole("button", {
      name: "Open order: Prepared sandwiches from Green Leaf Cafe, Preparing your order",
    });
    card.focus();
    await user.keyboard("{Enter}");

    expect(screen.getByTestId("order-track-dialog")).toBeInTheDocument();
  });
});

describe("ActiveOrderTracker pickup map", () => {
  const RECIPIENT = { latitude: 40.7001, longitude: -73.9001 };
  const ROUTE_POINTS = [
    [40.7001, -73.9001],
    [40.72, -73.94],
    [40.7411, -73.9897],
  ];

  function pickupOrder(overrides = {}) {
    return request({
      id: "p1",
      status: "preparing",
      pickupAddress: "12 Main St",
      pickupLocation: PICKUP_POINT,
      ...overrides,
    });
  }

  it("draws the route under the status area for a pickup order", async () => {
    const user = userEvent.setup();
    const watch = installWatch();
    fetchRoute.mockResolvedValue({
      distanceMeters: 1400,
      durationSeconds: 360,
      points: ROUTE_POINTS,
    });

    renderTracker();
    emit([pickupOrder()]);

    expect(await screen.findByTestId("route-map")).toBeInTheDocument();

    // The business pin first, then the recipient's own dot once they ask for it.
    const card = document.querySelector(".active-order");
    await user.click(
      within(card).getByRole("button", { name: "Enable location" }),
    );
    act(() => watch.success?.({ coords: RECIPIENT }));

    await waitFor(() =>
      expect(lastMapProps()?.routeGeometry).toEqual(ROUTE_POINTS),
    );

    const progress = card.querySelector(".active-order-progress");
    const mapBlock = card.querySelector(".active-order-map");

    expect(
      progress.compareDocumentPosition(mapBlock) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    expect(lastMapProps()).toMatchObject({
      pickup: RECIPIENT,
      dropoff: PICKUP_POINT,
      viewer: RECIPIENT,
      showPickupPin: false,
      dropoffLabel: "Pickup",
      routeGeometry: ROUTE_POINTS,
      showRouteSummary: false,
      interactive: false,
      scrollWheelZoom: false,
    });
    expect(lastMapProps().live).toBeUndefined();
    // The existing card content still renders above the map.
    expect(card.querySelector(".active-order-headline")).not.toBeNull();
    expect(card.querySelector(".active-order-food")).toHaveTextContent(
      "Prepared sandwiches",
    );
    expect(card.querySelector(".active-order-business")).toHaveTextContent(
      "Green Leaf Cafe",
    );
    expect(document.querySelectorAll(".active-order-dash").length).toBeGreaterThan(0);

    expect(screen.getByText(/1\.4 km · 6 min drive · arrive by/)).toBeInTheDocument();
  });

  it("leaves a delivery order's card exactly as it was", async () => {
    renderTracker();
    emit([deliveryRequest()]);

    const card = document.querySelector(".active-order");
    expect(card.querySelector(".active-order-map")).toBeNull();
    expect(screen.queryByTestId("route-map")).not.toBeInTheDocument();
    expect(routeMapMock).not.toHaveBeenCalled();
    expect(card.querySelector(".active-order-headline")).not.toBeNull();
    expect(card.querySelector(".active-order-food")).toHaveTextContent(
      "Prepared sandwiches",
    );
  });

  it("asks for nothing until the recipient enables location", async () => {
    installWatch();
    renderTracker();
    emit([pickupOrder()]);

    expect(await screen.findByTestId("route-map")).toBeInTheDocument();

    expect(
      screen.getByRole("button", { name: "Enable location" }),
    ).toBeInTheDocument();

    expect(lastMapProps()).toMatchObject({
      pickup: PICKUP_POINT,
      pickupLabel: "Pickup",
      center: PICKUP_POINT,
    });
    expect(lastMapProps().dropoff).toBeUndefined();
    expect(lastMapProps().viewer).toBeUndefined();
    expect(lastMapProps().routeGeometry).toBeUndefined();
    expect(fetchRoute).not.toHaveBeenCalled();
  });

  it("starts sharing on request, then stops on Stop sharing", async () => {
    const user = userEvent.setup();
    const watch = installWatch();

    renderTracker();
    emit([pickupOrder()]);

    await screen.findByTestId("route-map");
    expect(watch.watchPosition).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Enable location" }));
    expect(watch.watchPosition).toHaveBeenCalledTimes(1);
    expect(watch.watchPosition.mock.calls[0][2]).toMatchObject({
      enableHighAccuracy: true,
    });

    act(() => watch.success?.({ coords: RECIPIENT }));
    expect(await screen.findByText("Location on")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Stop sharing" }));
    expect(watch.clearWatch).toHaveBeenCalledWith(5);
    expect(lastMapProps().viewer).toBeUndefined();
  });

  it("drops the route and ETA once the pickup is done", async () => {
    const watch = installWatch();
    fetchRoute.mockResolvedValue({
      distanceMeters: 1400,
      durationSeconds: 360,
      points: ROUTE_POINTS,
    });

    renderTracker();
    emit([pickupOrder({ status: "picked_up" })]);

    expect(await screen.findByTestId("route-map")).toBeInTheDocument();

    expect(lastMapProps()).toMatchObject({
      pickup: PICKUP_POINT,
      pickupLabel: "Pickup",
      center: PICKUP_POINT,
    });
    expect(lastMapProps().dropoff).toBeUndefined();
    expect(lastMapProps().routeGeometry).toBeUndefined();
    expect(fetchRoute).not.toHaveBeenCalled();
    // A finished pickup asks nothing of the recipient.
    expect(watch.watchPosition).not.toHaveBeenCalled();
    expect(screen.queryByText(/km ·/)).not.toBeInTheDocument();
    expect(screen.queryByText(/arrive by/)).not.toBeInTheDocument();
    expect(screen.getByText("Picked up at 12 Main St")).toBeInTheDocument();
    expect(
      screen.queryByText(
        "Turn on location to see the distance from where you are.",
      ),
    ).not.toBeInTheDocument();
  });

  it("finds the business from its address when the order has no pin", async () => {
    const user = userEvent.setup();
    const watch = installWatch();
    geocodeAddress.mockResolvedValue({
      latitude: 40.641587,
      longitude: -73.96322,
      placeName: "1610 Cortelyou Road, Brooklyn, New York 11226",
    });

    renderTracker();
    emit([
      pickupOrder({
        pickupLocation: undefined,
        pickupAddress: "1610 Cortelyou Road, Brooklyn, NY 11226",
      }),
    ]);

    await screen.findByTestId("route-map");
    const card = document.querySelector(".active-order");
    await user.click(
      within(card).getByRole("button", { name: "Enable location" }),
    );
    act(() => watch.success?.({ coords: RECIPIENT }));

    await waitFor(() =>
      expect(lastMapProps()).toMatchObject({
        dropoff: { latitude: 40.641587, longitude: -73.96322 },
        dropoffLabel: "Pickup",
      }),
    );
    expect(geocodeAddress).toHaveBeenCalledWith(
      "1610 Cortelyou Road, Brooklyn, NY 11226",
    );
  });

  it("mounts the map lazily, and never for a delivery", async () => {
    class FakeObserver {
      static instances = [];

      constructor(callback) {
        this.callback = callback;
        this.observed = [];
        FakeObserver.instances.push(this);
      }

      observe(node) {
        this.observed.push(node);
      }

      disconnect() {}

      trigger() {
        this.callback(
          this.observed.map((target) => ({ isIntersecting: true, target })),
          this,
        );
      }
    }

    const originalObserver = window.IntersectionObserver;
    window.IntersectionObserver = FakeObserver;

    try {
      installWatch();
      fetchRoute.mockResolvedValue({
        distanceMeters: 1400,
        durationSeconds: 360,
        points: ROUTE_POINTS,
      });

      renderTracker();
      emit([pickupOrder()]);

      expect(FakeObserver.instances.length).toBeGreaterThan(0);
      expect(routeMapMock).not.toHaveBeenCalled();

      act(() => FakeObserver.instances[0].trigger());
      expect(await screen.findByTestId("route-map")).toBeInTheDocument();
    } finally {
      delete window.IntersectionObserver;
      if (originalObserver !== undefined) {
        window.IntersectionObserver = originalObserver;
      }
    }

    cleanup();
    routeMapMock.mockClear();

    renderTracker();
    emit([deliveryRequest()]);
    expect(routeMapMock).not.toHaveBeenCalled();
  });
});
