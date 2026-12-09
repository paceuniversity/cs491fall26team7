import { describe, expect, it } from "vitest";
import {
  VOLUNTEER_STALE_AFTER_MS,
  readPresence,
  toMillis,
} from "./volunteerPresence";

const NOW = new Date("2026-12-09T12:00:00Z").getTime();
const POINT = { latitude: 40.73, longitude: -73.97 };

describe("toMillis", () => {
  it("reads every timestamp shape a document can carry", () => {
    expect(toMillis(1000)).toBe(1000);
    expect(toMillis(new Date(2000))).toBe(2000);
    expect(toMillis("2026-12-09T12:00:00Z")).toBe(NOW);
    expect(toMillis({ seconds: 5 })).toBe(5000);
    expect(toMillis({ toMillis: () => 3000 })).toBe(3000);
    expect(toMillis(null)).toBeNull();
    expect(toMillis({})).toBeNull();
  });
});

describe("readPresence", () => {
  it("reports a fresh shared fix", () => {
    expect(readPresence({ ...POINT, updatedAt: new Date(NOW - 10 * 1000) }, NOW)).toEqual({
      point: POINT,
      sharedAt: NOW - 10 * 1000,
      stale: false,
    });
  });

  it("marks a fix older than the staleness window", () => {
    const old = new Date(NOW - VOLUNTEER_STALE_AFTER_MS - 1000);

    expect(readPresence({ ...POINT, updatedAt: old }, NOW)).toMatchObject({
      point: POINT,
      stale: true,
    });
  });

  it("has no point when nothing was shared", () => {
    expect(readPresence(null, NOW)).toEqual({
      point: null,
      sharedAt: null,
      stale: false,
    });
    expect(readPresence({ updatedAt: new Date(NOW) }, NOW).point).toBeNull();
  });

  it("shows a point it cannot date rather than hiding it", () => {
    expect(readPresence(POINT, NOW)).toEqual({
      point: POINT,
      sharedAt: null,
      stale: false,
    });
  });
});
