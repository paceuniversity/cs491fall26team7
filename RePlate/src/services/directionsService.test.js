import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearDirectionsCache,
  fetchJourney,
  fetchRoute,
} from "./directionsService";

const PICKUP = { latitude: 40.7411, longitude: -73.9897 };
const DROPOFF = { latitude: 40.71, longitude: -73.95 };
const STOP = { latitude: 40.73, longitude: -73.97 };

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

afterEach(() => {
  vi.restoreAllMocks();
});

describe("fetchRoute", () => {
  it("asks Mapbox Directions and returns the app's route shape", async () => {
    const fetchImpl = vi.fn(() => Promise.resolve(okResponse()));
    const signal = new AbortController().signal;

    const route = await fetchRoute(PICKUP, DROPOFF, { signal, fetchImpl });

    expect(route).toEqual({
      distanceMeters: 5230,
      durationSeconds: 743,
      points: [
        [40.7411, -73.9897],
        [40.73, -73.97],
        [40.71, -73.95],
      ],
      legs: [{ distanceMeters: 5230, durationSeconds: 743 }],
      provider: "mapbox",
    });

    const [url, options] = fetchImpl.mock.calls[0];
    expect(url).toContain("/directions/v5/mapbox/driving-traffic/");
    expect(url).toContain("-73.98970,40.74110;-73.95000,40.71000");
    expect(url).toContain("geometries=geojson");
    expect(options.signal).toBe(signal);
    // No headers at all: a preflight can drop the Referer the key checks.
    expect(options).toMatchObject({
      method: "GET",
      mode: "cors",
      credentials: "omit",
      referrerPolicy: "strict-origin-when-cross-origin",
      cache: "no-store",
    });
    expect(options.headers).toBeUndefined();
  });

  it("returns null when both providers refuse, without reading either body", async () => {
    const json = vi.fn();
    const fetchImpl = vi.fn(() =>
      Promise.resolve({ ok: false, status: 403, json }),
    );

    expect(await fetchRoute(PICKUP, DROPOFF, { fetchImpl })).toBeNull();
    // Mapbox 403 is an authentication failure, so OSRM is tried too.
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(json).not.toHaveBeenCalled();
  });

  it("returns null without fetching when a point is unusable", async () => {
    const fetchImpl = vi.fn();

    expect(await fetchRoute(null, DROPOFF, { fetchImpl })).toBeNull();
    expect(await fetchRoute(PICKUP, { longitude: -73.9 }, { fetchImpl })).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("returns null instead of rejecting when the request is aborted", async () => {
    const abortError = new Error("The operation was aborted");
    abortError.name = "AbortError";
    const fetchImpl = vi.fn(() => Promise.reject(abortError));

    expect(await fetchRoute(PICKUP, DROPOFF, { fetchImpl })).toBeNull();
  });

  it("does not fetch at all for an already-aborted signal", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchImpl = vi.fn();

    expect(
      await fetchRoute(PICKUP, DROPOFF, { fetchImpl, signal: controller.signal }),
    ).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("returns null when the network throws or the body is not JSON", async () => {
    const throwing = vi.fn(() => Promise.reject(new TypeError("Failed to fetch")));
    const badBody = vi.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.reject(new SyntaxError("Unexpected token <")),
      }),
    );

    expect(await fetchRoute(PICKUP, DROPOFF, { fetchImpl: throwing })).toBeNull();
    expect(await fetchRoute(PICKUP, DROPOFF, { fetchImpl: badBody })).toBeNull();
  });

  it("returns null when the payload carries no route", async () => {
    const fetchImpl = vi.fn(() =>
      Promise.resolve(okResponse({ code: "NoRoute", routes: [] })),
    );

    expect(await fetchRoute(PICKUP, DROPOFF, { fetchImpl })).toBeNull();
  });
});

describe("fetchJourney", () => {
  it("carries every waypoint and keeps the per-leg split", async () => {
    const fetchImpl = vi.fn(() =>
      Promise.resolve(
        okResponse({
          code: "Ok",
          routes: [
            {
              ...PAYLOAD.routes[0],
              legs: [
                { distance: 3000.6, duration: 400.4 },
                { distance: 2229.8, duration: 342.4 },
              ],
            },
          ],
        }),
      ),
    );

    const journey = await fetchJourney([PICKUP, STOP, DROPOFF], { fetchImpl });

    expect(journey.legs).toEqual([
      { distanceMeters: 3001, durationSeconds: 400 },
      { distanceMeters: 2230, durationSeconds: 342 },
    ]);
    expect(fetchImpl.mock.calls[0][0]).toContain(
      "-73.98970,40.74110;-73.97000,40.73000;-73.95000,40.71000",
    );
  });

  it("passes the requested profile through", async () => {
    const fetchImpl = vi.fn(() => Promise.resolve(okResponse()));

    await fetchJourney([PICKUP, DROPOFF], { fetchImpl, profile: "walking" });

    expect(fetchImpl.mock.calls[0][0]).toContain("/mapbox/walking/");
  });
});

describe("the directions cache", () => {
  it("serves an identical route from cache instead of asking again", async () => {
    const fetchImpl = vi.fn(() => Promise.resolve(okResponse()));

    const first = await fetchRoute(PICKUP, DROPOFF, { fetchImpl });
    const second = await fetchRoute(PICKUP, DROPOFF, { fetchImpl });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
  });

  it("keys by profile and rounded coordinates", async () => {
    const fetchImpl = vi.fn(() => Promise.resolve(okResponse()));

    await fetchRoute(PICKUP, DROPOFF, { fetchImpl });
    // A few metres of GPS jitter is the same route.
    await fetchRoute(
      { latitude: PICKUP.latitude + 0.000001, longitude: PICKUP.longitude },
      DROPOFF,
      { fetchImpl },
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    await fetchJourney([PICKUP, DROPOFF], { fetchImpl, profile: "walking" });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("expires after 30 seconds", async () => {
    const now = vi.spyOn(Date, "now");
    now.mockReturnValue(1_000_000);
    const fetchImpl = vi.fn(() => Promise.resolve(okResponse()));

    await fetchRoute(PICKUP, DROPOFF, { fetchImpl });
    now.mockReturnValue(1_000_000 + 29_000);
    await fetchRoute(PICKUP, DROPOFF, { fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    now.mockReturnValue(1_000_000 + 30_001);
    await fetchRoute(PICKUP, DROPOFF, { fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("keeps at most 20 routes", async () => {
    const fetchImpl = vi.fn(() => Promise.resolve(okResponse()));

    for (let index = 0; index < 21; index += 1) {
      await fetchRoute(
        { latitude: 40 + index / 100, longitude: -73 },
        DROPOFF,
        { fetchImpl },
      );
    }

    expect(fetchImpl).toHaveBeenCalledTimes(21);

    // The first key was evicted, so it costs another request.
    await fetchRoute({ latitude: 40, longitude: -73 }, DROPOFF, { fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(22);
  });

  it("shares one request between identical concurrent calls", async () => {
    let release;
    const fetchImpl = vi.fn(
      () =>
        new Promise((resolve) => {
          release = () => resolve(okResponse());
        }),
    );

    const first = fetchRoute(PICKUP, DROPOFF, { fetchImpl });
    const second = fetchRoute(PICKUP, DROPOFF, { fetchImpl });

    release();
    const [a, b] = await Promise.all([first, second]);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(b).toEqual(a);
  });

  it("does not cache a failed lookup", async () => {
    const failing = vi.fn(() => Promise.resolve({ ok: false, status: 500 }));

    expect(await fetchRoute(PICKUP, DROPOFF, { fetchImpl: failing })).toBeNull();

    const working = vi.fn(() => Promise.resolve(okResponse()));
    expect(await fetchRoute(PICKUP, DROPOFF, { fetchImpl: working })).not.toBeNull();
    expect(working).toHaveBeenCalledTimes(1);
  });

  it("can be cleared for tests", async () => {
    const fetchImpl = vi.fn(() => Promise.resolve(okResponse()));

    await fetchRoute(PICKUP, DROPOFF, { fetchImpl });
    clearDirectionsCache();
    await fetchRoute(PICKUP, DROPOFF, { fetchImpl });

    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

describe("the OSRM fallback", () => {
  const OSRM_PAYLOAD = {
    code: "Ok",
    routes: [
      {
        distance: 6100.6,
        duration: 901.2,
        geometry: {
          type: "LineString",
          coordinates: [
            [-73.9897, 40.7411],
            [-73.96, 40.72],
            [-73.95, 40.71],
          ],
        },
        legs: [{ distance: 6100.6, duration: 901.2 }],
      },
    ],
  };

  const PROBLEM = { ok: false, status: 403, json: vi.fn() };

  function osrmOk(payload = OSRM_PAYLOAD) {
    return { ok: true, status: 200, json: () => Promise.resolve(payload) };
  }

  // One fetch that answers by host, so both attempts run through the same spy.
  function routedFetch({ mapbox, osrm }) {
    return vi.fn((url) =>
      Promise.resolve(
        url.startsWith("https://router.project-osrm.org/") ? osrm() : mapbox(),
      ),
    );
  }

  it("retries the same pair through OSRM when Mapbox rejects the key", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const fetchImpl = routedFetch({ mapbox: () => PROBLEM, osrm: () => osrmOk() });

    const route = await fetchRoute(PICKUP, DROPOFF, { fetchImpl });

    expect(route).toEqual({
      distanceMeters: 6101,
      durationSeconds: 901,
      points: [
        [40.7411, -73.9897],
        [40.72, -73.96],
        [40.71, -73.95],
      ],
      legs: [{ distanceMeters: 6101, durationSeconds: 901 }],
      provider: "osrm",
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[1][0]).toContain(
      "router.project-osrm.org/route/v1/driving/-73.98970,40.74110",
    );
    expect(info).toHaveBeenCalledTimes(1);
    expect(info.mock.calls[0]).toEqual([
      "Route lookup fell back to OSRM",
      { status: 403 },
    ]);
  });

  it("treats 401 as an authentication failure too", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const fetchImpl = routedFetch({
      mapbox: () => ({ ok: false, status: 401 }),
      osrm: () => osrmOk(),
    });

    const route = await fetchRoute(PICKUP, DROPOFF, { fetchImpl });

    expect(route.provider).toBe("osrm");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("falls back when the network throws a TypeError", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    let call = 0;
    const fetchImpl = vi.fn(() => {
      call += 1;
      if (call === 1) return Promise.reject(new TypeError("Failed to fetch"));
      return Promise.resolve(osrmOk());
    });

    const route = await fetchRoute(PICKUP, DROPOFF, { fetchImpl });

    expect(route.provider).toBe("osrm");
    expect(route.points).toHaveLength(3);
  });

  it("falls back when a 200 carries no usable route", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const fetchImpl = routedFetch({
      mapbox: () => ({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ code: "NoRoute", routes: [] }),
      }),
      osrm: () => osrmOk(),
    });

    const route = await fetchRoute(PICKUP, DROPOFF, { fetchImpl });

    expect(route.provider).toBe("osrm");
  });

  it("does not fall back for a rate limit", async () => {
    const osrm = vi.fn(() => osrmOk());
    const fetchImpl = routedFetch({
      mapbox: () => ({ ok: false, status: 429 }),
      osrm,
    });

    expect(await fetchRoute(PICKUP, DROPOFF, { fetchImpl })).toBeNull();
    expect(osrm).not.toHaveBeenCalled();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("reports the Mapbox status when OSRM fails too", async () => {
    const onFailure = vi.fn();
    const fetchImpl = routedFetch({
      mapbox: () => PROBLEM,
      osrm: () => ({ ok: false, status: 500 }),
    });

    expect(
      await fetchRoute(PICKUP, DROPOFF, { fetchImpl, onFailure }),
    ).toBeNull();
    expect(onFailure).toHaveBeenCalledWith({ status: 403 });
  });

  it("skips Mapbox entirely without a usable key", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const fetchImpl = vi.fn(() => Promise.resolve(osrmOk()));

    const route = await fetchJourney([PICKUP, DROPOFF], {
      fetchImpl,
      key: "not-a-mapbox-key",
    });

    expect(route.provider).toBe("osrm");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][0]).toContain("router.project-osrm.org");
    expect(info).toHaveBeenCalledTimes(1);
  });

  it("keys the cache by provider so OSRM never shadows a later Mapbox route", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const failing = routedFetch({ mapbox: () => PROBLEM, osrm: () => osrmOk() });

    const fallback = await fetchRoute(PICKUP, DROPOFF, { fetchImpl: failing });
    expect(fallback.provider).toBe("osrm");

    const working = vi.fn(() => Promise.resolve(okResponse()));
    const viaMapbox = await fetchRoute(PICKUP, DROPOFF, { fetchImpl: working });

    expect(viaMapbox.provider).toBe("mapbox");
    expect(working).toHaveBeenCalledTimes(1);
  });

  it("reuses a cached OSRM route instead of asking OSRM again", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const fetchImpl = routedFetch({ mapbox: () => PROBLEM, osrm: () => osrmOk() });

    await fetchRoute(PICKUP, DROPOFF, { fetchImpl });
    const second = await fetchRoute(PICKUP, DROPOFF, { fetchImpl });

    expect(second.provider).toBe("osrm");
    // First call: Mapbox then OSRM. Second call: Mapbox (cached route is OSRM,
    // so the OSRM request itself is not repeated).
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("never logs the key or the URL of a rejected request", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchImpl = routedFetch({ mapbox: () => PROBLEM, osrm: () => osrmOk() });

    await fetchRoute(PICKUP, DROPOFF, { fetchImpl });

    const logged = JSON.stringify([
      info.mock.calls,
      error.mock.calls,
      warn.mock.calls,
    ]);

    expect(logged).not.toContain("pk.");
    expect(logged).not.toContain("access_token");
  });
});

describe("hasUsableMapboxKey", () => {
  it("accepts a public token and rejects anything else", async () => {
    const { hasUsableMapboxKey } = await import("./directionsService");

    expect(hasUsableMapboxKey("pk.eyJ1Ijoia2FybDA1In0")).toBe(true);
    expect(hasUsableMapboxKey("  pk.abc  ")).toBe(true);
    expect(hasUsableMapboxKey("")).toBe(false);
    expect(hasUsableMapboxKey("   ")).toBe(false);
    // `undefined` means "use the configured key", which is a real pk. token.
    expect(hasUsableMapboxKey(undefined)).toBe(true);
    expect(hasUsableMapboxKey(null)).toBe(false);
    expect(hasUsableMapboxKey("sk.secret")).toBe(false);
    expect(hasUsableMapboxKey(123)).toBe(false);
  });
});
