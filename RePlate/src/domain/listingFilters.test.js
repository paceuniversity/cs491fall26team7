import { describe, expect, it } from "vitest";
import {
  AVAILABILITY_OPTIONS,
  DEFAULT_FILTERS,
  PICKUP_DATE_OPTIONS,
  filterListings,
  matchesAvailabilityFilter,
  matchesPickupDateFilter,
  parsePickupDate,
} from "./listingFilters";
import { PHASES, getListingPhase } from "./listingLifecycle";

const MINUTE_MS = 60 * 1000;
const NOW = new Date(2026, 4, 10, 12, 0);

function localString(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function listing(overrides = {}) {
  return {
    id: "listing-1",
    status: "available",
    quantity: 2,
    foodName: "Soup",
    description: "Warm",
    ...overrides,
  };
}

function openWindow(offsetMs = 0) {
  return {
    pickupStartTime: localString(new Date(NOW.getTime() + offsetMs - 60 * MINUTE_MS)),
    pickupEndTime: localString(new Date(NOW.getTime() + offsetMs + 60 * MINUTE_MS)),
  };
}

describe("parsePickupDate alias", () => {
  it("still parses the supported shapes", () => {
    expect(parsePickupDate("2026-12-07T18:30").getHours()).toBe(18);
    expect(parsePickupDate("2026-12-07T18:30:00.000Z").toISOString()).toBe(
      "2026-12-07T18:30:00.000Z",
    );
    expect(parsePickupDate(new Date(2026, 0, 2)).getFullYear()).toBe(2026);
    expect(parsePickupDate(1767225600000).toISOString()).toBe(
      "2026-01-01T00:00:00.000Z",
    );
    expect(parsePickupDate({ toDate: () => new Date(2026, 0, 2) })).toBeInstanceOf(
      Date,
    );
    expect(parsePickupDate({ seconds: 1767225600, nanoseconds: 0 })).toBeInstanceOf(
      Date,
    );
    for (const value of [undefined, null, "", "   ", "garbage", NaN, Infinity, {}, true]) {
      expect(parsePickupDate(value)).toBeNull();
    }
  });
});

describe("availability options", () => {
  it("offers only any/open/upcoming", () => {
    expect(AVAILABILITY_OPTIONS.map((option) => option.value)).toEqual([
      "any",
      "open",
      "upcoming",
    ]);
    expect(AVAILABILITY_OPTIONS.map((option) => option.label)).toEqual([
      "Any availability",
      "Open now",
      "Upcoming",
    ]);
    expect(PICKUP_DATE_OPTIONS).toHaveLength(4);
    expect(DEFAULT_FILTERS).toEqual({ pickupDate: "any", availability: "any" });
  });

  it("exposes the expected pickup and availability value/label pairs", () => {
    expect(PICKUP_DATE_OPTIONS).toEqual([
      { value: "any", label: "Any time" },
      { value: "today", label: "Today" },
      { value: "tomorrow", label: "Tomorrow" },
      { value: "next7", label: "Next 7 days" },
    ]);
    expect(AVAILABILITY_OPTIONS).toEqual([
      { value: "any", label: "Any availability" },
      { value: "open", label: "Open now" },
      { value: "upcoming", label: "Upcoming" },
    ]);
  });
});

describe("filterListings — status and quantity gates", () => {
  it("keeps only strictly available listings", () => {
    const result = filterListings(
      [
        listing({ id: "available", ...openWindow() }),
        listing({ id: "missing", status: undefined, ...openWindow() }),
        listing({ id: "other", status: "claimed", ...openWindow() }),
      ],
      {},
      NOW,
    );

    expect(result.map((item) => item.id)).toEqual(["available"]);
  });

  it("drops zero and negative quantities but keeps missing or unparseable ones", () => {
    const result = filterListings(
      [
        listing({ id: "zero", quantity: 0, ...openWindow() }),
        listing({ id: "negative", quantity: -3, ...openWindow() }),
        listing({ id: "string-zero", quantity: "0", ...openWindow() }),
        listing({ id: "missing", quantity: undefined, ...openWindow() }),
        listing({ id: "garbage", quantity: "plenty", ...openWindow() }),
        listing({ id: "numeric-string", quantity: "3", ...openWindow() }),
      ],
      {},
      NOW,
    );

    expect(result.map((item) => item.id)).toEqual([
      "missing",
      "garbage",
      "numeric-string",
    ]);
  });
});

describe("filterListings — expiry", () => {
  const expired = listing({
    id: "expired",
    pickupStartTime: localString(new Date(NOW.getTime() - 2 * 60 * MINUTE_MS)),
    pickupEndTime: localString(new Date(NOW.getTime() - 60 * MINUTE_MS)),
  });
  const active = listing({ id: "active", ...openWindow() });

  it("always excludes expired listings, including for 'any'", () => {
    for (const pickupDate of ["any", "today", "tomorrow", "next7"]) {
      for (const availability of ["any", "open", "upcoming"]) {
        const result = filterListings(
          [active, expired],
          { pickupDate, availability },
          NOW,
        );

        expect(result.map((item) => item.id)).not.toContain("expired");
      }
    }
  });

  it("uses lifecycle phases for open/upcoming boundaries", () => {
    const start = new Date(NOW.getTime() + MINUTE_MS);
    const end = new Date(NOW.getTime() + 30 * MINUTE_MS);
    const upcoming = listing({
      id: "upcoming",
      pickupStartTime: start,
      pickupEndTime: end,
    });

    expect(getListingPhase(upcoming, NOW)).toBe(PHASES.UPCOMING);
    expect(
      filterListings([upcoming, active], { availability: "upcoming" }, NOW).map(
        (item) => item.id,
      ),
    ).toEqual(["upcoming"]);
    expect(
      filterListings([upcoming, active], { availability: "open" }, NOW).map(
        (item) => item.id,
      ),
    ).toEqual(["active"]);

    const atEnd = listing({
      id: "at-end",
      pickupStartTime: new Date(NOW.getTime() - MINUTE_MS),
      pickupEndTime: NOW,
    });
    expect(getListingPhase(atEnd, NOW)).toBe(PHASES.ACTIVE);
    expect(
      filterListings([atEnd], { availability: "open" }, NOW),
    ).toHaveLength(1);

    const justExpired = listing({
      id: "just-expired",
      pickupStartTime: new Date(NOW.getTime() - MINUTE_MS),
      pickupEndTime: new Date(NOW.getTime() - 1),
    });
    expect(
      filterListings([justExpired], { availability: "any" }, NOW),
    ).toHaveLength(0);
  });

  it("treats unknown availability values as any instead of blanking the feed", () => {
    expect(matchesAvailabilityFilter(active, "ended", NOW)).toBe(true);
    expect(matchesAvailabilityFilter(active, "nonsense", NOW)).toBe(true);
    expect(
      filterListings([active], { availability: "ended" }, NOW),
    ).toHaveLength(1);
  });
});

describe("filterListings — search and pickup day", () => {
  const sourdough = listing({
    id: "sourdough",
    foodName: "Fresh Sourdough",
    description: "Baked",
    ...openWindow(),
  });
  const salad = listing({
    id: "salad",
    foodName: "Garden Salad",
    description: "Crisp GREENS",
    ...openWindow(),
  });

  it("matches search case-insensitively over name and description", () => {
    expect(
      filterListings([sourdough, salad], { searchText: "sourdough" }, NOW).map(
        (item) => item.id,
      ),
    ).toEqual(["sourdough"]);
    expect(
      filterListings([sourdough, salad], { searchText: "greens" }, NOW).map(
        (item) => item.id,
      ),
    ).toEqual(["salad"]);
  });

  it("is safe when name or description is missing", () => {
    const sparse = [
      listing({ id: "x", foodName: undefined, description: undefined }),
      listing({ id: "y", foodName: "Rice", description: undefined }),
    ];

    expect(filterListings(sparse, { searchText: "rice" }, NOW)).toHaveLength(1);
    expect(filterListings(sparse, { searchText: "" }, NOW)).toHaveLength(2);
  });

  it("still applies the local pickup-day presets", () => {
    const tomorrowStart = new Date(NOW.getTime() + 24 * 60 * MINUTE_MS);
    const tomorrow = listing({
      id: "tomorrow",
      pickupStartTime: localString(tomorrowStart),
      pickupEndTime: localString(
        new Date(tomorrowStart.getTime() + 60 * MINUTE_MS),
      ),
    });

    expect(
      filterListings([sourdough, tomorrow], { pickupDate: "today" }, NOW).map(
        (item) => item.id,
      ),
    ).toEqual(["sourdough"]);
    expect(
      filterListings([sourdough, tomorrow], { pickupDate: "tomorrow" }, NOW).map(
        (item) => item.id,
      ),
    ).toEqual(["tomorrow"]);
    expect(
      matchesPickupDateFilter(listing(), "today", NOW),
    ).toBe(false);
  });

  it("includes today+6 and excludes today+7 in the next-7-days window", () => {
    const daySix = new Date(
      NOW.getFullYear(),
      NOW.getMonth(),
      NOW.getDate() + 6,
      12,
      0,
    );
    const daySeven = new Date(
      NOW.getFullYear(),
      NOW.getMonth(),
      NOW.getDate() + 7,
      12,
      0,
    );
    const daySixListing = listing({
      id: "day-six",
      pickupStartTime: localString(daySix),
      pickupEndTime: localString(new Date(daySix.getTime() + 60 * MINUTE_MS)),
    });
    const daySevenListing = listing({
      id: "day-seven",
      pickupStartTime: localString(daySeven),
      pickupEndTime: localString(new Date(daySeven.getTime() + 60 * MINUTE_MS)),
    });

    expect(
      filterListings(
        [daySixListing, daySevenListing],
        { pickupDate: "next7" },
        NOW,
      ).map((item) => item.id),
    ).toEqual(["day-six"]);
  });

  it("falls back to the pickup end when the start is missing", () => {
    const tomorrowEnd = new Date(
      NOW.getFullYear(),
      NOW.getMonth(),
      NOW.getDate() + 1,
      9,
      0,
    );
    const endOnly = listing({
      id: "end-only",
      pickupStartTime: undefined,
      pickupEndTime: localString(tomorrowEnd),
    });

    expect(
      filterListings([endOnly], { pickupDate: "tomorrow" }, NOW).map(
        (item) => item.id,
      ),
    ).toEqual(["end-only"]);
    expect(
      filterListings([endOnly], { pickupDate: "today" }, NOW),
    ).toHaveLength(0);
  });
});

describe("filterListings — immutability and defaults", () => {
  it("does not mutate frozen inputs", () => {
    const frozenNow = new Date(NOW.getTime());
    Object.freeze(frozenNow);
    const frozen = Object.freeze([
      Object.freeze(listing({ id: "1", ...openWindow() })),
      Object.freeze(listing({ id: "2", ...openWindow() })),
    ]);
    const snapshot = JSON.stringify(frozen);

    expect(() => filterListings(frozen, DEFAULT_FILTERS, frozenNow)).not.toThrow();
    expect(filterListings(frozen, DEFAULT_FILTERS, frozenNow)).toHaveLength(2);
    expect(JSON.stringify(frozen)).toBe(snapshot);
  });

  it("returns all visible listings for defaults and [] for non-arrays", () => {
    const visible = listing({ ...openWindow() });

    expect(filterListings([visible], DEFAULT_FILTERS, NOW)).toHaveLength(1);
    expect(filterListings(null, DEFAULT_FILTERS, NOW)).toEqual([]);
    expect(filterListings(undefined, DEFAULT_FILTERS, NOW)).toEqual([]);
  });
});
