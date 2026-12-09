// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PickupRouteDialog from "./PickupRouteDialog";
import { fetchRoute } from "../services/routeService";
import { clearRecentRoutes } from "../hooks/useRoadRoute";
import { resetLocationSharing } from "../hooks/useLocationSharing";
import { geocodeAddress } from "../services/geocodingService";

const { routeMapMock } = vi.hoisted(() => ({
  routeMapMock: vi.fn((props) => (
    <div data-testid="route-map">{props.title}</div>
  )),
}));

vi.mock("./DeliveryRouteMap.jsx", () => ({
  default: routeMapMock,
}));

vi.mock("../firebase", () => ({ db: {} }));

vi.mock("firebase/firestore", () => ({
  doc: vi.fn((_db, collection, id) => ({ __type: collection, id })),
  onSnapshot: vi.fn(() => () => {}),
}));

vi.mock("../services/routeService", () => ({
  fetchRoute: vi.fn(),
}));
// Addresses resolve through the geocoder; these tests supply their own answer.
vi.mock("../services/geocodingService", () => ({
  geocodeAddress: vi.fn().mockResolvedValue(null),
}));


const BUSINESS = { latitude: 40.7411, longitude: -73.9897 };
const RECIPIENT = { latitude: 40.73, longitude: -73.97 };
const ROUTE_POINTS = [
  [40.73, -73.97],
  [40.735, -73.98],
  [40.7411, -73.9897],
];

const REQUEST = {
  id: "request-1",
  method: "pickup",
  status: "ready",
  foodName: "Prepared sandwiches",
  businessName: "Green Leaf Cafe",
  pickupAddress: "12 Main St",
  pickupLocation: BUSINESS,
};

function lastMapProps() {
  const calls = routeMapMock.mock.calls;
  return calls.length ? calls[calls.length - 1][0] : null;
}

let watch;

beforeEach(() => {
  clearRecentRoutes();
  resetLocationSharing();
  geocodeAddress.mockResolvedValue(null);
  watch = { success: null, error: null, watchPosition: vi.fn(), clearWatch: vi.fn() };
  watch.watchPosition.mockImplementation((onSuccess, onError) => {
    watch.success = onSuccess;
    watch.error = onError;
    return 9;
  });
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: { watchPosition: watch.watchPosition, clearWatch: watch.clearWatch },
  });
  fetchRoute.mockResolvedValue({
    distanceMeters: 2100,
    durationSeconds: 480,
    points: ROUTE_POINTS,
    provider: "mapbox",
  });
});

afterEach(() => {
  cleanup();
  delete navigator.geolocation;
  vi.clearAllMocks();
});

function fix(coords = RECIPIENT) {
  act(() => watch.success?.({ coords }));
}

function deny() {
  act(() => watch.error?.({ code: 1 }));
}

function renderDialog(overrides = {}) {
  const onClose = vi.fn();
  const view = render(
    <PickupRouteDialog request={REQUEST} onClose={onClose} {...overrides} />,
  );

  return { onClose, ...view };
}

describe("PickupRouteDialog", () => {
  it("hands the fetched geometry to a map that can draw it", async () => {
    const user = userEvent.setup();
    renderDialog();

    await screen.findByTestId("route-map");
    await user.click(screen.getByRole("button", { name: "Enable location" }));
    fix();

    await waitFor(() =>
      expect(lastMapProps()?.routeGeometry).toBeDefined(),
    );

    expect(lastMapProps()).toMatchObject({
      pickup: RECIPIENT,
      dropoff: BUSINESS,
      viewer: RECIPIENT,
      showPickupPin: false,
      dropoffLabel: "Pickup",
      routeGeometry: ROUTE_POINTS,
      showRouteSummary: false,
    });
    // The recipient is the blue viewer dot, never the teal volunteer dot.
    expect(lastMapProps().live).toBeUndefined();
    // `minimal` skips drawing in the map's own path; this view must not use it.
    expect(lastMapProps().variant ?? "navigation").not.toBe("minimal");

    // One watch and one lookup for the open view.
    expect(watch.watchPosition).toHaveBeenCalledTimes(1);
    expect(watch.watchPosition.mock.calls[0][2]).toMatchObject({
      enableHighAccuracy: true,
    });
    expect(fetchRoute).toHaveBeenCalledTimes(1);
    expect(fetchRoute.mock.calls[0][0]).toEqual(RECIPIENT);
    expect(fetchRoute.mock.calls[0][1]).toEqual(BUSINESS);
  });

  it("prints the distance, drive time and arrival once the route lands", async () => {
    const user = userEvent.setup();
    renderDialog();
    await screen.findByTestId("route-map");
    await user.click(screen.getByRole("button", { name: "Enable location" }));
    fix();

    expect(
      await screen.findByText(/2\.1 km · 8 min drive · arrive about/),
    ).toBeInTheDocument();
  });

  it("says so when the router cannot answer", async () => {
    const user = userEvent.setup();
    renderDialog();
    await screen.findByTestId("route-map");
    await user.click(screen.getByRole("button", { name: "Enable location" }));
    fetchRoute.mockResolvedValue(null);
    fix();

    expect(
      await screen.findByText("Route unavailable, showing a direct line."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/km ·/)).not.toBeInTheDocument();
  });

  it("hands the business off to the maps apps", async () => {
    renderDialog();

    const google = await screen.findByRole("link", {
      name: "Open this trip in Google Maps",
    });
    const apple = screen.getByRole("link", {
      name: "Open this trip in Apple Maps",
    });

    expect(google).toHaveAttribute(
      "href",
      expect.stringContaining("destination=40.7411,-73.9897"),
    );
    expect(apple).toHaveAttribute(
      "href",
      expect.stringContaining("daddr=40.7411,-73.9897"),
    );
    expect(screen.getByText("Pickup at Green Leaf Cafe")).toBeInTheDocument();
  });

  it("still opens without a position, with the enable control and no route lookup", async () => {
    renderDialog();

    expect(
      await screen.findByRole("button", { name: "Enable location" }),
    ).toBeInTheDocument();

    // Only the business is known, so nothing asks the router for a leg.
    await waitFor(() =>
      expect(lastMapProps()).toMatchObject({
        pickup: BUSINESS,
        center: BUSINESS,
        pickupLabel: "Pickup",
      }),
    );
    expect(lastMapProps().dropoff).toBeUndefined();
    expect(lastMapProps().routeGeometry).toBeUndefined();
    expect(fetchRoute).not.toHaveBeenCalled();

    // The hand-off links never needed our position.
    expect(
      screen.getByRole("link", { name: "Open this trip in Google Maps" }),
    ).toBeInTheDocument();
    expect(screen.getByText("12 Main St")).toBeInTheDocument();
  });

  it("shows a denial as a message, and can start again", async () => {
    const user = userEvent.setup();
    renderDialog();

    await screen.findByTestId("route-map");
    await user.click(screen.getByRole("button", { name: "Enable location" }));
    deny();

    expect(
      screen.getByText(
        "Location is blocked for this site. Allow it in your browser settings, then try again.",
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Enable location" }));
    expect(watch.watchPosition).toHaveBeenCalledTimes(2);
  });

  it("opens with the single pickup pin when the browser has no geolocation", async () => {
    const user = userEvent.setup();
    delete navigator.geolocation;
    renderDialog();

    await screen.findByTestId("route-map");
    expect(
      screen.getByRole("button", { name: "Enable location" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Enable location" }));
    // No geolocation API at all is not a refusal: the generic copy is right.
    expect(
      screen.getByText(
        "Location is off. Allow location access to see yourself on the map.",
      ),
    ).toBeInTheDocument();

    expect(lastMapProps()).toMatchObject({
      pickup: BUSINESS,
      center: BUSINESS,
    });
    expect(fetchRoute).not.toHaveBeenCalled();
  });

  it("closes on Escape and on the backdrop", async () => {
    const user = userEvent.setup();
    const { onClose } = renderDialog();

    await screen.findByTestId("route-map");
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.click(
      screen.getByRole("button", { name: "Close the route window" }),
    );
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("renders nothing without a request", () => {
    renderDialog({ request: null });

    expect(routeMapMock).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(fetchRoute).not.toHaveBeenCalled();
  });

  it("finds the business from its address when the order has no pin", async () => {
    geocodeAddress.mockResolvedValue({
      latitude: 40.641587,
      longitude: -73.96322,
      placeName: "1610 Cortelyou Road, Brooklyn, New York 11226",
    });

    renderDialog({
      request: {
        ...REQUEST,
        pickupLocation: undefined,
        pickupAddress: "1610 Cortelyou Road, Brooklyn, NY 11226",
      },
    });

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

  it("says so when the address cannot be found, keeping the hand-off", async () => {
    renderDialog({
      request: {
        ...REQUEST,
        pickupLocation: undefined,
        pickupAddress: "12 Nowhere Lane",
      },
    });

    expect(
      await screen.findByText("This address could not be found on the map."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Open this trip in Google Maps" }),
    ).toBeInTheDocument();
    expect(routeMapMock).not.toHaveBeenCalled();
    expect(fetchRoute).not.toHaveBeenCalled();
  });
});
