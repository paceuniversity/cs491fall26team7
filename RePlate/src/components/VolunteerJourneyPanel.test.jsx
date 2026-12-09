// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import VolunteerJourneyPanel from "./VolunteerJourneyPanel";
import { fetchRoute } from "../services/directionsService";

const { mapState } = vi.hoisted(() => ({
  mapState: { mounts: 0, unmounts: 0, renders: 0, lastProps: null },
}));

vi.mock("./MapSurface.jsx", async () => {
  const { useEffect } = await import("react");

  function MapStub(props) {
    mapState.renders += 1;
    mapState.lastProps = props;

    useEffect(() => {
      mapState.mounts += 1;
      return () => {
        mapState.unmounts += 1;
      };
    }, []);

    return null;
  }

  return { default: MapStub };
});

vi.mock("../services/directionsService", () => ({
  fetchRoute: vi.fn(),
}));

const BUSINESS = { latitude: 40.7411, longitude: -73.9897 };
const RECIPIENT = { latitude: 40.71, longitude: -73.95 };
const POSITION = { latitude: 40.75, longitude: -73.99, accuracy: 10, updatedAt: 0 };
// ~111 m north of POSITION.
const MOVED = { latitude: 40.751, longitude: -73.99, accuracy: 10, updatedAt: 0 };

const ACCEPTED = {
  id: "delivery-1",
  status: "accepted",
  foodSummary: "Grocery box",
  businessName: "Green Leaf Cafe",
  pickupAddress: "12 Main St",
  deliveryAddress: "9 Elm St",
  recipientName: "Alex Doe",
  pickupLocation: BUSINESS,
  deliveryLocation: RECIPIENT,
};

const PICKED_UP = { ...ACCEPTED, status: "picked-up" };

const ROUTE = { distanceMeters: 5200, durationSeconds: 720, points: [], legs: [] };

function renderPanel(props = {}) {
  return render(
    <VolunteerJourneyPanel
      delivery={ACCEPTED}
      position={POSITION}
      locationStatus="active"
      {...props}
    />,
  );
}

beforeEach(() => {
  mapState.mounts = 0;
  mapState.unmounts = 0;
  mapState.renders = 0;
  mapState.lastProps = null;
  vi.mocked(fetchRoute).mockReset();
  vi.mocked(fetchRoute).mockResolvedValue(ROUTE);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 0, 15, 18, 41, 0));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("VolunteerJourneyPanel stages", () => {
  it("frames stage one at the pickup", () => {
    renderPanel();

    expect(screen.getByText("Stage 1 of 2")).toBeInTheDocument();
    expect(screen.getByText("Heading to pickup")).toBeInTheDocument();
    expect(screen.getByText("Green Leaf Cafe · 12 Main St")).toBeInTheDocument();

    const props = mapState.lastProps;
    expect(props.pickup).toEqual(BUSINESS);
    expect(props.dropoff).toEqual(RECIPIENT);
    expect(props.pickupLabel).toBe("Pickup");
    expect(props.dropoffLabel).toBe("Drop-off");
    expect(props.live).toEqual(POSITION);
    expect(props.zoom).toBe(16);
    expect(props.interactive).toBe(true);
    expect(props.showProximityRing).toBe(false);
    expect(props.title).toContain("Grocery box");
  });

  it("shows a locating state centred on the business until a fix arrives", async () => {
    const { rerender } = renderPanel({ position: null, locationStatus: "active" });

    expect(screen.getByText("Finding your location…")).toBeInTheDocument();
    expect(fetchRoute).not.toHaveBeenCalled();
    expect(mapState.lastProps.center).toEqual(BUSINESS);
    expect(mapState.lastProps.routeGeometry).toBeUndefined();
    // No live position means no travelled shading at all.
    expect(mapState.lastProps.coveredGeometry).toBeUndefined();
    expect(mapState.lastProps.remainingOpacity).toBe(1);
    // Both pins are still on the map while the fix is pending.
    expect(mapState.lastProps.pickup).toEqual(BUSINESS);
    expect(mapState.lastProps.dropoff).toEqual(RECIPIENT);

    rerender(
      <VolunteerJourneyPanel
        delivery={ACCEPTED}
        position={POSITION}
        locationStatus="active"
      />,
    );

    await waitFor(() =>
      expect(fetchRoute).toHaveBeenCalledWith(
        { latitude: POSITION.latitude, longitude: POSITION.longitude },
        BUSINESS,
        expect.anything(),
      ),
    );
    expect(screen.queryByText("Finding your location…")).toBeNull();
    expect(mapState.lastProps.center).toBeUndefined();
  });

  it("moves to stage two without recreating the map", async () => {
    const { rerender } = renderPanel();
    await screen.findByText(/5.2 km · 12 min drive · arrive by/);

    expect(screen.queryByText("Stage 2 of 2")).toBeNull();

    rerender(
      <VolunteerJourneyPanel
        delivery={PICKED_UP}
        position={POSITION}
        locationStatus="active"
      />,
    );

    expect(screen.getByText("Stage 2 of 2")).toBeInTheDocument();
    expect(screen.getByText("Delivering to the recipient")).toBeInTheDocument();
    expect(screen.getByText("Alex Doe · 9 Elm St")).toBeInTheDocument();

    // One map element for the whole trip: mounted once, never unmounted.
    expect(mapState.mounts).toBe(1);
    expect(mapState.unmounts).toBe(0);
  });
});

describe("VolunteerJourneyPanel routing", () => {
  it("asks once for a stable position and shows the summary", async () => {
    const { rerender } = renderPanel();

    expect(
      screen.getByText("Calculating the remaining drive…"),
    ).toBeInTheDocument();

    expect(await screen.findByText("5.2 km · 12 min drive · arrive by 6:53 PM"))
      .toBeInTheDocument();

    rerender(
      <VolunteerJourneyPanel
        delivery={ACCEPTED}
        position={{ ...POSITION }}
        locationStatus="active"
      />,
    );

    expect(fetchRoute).toHaveBeenCalledTimes(1);
    expect(fetchRoute.mock.calls[0][0]).toMatchObject({
      latitude: POSITION.latitude,
      longitude: POSITION.longitude,
    });
    expect(fetchRoute.mock.calls[0][1]).toMatchObject({
      latitude: BUSINESS.latitude,
      longitude: BUSINESS.longitude,
    });
  });

  it("refetches after the volunteer moves more than 40 m", async () => {
    const { rerender } = renderPanel();
    await screen.findByText(/5.2 km · 12 min drive · arrive by/);

    rerender(
      <VolunteerJourneyPanel
        delivery={ACCEPTED}
        position={MOVED}
        locationStatus="active"
      />,
    );

    expect(fetchRoute).toHaveBeenCalledTimes(2);
  });

  it("does not fetch without a position or a target", async () => {
    renderPanel({ position: null, locationStatus: "idle" });

    expect(fetchRoute).not.toHaveBeenCalled();
  });

  it("aborts the request when the panel unmounts", async () => {
    const { unmount } = renderPanel();
    await screen.findByText(/5.2 km · 12 min drive · arrive by/);
    const { signal } = fetchRoute.mock.calls[0][2];

    unmount();

    expect(signal.aborted).toBe(true);
  });

  it("explains a rejected key instead of inventing a route", async () => {
    vi.mocked(fetchRoute).mockImplementation(
      async (_from, _to, { onFailure } = {}) => {
        onFailure?.({ status: 403 });
        return null;
      },
    );

    renderPanel();

    expect(
      await screen.findByText("Map routing key rejected for this site."),
    ).toBeInTheDocument();
  });

  it("says the route is unavailable when there is no status to explain", async () => {
    vi.mocked(fetchRoute).mockResolvedValue(null);

    renderPanel();

    expect(await screen.findByText("Route unavailable.")).toBeInTheDocument();
  });
});

describe("VolunteerJourneyPanel location states", () => {
  it("offers to turn location back on after a denial", async () => {
    const user = userEvent.setup();
    const onEnableLocation = vi.fn();

    renderPanel({ position: null, locationStatus: "denied", onEnableLocation });

    expect(
      screen.getByText(/Location is off\. Turn it on/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Enable location" }));
    expect(onEnableLocation).toHaveBeenCalledTimes(1);
  });

  it("falls back to the business to recipient route on an unsupported device", async () => {
    renderPanel({ position: null, locationStatus: "unsupported" });

    expect(
      screen.getByText(
        "This device cannot share location, so the route starts from the pickup.",
      ),
    ).toBeInTheDocument();

    expect(fetchRoute).toHaveBeenCalledWith(
      BUSINESS,
      RECIPIENT,
      expect.anything(),
    );
  });
});

describe("VolunteerJourneyPanel actions", () => {
  it("advances an accepted delivery to picked up", async () => {
    const user = userEvent.setup();
    const onAdvance = vi.fn();

    renderPanel({ onAdvance });

    await user.click(screen.getByRole("button", { name: "Mark as picked up" }));

    expect(onAdvance).toHaveBeenCalledWith("picked-up");
  });

  it("advances a picked-up delivery to delivered", async () => {
    const user = userEvent.setup();
    const onAdvance = vi.fn();

    renderPanel({ delivery: PICKED_UP, onAdvance });

    await user.click(screen.getByRole("button", { name: "Mark as delivered" }));

    expect(onAdvance).toHaveBeenCalledWith("delivered");
  });

  it("disables the action while it is being written", () => {
    renderPanel({ busy: true });

    expect(screen.getByRole("button", { name: "Updating…" })).toBeDisabled();
  });

  it("keeps the action available on an unsupported device", () => {
    renderPanel({ position: null, locationStatus: "unsupported", busy: false });

    expect(
      screen.getByRole("button", { name: "Mark as picked up" }),
    ).toBeEnabled();
  });
});

describe("VolunteerJourneyPanel empty state", () => {
  it("says so when the delivery has no pins", async () => {
    renderPanel({
      delivery: { ...ACCEPTED, pickupLocation: null, deliveryLocation: null },
      position: null,
      locationStatus: "idle",
    });

    expect(
      screen.getByText(/no pins on the map yet/),
    ).toBeInTheDocument();
    expect(fetchRoute).not.toHaveBeenCalled();
    expect(mapState.mounts).toBe(0);
    expect(
      screen.getByRole("button", { name: "Mark as picked up" }),
    ).toBeInTheDocument();
  });
});

describe("VolunteerJourneyPanel off-route and arrival", () => {
  // A short east-west line through the test position.
  const LINE = [
    [40.75, -73.991],
    [40.75, -73.989],
  ];
  const LINE_ROUTE = {
    distanceMeters: 170,
    durationSeconds: 40,
    points: LINE,
    legs: [],
  };
  const ON_ROUTE_20M = {
    latitude: 40.7501,
    longitude: -73.99,
    accuracy: 8,
    updatedAt: 0,
  };
  const OFF_ROUTE_100M = {
    latitude: 40.7509,
    longitude: -73.99,
    accuracy: 8,
    updatedAt: 0,
  };

  it("recalculates immediately when the volunteer leaves the line", async () => {
    vi.mocked(fetchRoute).mockResolvedValue(LINE_ROUTE);

    const { rerender } = renderPanel();
    await screen.findByText("170 m · 1 min drive · arrive by 6:42 PM");
    expect(fetchRoute).toHaveBeenCalledTimes(1);

    rerender(
      <VolunteerJourneyPanel
        delivery={ACCEPTED}
        position={OFF_ROUTE_100M}
        locationStatus="active"
      />,
    );

    await waitFor(() => expect(fetchRoute).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("New route calculated")).toBeInTheDocument();
  });

  it("does not recalculate for a small move along the line", async () => {
    vi.mocked(fetchRoute).mockResolvedValue(LINE_ROUTE);

    const { rerender } = renderPanel();
    await screen.findByText("170 m · 1 min drive · arrive by 6:42 PM");

    rerender(
      <VolunteerJourneyPanel
        delivery={ACCEPTED}
        position={ON_ROUTE_20M}
        locationStatus="active"
      />,
    );

    expect(fetchRoute).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("New route calculated")).toBeNull();
  });

  it("says the volunteer has arrived at the pickup", async () => {
    renderPanel({ position: { latitude: 40.7415, longitude: -73.9897 } });

    expect(
      await screen.findByText("You have arrived at the pickup"),
    ).toBeInTheDocument();
    expect(screen.getByText("Arrived")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Mark as picked up" }),
    ).toBeEnabled();
  });

  it("says the volunteer has arrived at the delivery address", async () => {
    renderPanel({
      delivery: PICKED_UP,
      position: { latitude: 40.7105, longitude: -73.95 },
    });

    expect(
      await screen.findByText("You have arrived at the delivery address"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Mark as delivered" }),
    ).toBeEnabled();
  });

  it("shows no arrival state when the destination is still far away", async () => {
    renderPanel();

    await screen.findByText(/5.2 km · 12 min drive · arrive by/);
    expect(screen.queryByText(/You have arrived/)).toBeNull();
    expect(screen.queryByText("Arrived")).toBeNull();
  });
});

describe("VolunteerJourneyPanel route trimming", () => {
  // Due north from the volunteer, five points.
  const LINE = [
    [40.75, -73.99],
    [40.7505, -73.99],
    [40.751, -73.99],
    [40.7515, -73.99],
    [40.752, -73.99],
  ];
  const LINE_ROUTE = {
    distanceMeters: 5200,
    durationSeconds: 720,
    points: LINE,
    legs: [],
  };
  const START = { latitude: 40.75, longitude: -73.99, accuracy: 8, updatedAt: 0 };
  const FORWARD = { latitude: 40.7512, longitude: -73.99, accuracy: 8, updatedAt: 0 };

  function renderAt(position) {
    return renderPanel({ position });
  }

  it("shrinks the drawn geometry as the volunteer moves forward", async () => {
    vi.mocked(fetchRoute).mockResolvedValue(LINE_ROUTE);

    const { rerender } = renderAt(START);
    await screen.findByText(/5.2 km · 12 min drive · arrive by/);

    const firstGeometry = mapState.lastProps.routeGeometry;
    expect(firstGeometry).toHaveLength(LINE.length);
    expect(firstGeometry[0][0]).toBeCloseTo(40.75, 6);

    rerender(
      <VolunteerJourneyPanel
        delivery={ACCEPTED}
        position={FORWARD}
        locationStatus="active"
      />,
    );

    const trimmed = mapState.lastProps.routeGeometry;
    expect(trimmed.length).toBeLessThan(firstGeometry.length);
    expect(trimmed[0][0]).toBeCloseTo(FORWARD.latitude, 6);
    // Still the same map instance: the source data was updated, not rebuilt.
    expect(mapState.mounts).toBe(1);
    expect(mapState.unmounts).toBe(0);
    // The ETA still describes the whole route, not the remainder.
    expect(screen.getByText(/5.2 km · 12 min drive · arrive by/)).toBeInTheDocument();
  });

  it("prints the diagnostic for the drawn route", async () => {
    vi.mocked(fetchRoute).mockResolvedValue(LINE_ROUTE);

    renderAt(START);
    await screen.findByText(/5.2 km · 12 min drive · arrive by/);

    expect(
      screen.getByText(`Route: ${LINE.length} points · 5.2 km · Mapbox`),
    ).toBeInTheDocument();
  });

  it("prints an arrival diagnostic once the line is cleared", async () => {
    vi.mocked(fetchRoute).mockResolvedValue(LINE_ROUTE);

    renderAt({ latitude: 40.7415, longitude: -73.9897 });
    await screen.findByText("You have arrived at the pickup");

    expect(
      screen.getByText("Route: arrived, line cleared"),
    ).toBeInTheDocument();
  });

  it("draws no line once the volunteer has arrived", async () => {
    vi.mocked(fetchRoute).mockResolvedValue(LINE_ROUTE);

    renderAt({ latitude: 40.7415, longitude: -73.9897 });
    await screen.findByText("You have arrived at the pickup");

    expect(mapState.lastProps.routeGeometry).toBeUndefined();
  });

  it("hands the map the driven part as well as the remainder", async () => {
    vi.mocked(fetchRoute).mockResolvedValue(LINE_ROUTE);

    renderAt(FORWARD);
    await screen.findByText(/5.2 km · 12 min drive · arrive by/);

    const covered = mapState.lastProps.coveredGeometry;

    expect(covered.length).toBeGreaterThan(1);
    expect(covered[0]).toEqual([40.75, -73.99]);
    expect(covered.at(-1)[0]).toBeCloseTo(FORWARD.latitude, 6);
    expect(mapState.lastProps.routeGeometry[0][0]).toBeCloseTo(
      FORWARD.latitude,
      6,
    );
  });

  it("fades the whole line once the volunteer has arrived", async () => {
    vi.mocked(fetchRoute).mockResolvedValue(LINE_ROUTE);

    renderAt({ latitude: 40.7415, longitude: -73.9897 });
    await screen.findByText("You have arrived at the pickup");

    expect(mapState.lastProps.routeGeometry).toBeUndefined();
    expect(mapState.lastProps.coveredGeometry).toEqual(LINE);
  });

  it("passes the split geometry and the fade to both maps", async () => {
    vi.mocked(fetchRoute).mockResolvedValue(LINE_ROUTE);
    const user = userEvent.setup();

    renderAt(FORWARD);
    await screen.findByText(/5.2 km · 12 min drive · arrive by/);

    const inline = mapState.lastProps;
    expect(inline.coveredGeometry.length).toBeGreaterThan(1);
    expect(inline.routeGeometry.length).toBeGreaterThan(1);

    await user.click(
      screen.getByRole("button", { name: "Open fullscreen navigation map" }),
    );

    const fullscreen = mapState.lastProps;

    expect(fullscreen.coveredGeometry).toEqual(inline.coveredGeometry);
    expect(fullscreen.routeGeometry).toEqual(inline.routeGeometry);
    expect(fullscreen.remainingOpacity).toBe(inline.remainingOpacity);
  });

  it("dims the road ahead as the destination gets close", async () => {
    vi.mocked(fetchRoute).mockResolvedValue(LINE_ROUTE);

    const near150 = {
      latitude: 40.7411 + 0.00135,
      longitude: -73.9897,
      accuracy: 8,
      updatedAt: 0,
    };
    const near20 = {
      latitude: 40.7411 + 0.00018,
      longitude: -73.9897,
      accuracy: 8,
      updatedAt: 0,
    };

    const { rerender } = renderPanel({ position: near150 });
    await screen.findByText(/5.2 km · 12 min drive · arrive by/);

    const wide = mapState.lastProps.remainingOpacity;
    expect(wide).toBeLessThan(1);
    expect(mapState.lastProps.routeGeometry.length).toBeGreaterThan(1);

    rerender(
      <VolunteerJourneyPanel
        delivery={ACCEPTED}
        position={near20}
        locationStatus="active"
      />,
    );

    const close = mapState.lastProps.remainingOpacity;

    expect(close).toBeLessThan(wide);
    expect(close).toBeGreaterThanOrEqual(0.45);
    // Inside the arrival radius the line ahead is gone and the whole route is
    // carried as covered, so the fade has run its course.
    expect(mapState.lastProps.routeGeometry).toBeUndefined();
    expect(mapState.lastProps.coveredGeometry).toEqual(LINE);
  });

  it("keeps the whole route when there is no position yet", async () => {
    vi.mocked(fetchRoute).mockResolvedValue({
      ...LINE_ROUTE,
      points: [[40.7411, -73.9897], [40.71, -73.95]],
    });

    renderPanel({ position: null, locationStatus: "unsupported" });

    await screen.findByText(/5.2 km · 12 min drive · arrive by/);
    expect(mapState.lastProps.routeGeometry).toHaveLength(2);
  });
});
