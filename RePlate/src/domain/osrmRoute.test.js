import { describe, expect, it } from "vitest";
import { OSRM_BASE, buildOsrmUrl, parseOsrmRoute } from "./osrmRoute";

const PICKUP = { latitude: 40.7411, longitude: -73.9897 };
const STOP = { latitude: 40.73, longitude: -73.97 };
const DROPOFF = { latitude: 40.71, longitude: -73.95 };

const PAYLOAD = {
  code: "Ok",
  routes: [
    {
      distance: 5230.4,
      duration: 742.6,
      geometry: {
        type: "LineString",
        coordinates: [
          [-73.9897, 40.7411],
          [-73.97, 40.73],
          [-73.95, 40.71],
        ],
      },
      legs: [{ distance: 5230.4, duration: 742.6 }],
    },
  ],
};

describe("buildOsrmUrl", () => {
  it("writes a two-point driving URL in lng,lat order", () => {
    expect(buildOsrmUrl([PICKUP, DROPOFF])).toBe(
      `${OSRM_BASE}/-73.98970,40.74110;-73.95000,40.71000?overview=full&geometries=geojson`,
    );
  });

  it("keeps every waypoint of a three-point journey", () => {
    expect(buildOsrmUrl([PICKUP, STOP, DROPOFF])).toBe(
      `${OSRM_BASE}/-73.98970,40.74110;-73.97000,40.73000;-73.95000,40.71000?overview=full&geometries=geojson`,
    );
  });

  it("returns null when the points are missing or unusable", () => {
    expect(buildOsrmUrl(null)).toBeNull();
    expect(buildOsrmUrl([PICKUP])).toBeNull();
    expect(buildOsrmUrl([PICKUP, null])).toBeNull();
    expect(buildOsrmUrl([PICKUP, { latitude: 91, longitude: 0 }])).toBeNull();
    expect(buildOsrmUrl([PICKUP, { latitude: 0 }])).toBeNull();
    expect(
      buildOsrmUrl(Array.from({ length: 26 }, () => PICKUP)),
    ).toBeNull();
  });
});

describe("parseOsrmRoute", () => {
  it("returns the app's route shape tagged as OSRM", () => {
    expect(parseOsrmRoute(PAYLOAD)).toEqual({
      distanceMeters: 5230,
      durationSeconds: 743,
      points: [
        [40.7411, -73.9897],
        [40.73, -73.97],
        [40.71, -73.95],
      ],
      legs: [{ distanceMeters: 5230, durationSeconds: 743 }],
      provider: "osrm",
    });
  });

  it("returns null for a payload that is not a route", () => {
    expect(parseOsrmRoute(null)).toBeNull();
    expect(parseOsrmRoute({ code: "NoRoute", routes: [] })).toBeNull();
    expect(parseOsrmRoute({ code: "Ok", routes: [] })).toBeNull();
    expect(parseOsrmRoute({ code: "Ok", routes: [{}] })).toBeNull();
  });

  it("rejects malformed geometry instead of drawing half a line", () => {
    expect(
      parseOsrmRoute({
        code: "Ok",
        routes: [
          {
            distance: 1,
            duration: 1,
            geometry: { type: "LineString", coordinates: [[-73.98, 40.74]] },
          },
        ],
      }),
    ).toBeNull();

    expect(
      parseOsrmRoute({
        code: "Ok",
        routes: [
          {
            distance: 1,
            duration: 1,
            geometry: {
              type: "LineString",
              coordinates: [
                [-73.98, 40.74],
                [-73.97, Number.NaN],
              ],
            },
          },
        ],
      }),
    ).toBeNull();

    expect(
      parseOsrmRoute({
        code: "Ok",
        routes: [
          {
            distance: 1,
            duration: 1,
            geometry: { type: "Point", coordinates: [-73.98, 40.74] },
          },
        ],
      }),
    ).toBeNull();
  });

  it("keeps every point of a long line, in order", () => {
    const coordinates = Array.from({ length: 300 }, (_, index) => [
      -74 + index / 10_000,
      40.7 + index / 20_000,
    ]);

    const route = parseOsrmRoute({
      code: "Ok",
      routes: [
        {
          distance: 12_000,
          duration: 1_800,
          geometry: { type: "LineString", coordinates },
        },
      ],
    });

    expect(route.points).toHaveLength(300);
    expect(route.points[0]).toEqual([40.7, -74]);
    expect(route.points[299]).toEqual([
      40.7 + 299 / 20_000,
      -74 + 299 / 10_000,
    ]);
  });
});
