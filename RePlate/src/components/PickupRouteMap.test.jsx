// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import PickupRouteMap from "./PickupRouteMap";
import { fetchRoute } from "../services/routeService";
import { clearRecentRoutes } from "../hooks/useRoadRoute";
import { resetLocationSharing } from "../hooks/useLocationSharing";
import { geocodeAddress } from "../services/geocodingService";

vi.mock("../services/routeService", () => ({
  fetchRoute: vi.fn(),
}));

vi.mock("../services/geocodingService", () => ({
  geocodeAddress: vi.fn().mockResolvedValue(null),
}));

vi.mock("../firebase", () => ({ db: {} }));

const { onSnapshotMock } = vi.hoisted(() => ({
  onSnapshotMock: vi.fn(() => () => {}),
}));

vi.mock("firebase/firestore", () => ({
  doc: vi.fn((_db, collection, id) => ({ __type: collection, id })),
  onSnapshot: onSnapshotMock,
}));

const { routeMapMock } = vi.hoisted(() => ({
  routeMapMock: vi.fn((props) => (
    <div data-testid="route-map">{props.title}</div>
  )),
}));

vi.mock("./DeliveryRouteMap.jsx", () => ({
  default: routeMapMock,
}));

const BUSINESS = { latitude: 40.7411, longitude: -73.9897 };
const RECIPIENT = { latitude: 40.73, longitude: -73.97 };
const VOLUNTEER = { latitude: 40.72, longitude: -73.96 };
const ROUTE_POINTS = [
  [40.73, -73.97],
  [40.735, -73.98],
  [40.7411, -73.9897],
];

const PICKUP_REQUEST = {
  id: "request-1",
  method: "pickup",
  status: "preparing",
  foodName: "Prepared sandwiches",
  businessName: "Green Leaf Cafe",
  pickupAddress: "12 Main St",
  pickupLocation: BUSINESS,
};

const DELIVERY_REQUEST = {
  id: "request-2",
  method: "delivery",
  status: "awaiting_volunteer",
  foodName: "Delivery soup",
  businessName: "Corner Deli",
  pickupAddress: "9 Elm Ave",
  deliveryAddress: "5 Pine St",
  pickupLocation: BUSINESS,
  deliveryLocation: RECIPIENT,
};

const ROUTE = {
  distanceMeters: 2100,
  durationSeconds: 480,
  points: ROUTE_POINTS,
  provider: "mapbox",
};

function lastMapProps() {
  const calls = routeMapMock.mock.calls;
  return calls.length ? calls[calls.length - 1][0] : null;
}

let watch;

function installWatch() {
  watch = { success: null, error: null, watchPosition: vi.fn(), clearWatch: vi.fn() };
  watch.watchPosition.mockImplementation((onSuccess, onError) => {
    watch.success = onSuccess;
    watch.error = onError;
    return 11;
  });
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: { watchPosition: watch.watchPosition, clearWatch: watch.clearWatch },
  });
}

function fix(coords = RECIPIENT) {
  act(() => watch.success?.({ coords }));
}

function deny() {
  act(() => watch.error?.({ code: 1 }));
}

function snapshotCallback() {
  return onSnapshotMock.mock.calls.at(-1)?.[1];
}

function emitSnapshot(data) {
  act(() => {
    snapshotCallback()?.({ data: () => data });
  });
}

beforeEach(() => {
  clearRecentRoutes();
  resetLocationSharing();
  geocodeAddress.mockResolvedValue(null);
  onSnapshotMock.mockClear();
  onSnapshotMock.mockImplementation(() => () => {});
  fetchRoute.mockResolvedValue(ROUTE);
  installWatch();
});

afterEach(() => {
  cleanup();
  delete navigator.geolocation;
  vi.clearAllMocks();
});

describe("PickupRouteMap — pickup", () => {
  it("draws the business pin first, then the route once location is enabled", async () => {
    const user = userEvent.setup();
    render(<PickupRouteMap request={PICKUP_REQUEST} />);

    expect(await screen.findByTestId("route-map")).toBeInTheDocument();
    // Nothing is asked for until the recipient says yes.
    expect(watch.watchPosition).not.toHaveBeenCalled();
    expect(fetchRoute).not.toHaveBeenCalled();
    expect(lastMapProps()).toMatchObject({
      pickup: BUSINESS,
      pickupLabel: "Pickup",
      center: BUSINESS,
    });

    await user.click(screen.getByRole("button", { name: "Enable location" }));
    expect(watch.watchPosition).toHaveBeenCalledTimes(1);
    expect(watch.watchPosition.mock.calls[0][2]).toMatchObject({
      enableHighAccuracy: true,
    });

    fix();

    await waitFor(() => expect(lastMapProps()?.routeGeometry).toBeDefined());

    expect(lastMapProps()).toMatchObject({
      pickup: RECIPIENT,
      dropoff: BUSINESS,
      viewer: RECIPIENT,
      showPickupPin: false,
      dropoffLabel: "Pickup",
      routeGeometry: ROUTE_POINTS,
      showRouteSummary: false,
      scrollWheelZoom: false,
    });
    // The recipient is the blue viewer dot, never the teal volunteer dot.
    expect(lastMapProps().live).toBeUndefined();
    expect(screen.getByText("Location on")).toBeInTheDocument();
    expect(
      screen.getByText(/2\.1 km · 8 min drive · arrive about/),
    ).toBeInTheDocument();
    expect(fetchRoute.mock.calls[0][0]).toEqual(RECIPIENT);
    expect(fetchRoute.mock.calls[0][1]).toEqual(BUSINESS);
  });

  it("stops sharing when the recipient turns it off", async () => {
    const user = userEvent.setup();
    render(<PickupRouteMap request={PICKUP_REQUEST} />);

    await user.click(screen.getByRole("button", { name: "Enable location" }));
    fix();
    await waitFor(() => expect(lastMapProps()?.routeGeometry).toBeDefined());
    expect(screen.getByText("Location on")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Stop sharing" }));

    expect(watch.clearWatch).toHaveBeenCalledWith(11);
    expect(lastMapProps().viewer).toBeUndefined();
    expect(lastMapProps().routeGeometry).toBeUndefined();
    expect(screen.getByRole("button", { name: "Enable location" })).toBeInTheDocument();
  });

  it("says location is off and draws no dot on denial", async () => {
    const user = userEvent.setup();
    render(<PickupRouteMap request={PICKUP_REQUEST} />);

    await user.click(screen.getByRole("button", { name: "Enable location" }));
    deny();

    expect(
      screen.getByText(
        "Location is blocked for this site. Allow it in your browser settings, then try again.",
      ),
    ).toBeInTheDocument();
    expect(lastMapProps().viewer).toBeUndefined();
    expect(lastMapProps().routeGeometry).toBeUndefined();
    expect(fetchRoute).not.toHaveBeenCalled();
  });

  it("never subscribes to a request document for a pickup", () => {
    render(<PickupRouteMap request={PICKUP_REQUEST} />);

    expect(onSnapshotMock).not.toHaveBeenCalled();
    expect(
      screen.queryByText("Waiting for the volunteer's location…"),
    ).not.toBeInTheDocument();
  });

  it("offers the large view through Enlarge map", async () => {
    const user = userEvent.setup();
    const onEnlarge = vi.fn();
    render(<PickupRouteMap request={PICKUP_REQUEST} onEnlarge={onEnlarge} />);

    await user.click(screen.getByRole("button", { name: "Enlarge map" }));
    expect(onEnlarge).toHaveBeenCalledTimes(1);
  });

  it("never renders an Enlarge map button in the dialog", () => {
    render(<PickupRouteMap request={PICKUP_REQUEST} variant="dialog" />);

    expect(
      screen.queryByRole("button", { name: "Enlarge map" }),
    ).not.toBeInTheDocument();
  });

  it("finds the business from an address when the order has no pin", async () => {
    geocodeAddress.mockResolvedValue({
      latitude: 40.641587,
      longitude: -73.96322,
      placeName: "1610 Cortelyou Road, Brooklyn, New York 11226",
    });

    render(
      <PickupRouteMap
        request={{
          ...PICKUP_REQUEST,
          pickupLocation: undefined,
          pickupAddress: "1610 Cortelyou Road, Brooklyn, NY 11226",
        }}
      />,
    );

    await waitFor(() =>
      expect(lastMapProps()).toMatchObject({
        pickup: { latitude: 40.641587, longitude: -73.96322 },
        pickupLabel: "Pickup",
        center: { latitude: 40.641587, longitude: -73.96322 },
      }),
    );
    expect(geocodeAddress).toHaveBeenCalledWith(
      "1610 Cortelyou Road, Brooklyn, NY 11226",
    );
  });

  it("disappears from a card when an address-only order cannot be geocoded", async () => {
    const { container } = render(
      <PickupRouteMap
        request={{
          ...PICKUP_REQUEST,
          pickupLocation: undefined,
          pickupAddress: "12 Nowhere Lane",
        }}
      />,
    );

    await waitFor(() => expect(container).toBeEmptyDOMElement());
    expect(routeMapMock).not.toHaveBeenCalled();
  });
});

describe("PickupRouteMap — delivery", () => {
  it("subscribes once to the request document for the volunteer's dot", async () => {
    render(<PickupRouteMap request={DELIVERY_REQUEST} />);

    expect(onSnapshotMock).toHaveBeenCalledTimes(1);
    expect(onSnapshotMock.mock.calls[0][0]).toMatchObject({
      __type: "foodRequests",
      id: "request-2",
    });
    // Nothing shared yet: no dot, and the card says so instead of freezing one.
    expect(lastMapProps().live).toBeUndefined();
    expect(
      screen.getByText("Waiting for the volunteer's location…"),
    ).toBeInTheDocument();

    emitSnapshot({
      volunteerLocation: { ...VOLUNTEER, updatedAt: new Date() },
      volunteerName: "Maya Chen",
    });

    await waitFor(() => expect(lastMapProps().live).toEqual(VOLUNTEER));
    expect(
      screen.queryByText("Waiting for the volunteer's location…"),
    ).not.toBeInTheDocument();
    // One listener, however many snapshots arrive.
    expect(onSnapshotMock).toHaveBeenCalledTimes(1);
  });

  it("moves the dot on a snapshot update, and never refetches the route", async () => {
    render(<PickupRouteMap request={DELIVERY_REQUEST} />);

    emitSnapshot({
      volunteerLocation: { ...VOLUNTEER, updatedAt: new Date() },
    });
    await waitFor(() => expect(lastMapProps().live).toEqual(VOLUNTEER));

    const moved = { latitude: 40.725, longitude: -73.965 };
    emitSnapshot({
      volunteerLocation: { ...moved, updatedAt: new Date() },
    });

    await waitFor(() => expect(lastMapProps().live).toEqual(moved));
    // The dot is a marker update: the route inputs never changed.
    expect(fetchRoute).toHaveBeenCalledTimes(1);
    expect(onSnapshotMock).toHaveBeenCalledTimes(1);
  });

  it("hides a stale volunteer fix behind the waiting line", async () => {
    render(<PickupRouteMap request={DELIVERY_REQUEST} />);

    emitSnapshot({
      volunteerLocation: {
        ...VOLUNTEER,
        updatedAt: new Date(Date.now() - 10 * 60 * 1000),
      },
    });

    await waitFor(() =>
      expect(
        screen.getByText("Waiting for the volunteer's location…"),
      ).toBeInTheDocument(),
    );
    expect(lastMapProps().live).toBeUndefined();
  });

  it("shows the recipient's own dot as the viewer when they enable it", async () => {
    const user = userEvent.setup();
    render(<PickupRouteMap request={DELIVERY_REQUEST} />);

    await user.click(screen.getByRole("button", { name: "Enable location" }));
    fix();

    await waitFor(() => expect(lastMapProps().viewer).toEqual(RECIPIENT));
    expect(lastMapProps()).toMatchObject({
      pickup: BUSINESS,
      dropoff: RECIPIENT,
      pickupLabel: "Pickup",
      dropoffLabel: "Drop-off",
    });
  });

  it("prints the summary and says when the router cannot answer", async () => {
    render(<PickupRouteMap request={DELIVERY_REQUEST} />);

    expect(
      await screen.findByText(/2\.1 km · 8 min drive · arrive about/),
    ).toBeInTheDocument();

    cleanup();
    clearRecentRoutes();
    fetchRoute.mockResolvedValue(null);
    render(<PickupRouteMap request={DELIVERY_REQUEST} />);

    expect(
      await screen.findByText("Route unavailable, showing a direct line."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/km ·/)).not.toBeInTheDocument();
  });
});

describe("PickupRouteMap — opening the large view", () => {
  it("shares the card's route with the large view without asking again", async () => {
    const user = userEvent.setup();
    render(<PickupRouteMap request={PICKUP_REQUEST} onEnlarge={() => {}} />);

    await screen.findByTestId("route-map");
    await user.click(screen.getByRole("button", { name: "Enable location" }));
    fix();
    await waitFor(() => expect(lastMapProps()?.routeGeometry).toBeDefined());

    expect(fetchRoute).toHaveBeenCalledTimes(1);
    const cardGeometry = lastMapProps().routeGeometry;

    // The card's map is a tap target: one tap, no gestures of its own.
    expect(lastMapProps().interactive).toBe(false);
    expect(lastMapProps().scrollWheelZoom).toBe(false);

    render(<PickupRouteMap request={PICKUP_REQUEST} variant="dialog" />);

    await waitFor(() => {
      const dialogProps = routeMapMock.mock.calls
        .map((call) => call[0])
        .filter((props) => props.scrollWheelZoom === true);

      expect(dialogProps.length).toBeGreaterThan(0);
      expect(dialogProps.at(-1).routeGeometry).toEqual(cardGeometry);
      expect(dialogProps.at(-1).interactive).toBe(true);
    });

    // Same leg, same answer: the dialog reused the card's route.
    expect(fetchRoute).toHaveBeenCalledTimes(1);
  });

  it("keeps the large map interactive with no location at all", async () => {
    render(<PickupRouteMap request={PICKUP_REQUEST} variant="dialog" />);

    await screen.findByTestId("route-map");

    expect(lastMapProps()).toMatchObject({
      pickup: BUSINESS,
      pickupLabel: "Pickup",
      center: BUSINESS,
      interactive: true,
      scrollWheelZoom: true,
    });
    expect(lastMapProps().routeGeometry).toBeUndefined();
    expect(
      screen.getByRole("button", { name: "Enable location" }),
    ).toBeInTheDocument();
  });
});

describe("PickupRouteMap — dialog form", () => {
  it("renders its footer with the resolved points, and says why a map is empty", async () => {
    const renderFooter = vi.fn(() => <div data-testid="footer" />);
    render(
      <PickupRouteMap
        request={PICKUP_REQUEST}
        variant="dialog"
        renderFooter={renderFooter}
      />,
    );

    await screen.findByTestId("route-map");
    await waitFor(() => expect(renderFooter).toHaveBeenCalled());

    const lastCall = renderFooter.mock.calls.at(-1)[0];
    expect(lastCall).toMatchObject({
      destination: BUSINESS,
      businessName: "Green Leaf Cafe",
    });
    expect(screen.getByTestId("footer")).toBeInTheDocument();
  });

  it("keeps the address message and the footer when geocoding fails", async () => {
    render(
      <PickupRouteMap
        request={{
          ...PICKUP_REQUEST,
          pickupLocation: undefined,
          pickupAddress: "12 Nowhere Lane",
        }}
        variant="dialog"
        renderFooter={() => <div data-testid="footer" />}
      />,
    );

    expect(
      await screen.findByText("This address could not be found on the map."),
    ).toBeInTheDocument();
    expect(screen.getByTestId("footer")).toBeInTheDocument();
    expect(routeMapMock).not.toHaveBeenCalled();
  });
});

describe("PickupRouteMap sizing", () => {
  it("is 260 px inline (240 px on the narrowest phones) and larger in a dialog", () => {
    const css = readFileSync("src/components/PickupRouteMap.css", "utf8");

    expect(css).toContain("--pickup-map-height: 260px");
    expect(css).toContain("--pickup-map-height: 240px");
    expect(css).toContain("--pickup-map-height: 340px");
  });
});
