import { describe, expect, it } from "vitest";
import {
  buildRouteStops,
  describeStop,
  haversineMeters,
  isPrecedenceValid,
  optimizeStopOrder,
  summarizePlan,
} from "./routePlan";

const ORIGIN = { latitude: 40.7, longitude: -74.01 };

// Three assignments with their pickups clustered near the origin and their
// deliveries clustered far away: visiting pickups together is much shorter than
// finishing each assignment before starting the next.
function assignments() {
  return [
    {
      id: "c",
      businessName: "Corner Deli",
      foodSummary: "Soup",
      pickupLocation: { latitude: 40.7, longitude: -73.98 },
      deliveryLocation: { latitude: 40.8, longitude: -73.98 },
      pickupAddress: "30 Market St",
      deliveryAddress: "30 Elm St",
      pickupWindowStart: "2026-11-10T17:00:00.000Z",
    },
    {
      id: "a",
      businessName: "Green Leaf Cafe",
      foodSummary: "Sandwiches",
      pickupLocation: { latitude: 40.7, longitude: -74.0 },
      deliveryLocation: { latitude: 40.8, longitude: -74.0 },
      pickupAddress: "1 Market St",
      deliveryAddress: "9 Elm St",
      pickupWindowStart: "2026-11-10T17:00:00.000Z",
    },
    {
      id: "b",
      businessName: "Bakery",
      foodSummary: "Bread",
      pickupLocation: { latitude: 40.7, longitude: -73.99 },
      deliveryLocation: { latitude: 40.8, longitude: -73.99 },
      pickupAddress: "10 Market St",
      deliveryAddress: "18 Elm St",
      pickupWindowStart: "2026-11-10T18:00:00.000Z",
    },
  ];
}

function totalOf(order, origin) {
  let total = 0;
  let previous = origin;

  for (const stop of order) {
    if (previous) total += haversineMeters(previous, stop.location);
    previous = stop.location;
  }

  return total;
}

describe("buildRouteStops", () => {
  it("makes a pickup then a delivery stop per assignment", () => {
    const { stops, unscheduled } = buildRouteStops(assignments());

    expect(unscheduled).toEqual([]);
    expect(stops).toHaveLength(6);
    expect(stops[0]).toEqual({
      assignmentId: "c",
      kind: "pickup",
      location: { latitude: 40.7, longitude: -73.98 },
      title: "Corner Deli",
      address: "30 Market St",
      windowStart: "2026-11-10T17:00:00.000Z",
    });
    expect(stops[1]).toEqual({
      assignmentId: "c",
      kind: "delivery",
      location: { latitude: 40.8, longitude: -73.98 },
      title: "Soup",
      address: "30 Elm St",
    });
  });

  it("skips assignments without usable coordinates and says why", () => {
    const input = [
      ...assignments(),
      {
        id: "no-pickup",
        pickupLocation: null,
        deliveryLocation: { latitude: 40.8, longitude: -74.0 },
      },
      {
        id: "no-delivery",
        pickupLocation: { latitude: 40.7, longitude: -74.0 },
        deliveryLocation: { latitude: Number.NaN, longitude: -74.0 },
      },
    ];

    const { stops, unscheduled } = buildRouteStops(input);

    expect(stops).toHaveLength(6);
    expect(unscheduled).toEqual([
      { assignmentId: "no-pickup", reason: "missing-pickup-coordinates" },
      { assignmentId: "no-delivery", reason: "missing-delivery-coordinates" },
    ]);
  });

  it("copes with nothing at all", () => {
    expect(buildRouteStops()).toEqual({ stops: [], unscheduled: [] });
    expect(buildRouteStops([null, undefined])).toEqual({
      stops: [],
      unscheduled: [
        { assignmentId: "", reason: "missing-pickup-coordinates" },
        { assignmentId: "", reason: "missing-pickup-coordinates" },
      ],
    });
  });
});

describe("optimizeStopOrder", () => {
  it("always keeps every pickup before its own delivery", () => {
    const { stops } = buildRouteStops(assignments());
    const order = optimizeStopOrder(stops, ORIGIN);

    expect(order).toHaveLength(6);
    expect(isPrecedenceValid(order)).toBe(true);

    for (const id of ["a", "b", "c"]) {
      const pickup = order.findIndex(
        (stop) => stop.assignmentId === id && stop.kind === "pickup",
      );
      const delivery = order.findIndex(
        (stop) => stop.assignmentId === id && stop.kind === "delivery",
      );

      expect(pickup).toBeGreaterThanOrEqual(0);
      expect(pickup).toBeLessThan(delivery);
    }
  });

  it("beats the input order on a deliberately scrambled set", () => {
    const { stops } = buildRouteStops(assignments());
    const order = optimizeStopOrder(stops, ORIGIN);

    const inputTotal = totalOf(stops, ORIGIN);
    const optimisedTotal = totalOf(order, ORIGIN);

    expect(optimisedTotal).toBeLessThan(inputTotal);
    expect(order.map((stop) => stop.kind)).toEqual([
      "pickup",
      "pickup",
      "pickup",
      "delivery",
      "delivery",
      "delivery",
    ]);
  });

  it("keeps pickup before delivery for a single assignment", () => {
    const single = assignments().filter((assignment) => assignment.id === "a");
    const { stops } = buildRouteStops(single);
    const order = optimizeStopOrder(stops, ORIGIN);

    expect(order.map((stop) => stop.kind)).toEqual(["pickup", "delivery"]);
  });

  it("starts from the nearest pickup when there is no origin", () => {
    const { stops } = buildRouteStops(assignments());
    const order = optimizeStopOrder(stops, null);

    expect(order[0].kind).toBe("pickup");
    expect(isPrecedenceValid(order)).toBe(true);
    // The nearest pickup to the middle of the work: the middle of the three
    // pickups on this line is "b".
    expect(order[0].assignmentId).toBe("b");
  });

  it("breaks ties by assignment id, then pickup before delivery", () => {
    const stops = [
      {
        assignmentId: "z",
        kind: "pickup",
        location: { latitude: 40.71, longitude: -74.0 },
        title: "Z",
        address: "",
      },
      {
        assignmentId: "a",
        kind: "pickup",
        location: { latitude: 40.71, longitude: -74.0 },
        title: "A",
        address: "",
      },
    ];

    const order = optimizeStopOrder(stops, { latitude: 40.7, longitude: -74.0 });

    expect(order.map((stop) => stop.assignmentId)).toEqual(["a", "z"]);
  });

  it("is deterministic and never mutates its input", () => {
    const { stops } = buildRouteStops(assignments());
    const snapshot = JSON.stringify(stops);

    const first = optimizeStopOrder(stops, ORIGIN);
    const second = optimizeStopOrder(stops, ORIGIN);

    expect(first).not.toBe(stops);
    expect(JSON.stringify(stops)).toBe(snapshot);
    expect(first).toEqual(second);
    expect(first[0]).toBe(second[0]);
  });

  it("returns an empty plan for no stops", () => {
    expect(optimizeStopOrder([], ORIGIN)).toEqual([]);
    expect(optimizeStopOrder(undefined, ORIGIN)).toEqual([]);
  });
});

describe("summarizePlan", () => {
  it("totals legs and accumulates arrival times", () => {
    const stops = [
      { assignmentId: "a", kind: "pickup", location: ORIGIN },
      { assignmentId: "a", kind: "delivery", location: ORIGIN },
    ];
    const legs = [
      { distanceMeters: 1200.4, durationSeconds: 300.6 },
      { distanceMeters: 800.6, durationSeconds: 120.2 },
    ];

    const summary = summarizePlan(stops, legs, { now: 1_000_000 });

    expect(summary.complete).toBe(true);
    expect(summary.totalMeters).toBe(2001);
    expect(summary.totalSeconds).toBe(421);
    expect(summary.stops[0]).toMatchObject({
      legDistanceMeters: 1200,
      legDurationSeconds: 301,
      arrivesAt: 1_000_000 + 301_000,
    });
    expect(summary.stops[1]).toMatchObject({
      legDistanceMeters: 801,
      legDurationSeconds: 120,
      arrivesAt: 1_000_000 + 421_000,
    });
  });

  it("counts a null leg as zero time and marks the plan incomplete", () => {
    const stops = [
      { assignmentId: "a", kind: "pickup", location: ORIGIN },
      { assignmentId: "a", kind: "delivery", location: ORIGIN },
    ];

    const summary = summarizePlan(
      stops,
      [{ distanceMeters: 500, durationSeconds: 60 }, null],
      { now: 0 },
    );

    expect(summary.complete).toBe(false);
    expect(summary.totalMeters).toBe(500);
    expect(summary.totalSeconds).toBe(60);
    expect(summary.stops[1].legDistanceMeters).toBeNull();
    expect(summary.stops[1].legDurationSeconds).toBeNull();
    expect(summary.stops[1].arrivesAt).toBe(60_000);
  });

  it("keeps the original stop fields", () => {
    const stops = [
      {
        assignmentId: "a",
        kind: "pickup",
        location: ORIGIN,
        title: "Cafe",
        address: "1 Market St",
        windowStart: "2026-11-10T17:00:00.000Z",
      },
    ];

    const [stop] = summarizePlan(stops, [null], { now: 5 }).stops;

    expect(stop).toMatchObject({
      assignmentId: "a",
      kind: "pickup",
      title: "Cafe",
      address: "1 Market St",
      windowStart: "2026-11-10T17:00:00.000Z",
    });
  });
});

describe("describeStop", () => {
  it("names the action, the address and the stop's position", () => {
    expect(
      describeStop({ kind: "pickup", address: "1 Market St" }, 1),
    ).toBe("Pick up at 1 Market St (order 2)");
    expect(describeStop({ kind: "delivery", address: "9 Elm St" }, 2)).toBe(
      "Deliver to 9 Elm St (order 3)",
    );
  });

  it("falls back to the title, then to a generic phrase", () => {
    expect(
      describeStop({ kind: "pickup", address: "", title: "Green Leaf Cafe" }, 0),
    ).toBe("Pick up at Green Leaf Cafe (order 1)");
    expect(
      describeStop({ kind: "delivery", address: "  ", title: "" }, 0),
    ).toBe("Deliver to the delivery address (order 1)");
  });

  it("never leaks an assignment id", () => {
    const label = describeStop(
      { kind: "pickup", assignmentId: "abc-123", address: "1 Market St" },
      0,
    );

    expect(label).toBe("Pick up at 1 Market St (order 1)");
    expect(label).not.toContain("abc-123");
  });
});
