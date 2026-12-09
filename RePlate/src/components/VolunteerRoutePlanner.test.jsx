// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import VolunteerRoutePlanner from "./VolunteerRoutePlanner";

const {
  planVolunteerRouteMock,
  clearRoutePlanCacheMock,
  deliveryRouteMapMock,
} = vi.hoisted(() => ({
  planVolunteerRouteMock: vi.fn(),
  clearRoutePlanCacheMock: vi.fn(),
  deliveryRouteMapMock: vi.fn(() => null),
}));

vi.mock("../services/routePlanService", () => ({
  planVolunteerRoute: planVolunteerRouteMock,
  clearRoutePlanCache: clearRoutePlanCacheMock,
}));

vi.mock("../components/DeliveryRouteMap.jsx", () => ({
  default: deliveryRouteMapMock,
}));

const ORIGIN = { latitude: 40.7, longitude: -74.01 };
const ASSIGNMENTS = [{ id: "a" }, { id: "b" }];
const EMPTY_COPY = "Accept a delivery to see your recommended route.";
const GEOMETRY = [
  [40.7, -74.01],
  [40.7, -74],
  [40.8, -74],
];

const ORDER = [
  {
    assignmentId: "a",
    kind: "pickup",
    location: { latitude: 40.7, longitude: -74 },
    title: "Cafe",
    address: "1 Market St",
  },
  {
    assignmentId: "b",
    kind: "delivery",
    location: { latitude: 40.8, longitude: -74 },
    title: "Box",
    address: "9 Elm St",
  },
];

function buildPlan(overrides = {}) {
  return {
    order: ORDER,
    stops: [
      {
        ...ORDER[0],
        legDistanceMeters: 1200,
        legDurationSeconds: 300,
        arrivesAt: 1000 + 300 * 1000,
      },
      {
        ...ORDER[1],
        legDistanceMeters: 6200,
        legDurationSeconds: 780,
        arrivesAt: 1000 + 1080 * 1000,
      },
    ],
    totalMeters: 7400,
    totalSeconds: 1080,
    complete: true,
    unscheduled: [],
    origin: ORIGIN,
    generatedAt: 1000,
    lines: [GEOMETRY],
    geometry: GEOMETRY,
    unroutedLegs: 0,
    drawnMeters: 7400,
    ...overrides,
  };
}

function renderPlanner(overrides = {}) {
  return render(
    <VolunteerRoutePlanner
      assignments={ASSIGNMENTS}
      origin={ORIGIN}
      refreshKey={0}
      {...overrides}
    />,
  );
}

function lastMapProps() {
  const calls = deliveryRouteMapMock.mock.calls;
  return calls.length ? calls[calls.length - 1][0] : null;
}

describe("VolunteerRoutePlanner", () => {
  beforeEach(() => {
    planVolunteerRouteMock.mockResolvedValue(buildPlan());
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows a loading skeleton until the plan resolves", async () => {
    let resolvePlan;
    planVolunteerRouteMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePlan = resolve;
        }),
    );

    renderPlanner();

    expect(
      screen.getByRole("status", { name: "Loading route plan" }),
    ).toBeInTheDocument();

    await act(async () => {
      resolvePlan(buildPlan());
    });

    expect(
      screen.getByRole("button", { name: "Refresh route" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("status", { name: "Loading route plan" }),
    ).toBeNull();
    // The old content-free heading is gone.
    expect(
      screen.queryByRole("heading", { name: /Recommended route/ }),
    ).toBeNull();
  });

  it("lists the stops in plan order with their labels and arrival times", async () => {
    renderPlanner();

    const list = await screen.findByRole("list");
    const rows = within(list).getAllByRole("button");

    expect(rows).toHaveLength(2);

    expect(within(rows[0]).getByText("1")).toBeInTheDocument();
    expect(within(rows[0]).getByText("Pickup")).toBeInTheDocument();
    expect(
      within(rows[0]).getByText("Pick up at 1 Market St (order 1)"),
    ).toBeInTheDocument();
    expect(within(rows[0]).getByText(/Arrive by/)).toBeInTheDocument();

    expect(within(rows[1]).getByText("2")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Delivery")).toBeInTheDocument();
    expect(
      within(rows[1]).getByText("Deliver to 9 Elm St (order 2)"),
    ).toBeInTheDocument();
    expect(within(rows[1]).getByText(/Arrive by/)).toBeInTheDocument();

    expect(screen.getByText("2 stops · 7.4 km · 18 min")).toBeInTheDocument();
  });

  it("leaves out the arrival time when a leg has no clock", async () => {
    planVolunteerRouteMock.mockResolvedValue(
      buildPlan({
        stops: [
          {
            ...ORDER[0],
            legDistanceMeters: 1200,
            legDurationSeconds: null,
            arrivesAt: null,
          },
          {
            ...ORDER[1],
            legDistanceMeters: 6200,
            legDurationSeconds: 780,
            arrivesAt: 1000 + 1080 * 1000,
          },
        ],
      }),
    );

    renderPlanner();

    const list = await screen.findByRole("list");
    const rows = within(list).getAllByRole("button");

    expect(within(rows[0]).queryByText(/Arrive by/)).toBeNull();
    expect(within(rows[1]).getByText(/Arrive by/)).toBeInTheDocument();
  });

  it("shows the empty state when nothing can be scheduled", async () => {
    planVolunteerRouteMock.mockResolvedValue(null);

    renderPlanner();

    expect(await screen.findByText(EMPTY_COPY)).toBeInTheDocument();
  });

  it("hides the minute estimate and explains the estimate on an incomplete plan", async () => {
    planVolunteerRouteMock.mockResolvedValue(buildPlan({ complete: false }));

    renderPlanner();

    expect(await screen.findByText("2 stops · 7.4 km")).toBeInTheDocument();
    expect(screen.queryByText(/·\s*\d+ min/)).toBeNull();
    expect(
      screen.getByText(
        "Some legs are estimated — check the map for live routing.",
      ),
    ).toBeInTheDocument();
  });

  it("counts the deliveries that are missing a pin", async () => {
    planVolunteerRouteMock.mockResolvedValue(
      buildPlan({
        unscheduled: [
          { assignmentId: "x", reason: "missing-pickup-coordinates" },
          { assignmentId: "y", reason: "missing-delivery-coordinates" },
        ],
      }),
    );

    renderPlanner();

    expect(
      await screen.findByText(
        "2 deliveries are missing a pin and are not in the plan.",
      ),
    ).toBeInTheDocument();
  });

  it("clears the cache and plans again when the route is refreshed", async () => {
    const user = userEvent.setup();

    renderPlanner();

    await screen.findByRole("button", { name: "Refresh route" });
    expect(planVolunteerRouteMock).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Refresh route" }));

    await waitFor(() => expect(planVolunteerRouteMock).toHaveBeenCalledTimes(2));
    expect(clearRoutePlanCacheMock).toHaveBeenCalledTimes(1);
  });

  it("renders the empty state for an empty assignment list", async () => {
    planVolunteerRouteMock.mockResolvedValue(null);

    renderPlanner({ assignments: [] });

    expect(screen.getByText(EMPTY_COPY)).toBeInTheDocument();

    await waitFor(() => expect(planVolunteerRouteMock).toHaveBeenCalled());
    expect(planVolunteerRouteMock.mock.calls[0][0]).toEqual({
      assignments: [],
      origin: ORIGIN,
    });
  });

  it("renders without crashing when the volunteer position is unknown", async () => {
    renderPlanner({ origin: null });

    expect(
      await screen.findByRole("button", { name: "Refresh route" }),
    ).toBeInTheDocument();
    expect(planVolunteerRouteMock.mock.calls[0][0]).toEqual({
      assignments: ASSIGNMENTS,
      origin: null,
    });
  });

  it("hands the ordered stops and the route geometry to the map", async () => {
    const plan = buildPlan();
    planVolunteerRouteMock.mockResolvedValue(plan);

    renderPlanner();

    await waitFor(() => expect(deliveryRouteMapMock).toHaveBeenCalled());

    const props = lastMapProps();

    expect(props.stops).toEqual([
      {
        location: ORDER[0].location,
        kind: "pickup",
        label: "Pick up at 1 Market St (order 1)",
      },
      {
        location: ORDER[1].location,
        kind: "delivery",
        label: "Deliver to 9 Elm St (order 2)",
      },
    ]);
    // The map is handed one line per measured leg, never a flattened mixture.
    expect(props.routeGeometry).toBe(plan.lines);
    expect(props.variant).toBe("minimal");
    // Zoomable with the on-map controls, never by scroll wheel.
    expect(props.interactive).toBe(true);
    expect(props.scrollWheelZoom).toBe(false);
    expect(props.title).toBe("Recommended route map");
  });

  it("says how many legs could not be routed instead of bridging them", async () => {
    planVolunteerRouteMock.mockResolvedValue(
      buildPlan({
        lines: [GEOMETRY],
        geometry: GEOMETRY,
        unroutedLegs: 1,
        complete: false,
      }),
    );

    renderPlanner();

    expect(
      await screen.findByText("1 leg could not be routed and is not drawn."),
    ).toBeInTheDocument();
    expect(lastMapProps().routeGeometry).toEqual([GEOMETRY]);
  });

  it("prints the diagnostic for the drawn route", async () => {
    planVolunteerRouteMock.mockResolvedValue(buildPlan());

    renderPlanner();

    expect(
      await screen.findByText(`Route: ${GEOMETRY.length} points · 7.4 km drawn · Mapbox`),
    ).toBeInTheDocument();
  });

  it("says no road line is drawn when nothing could be routed", async () => {
    planVolunteerRouteMock.mockResolvedValue(
      buildPlan({ lines: [], geometry: [], unroutedLegs: 2, complete: false }),
    );

    renderPlanner();

    expect(
      await screen.findByText("Route: no road line drawn (routing failed)"),
    ).toBeInTheDocument();
    expect(lastMapProps().routeGeometry).toBeUndefined();
  });

  it("tells the page which assignment a stop row belongs to", async () => {
    const user = userEvent.setup();
    const onSelectAssignment = vi.fn();

    renderPlanner({ onSelectAssignment });

    const list = await screen.findByRole("list");
    const rows = within(list).getAllByRole("button");

    await user.click(rows[1]);

    expect(onSelectAssignment).toHaveBeenCalledWith("b");
  });
});
