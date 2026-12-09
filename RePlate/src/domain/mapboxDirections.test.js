import { describe, expect, it } from "vitest";
import {
  DEFAULT_PROFILE,
  DIRECTIONS_BASE,
  buildDirectionsUrl,
  describeDirectionsFailure,
  parseDirectionsRoute,
} from "./mapboxDirections";

const PICKUP = { latitude: 40.7411, longitude: -73.9897 };
const DROPOFF = { latitude: 40.71, longitude: -73.95 };
const STOP = { lat: 40.73, lng: -73.97 };

const KEY = "pk.test-token";

function url(points, options = {}) {
  return buildDirectionsUrl(points, { key: KEY, ...options });
}

describe("buildDirectionsUrl", () => {
  it("builds a driving-traffic request with lon,lat pairs", () => {
    expect(url([PICKUP, DROPOFF])).toBe(
      `${DIRECTIONS_BASE}/${DEFAULT_PROFILE}/-73.98970,40.74110;-73.95000,40.71000` +
        "?geometries=geojson&overview=full&steps=false&alternatives=false" +
        "&access_token=pk.test-token",
    );
  });

  it("keeps the separators literal and encodes only the token", () => {
    const built = buildDirectionsUrl([PICKUP, DROPOFF], {
      key: "pk.a b/c",
    });

    expect(built).toContain("/-73.98970,40.74110;-73.95000,40.71000?");
    expect(built).toContain("access_token=pk.a%20b%2Fc");
    expect(built).not.toContain("%3B");
    expect(built).not.toContain("%2C");
  });

  it("accepts three waypoints and {lat, lng} shapes", () => {
    const built = url([PICKUP, STOP, DROPOFF]);

    expect(built).toContain(
      "/-73.98970,40.74110;-73.97000,40.73000;-73.95000,40.71000?",
    );
  });

  it("uses driving-traffic unless a profile is asked for", () => {
    expect(url([PICKUP, DROPOFF])).toContain(`/mapbox/${DEFAULT_PROFILE}/`);
    expect(url([PICKUP, DROPOFF], { profile: "driving" })).toContain(
      "/mapbox/driving/",
    );
    expect(url([PICKUP, DROPOFF], { profile: "  " })).toContain(
      `/mapbox/${DEFAULT_PROFILE}/`,
    );
  });

  it("only asks for steps when told to", () => {
    expect(url([PICKUP, DROPOFF])).toContain("steps=false");
    expect(url([PICKUP, DROPOFF], { steps: true })).toContain("steps=true");
  });

  it("falls back to the built-in token", () => {
    const built = buildDirectionsUrl([PICKUP, DROPOFF]);

    expect(built).toMatch(/access_token=pk\./);
  });

  it("returns null for too few, too many or unusable points", () => {
    expect(buildDirectionsUrl(null, { key: KEY })).toBeNull();
    expect(url([PICKUP])).toBeNull();
    expect(url([])).toBeNull();
    expect(
      url(
        Array.from({ length: 26 }, (_, index) => ({
          latitude: 40 + index / 1000,
          longitude: -73,
        })),
      ),
    ).toBeNull();

    expect(url([PICKUP, { latitude: 40.7 }])).toBeNull();
    expect(url([PICKUP, null])).toBeNull();
    expect(url([PICKUP, { latitude: Number.NaN, longitude: -73.9 }])).toBeNull();
    expect(url([PICKUP, { latitude: 120, longitude: -73.9 }])).toBeNull();
    // Numeric strings are fine, junk is not.
    expect(url([PICKUP, { latitude: "north", longitude: -73.9 }])).toBeNull();
  });

  it("returns null without a token", () => {
    expect(buildDirectionsUrl([PICKUP, DROPOFF], { key: "" })).toBeNull();
    expect(buildDirectionsUrl([PICKUP, DROPOFF], { key: null })).toBeNull();
  });

  it("accepts numeric strings like the rest of the geo helpers", () => {
    expect(url([PICKUP, { latitude: "40.71", longitude: "-73.95" }])).toContain(
      "-73.95000,40.71000",
    );
  });

  it("accepts the maximum of 25 points", () => {
    const points = Array.from({ length: 25 }, (_, index) => ({
      latitude: 40 + index / 1000,
      longitude: -73,
    }));

    expect(url(points)).toContain(";");
    expect(url(points).split(";")).toHaveLength(25);
  });
});

describe("parseDirectionsRoute", () => {
  const payload = {
    code: "Ok",
    waypoints: [{ location: [-73.9897, 40.7411] }],
    routes: [
      {
        distance: 5230.4,
        duration: 742.8,
        geometry: {
          type: "LineString",
          coordinates: [
            [-73.9897, 40.7411],
            [-73.97, 40.73],
            [-73.95, 40.71],
          ],
        },
        legs: [
          { distance: 3000.6, duration: 400.4 },
          { distance: 2229.8, duration: 342.4 },
        ],
      },
    ],
  };

  it("converts lon/lat pairs to lat/lng and rounds metres and seconds", () => {
    expect(parseDirectionsRoute(payload)).toEqual({
      distanceMeters: 5230,
      durationSeconds: 743,
      points: [
        [40.7411, -73.9897],
        [40.73, -73.97],
        [40.71, -73.95],
      ],
      legs: [
        { distanceMeters: 3001, durationSeconds: 400 },
        { distanceMeters: 2230, durationSeconds: 342 },
      ],
    });
  });

  it("keeps six-decimal geometry exactly, in [lat, lng]", () => {
    const precise = {
      code: "Ok",
      routes: [
        {
          distance: 10,
          duration: 5,
          geometry: {
            type: "LineString",
            coordinates: [
              [-73.985842, 40.748114],
              [-73.987936, 40.748996],
              [-73.958562, 40.662648],
            ],
          },
        },
      ],
    };

    expect(parseDirectionsRoute(precise).points).toEqual([
      [40.748114, -73.985842],
      [40.748996, -73.987936],
      [40.662648, -73.958562],
    ]);
  });

  it("keeps every point of a 300-point geometry", () => {
    const coordinates = Array.from({ length: 300 }, (_, index) => [
      -74 + index / 10_000,
      40.7 + index / 20_000,
    ]);

    const route = parseDirectionsRoute({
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

  it("keeps missing distance and duration as null", () => {
    const route = parseDirectionsRoute({
      code: "Ok",
      routes: [{ geometry: payload.routes[0].geometry }],
    });

    expect(route.distanceMeters).toBeNull();
    expect(route.durationSeconds).toBeNull();
    expect(route.legs).toEqual([]);
    expect(route.points).toHaveLength(3);
  });

  it("rejects anything that is not a usable route", () => {
    expect(parseDirectionsRoute(null)).toBeNull();
    expect(parseDirectionsRoute(undefined)).toBeNull();
    expect(parseDirectionsRoute({ code: "NoRoute", routes: [] })).toBeNull();
    expect(parseDirectionsRoute({ code: "Ok", routes: [] })).toBeNull();
    expect(parseDirectionsRoute({ code: "Ok" })).toBeNull();
    expect(
      parseDirectionsRoute({
        code: "Ok",
        routes: [{ geometry: { type: "LineString", coordinates: [] } }],
      }),
    ).toBeNull();
    expect(
      parseDirectionsRoute({
        code: "Ok",
        routes: [
          { geometry: { type: "LineString", coordinates: [[-73.98, 40.74]] } },
        ],
      }),
    ).toBeNull();
    expect(
      parseDirectionsRoute({
        code: "Ok",
        routes: [
          {
            geometry: {
              type: "LineString",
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
      parseDirectionsRoute({
        code: "Ok",
        routes: [
          {
            geometry: {
              type: "LineString",
              coordinates: [
                [-73.98, 40.74],
                [-200, 40.7],
              ],
            },
          },
        ],
      }),
    ).toBeNull();
    expect(
      parseDirectionsRoute({
        code: "Ok",
        routes: [
          {
            geometry: {
              type: "MultiLineString",
              coordinates: [
                [-73.98, 40.74],
                [-73.97, 40.73],
              ],
            },
          },
        ],
      }),
    ).toBeNull();
  });
});

describe("describeDirectionsFailure", () => {
  it("names a rejected key", () => {
    expect(describeDirectionsFailure({ status: 401 })).toBe(
      "Map routing key rejected for this site.",
    );
    expect(describeDirectionsFailure({ status: 403 })).toBe(
      "Map routing key rejected for this site.",
    );
  });

  it("explains rate limiting", () => {
    expect(describeDirectionsFailure({ status: 429 })).toBe(
      "Too many route requests, try again shortly.",
    );
  });

  it("explains an unusable pair of points", () => {
    expect(describeDirectionsFailure({ status: 422 })).toBe(
      "Could not build a route for those points.",
    );
  });

  it("falls back to the status, or to nothing at all", () => {
    expect(describeDirectionsFailure({ status: 500 })).toBe(
      "Route unavailable (HTTP 500).",
    );
    expect(describeDirectionsFailure({})).toBe("Route unavailable.");
    expect(describeDirectionsFailure(null)).toBe("Route unavailable.");
  });
});
