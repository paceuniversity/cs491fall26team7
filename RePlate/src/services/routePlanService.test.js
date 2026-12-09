import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearRoutePlanCache, planVolunteerRoute } from "./routePlanService";

const ORIGIN = { latitude: 40.7, longitude: -74.01 };

function assignments() {
  return [
    {
      id: "a",
      businessName: "Green Leaf Cafe",
      foodSummary: "Sandwiches",
      pickupLocation: { latitude: 40.7, longitude: -74.0 },
      deliveryLocation: { latitude: 40.8, longitude: -74.0 },
      pickupAddress: "1 Market St",
      deliveryAddress: "9 Elm St",
    },
    {
      id: "b",
      businessName: "Bakery",
      foodSummary: "Bread",
      pickupLocation: { latitude: 40.7, longitude: -73.99 },
      deliveryLocation: { latitude: 40.8, longitude: -73.99 },
      pickupAddress: "10 Market St",
      deliveryAddress: "18 Elm St",
    },
    {
      id: "c",
      businessName: "Corner Deli",
      foodSummary: "Soup",
      pickupLocation: { latitude: 40.7, longitude: -73.98 },
      deliveryLocation: { latitude: 40.8, longitude: -73.98 },
      pickupAddress: "30 Market St",
      deliveryAddress: "30 Elm St",
    },
  ];
}

beforeEach(() => {
  clearRoutePlanCache();
});

describe("planVolunteerRoute", () => {
  it("orders the run and measures each leg sequentially", async () => {
    const fetchRoute = vi.fn(async () => ({
      distanceMeters: 500,
      durationSeconds: 120,
      points: [],
    }));

    const plan = await planVolunteerRoute({
      assignments: assignments(),
      origin: ORIGIN,
      fetchRoute,
      now: 1_000_000,
    });

    expect(plan).not.toBeNull();
    expect(plan.order).toHaveLength(6);
    expect(fetchRoute).toHaveBeenCalledTimes(6);
    // Legs are requested in walk order, each from the previous stop.
    expect(fetchRoute.mock.calls[0][0]).toEqual(ORIGIN);
    expect(fetchRoute.mock.calls[0][1]).toEqual(plan.order[0].location);
    expect(fetchRoute.mock.calls[1][1]).toEqual(plan.order[1].location);

    expect(plan.complete).toBe(true);
    expect(plan.totalMeters).toBe(3000);
    expect(plan.totalSeconds).toBe(720);
    expect(plan.generatedAt).toBe(1_000_000);
    expect(plan.origin).toEqual(ORIGIN);
    expect(plan.stops[0].arrivesAt).toBe(1_000_000 + 120_000);
    expect(plan.stops[5].arrivesAt).toBe(1_000_000 + 720_000);
  });

  it("passes unschedulable assignments through untouched", async () => {
    const fetchRoute = vi.fn(async () => ({
      distanceMeters: 100,
      durationSeconds: 60,
    }));

    const plan = await planVolunteerRoute({
      assignments: [
        ...assignments(),
        { id: "no-pin", pickupLocation: null, deliveryLocation: null },
      ],
      origin: ORIGIN,
      fetchRoute,
      now: 0,
    });

    expect(plan.unscheduled).toEqual([
      { assignmentId: "no-pin", reason: "missing-pickup-coordinates" },
    ]);
    expect(plan.order.every((stop) => stop.assignmentId !== "no-pin")).toBe(
      true,
    );
  });

  it("returns null when there is nothing to schedule", async () => {
    const fetchRoute = vi.fn();

    expect(
      await planVolunteerRoute({ assignments: [], origin: ORIGIN, fetchRoute }),
    ).toBeNull();
    expect(await planVolunteerRoute({ origin: ORIGIN, fetchRoute })).toBeNull();
    expect(fetchRoute).not.toHaveBeenCalled();
  });

  it("serves a repeat plan from the cache without refetching", async () => {
    const fetchRoute = vi.fn(async () => ({
      distanceMeters: 400,
      durationSeconds: 90,
    }));

    const first = await planVolunteerRoute({
      assignments: assignments(),
      origin: ORIGIN,
      fetchRoute,
      now: 10_000,
    });
    const callsAfterFirst = fetchRoute.mock.calls.length;

    const second = await planVolunteerRoute({
      assignments: assignments(),
      origin: ORIGIN,
      fetchRoute,
      now: 70_000,
    });

    expect(fetchRoute).toHaveBeenCalledTimes(callsAfterFirst);
    expect(second.order.map((stop) => stop.assignmentId)).toEqual(
      first.order.map((stop) => stop.assignmentId),
    );
    // The legs come from the cache, the clock does not.
    expect(second.generatedAt).toBe(70_000);
    expect(second.stops[0].arrivesAt).toBe(70_000 + 90_000);

    clearRoutePlanCache();
    await planVolunteerRoute({
      assignments: assignments(),
      origin: ORIGIN,
      fetchRoute,
      now: 130_000,
    });

    expect(fetchRoute.mock.calls.length).toBe(callsAfterFirst * 2);
  });

  it("falls back to straight-line legs when every request fails", async () => {
    const fetchRoute = vi.fn(async () => null);

    const plan = await planVolunteerRoute({
      assignments: assignments(),
      origin: ORIGIN,
      fetchRoute,
      now: 0,
    });

    expect(plan).not.toBeNull();
    expect(plan.complete).toBe(false);
    expect(fetchRoute).toHaveBeenCalledTimes(6);
    expect(plan.totalMeters).toBeGreaterThan(0);
    expect(plan.totalSeconds).toBe(0);

    for (const stop of plan.stops) {
      expect(Number.isFinite(stop.legDistanceMeters)).toBe(true);
      expect(stop.legDurationSeconds).toBeNull();
    }
  });

  it("survives a fetch that throws", async () => {
    const fetchRoute = vi.fn(async () => {
      throw new Error("Directions is down");
    });

    const plan = await planVolunteerRoute({
      assignments: assignments(),
      origin: ORIGIN,
      fetchRoute,
      now: 0,
    });

    expect(plan).not.toBeNull();
    expect(plan.complete).toBe(false);
    expect(plan.totalMeters).toBeGreaterThan(0);
  });

  it("measures only a single failed leg as a straight line", async () => {
    const fetchRoute = vi
      .fn()
      .mockResolvedValueOnce({ distanceMeters: 600, durationSeconds: 240 })
      .mockResolvedValue(null);

    const plan = await planVolunteerRoute({
      assignments: assignments(),
      origin: ORIGIN,
      fetchRoute,
      now: 0,
    });

    expect(plan.complete).toBe(false);
    expect(plan.stops[0].legDistanceMeters).toBe(600);
    expect(plan.stops[0].legDurationSeconds).toBe(240);
    // The failed legs still carry a distance, but no invented duration.
    expect(plan.stops[1].legDistanceMeters).toBeGreaterThan(0);
    expect(plan.stops[1].legDurationSeconds).toBeNull();
    expect(plan.totalSeconds).toBe(240);
    expect(plan.stops[5].arrivesAt).toBe(240_000);
  });

  it("leaves the first leg unmeasured when there is no origin", async () => {
    const fetchRoute = vi.fn(async () => ({
      distanceMeters: 300,
      durationSeconds: 60,
    }));

    const plan = await planVolunteerRoute({
      assignments: assignments(),
      fetchRoute,
      now: 0,
    });

    expect(plan.origin).toBeNull();
    expect(fetchRoute).toHaveBeenCalledTimes(5);
    expect(plan.stops[0].legDistanceMeters).toBeNull();
    expect(plan.stops[0].arrivesAt).toBe(0);
    expect(plan.complete).toBe(false);
  });

  it("draws every measured leg's points verbatim, one piece per leg", async () => {
    const legs = [];
    const fetchRoute = vi.fn(async (from, to) => {
      const points = [
        [from.latitude, from.longitude],
        [from.latitude + 0.005, to.longitude],
        [to.latitude, to.longitude],
      ];
      legs.push(points);
      return { distanceMeters: 500, durationSeconds: 120, points };
    });

    const plan = await planVolunteerRoute({
      assignments: assignments(),
      origin: ORIGIN,
      fetchRoute,
      now: 0,
    });

    // One line per leg, each exactly the API's points in order.
    expect(plan.lines).toHaveLength(legs.length);
    plan.lines.forEach((line, index) => {
      expect(line).toEqual(legs[index]);
    });
    expect(plan.unroutedLegs).toBe(0);
    expect(plan.drawnMeters).toBe(500 * legs.length);
    expect(plan.geometry[0]).toEqual([ORIGIN.latitude, ORIGIN.longitude]);
  });

  it("leaves a gap when a leg could not be routed, never a straight bridge", async () => {
    const routes = [];
    const fetchRoute = vi.fn(async (from, to) => {
      // The second leg fails; every other leg comes back as real geometry.
      routes.push({ from, to });
      if (routes.length === 2) return null;

      return {
        distanceMeters: 500,
        durationSeconds: 120,
        points: [
          [from.latitude, from.longitude],
          [from.latitude + 0.003, to.longitude],
          [to.latitude, to.longitude],
        ],
      };
    });

    const plan = await planVolunteerRoute({
      assignments: assignments(),
      origin: ORIGIN,
      fetchRoute,
      now: 0,
    });

    expect(plan.unroutedLegs).toBe(1);
    expect(plan.lines.length).toBe(plan.order.length - 1);

    // The failed leg connects stop 1 to stop 2: no line may start at the first
    // stop and end at the second (that would be the straight bridge).
    const failedFrom = routes[1].from;
    const failedTo = routes[1].to;
    const bridge = plan.lines.some(
      (line) =>
        line[0][0] === failedFrom.latitude &&
        line[0][1] === failedFrom.longitude &&
        line[line.length - 1][0] === failedTo.latitude &&
        line[line.length - 1][1] === failedTo.longitude,
    );
    expect(bridge).toBe(false);

    // Every other piece is verbatim API geometry.
    for (const line of plan.lines) {
      expect(line.length).toBe(3);
    }
    // Totals still count the failed leg's straight-line distance and stay
    // incomplete, as before.
    expect(plan.complete).toBe(false);
  });

  it("draws nothing when no leg shape came back", async () => {
    const fetchRoute = vi.fn(async () => null);

    const plan = await planVolunteerRoute({
      assignments: assignments(),
      origin: ORIGIN,
      fetchRoute,
      now: 0,
    });

    expect(plan.lines).toEqual([]);
    expect(plan.geometry).toEqual([]);
    expect(plan.unroutedLegs).toBe(plan.order.length);
    expect(plan.drawnMeters).toBe(0);
  });

});
