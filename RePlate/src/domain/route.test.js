import { describe, expect, it } from "vitest";
import { formatArrivalTime, formatRouteSummary } from "./route";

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

  it("drops the duration when it is unknown, and the word drive with it", () => {
    expect(formatRouteSummary(5200, null)).toBe("5.2 km");
    expect(formatRouteSummary(5200, null)).not.toContain("drive");
    expect(formatRouteSummary(5200, 0)).not.toContain("drive");
  });

  it("returns an empty string for unusable input", () => {
    expect(formatRouteSummary(null, null)).toBe("");
    expect(formatRouteSummary(-5, -5)).toBe("");
    expect(formatRouteSummary("5", "10")).toBe("");
  });
});

describe("formatArrivalTime", () => {
  // Local wall clock, so the assertion holds in any timezone.
  const sixFortyOne = new Date(2026, 0, 15, 18, 41, 0);

  it("adds the duration and prints the local clock time", () => {
    expect(formatArrivalTime(sixFortyOne, 180)).toBe("6:44 PM");
    expect(formatArrivalTime(sixFortyOne.getTime(), 180)).toBe("6:44 PM");
  });

  it("rounds the arrival up to the next whole minute", () => {
    // 6:41:00 + 90s = 6:42:30, which is promised as 6:43.
    expect(formatArrivalTime(sixFortyOne, 90)).toBe("6:43 PM");
    // A clock that already carries seconds is rounded up too.
    expect(formatArrivalTime(new Date(2026, 0, 15, 18, 41, 30), 60)).toBe("6:43 PM");
    // An exact minute boundary is not pushed any further.
    expect(formatArrivalTime(new Date(2026, 0, 15, 18, 41, 30), 30)).toBe("6:42 PM");
  });

  it("returns the current minute for a zero duration", () => {
    expect(formatArrivalTime(sixFortyOne, 0)).toBe("6:41 PM");
    expect(formatArrivalTime(new Date(2026, 0, 15, 18, 41, 1), 0)).toBe("6:42 PM");
  });

  it("returns an empty string for a missing or unusable duration", () => {
    expect(formatArrivalTime(sixFortyOne, null)).toBe("");
    expect(formatArrivalTime(sixFortyOne, undefined)).toBe("");
    expect(formatArrivalTime(sixFortyOne, Number.NaN)).toBe("");
    expect(formatArrivalTime(sixFortyOne, Number.POSITIVE_INFINITY)).toBe("");
    expect(formatArrivalTime(sixFortyOne, -30)).toBe("");
    expect(formatArrivalTime(sixFortyOne, "180")).toBe("");
  });

  it("returns an empty string for an invalid clock", () => {
    expect(formatArrivalTime(null, 180)).toBe("");
    expect(formatArrivalTime(undefined, 180)).toBe("");
    expect(formatArrivalTime(new Date(Number.NaN), 180)).toBe("");
    expect(formatArrivalTime("not a date", 180)).toBe("");
    expect(formatArrivalTime(Number.POSITIVE_INFINITY, 180)).toBe("");
  });

  it("rolls over to the next day when the duration crosses midnight", () => {
    const elevenFiftyEight = new Date(2026, 0, 15, 23, 58, 0);

    expect(formatArrivalTime(elevenFiftyEight, 300)).toBe("12:03 AM");
    expect(formatArrivalTime(elevenFiftyEight, 120)).toBe("12:00 AM");
  });
});
