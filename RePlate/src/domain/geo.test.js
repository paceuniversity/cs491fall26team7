import { describe, expect, it } from "vitest";
import {
  circlePolygon,
  curvedArc,
  distanceKm,
  formatDistance,
  sortByDistance,
  toPoint,
} from "./geo";

const NYC = { latitude: 40.7128, longitude: -74.006 };
const NEWARK = { latitude: 40.7357, longitude: -74.1724 };
const BROOKLYN = { latitude: 40.6782, longitude: -73.9442 };

describe("distanceKm", () => {
  it("measures New York to Newark to about 14.2 km", () => {
    const km = distanceKm(NYC, NEWARK);

    expect(km).toBeGreaterThan(14.2 - 0.3);
    expect(km).toBeLessThan(14.2 + 0.3);
  });

  it("is symmetric and zero for the same point", () => {
    expect(distanceKm(NYC, NEWARK)).toBeCloseTo(distanceKm(NEWARK, NYC), 6);
    expect(distanceKm(NYC, NYC)).toBeCloseTo(0, 6);
  });

  it("accepts lat/lng and string coordinates", () => {
    expect(distanceKm({ lat: 40.7128, lng: -74.006 }, NEWARK)).toBeCloseTo(
      distanceKm(NYC, NEWARK),
      6,
    );
    expect(
      distanceKm({ latitude: "40.7128", longitude: "-74.006" }, NEWARK),
    ).toBeCloseTo(distanceKm(NYC, NEWARK), 6);
  });

  it("returns null for missing or invalid points", () => {
    expect(distanceKm(null, NEWARK)).toBeNull();
    expect(distanceKm(NYC, undefined)).toBeNull();
    expect(distanceKm({ latitude: 40.7 }, NEWARK)).toBeNull();
    expect(distanceKm({ latitude: Number.NaN, longitude: 1 }, NEWARK)).toBeNull();
    expect(distanceKm({ latitude: 120, longitude: 1 }, NEWARK)).toBeNull();
    expect(distanceKm({ latitude: 40, longitude: 200 }, NEWARK)).toBeNull();
    expect(distanceKm({ latitude: "north", longitude: -74 }, NEWARK)).toBeNull();
  });
});

describe("formatDistance", () => {
  it("rounds metres to the nearest 10 under a kilometre", () => {
    expect(formatDistance(0.85)).toBe("850 m");
    expect(formatDistance(0.8524)).toBe("850 m");
    expect(formatDistance(0.856)).toBe("860 m");
    expect(formatDistance(0.01)).toBe("10 m");
  });

  it("shows one decimal above a kilometre", () => {
    expect(formatDistance(1)).toBe("1.0 km");
    expect(formatDistance(1.24)).toBe("1.2 km");
    expect(formatDistance(14.2)).toBe("14.2 km");
  });

  it("returns an empty string for unusable input", () => {
    expect(formatDistance(null)).toBe("");
    expect(formatDistance(undefined)).toBe("");
    expect(formatDistance(Number.NaN)).toBe("");
    expect(formatDistance(-1)).toBe("");
    expect(formatDistance("1.2")).toBe("");
  });
});

describe("sortByDistance", () => {
  it("orders by distance without mutating the input", () => {
    const items = [
      { id: "newark", point: NEWARK },
      { id: "brooklyn", point: BROOKLYN },
      { id: "self", point: NYC },
      { id: "none", point: null },
    ];
    const snapshot = [...items];

    const sorted = sortByDistance(items, NYC, (item) => item.point);

    expect(sorted.map((item) => item.id)).toEqual([
      "self",
      "brooklyn",
      "newark",
      "none",
    ]);
    expect(items).toEqual(snapshot);
    expect(sorted).not.toBe(items);
  });

  it("keeps items without coordinates last and in input order", () => {
    const items = [
      { id: "missing-a", point: null },
      { id: "far", point: NEWARK },
      { id: "missing-b" },
      { id: "near", point: NYC },
    ];

    const sorted = sortByDistance(items, NYC, (item) => item.point);

    expect(sorted.map((item) => item.id)).toEqual([
      "near",
      "far",
      "missing-a",
      "missing-b",
    ]);
  });

  it("tolerates a missing origin or non-array input", () => {
    const items = [{ id: "one" }, { id: "two" }];

    expect(sortByDistance(items, null).map((item) => item.id)).toEqual([
      "one",
      "two",
    ]);
    expect(sortByDistance(null, NYC)).toEqual([]);
  });
});

describe("toPoint", () => {
  it("normalises lat/lng shapes and numeric strings", () => {
    expect(toPoint({ latitude: 40.7128, longitude: -74.006 })).toEqual({
      latitude: 40.7128,
      longitude: -74.006,
    });
    expect(toPoint({ lat: 40.7128, lng: -74.006 })).toEqual({
      latitude: 40.7128,
      longitude: -74.006,
    });
    expect(toPoint({ latitude: "40.7", longitude: "-74.0" })).toEqual({
      latitude: 40.7,
      longitude: -74,
    });
  });

  it("rejects incomplete, non-finite and out-of-range points", () => {
    expect(toPoint(null)).toBeNull();
    expect(toPoint(undefined)).toBeNull();
    expect(toPoint({ latitude: 40.7 })).toBeNull();
    expect(toPoint({ latitude: Number.NaN, longitude: -74 })).toBeNull();
    expect(toPoint({ latitude: 91, longitude: -74 })).toBeNull();
    expect(toPoint({ latitude: 40, longitude: 181 })).toBeNull();
  });
});

describe("circlePolygon", () => {
  it("returns a closed ring of steps + 1 [lng, lat] points", () => {
    const ring = circlePolygon(NYC, 60);

    expect(ring).toHaveLength(65);
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    for (const vertex of ring) {
      expect(vertex).toHaveLength(2);
      expect(vertex[0]).toBeGreaterThanOrEqual(-180);
      expect(vertex[0]).toBeLessThanOrEqual(180);
      expect(vertex[1]).toBeGreaterThanOrEqual(-90);
      expect(vertex[1]).toBeLessThanOrEqual(90);
    }
  });

  it("honours the step count", () => {
    expect(circlePolygon(NYC, 60, 8)).toHaveLength(9);
    expect(circlePolygon(NYC, 60, 32)).toHaveLength(33);
  });

  it("puts every vertex the requested distance from the centre", () => {
    const ring = circlePolygon(NYC, 60);
    const metres = ring
      .slice(0, -1)
      .map(
        ([lng, lat]) =>
          distanceKm(NYC, { latitude: lat, longitude: lng }) * 1000,
      );

    for (const value of metres) {
      expect(value).toBeGreaterThan(59.5);
      expect(value).toBeLessThan(60.5);
    }
  });

  it("measures north and south accurately on a meridian", () => {
    const ring = circlePolygon(NYC, 250, 4);
    const north = ring[0];
    const south = ring[2];

    expect(north[0]).toBeCloseTo(NYC.longitude, 6);
    expect(distanceKm(NYC, { latitude: north[1], longitude: north[0] }) * 1000)
      .toBeGreaterThan(249.5);
    expect(distanceKm(NYC, { latitude: south[1], longitude: south[0] }) * 1000)
      .toBeGreaterThan(249.5);
  });

  it("returns null for a radius that is zero, negative or not a number", () => {
    expect(circlePolygon(NYC, 0)).toBeNull();
    expect(circlePolygon(NYC, -120)).toBeNull();
    expect(circlePolygon(NYC, Number.NaN)).toBeNull();
    expect(circlePolygon(NYC, Number.POSITIVE_INFINITY)).toBeNull();
    expect(circlePolygon(NYC, "120")).toBeNull();
  });

  it("returns null for a bad centre or too few steps", () => {
    expect(circlePolygon(null, 120)).toBeNull();
    expect(circlePolygon({ latitude: 120, longitude: 0 }, 120)).toBeNull();
    expect(circlePolygon(NYC, 120, 2)).toBeNull();
    expect(circlePolygon(NYC, 120, 4.5)).toBeNull();
  });
});

describe("curvedArc", () => {
  const START = { latitude: 40.7411, longitude: -73.9897 };
  const END = { latitude: 40.71, longitude: -73.95 };

  it("returns steps + 1 points with the endpoints untouched", () => {
    const arc = curvedArc(START, END, { steps: 24 });

    expect(arc).toHaveLength(25);
    expect(arc[0]).toEqual([START.latitude, START.longitude]);
    expect(arc[24]).toEqual([END.latitude, END.longitude]);
  });

  it("bulges to the same side every time", () => {
    const arc = curvedArc(START, END, { steps: 6 });
    const middle = arc[3];

    // Cross product of A->B with A->middle: positive means "left of travel".
    const cross =
      (END.longitude - START.longitude) * (middle[0] - START.latitude) -
      (END.latitude - START.latitude) * (middle[1] - START.longitude);

    expect(Math.sign(cross)).toBe(Math.sign(1));

    const reversed = curvedArc(END, START, { steps: 6 });
    // "Left of travel" is deterministic in both directions...
    const reversedCross =
      (START.longitude - END.longitude) * (reversed[3][0] - END.latitude) -
      (START.latitude - END.latitude) * (reversed[3][1] - END.longitude);
    expect(Math.sign(reversedCross)).toBe(Math.sign(1));

    // ...and in absolute space the crescent flips to the other side of the same
    // chord, which is what a reversible arc should do.
    const reversedAgainstOriginalChord =
      (END.longitude - START.longitude) *
        (reversed[3][0] - START.latitude) -
      (END.latitude - START.latitude) *
        (reversed[3][1] - START.longitude);
    expect(Math.sign(reversedAgainstOriginalChord)).toBe(Math.sign(-1));
  });

  it("moves steadily along the straight line between the points", () => {
    const arc = curvedArc(START, END, { steps: 10 });
    const progress = arc.map(([latitude, longitude]) => ({
      latitude,
      longitude,
    }));

    for (let index = 1; index < progress.length; index += 1) {
      const before = distanceKm(START, progress[index - 1]);
      const now = distanceKm(START, progress[index]);
      expect(now).toBeGreaterThanOrEqual(before);
    }
  });

  it("returns null when the inputs cannot make an arc", () => {
    expect(curvedArc(null, END)).toBeNull();
    expect(curvedArc(START, { latitude: 100, longitude: 0 })).toBeNull();
    expect(curvedArc(START, START)).toBeNull();
    expect(curvedArc(START, END, { steps: 0 })).toBeNull();
    expect(curvedArc(START, END, { steps: Number.NaN })).toBeNull();
    expect(curvedArc(START, END, { bend: Number.NaN })).toBeNull();
    expect(curvedArc(START, END, { bend: Number.POSITIVE_INFINITY })).toBeNull();
  });
});
