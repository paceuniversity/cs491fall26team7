import { describe, expect, it } from "vitest";
import {
  OSRM_ROUTE_BASE,
  buildRouteUrl,
  formatRouteSummary,
  parseOsrmRoute,
} from "./route";

const PICKUP = { latitude: 40.7411, longitude: -73.9897 };
const DROPOFF = { latitude: 40.71, longitude: -73.95 };

describe("buildRouteUrl", () => {
  it("orders coordinates as lon,lat pairs with fixed precision", () => {
    expect(buildRouteUrl(PICKUP, DROPOFF)).toBe(
      "https://router.project-osrm.org/route/v1/driving/-73.98970,40.74110;-73.95000,40.71000?overview=full&geometries=geojson",
    );
    expect(buildRouteUrl(PICKUP, DROPOFF)).toContain(OSRM_ROUTE_BASE);
  });

  it("returns null for missing or unusable points", () => {
    expect(buildRouteUrl(null, DROPOFF)).toBeNull();
    expect(buildRouteUrl(PICKUP, undefined)).toBeNull();
    expect(buildRouteUrl({ latitude: 40.7 }, DROPOFF)).toBeNull();
    expect(
      buildRouteUrl({ latitude: Number.NaN, longitude: -73.9 }, DROPOFF),
    ).toBeNull();
    expect(
      buildRouteUrl(PICKUP, { latitude: "40.7", longitude: -73.9 }),
    ).toBeNull();
  });
});

describe("parseOsrmRoute", () => {
  const payload = {
    code: "Ok",
    routes: [
      {
        distance: 5230.4,
        duration: 742.8,
        geometry: {
          coordinates: [
            [-73.9897, 40.7411],
            [-73.97, 40.73],
            [-73.95, 40.71],
          ],
        },
      },
    ],
  };

  it("converts GeoJSON lon/lat pairs to Leaflet lat/lng", () => {
    const route = parseOsrmRoute(payload);

    expect(route).toEqual({
      points: [
        [40.7411, -73.9897],
        [40.73, -73.97],
        [40.71, -73.95],
      ],
      distanceMeters: 5230.4,
      durationSeconds: 742.8,
    });
  });

  it("rejects error, empty and malformed payloads", () => {
    expect(parseOsrmRoute(null)).toBeNull();
    expect(parseOsrmRoute(undefined)).toBeNull();
    expect(parseOsrmRoute({ code: "NoRoute", routes: [] })).toBeNull();
    expect(parseOsrmRoute({ code: "Ok", routes: [] })).toBeNull();
    expect(parseOsrmRoute({ code: "Ok" })).toBeNull();
    expect(
      parseOsrmRoute({ code: "Ok", routes: [{ geometry: { coordinates: [] } }] }),
    ).toBeNull();
    expect(
      parseOsrmRoute({
        code: "Ok",
        routes: [{ geometry: { coordinates: [[-73.98, 40.74]] } }],
      }),
    ).toBeNull();
    expect(
      parseOsrmRoute({
        code: "Ok",
        routes: [
          {
            geometry: {
              coordinates: [
                [-73.98, 40.74],
                [-73.98],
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
            geometry: {
              coordinates: [
                [-73.98, 40.74],
                [-200, 40.7],
              ],
            },
          },
        ],
      }),
    ).toBeNull();
  });

  it("keeps missing distance and duration as null", () => {
    const route = parseOsrmRoute({
      code: "Ok",
      routes: [
        {
          geometry: {
            coordinates: [
              [-73.98, 40.74],
              [-73.97, 40.73],
            ],
          },
        },
      ],
    });

    expect(route.points).toHaveLength(2);
    expect(route.distanceMeters).toBeNull();
    expect(route.durationSeconds).toBeNull();
  });
});

describe("formatRouteSummary", () => {
  it("formats kilometres and minutes", () => {
    expect(formatRouteSummary(5200, 720)).toBe("5.2 km · 12 min drive");
    expect(formatRouteSummary(5230.4, 742.8)).toBe("5.2 km · 12 min drive");
  });

  it("formats short distances in metres", () => {
    expect(formatRouteSummary(800, 180)).toBe("800 m · 3 min drive");
    expect(formatRouteSummary(0, 30)).toBe("0 m · 1 min drive");
  });

  it("drops the distance when it is unknown, never inventing one", () => {
    expect(formatRouteSummary(null, 720)).toBe("12 min drive");
    expect(formatRouteSummary(Number.NaN, 90)).toBe("2 min drive");
  });

  it("drops the duration when it is unknown", () => {
    expect(formatRouteSummary(5200, null)).toBe("5.2 km");
  });

  it("returns an empty string for unusable input", () => {
    expect(formatRouteSummary(null, null)).toBe("");
    expect(formatRouteSummary(-5, -5)).toBe("");
    expect(formatRouteSummary("5", "10")).toBe("");
  });
});
