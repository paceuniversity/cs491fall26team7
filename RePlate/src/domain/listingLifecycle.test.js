import { describe, expect, it } from "vitest";
import {
  COUNTDOWN_WARNING_MS,
  PHASES,
  formatCountdown,
  getCountdown,
  getEffectiveEnd,
  getListingPhase,
  getPickupBounds,
  isExpired,
  parseListingDate,
  summarizeListings,
} from "./listingLifecycle";

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

function localString(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function listing(start, end, overrides = {}) {
  return {
    pickupStartTime: start,
    pickupEndTime: end,
    ...overrides,
  };
}

function timestamp(date) {
  return { toDate: () => date };
}

function timestampSeconds(date) {
  return {
    seconds: Math.floor(date.getTime() / 1000),
    nanoseconds: (date.getTime() % 1000) * 1e6,
  };
}

const NOW = new Date(2026, 4, 10, 12, 0, 0); // local noon

describe("parseListingDate", () => {
  it("parses datetime-local strings as local wall-clock time", () => {
    const parsed = parseListingDate("2026-12-07T18:30");

    expect(parsed).toBeInstanceOf(Date);
    expect(parsed.getFullYear()).toBe(2026);
    expect(parsed.getMonth()).toBe(11);
    expect(parsed.getDate()).toBe(7);
    expect(parsed.getHours()).toBe(18);
    expect(parsed.getMinutes()).toBe(30);
  });

  it("parses ISO strings, Date, epoch numbers and Timestamp-like objects", () => {
    expect(parseListingDate("2026-12-07T18:30:00.000Z").toISOString()).toBe(
      "2026-12-07T18:30:00.000Z",
    );

    const date = new Date(2026, 0, 2, 3, 4);
    expect(parseListingDate(date)).toBe(date);
    expect(parseListingDate(date.getTime()).getTime()).toBe(date.getTime());
    expect(parseListingDate(timestamp(date)).getTime()).toBe(date.getTime());
    expect(parseListingDate(timestampSeconds(date)).getTime()).toBe(
      date.getTime(),
    );
  });

  it("rejects missing, empty, and unparsable values without throwing", () => {
    for (const value of [
      undefined,
      null,
      "",
      "   ",
      "garbage",
      NaN,
      Infinity,
      {},
      true,
    ]) {
      expect(parseListingDate(value)).toBeNull();
    }

    expect(() =>
      parseListingDate({
        toDate() {
          throw new Error("broken");
        },
      }),
    ).not.toThrow();
  });
});

describe("bounds and effective end", () => {
  it("is tolerant of a missing listing and invalid values", () => {
    expect(getPickupBounds()).toEqual({ start: null, end: null });
    expect(getPickupBounds(null)).toEqual({ start: null, end: null });
    expect(getPickupBounds({ pickupStartTime: "nope" })).toEqual({
      start: null,
      end: null,
    });
  });

  it("prefers the end, then the start", () => {
    const start = new Date(2026, 4, 10, 10, 0);
    const end = new Date(2026, 4, 10, 14, 0);

    expect(getEffectiveEnd({ start, end }).getTime()).toBe(end.getTime());
    expect(getEffectiveEnd({ start, end: null }).getTime()).toBe(start.getTime());
    expect(getEffectiveEnd({ start: null, end: null })).toBeNull();
  });
});

describe("getListingPhase", () => {
  const start = new Date(2026, 4, 10, 10, 0);
  const end = new Date(2026, 4, 10, 14, 0);
  const windowListing = listing(localString(start), localString(end));

  it("uses inclusive start and end boundaries", () => {
    expect(getListingPhase(windowListing, new Date(start.getTime() - 1))).toBe(
      PHASES.UPCOMING,
    );
    expect(getListingPhase(windowListing, start)).toBe(PHASES.ACTIVE);
    expect(getListingPhase(windowListing, new Date(2026, 4, 10, 12, 0))).toBe(
      PHASES.ACTIVE,
    );
    expect(getListingPhase(windowListing, end)).toBe(PHASES.ACTIVE);
    expect(getListingPhase(windowListing, new Date(end.getTime() + 1))).toBe(
      PHASES.EXPIRED,
    );
  });

  it("treats a start-only window as expiring at the start instant", () => {
    const startOnly = listing(localString(start), null);

    expect(getListingPhase(startOnly, new Date(start.getTime() - 1))).toBe(
      PHASES.UPCOMING,
    );
    expect(getListingPhase(startOnly, start)).toBe(PHASES.ACTIVE);
    expect(getListingPhase(startOnly, new Date(start.getTime() + 1))).toBe(
      PHASES.EXPIRED,
    );
  });

  it("keeps an end-only window active until the end", () => {
    const endOnly = listing(null, localString(end));

    expect(getListingPhase(endOnly, new Date(2026, 4, 10, 8, 0))).toBe(
      PHASES.ACTIVE,
    );
    expect(getListingPhase(endOnly, end)).toBe(PHASES.ACTIVE);
    expect(getListingPhase(endOnly, new Date(end.getTime() + 1))).toBe(
      PHASES.EXPIRED,
    );
  });

  it("returns unknown when neither bound parses", () => {
    expect(getListingPhase({}, NOW)).toBe(PHASES.UNKNOWN);
    expect(getListingPhase(listing("", "garbage"), NOW)).toBe(PHASES.UNKNOWN);
  });

  it("never reports active when the end precedes the start", () => {
    const inverted = listing(
      localString(new Date(2026, 4, 10, 18, 0)),
      localString(new Date(2026, 4, 10, 9, 0)),
    );

    expect(getListingPhase(inverted, new Date(2026, 4, 10, 10, 0))).toBe(
      PHASES.UPCOMING,
    );
    expect(getListingPhase(inverted, new Date(2026, 4, 10, 19, 0))).toBe(
      PHASES.EXPIRED,
    );
  });

  it("matches equivalent Firestore Timestamp bounds", () => {
    const fromTimestamps = listing(timestamp(start), timestamp(end));

    for (const now of [
      new Date(start.getTime() - 1),
      start,
      new Date(2026, 4, 10, 12, 0),
      end,
      new Date(end.getTime() + 1),
    ]) {
      expect(getListingPhase(fromTimestamps, now)).toBe(
        getListingPhase(windowListing, now),
      );
    }

    expect(
      getListingPhase(
        listing(timestampSeconds(start), timestampSeconds(end)),
        new Date(2026, 4, 10, 12, 0),
      ),
    ).toBe(PHASES.ACTIVE);
  });
});

describe("isExpired", () => {
  const end = new Date(2026, 4, 10, 14, 0);
  const withEnd = listing(null, localString(end));

  it("treats the end boundary as inclusive", () => {
    expect(isExpired(withEnd, end)).toBe(false);
    expect(isExpired(withEnd, new Date(end.getTime() + 1))).toBe(true);
  });

  it("is false when no usable date exists", () => {
    expect(isExpired({}, NOW)).toBe(false);
    expect(isExpired(listing("garbage", ""), NOW)).toBe(false);
  });
});

describe("getCountdown", () => {
  it("is not a warning above 24h and is a warning from 24h down", () => {
    const above = getCountdown(
      listing(null, new Date(NOW.getTime() + COUNTDOWN_WARNING_MS + 1)),
      NOW,
    );
    expect(above.isWarning).toBe(false);
    expect(above.remainingMs).toBe(COUNTDOWN_WARNING_MS + 1);

    const exactly = getCountdown(
      listing(null, new Date(NOW.getTime() + COUNTDOWN_WARNING_MS)),
      NOW,
    );
    expect(exactly.isWarning).toBe(true);
    expect(exactly.remainingMs).toBe(COUNTDOWN_WARNING_MS);

    const justUnder = getCountdown(
      listing(null, new Date(NOW.getTime() + COUNTDOWN_WARNING_MS - MINUTE_MS)),
      NOW,
    );
    expect(justUnder.isWarning).toBe(true);
    expect(justUnder.remainingMinutes).toBe(1439);
  });

  it("reports the minute just before the end", () => {
    const countdown = getCountdown(
      listing(null, new Date(NOW.getTime() + MINUTE_MS)),
      NOW,
    );

    expect(countdown.remainingMs).toBe(MINUTE_MS);
    expect(countdown.remainingMinutes).toBe(1);
    expect(countdown.isWarning).toBe(true);
    expect(countdown.isExpired).toBe(false);
  });

  it("reports zero at the end without warning", () => {
    const countdown = getCountdown(listing(null, NOW), NOW);

    expect(countdown.phase).toBe(PHASES.ACTIVE);
    expect(countdown.remainingMs).toBe(0);
    expect(countdown.remainingMinutes).toBe(0);
    expect(countdown.isWarning).toBe(false);
    expect(countdown.isExpired).toBe(false);
  });

  it("reports expired as zero and not a warning", () => {
    const countdown = getCountdown(
      listing(null, new Date(NOW.getTime() - 1)),
      NOW,
    );

    expect(countdown.phase).toBe(PHASES.EXPIRED);
    expect(countdown.remainingMs).toBe(0);
    expect(countdown.remainingMinutes).toBe(0);
    expect(countdown.isWarning).toBe(false);
    expect(countdown.isExpired).toBe(true);
    expect(countdown.end).toBeInstanceOf(Date);
  });

  it("returns a null end with zeros for unknown windows", () => {
    const countdown = getCountdown({}, NOW);

    expect(countdown.phase).toBe(PHASES.UNKNOWN);
    expect(countdown.end).toBeNull();
    expect(countdown.remainingMs).toBe(0);
    expect(countdown.remainingMinutes).toBe(0);
    expect(countdown.isWarning).toBe(false);
    expect(countdown.isExpired).toBe(false);
  });
});

describe("formatCountdown", () => {
  it("formats each magnitude compactly", () => {
    expect(formatCountdown(0)).toBe("");
    expect(formatCountdown(-1000)).toBe("");
    expect(formatCountdown(30 * 1000)).toBe("<1m");
    expect(formatCountdown(45 * MINUTE_MS)).toBe("45m");
    expect(formatCountdown(60 * MINUTE_MS)).toBe("1h");
    expect(formatCountdown(65 * MINUTE_MS)).toBe("1h 05m");
    expect(formatCountdown(23 * HOUR_MS + 59 * MINUTE_MS)).toBe("23h 59m");
    expect(formatCountdown(24 * HOUR_MS)).toBe("24h");
    expect(formatCountdown(500 * HOUR_MS)).toBe("500h");
  });

  it("returns an empty string for non-finite values", () => {
    expect(formatCountdown(NaN)).toBe("");
    expect(formatCountdown(Infinity)).toBe("");
  });
});

describe("summarizeListings", () => {
  it("counts every phase plus expiring-soon listings", () => {
    const fixtures = [
      listing(localString(new Date(NOW.getTime() + 72 * HOUR_MS)), null), // upcoming
      listing(
        localString(new Date(NOW.getTime() - 2 * HOUR_MS)),
        localString(new Date(NOW.getTime() + 48 * HOUR_MS)),
      ), // active, not soon
      listing(
        localString(new Date(NOW.getTime() - 2 * HOUR_MS)),
        localString(new Date(NOW.getTime() + HOUR_MS)),
      ), // active + expiring soon
      listing(localString(new Date(NOW.getTime() - 26 * HOUR_MS)), null), // expired
      {}, // unknown
    ];

    expect(summarizeListings(fixtures, NOW)).toEqual({
      total: 5,
      upcoming: 1,
      active: 2,
      expired: 1,
      unknown: 1,
      expiringSoon: 1,
    });
  });

  it("returns zeros for non-array input", () => {
    for (const value of [null, undefined, {}, "nope", 42]) {
      expect(summarizeListings(value, NOW)).toEqual({
        total: 0,
        upcoming: 0,
        active: 0,
        expired: 0,
        unknown: 0,
        expiringSoon: 0,
      });
    }
  });
});

describe("immutability", () => {
  it("does not mutate frozen listings or Date arguments", () => {
    const start = new Date(2026, 4, 10, 10, 0);
    const end = new Date(2026, 4, 10, 14, 0);
    const frozenNow = new Date(NOW.getTime());
    const frozenListing = Object.freeze({
      id: "frozen",
      pickupStartTime: Object.freeze(start),
      pickupEndTime: Object.freeze(end),
    });
    Object.freeze(frozenNow);

    const before = {
      start: start.getTime(),
      end: end.getTime(),
      now: frozenNow.getTime(),
    };

    expect(() => {
      getPickupBounds(frozenListing);
      getEffectiveEnd(getPickupBounds(frozenListing));
      getListingPhase(frozenListing, frozenNow);
      isExpired(frozenListing, frozenNow);
      getCountdown(frozenListing, frozenNow);
      summarizeListings([frozenListing], frozenNow);
    }).not.toThrow();

    expect(start.getTime()).toBe(before.start);
    expect(end.getTime()).toBe(before.end);
    expect(frozenNow.getTime()).toBe(before.now);
    expect(frozenListing.pickupStartTime).toBe(start);
    expect(frozenListing.pickupEndTime).toBe(end);
  });
});
