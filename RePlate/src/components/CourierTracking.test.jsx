// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import CourierTracking from "./CourierTracking";
import { subscribeBusinessDeliveries } from "../services/deliveryService";
import { fetchRoute } from "../services/routeService";

vi.mock("../services/deliveryService", () => ({
  subscribeBusinessDeliveries: vi.fn(),
}));

vi.mock("../services/routeService", () => ({
  fetchRoute: vi.fn(),
}));

// RequestThumb reads a listing photo through Firestore, so the same stubs
// RequestThumb.test.jsx uses keep the cards from touching the network.
vi.mock("../firebase", () => ({ db: {} }));

const { getDocMock } = vi.hoisted(() => ({ getDocMock: vi.fn() }));

vi.mock("firebase/firestore", () => ({
  doc: vi.fn((_db, collection, id) => ({ __type: "listing", collection, id })),
  getDoc: getDocMock,
}));

// The real map mounts Leaflet; the stub records the props each card hands over.
const { deliveryRouteMapMock } = vi.hoisted(() => ({
  deliveryRouteMapMock: vi.fn(() => <div data-testid="courier-map" />),
}));

vi.mock("./DeliveryRouteMap.jsx", () => ({
  default: deliveryRouteMapMock,
}));

const BUSINESS_ID = "business-1";
const OTHER_BUSINESS_ID = "business-2";
// 18:41 plus the three minute route below, rounded up, is 6:44 PM.
const NOW = new Date(2026, 0, 15, 18, 41, 0);
const PICKUP_POINT = { latitude: 40.7411, longitude: -73.9897 };
const DROPOFF_POINT = { latitude: 40.71, longitude: -73.95 };
const LIVE_POINT = { latitude: 40.73, longitude: -73.97 };
const SHARED_LOCATION = { ...LIVE_POINT, updatedAt: 500 };

function request(overrides = {}) {
  return {
    id: "request-1",
    foodName: "Prepared sandwiches",
    businessName: "Green Leaf Cafe",
    businessId: BUSINESS_ID,
    quantity: 2,
    method: "delivery",
    status: "preparing",
    ...overrides,
  };
}

function delivery(overrides = {}) {
  return {
    id: "delivery-1",
    requestId: "request-1",
    status: "accepted",
    volunteerId: "volunteer-1",
    volunteerName: "Maya Chen",
    pickupLocation: PICKUP_POINT,
    deliveryLocation: DROPOFF_POINT,
    ...overrides,
  };
}

function byId(...requests) {
  return new Map(requests.map((entry) => [entry.id, entry]));
}

let listener = null;
let unsubscribeMock = null;

beforeEach(() => {
  listener = null;
  fetchRoute.mockResolvedValue(null);
  getDocMock.mockResolvedValue({ exists: () => false, data: () => ({}) });

  unsubscribeMock = vi.fn(() => {
    listener = null;
  });

  subscribeBusinessDeliveries.mockImplementation((_businessId, onNext) => {
    listener = onNext;
    return unsubscribeMock;
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderTracking(overrides = {}) {
  return render(
    <CourierTracking
      businessId={BUSINESS_ID}
      requestById={byId(request())}
      now={NOW}
      {...overrides}
    />,
  );
}

function emit(deliveries) {
  act(() => {
    listener?.(deliveries);
  });
}

function cards() {
  return Array.from(document.querySelectorAll(".courier-tracking-card"));
}

function statuses() {
  return Array.from(document.querySelectorAll(".courier-tracking-status")).map(
    (node) => node.textContent,
  );
}

function lastMapProps() {
  const calls = deliveryRouteMapMock.mock.calls;
  return calls[calls.length - 1]?.[0] ?? null;
}

describe("CourierTracking", () => {
  it("shows only deliveries linked to a live delivery request of this business", () => {
    renderTracking({
      requestById: byId(
        request(),
        request({ id: "request-2", method: "pickup" }),
        request({ id: "request-3", businessId: OTHER_BUSINESS_ID }),
      ),
    });

    // A delivery nobody has claimed is never tracked.
    emit([delivery({ status: "available" })]);
    expect(document.querySelector(".courier-tracking")).toBeNull();

    // No linked request at all.
    emit([delivery({ id: "d-missing", requestId: "request-unknown" })]);
    expect(document.querySelector(".courier-tracking")).toBeNull();

    // Linked to a pickup request.
    emit([delivery({ id: "d-pickup", requestId: "request-2" })]);
    expect(document.querySelector(".courier-tracking")).toBeNull();

    // Linked to another business's request.
    emit([delivery({ id: "d-foreign", requestId: "request-3" })]);
    expect(document.querySelector(".courier-tracking")).toBeNull();
    expect(screen.queryByText("Live deliveries")).not.toBeInTheDocument();

    // A delivery request of this business is the only thing that qualifies.
    emit([delivery()]);
    expect(document.querySelector(".courier-tracking")).not.toBeNull();
    expect(screen.getByText("Live deliveries")).toBeInTheDocument();
  });

  it("reports an accepted delivery as an assigned driver", () => {
    renderTracking({ requestById: byId(request({ status: "ready" })) });
    emit([delivery({ status: "accepted" })]);

    expect(statuses()).toEqual(["Driver assigned"]);
  });

  it("reads the linked request to say the driver is picking the food up", () => {
    renderTracking({
      requestById: byId(request({ status: "volunteer_assigned" })),
    });
    emit([delivery({ status: "accepted" })]);

    expect(statuses()).toEqual(["Driver picking up"]);
  });

  it("moves from picked up to on the way once the driver shares a location", () => {
    renderTracking();
    emit([delivery({ status: "picked-up" })]);

    expect(statuses()).toEqual(["Picked up"]);

    emit([delivery({ status: "picked-up", volunteerLocation: SHARED_LOCATION })]);
    expect(statuses()).toEqual(["On the way"]);
  });

  it("reports a finished delivery", () => {
    renderTracking();
    emit([delivery({ status: "delivered" })]);

    expect(statuses()).toEqual(["Delivered"]);
  });

  it("names the driver, and says assigned when the name is unknown", () => {
    renderTracking();
    emit([delivery({ status: "accepted" })]);

    expect(document.querySelector(".courier-tracking-driver")).toHaveTextContent(
      "Driver: Maya Chen",
    );

    emit([delivery({ status: "accepted", volunteerName: "" })]);
    expect(document.querySelector(".courier-tracking-driver")).toHaveTextContent(
      "Driver: assigned",
    );

    emit([delivery({ status: "accepted", volunteerName: undefined })]);
    expect(document.querySelector(".courier-tracking-driver")).toHaveTextContent(
      "Driver: assigned",
    );
  });

  it("hands the delivery pins and the shared position to the map", () => {
    renderTracking();
    emit([delivery({ status: "picked-up", volunteerLocation: SHARED_LOCATION })]);

    expect(screen.getByTestId("courier-map")).toBeInTheDocument();
    expect(lastMapProps()).toEqual(
      expect.objectContaining({
        pickup: PICKUP_POINT,
        dropoff: DROPOFF_POINT,
        live: SHARED_LOCATION,
        title: "Courier tracking",
      }),
    );
  });

  it("says the location is missing but still draws the route", () => {
    renderTracking();
    emit([delivery({ status: "accepted" })]);

    expect(
      screen.getByText(
        "Live location unavailable — the driver hasn't shared their location yet.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByTestId("courier-map")).toBeInTheDocument();
  });

  it("replaces the map with a note when there is nothing to draw", () => {
    renderTracking();
    emit([
      delivery({
        status: "accepted",
        pickupLocation: null,
        deliveryLocation: undefined,
      }),
    ]);

    expect(
      screen.getByText("Map unavailable until the addresses are set."),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("courier-map")).not.toBeInTheDocument();
  });

  it("shows the arrival estimate for a measured route", async () => {
    fetchRoute.mockResolvedValue({ distanceMeters: 1000, durationSeconds: 180 });
    renderTracking();
    emit([delivery({ status: "picked-up", volunteerLocation: SHARED_LOCATION })]);

    await waitFor(() =>
      expect(document.querySelector(".courier-tracking-eta")).not.toBeNull(),
    );

    const eta = document.querySelector(".courier-tracking-eta").textContent;
    expect(eta).toContain("ETA");
    expect(eta).toContain("6:44 PM");
    expect(eta).toContain("1.0 km");
    expect(fetchRoute).toHaveBeenCalledWith(
      LIVE_POINT,
      DROPOFF_POINT,
      expect.objectContaining({ signal: expect.anything() }),
    );
  });

  it("measures from the pickup address until the driver shares a position", async () => {
    fetchRoute.mockResolvedValue({ distanceMeters: 2000, durationSeconds: 300 });
    renderTracking();
    emit([delivery({ status: "accepted" })]);

    await waitFor(() =>
      expect(document.querySelector(".courier-tracking-eta")).not.toBeNull(),
    );

    expect(fetchRoute).toHaveBeenCalledWith(
      PICKUP_POINT,
      DROPOFF_POINT,
      expect.objectContaining({ signal: expect.anything() }),
    );
    expect(document.querySelector(".courier-tracking-eta").textContent).toContain(
      "2.0 km",
    );
  });

  it("never invents an estimate when no route can be measured", async () => {
    fetchRoute.mockResolvedValue(null);
    renderTracking();
    emit([delivery({ status: "picked-up", volunteerLocation: SHARED_LOCATION })]);

    await waitFor(() => expect(fetchRoute).toHaveBeenCalled());
    expect(document.querySelector(".courier-tracking-eta")).toBeNull();
    expect(screen.queryByText(/ETA/)).not.toBeInTheDocument();
  });

  it("only re-measures once the driver has moved more than 30 metres", async () => {
    fetchRoute.mockResolvedValue({ distanceMeters: 1000, durationSeconds: 180 });
    renderTracking();
    emit([delivery({ status: "picked-up", volunteerLocation: SHARED_LOCATION })]);

    await waitFor(() => expect(fetchRoute).toHaveBeenCalledTimes(1));

    // About 6 m north: the same card must not ask again.
    emit([
      delivery({
        status: "picked-up",
        volunteerLocation: { latitude: LIVE_POINT.latitude + 0.00005, longitude: LIVE_POINT.longitude },
      }),
    ]);
    expect(fetchRoute).toHaveBeenCalledTimes(1);

    // About 220 m further: worth a new measurement.
    await act(async () => {
      emit([
        delivery({
          status: "picked-up",
          volunteerLocation: { latitude: LIVE_POINT.latitude + 0.002, longitude: LIVE_POINT.longitude },
        }),
      ]);
      await Promise.resolve();
    });
    await waitFor(() => expect(fetchRoute).toHaveBeenCalledTimes(2));
  });

  it("keeps three cards, in the newest-first order the service sends", () => {
    renderTracking({
      requestById: byId(
        request({ id: "request-1", foodName: "Newest food" }),
        request({ id: "request-2", foodName: "Second food" }),
        request({ id: "request-3", foodName: "Third food" }),
        request({ id: "request-4", foodName: "Oldest food" }),
      ),
    });

    emit([
      delivery({ id: "d1", requestId: "request-1" }),
      delivery({ id: "d2", requestId: "request-2" }),
      delivery({ id: "d3", requestId: "request-3" }),
      delivery({ id: "d4", requestId: "request-4" }),
    ]);

    expect(cards()).toHaveLength(3);
    expect(
      cards().map((card) => card.querySelector(".courier-tracking-food").textContent),
    ).toEqual(["Newest food", "Second food", "Third food"]);
    expect(document.querySelector(".courier-tracking-count")).toHaveTextContent("4");
  });

  it("subscribes for the business and unsubscribes on unmount", () => {
    const { unmount } = renderTracking();

    expect(subscribeBusinessDeliveries).toHaveBeenCalledWith(
      BUSINESS_ID,
      expect.any(Function),
      expect.any(Function),
    );
    expect(unsubscribeMock).not.toHaveBeenCalled();

    unmount();

    expect(unsubscribeMock).toHaveBeenCalledTimes(1);
  });

  it("does not subscribe at all without a business id", () => {
    renderTracking({ businessId: "" });

    expect(subscribeBusinessDeliveries).not.toHaveBeenCalled();
    expect(document.querySelector(".courier-tracking")).toBeNull();
  });
});
