import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildAppleMapsUrl,
  buildGoogleMapsUrl,
  preferredProvider,
} from "./navLinks";

const ORIGIN = { latitude: 40.82, longitude: -73.94 };
const PICKUP = {
  kind: "pickup",
  location: { latitude: 40.7411, longitude: -73.9897 },
  address: "12 Main St",
  label: "Pick up at Green Leaf Cafe",
};

const original = {
  userAgent: navigator.userAgent,
  platform: navigator.platform,
  maxTouchPoints: navigator.maxTouchPoints,
};

function stubNavigator(values) {
  for (const [key, value] of Object.entries(values)) {
    Object.defineProperty(navigator, key, {
      configurable: true,
      value,
    });
  }
}

afterEach(() => {
  stubNavigator(original);
  vi.restoreAllMocks();
});

describe("buildGoogleMapsUrl", () => {
  it("fills origin, destination and the driving mode", () => {
    expect(buildGoogleMapsUrl({ origin: ORIGIN, destination: PICKUP })).toBe(
      "https://www.google.com/maps/dir/?api=1&origin=40.82,-73.94&destination=40.7411,-73.9897&travelmode=driving",
    );
  });

  it("omits the origin when there is no live position", () => {
    expect(buildGoogleMapsUrl({ destination: PICKUP })).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=40.7411,-73.9897&travelmode=driving",
    );
  });

  it("falls back to the encoded address when the destination has no point", () => {
    const url = buildGoogleMapsUrl({
      origin: ORIGIN,
      destination: { address: "12 Main St, New York, NY" },
    });

    expect(url).toContain(
      "destination=12%20Main%20St%2C%20New%20York%2C%20NY",
    );
    expect(url).toContain("origin=40.82,-73.94");
  });

  it("accepts a plain address string as the destination", () => {
    expect(buildGoogleMapsUrl({ destination: " 12 Main St " })).toContain(
      "destination=12%20Main%20St",
    );
  });

  it("passes the requested travel mode through", () => {
    expect(
      buildGoogleMapsUrl({ destination: PICKUP, mode: "walking" }),
    ).toContain("travelmode=walking");
  });

  it("returns null when the destination has neither coordinates nor address", () => {
    expect(buildGoogleMapsUrl({ origin: ORIGIN, destination: null })).toBeNull();
    expect(buildGoogleMapsUrl({ destination: { address: "   " } })).toBeNull();
    expect(
      buildGoogleMapsUrl({ destination: { location: null, address: "" } }),
    ).toBeNull();
  });
});

describe("buildAppleMapsUrl", () => {
  it("fills saddr, daddr and the driving flag", () => {
    expect(buildAppleMapsUrl({ origin: ORIGIN, destination: PICKUP })).toBe(
      "https://maps.apple.com/?saddr=40.82,-73.94&daddr=40.7411,-73.9897&dirflg=d",
    );
  });

  it("omits saddr without a position and encodes an address destination", () => {
    const url = buildAppleMapsUrl({
      destination: { address: "9 Elm St, Brooklyn" },
    });

    expect(url).toBe(
      "https://maps.apple.com/?daddr=9%20Elm%20St%2C%20Brooklyn&dirflg=d",
    );
  });

  it("returns null without a usable destination", () => {
    expect(buildAppleMapsUrl({ destination: null })).toBeNull();
    expect(buildAppleMapsUrl({})).toBeNull();
  });
});

describe("preferredProvider", () => {
  it("prefers Apple on iPhone and iPad", () => {
    stubNavigator({
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15",
      platform: "iPhone",
      maxTouchPoints: 5,
    });
    expect(preferredProvider()).toBe("apple");

    stubNavigator({
      userAgent:
        "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15",
      platform: "iPad",
      maxTouchPoints: 5,
    });
    expect(preferredProvider()).toBe("apple");
  });

  it("prefers Apple on iPadOS, which reports a Mac user agent", () => {
    stubNavigator({
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15",
      platform: "MacIntel",
      maxTouchPoints: 5,
    });
    expect(preferredProvider()).toBe("apple");
  });

  it("prefers Google everywhere else", () => {
    stubNavigator({
      userAgent:
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36",
      platform: "Linux x86_64",
      maxTouchPoints: 0,
    });
    expect(preferredProvider()).toBe("google");

    stubNavigator({
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36",
      platform: "MacIntel",
      maxTouchPoints: 0,
    });
    expect(preferredProvider()).toBe("google");
  });
});
