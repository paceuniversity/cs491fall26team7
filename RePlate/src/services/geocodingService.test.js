import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearGeocodeCache,
  geocodeAddress,
  normalizeAddress,
  parseGeocode,
} from "./geocodingService";

const KEY = "pk.test-key";
const ADDRESS = "1610 Cortelyou Road, Brooklyn, NY 11226";
const BODY = {
  features: [
    {
      center: [-73.96322, 40.641587],
      place_name: "1610 Cortelyou Road, Brooklyn, New York 11226, United States",
      relevance: 1,
    },
  ],
};

function answer(body = BODY, { ok = true, status = 200 } = {}) {
  return Promise.resolve({ ok, status, json: () => Promise.resolve(body) });
}

beforeEach(() => {
  clearGeocodeCache();
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("parseGeocode", () => {
  it("reads Mapbox's [longitude, latitude] centre", () => {
    expect(parseGeocode(BODY)).toEqual({
      latitude: 40.641587,
      longitude: -73.96322,
      placeName: "1610 Cortelyou Road, Brooklyn, New York 11226, United States",
      relevance: 1,
    });
  });

  it("rejects anything that is not a usable point", () => {
    expect(parseGeocode(null)).toBeNull();
    expect(parseGeocode({})).toBeNull();
    expect(parseGeocode({ features: [] })).toBeNull();
    expect(parseGeocode({ features: [{ center: ["a", "b"] }] })).toBeNull();
    expect(parseGeocode({ features: [{ center: [0, 120] }] })).toBeNull();
  });
});

describe("normalizeAddress", () => {
  it("folds case, padding and doubled spaces", () => {
    expect(normalizeAddress("  1610  Cortelyou ROAD ")).toBe(
      "1610 cortelyou road",
    );
    expect(normalizeAddress(undefined)).toBe("");
  });
});

describe("geocodeAddress", () => {
  it("asks Mapbox for the address with the public key, no headers", async () => {
    const fetchImpl = vi.fn(() => answer());

    const result = await geocodeAddress(ADDRESS, { fetchImpl, key: KEY });

    expect(result).toMatchObject({ latitude: 40.641587, longitude: -73.96322 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, options] = fetchImpl.mock.calls[0];
    expect(url).toContain("/geocoding/v5/mapbox.places/");
    expect(url).toContain(encodeURIComponent(ADDRESS).replace(/%20/g, "%20"));
    expect(url).toContain("limit=1");
    expect(url).toContain(`access_token=${KEY}`);
    expect(options.headers).toBeUndefined();
  });

  it("asks once per distinct address for the whole session", async () => {
    const fetchImpl = vi.fn(() => answer());

    const first = await geocodeAddress(ADDRESS, { fetchImpl, key: KEY });
    const second = await geocodeAddress(`  ${ADDRESS.toUpperCase()} `, {
      fetchImpl,
      key: KEY,
    });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
  });

  it("shares one request between concurrent lookups", async () => {
    const fetchImpl = vi.fn(() => answer());

    const [first, second] = await Promise.all([
      geocodeAddress(ADDRESS, { fetchImpl, key: KEY }),
      geocodeAddress(ADDRESS, { fetchImpl, key: KEY }),
    ]);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(second).toBe(first);
  });

  it("asks separately for different addresses", async () => {
    const fetchImpl = vi.fn(() => answer());

    await geocodeAddress(ADDRESS, { fetchImpl, key: KEY });
    await geocodeAddress("9 Elm Ave, Brooklyn, NY 11226", {
      fetchImpl,
      key: KEY,
    });

    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("forgets an answer after five minutes", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-09T12:00:00Z"));
    const fetchImpl = vi.fn(() => answer());

    await geocodeAddress(ADDRESS, { fetchImpl, key: KEY });
    await geocodeAddress(ADDRESS, { fetchImpl, key: KEY });
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date("2026-12-09T12:05:01Z"));
    await geocodeAddress(ADDRESS, { fetchImpl, key: KEY });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("resolves to null on a refused or broken answer, and retries later", async () => {
    const refused = vi.fn(() => answer(null, { ok: false, status: 401 }));

    await expect(
      geocodeAddress(ADDRESS, { fetchImpl: refused, key: KEY }),
    ).resolves.toBeNull();

    const recovered = vi.fn(() => answer());
    await expect(
      geocodeAddress(ADDRESS, { fetchImpl: recovered, key: KEY }),
    ).resolves.toMatchObject({ latitude: 40.641587 });
    expect(refused).toHaveBeenCalledTimes(1);
  });

  it("resolves to null when the request dies or the body is not a place", async () => {
    const dead = vi.fn(() => Promise.reject(new Error("offline")));
    const junk = vi.fn(() => answer({ features: "none" }));

    await expect(
      geocodeAddress(ADDRESS, { fetchImpl: dead, key: KEY }),
    ).resolves.toBeNull();
    await expect(
      geocodeAddress(ADDRESS, { fetchImpl: junk, key: KEY }),
    ).resolves.toBeNull();
  });

  it("makes no request without an address or a usable key", async () => {
    const fetchImpl = vi.fn(() => answer());

    await expect(geocodeAddress("   ", { fetchImpl, key: KEY })).resolves.toBeNull();
    await expect(
      geocodeAddress(ADDRESS, { fetchImpl, key: "not-a-public-key" }),
    ).resolves.toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
