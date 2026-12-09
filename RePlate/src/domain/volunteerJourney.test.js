import { describe, expect, it } from "vitest";
import {
  arrivalState,
  distanceFromRoute,
  journeyTarget,
  journeyTargetReason,
  previewStops,
  remainingRoute,
  splitRoute,
  publicRecipientLabel,
  remainingSummary,
} from "./volunteerJourney";

const PICKUP_POINT = { latitude: 40.7411, longitude: -73.9897 };
const DELIVERY_POINT = { latitude: 40.71, longitude: -73.95 };

const ACCEPTED = {
  id: "delivery-1",
  status: "accepted",
  businessName: "Green Leaf Cafe",
  pickupAddress: "12 Main St",
  pickupArea: "10010",
  pickupLocation: PICKUP_POINT,
  recipientName: "Sam Reed",
  deliveryAddress: "88 Oak Ave",
  deliveryArea: "11215",
  deliveryLocation: DELIVERY_POINT,
};

const PICKED_UP = { ...ACCEPTED, status: "picked-up" };

describe("journeyTarget", () => {
  it("points at the business while the delivery is accepted", () => {
    expect(journeyTarget(ACCEPTED)).toEqual({
      kind: "pickup",
      location: PICKUP_POINT,
      address: "12 Main St",
      label: "Pick up at Green Leaf Cafe",
    });
  });

  it("points at the recipient once it is picked up", () => {
    expect(journeyTarget(PICKED_UP)).toEqual({
      kind: "delivery",
      location: DELIVERY_POINT,
      address: "88 Oak Ave",
      label: "Deliver to Sam Reed",
    });
  });

  it("falls back to the address, then to a neutral label", () => {
    expect(
      journeyTarget({ ...PICKED_UP, recipientName: "  " }).label,
    ).toBe("Deliver to 88 Oak Ave");
    expect(
      journeyTarget({ ...PICKED_UP, recipientName: "", deliveryAddress: "" }).label,
    ).toBe("Deliver to 11215");
    expect(
      journeyTarget({ ...ACCEPTED, businessName: "" }).label,
    ).toBe("Pick up at the business");
  });

  it("falls back to the area when there is no street address", () => {
    const target = journeyTarget({ ...ACCEPTED, pickupAddress: "" });

    expect(target.address).toBe("10010");
  });

  it("returns null when the coordinates it needs are missing", () => {
    expect(journeyTarget({ ...ACCEPTED, pickupLocation: null })).toBeNull();
    expect(journeyTarget({ ...PICKED_UP, deliveryLocation: null })).toBeNull();
    expect(
      journeyTarget({ ...PICKED_UP, deliveryLocation: { latitude: 40.7 } }),
    ).toBeNull();
    expect(journeyTarget(null)).toBeNull();
  });
});

describe("journeyTargetReason", () => {
  it("is null when there is somewhere to go", () => {
    expect(journeyTargetReason(ACCEPTED)).toBeNull();
    expect(journeyTargetReason(PICKED_UP)).toBeNull();
  });

  it("names the missing pin", () => {
    expect(journeyTargetReason({ ...ACCEPTED, pickupLocation: null })).toBe(
      "missing-pickup-coordinates",
    );
    expect(journeyTargetReason({ ...PICKED_UP, deliveryLocation: null })).toBe(
      "missing-delivery-coordinates",
    );
  });
});

describe("remainingSummary", () => {
  const NOW = new Date(2026, 0, 15, 18, 41, 0);

  it("formats a complete route", () => {
    const summary = remainingSummary(
      { distanceMeters: 5200, durationSeconds: 720 },
      NOW,
    );

    expect(summary.distanceLabel).toBe("5.2 km");
    expect(summary.durationLabel).toBe("12 min drive");
    expect(summary.arriveByLabel).toBe("6:53 PM");
    expect(summary.summary).toBe("5.2 km · 12 min drive · arrive by 6:53 PM");
    expect(summary.complete).toBe(true);
  });

  it("never invents minutes for a route without a duration", () => {
    const summary = remainingSummary({ distanceMeters: 5200, durationSeconds: null }, NOW);

    expect(summary.distanceLabel).toBe("5.2 km");
    expect(summary.durationLabel).toBe("");
    expect(summary.arriveByLabel).toBe("");
    expect(summary.summary).toBe("5.2 km");
    expect(summary.complete).toBe(false);
    expect(summary.summary).not.toContain("min");
  });

  it("keeps the duration when only the distance is missing", () => {
    const summary = remainingSummary(
      { distanceMeters: null, durationSeconds: 720 },
      NOW,
    );

    expect(summary.summary).toBe("12 min drive · arrive by 6:53 PM");
    expect(summary.complete).toBe(false);
  });

  it("is empty for no route at all", () => {
    const summary = remainingSummary(null, NOW);

    expect(summary.summary).toBe("");
    expect(summary.complete).toBe(false);
  });
});

describe("publicRecipientLabel", () => {
  it("returns only the area", () => {
    expect(publicRecipientLabel(ACCEPTED)).toBe("11215");
  });

  it("never returns the street address or the name", () => {
    const label = publicRecipientLabel(ACCEPTED);

    expect(label).not.toContain("88 Oak Ave");
    expect(label).not.toContain("Sam Reed");
    expect(publicRecipientLabel({ ...ACCEPTED, deliveryArea: "" })).toBe(
      "Delivery area not specified",
    );
    expect(publicRecipientLabel({ deliveryArea: "  11215  " })).toBe("11215");
  });

  it("falls back for a missing delivery", () => {
    expect(publicRecipientLabel(null)).toBe("Delivery area not specified");
  });
});

describe("previewStops", () => {
  it("hands back both pins", () => {
    expect(previewStops(ACCEPTED)).toEqual({
      business: PICKUP_POINT,
      recipient: DELIVERY_POINT,
    });
  });

  it("nulls the pins it cannot read", () => {
    expect(previewStops({ ...ACCEPTED, pickupLocation: null })).toEqual({
      business: null,
      recipient: DELIVERY_POINT,
    });
    expect(previewStops({})).toEqual({ business: null, recipient: null });
    expect(previewStops(null)).toEqual({ business: null, recipient: null });
  });
});

describe("distanceFromRoute", () => {
  // A straight north-south line; the equator of the test.
  const A = [40.7, -73.99];
  const B = [40.71, -73.99];
  const ROUTE = [A, B];
  // 0.000582 degrees of longitude is ~50 m at this latitude.
  const metresEast = (metres) => metres / (111194.93 * Math.cos((40.705 * Math.PI) / 180));

  it("is about zero for a point on the line", () => {
    expect(distanceFromRoute({ latitude: 40.705, longitude: -73.99 }, ROUTE))
      .toBeCloseTo(0, 1);
    // Exactly on a vertex.
    expect(distanceFromRoute({ latitude: A[0], longitude: A[1] }, ROUTE))
      .toBeCloseTo(0, 1);
  });

  it("measures a point beside the line", () => {
    const point = { latitude: 40.705, longitude: -73.99 + metresEast(50) };

    expect(distanceFromRoute(point, ROUTE)).toBeGreaterThan(48);
    expect(distanceFromRoute(point, ROUTE)).toBeLessThan(52);
  });

  it("measures a point well away from the line", () => {
    const point = { latitude: 40.705, longitude: -73.99 + metresEast(200) };

    expect(distanceFromRoute(point, ROUTE)).toBeGreaterThan(197);
    expect(distanceFromRoute(point, ROUTE)).toBeLessThan(203);
  });

  it("uses the nearest segment on a multi-leg route", () => {
    const bend = [[40.7, -73.99], [40.71, -73.99], [40.71, -73.98]];
    // Beside the second, east-west leg.
    const point = { latitude: 40.71 + 0.0005, longitude: -73.985 };

    expect(distanceFromRoute(point, bend)).toBeLessThan(60);
  });

  it("clamps to the ends rather than the infinite line", () => {
    const beyond = { latitude: 40.72, longitude: -73.99 };

    expect(distanceFromRoute(beyond, ROUTE)).toBeGreaterThan(1100);
  });

  it("handles a single point and an empty route", () => {
    expect(distanceFromRoute({ latitude: 40.7, longitude: -73.99 }, [A]))
      .toBeCloseTo(0, 1);
    expect(
      distanceFromRoute(
        { latitude: 40.7005, longitude: -73.99 },
        [A],
      ),
    ).toBeGreaterThan(50);
    expect(distanceFromRoute({ latitude: 40.7, longitude: -73.99 }, []))
      .toBeNull();
    expect(distanceFromRoute(null, ROUTE)).toBeNull();
    expect(distanceFromRoute({ latitude: 40.7, longitude: -73.99 }, null))
      .toBeNull();
    expect(
      distanceFromRoute({ latitude: 40.7, longitude: -73.99 }, [[40.7, null]]),
    ).toBeNull();
  });
});

describe("arrivalState", () => {
  const target = { latitude: 40.71, longitude: -73.95 };

  it("is arrived inside the threshold", () => {
    const state = arrivalState(
      { latitude: 40.7102, longitude: -73.95 },
      target,
    );

    expect(state.arrived).toBe(true);
    expect(state.distanceMeters).toBeLessThan(60);
  });

  it("is not arrived outside the threshold", () => {
    const state = arrivalState(
      { latitude: 40.712, longitude: -73.95 },
      target,
    );

    expect(state.arrived).toBe(false);
    expect(state.distanceMeters).toBeGreaterThan(60);
  });

  it("counts exactly at the threshold as arrived", () => {
    // Exactly 60 m north, to the metre.
    const position = {
      latitude: target.latitude + 60 / 111194.93,
      longitude: target.longitude,
    };
    const state = arrivalState(position, target);

    expect(state.distanceMeters).toBeCloseTo(60, 0);
    expect(state.arrived).toBe(true);
  });

  it("honours a custom threshold", () => {
    const position = { latitude: 40.711, longitude: -73.95 };

    expect(arrivalState(position, target, { metres: 200 }).arrived).toBe(true);
    expect(arrivalState(position, target, { metres: 10 }).arrived).toBe(false);
  });

  it("is null without both points", () => {
    expect(arrivalState(null, target)).toBeNull();
    expect(arrivalState({ latitude: 40.71 }, target)).toBeNull();
    expect(arrivalState({ latitude: 40.71, longitude: -73.95 }, null)).toBeNull();
    expect(arrivalState(target, target, { metres: -1 })).toBeNull();
  });
});

describe("remainingRoute", () => {
  // Due north, five points, ~111 m apart.
  const ROUTE = [
    [40.7, -73.99],
    [40.701, -73.99],
    [40.702, -73.99],
    [40.703, -73.99],
    [40.704, -73.99],
  ];

  it("starts at the projection and drops the points already passed", () => {
    const remaining = remainingRoute({ latitude: 40.7025, longitude: -73.99 }, ROUTE);

    expect(remaining).toHaveLength(3);
    expect(remaining[0][0]).toBeCloseTo(40.7025, 6);
    expect(remaining[0][1]).toBeCloseTo(-73.99, 6);
    expect(remaining[1]).toEqual(ROUTE[3]);
    expect(remaining[2]).toEqual(ROUTE[4]);
  });

  it("keeps the whole route from the start", () => {
    const remaining = remainingRoute({ latitude: 40.7, longitude: -73.99 }, ROUTE);

    expect(remaining).toHaveLength(ROUTE.length);
    expect(remaining).toEqual(ROUTE);
  });

  it("keeps the whole route from before the start", () => {
    const remaining = remainingRoute({ latitude: 40.6995, longitude: -73.99 }, ROUTE);

    expect(remaining).toHaveLength(ROUTE.length);
    expect(remaining[0][0]).toBeCloseTo(40.7, 6);
  });

  it("is empty past the end", () => {
    expect(
      remainingRoute({ latitude: 40.705, longitude: -73.99 }, ROUTE),
    ).toEqual([]);
  });

  it("is empty for unusable inputs", () => {
    expect(remainingRoute(null, ROUTE)).toEqual([]);
    expect(remainingRoute({ latitude: 40.7, longitude: -73.99 }, [])).toEqual([]);
    expect(
      remainingRoute({ latitude: 40.7, longitude: -73.99 }, [[40.7, -73.99]]),
    ).toEqual([]);
    expect(
      remainingRoute({ latitude: 40.7, longitude: -73.99 }, null),
    ).toEqual([]);
    expect(
      remainingRoute({ latitude: 40.7, longitude: -73.99 }, [[40.7, null]]),
    ).toEqual([]);
  });

  it("never grows and keeps the [lat, lng] shape", () => {
    const positions = [
      { latitude: 40.6999, longitude: -73.99 },
      { latitude: 40.7005, longitude: -73.99 },
      { latitude: 40.7015, longitude: -73.99 },
      { latitude: 40.7025, longitude: -73.99 },
      { latitude: 40.7035, longitude: -73.99 },
    ];

    for (const position of positions) {
      const remaining = remainingRoute(position, ROUTE);
      expect(remaining.length).toBeLessThanOrEqual(ROUTE.length);
      for (const point of remaining) {
        expect(point).toHaveLength(2);
        expect(point[0]).toBeGreaterThan(40);
        expect(point[1]).toBeLessThan(-73);
      }
    }
  });

  it("handles an offset position by snapping onto the line", () => {
    const remaining = remainingRoute(
      { latitude: 40.7025, longitude: -73.9895 },
      ROUTE,
    );

    expect(remaining[0][1]).toBeCloseTo(-73.99, 6);
  });
});

describe("splitRoute", () => {
  // Due north, five points, ~111 m apart.
  const ROUTE = [
    [40.7, -73.99],
    [40.701, -73.99],
    [40.702, -73.99],
    [40.703, -73.99],
    [40.704, -73.99],
  ];

  it("splits at the projection without losing a point", () => {
    const { covered, remaining } = splitRoute(
      { latitude: 40.7025, longitude: -73.99 },
      ROUTE,
    );

    expect(covered).toHaveLength(3);
    expect(covered[0]).toEqual(ROUTE[0]);
    expect(covered[1]).toEqual(ROUTE[1]);
    expect(covered[2][0]).toBeCloseTo(40.7025, 6);
    expect(remaining[0]).toEqual(covered[2]);
    expect(remaining).toEqual([covered[2], ROUTE[3], ROUTE[4]]);
  });

  it("projects a position beside the line onto it", () => {
    const { covered, remaining } = splitRoute(
      { latitude: 40.7025, longitude: -73.9905 },
      ROUTE,
    );

    expect(covered.at(-1)[1]).toBeCloseTo(-73.99, 6);
    expect(remaining[0]).toEqual(covered.at(-1));
    expect(remaining.at(-1)).toEqual(ROUTE[4]);
  });

  it("marks the whole route covered past the end", () => {
    const { covered, remaining } = splitRoute(
      { latitude: 40.706, longitude: -73.99 },
      ROUTE,
    );

    expect(remaining).toEqual([]);
    expect(covered).toEqual(ROUTE);
  });

  it("keeps a short route whole while the volunteer is at its start", () => {
    const { covered, remaining } = splitRoute(
      { latitude: ROUTE[0][0], longitude: ROUTE[0][1] },
      ROUTE,
    );

    expect(covered).toEqual([ROUTE[0]]);
    expect(remaining).toEqual(ROUTE);
  });

  it("documents the empty and single-point cases", () => {
    expect(splitRoute({ latitude: 40.7, longitude: -73.99 }, [])).toEqual({
      covered: [],
      remaining: [],
    });
    expect(
      splitRoute({ latitude: 40.7, longitude: -73.99 }, [ROUTE[0]]),
    ).toEqual({ covered: [], remaining: [ROUTE[0]] });
    // No usable position: nothing is known to be behind the volunteer.
    expect(splitRoute(null, ROUTE)).toEqual({ covered: [], remaining: ROUTE });
  });
});
