import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchRoute } from "./routeService";
import {
  clearDirectionsCache,
  fetchRoute as directionsFetchRoute,
} from "./directionsService";

const PICKUP = { latitude: 40.7411, longitude: -73.9897 };
const DROPOFF = { latitude: 40.71, longitude: -73.95 };

const PAYLOAD = {
  code: "Ok",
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
      legs: [{ distance: 5230.4, duration: 742.8 }],
    },
  ],
};

function okResponse(payload = PAYLOAD) {
  return { ok: true, json: vi.fn(() => Promise.resolve(payload)) };
}

beforeEach(() => {
  clearDirectionsCache();
});

describe("routeService", () => {
  it("delegates to the Mapbox Directions implementation", () => {
    expect(fetchRoute).toBe(directionsFetchRoute);
  });

  it("keeps the historic contract for existing callers", async () => {
    const fetchImpl = vi.fn(() => Promise.resolve(okResponse()));

    const route = await fetchRoute(PICKUP, DROPOFF, { fetchImpl });

    expect(route).toMatchObject({ distanceMeters: 5230, durationSeconds: 743 });
    expect(route.points).toHaveLength(3);
    expect(fetchImpl.mock.calls[0][0]).toContain(
      "/directions/v5/mapbox/driving-traffic/",
    );
  });

  it("resolves null instead of throwing when there is no route", async () => {
    const fetchImpl = vi.fn(() =>
      Promise.resolve(okResponse({ code: "NoRoute", routes: [] })),
    );

    expect(await fetchRoute(PICKUP, DROPOFF, { fetchImpl })).toBeNull();
  });
});
