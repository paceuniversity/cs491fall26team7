import { describe, expect, it } from "vitest";
import {
  RELIST_CLOCK_TOLERANCE_MS,
  buildRelistPayload,
  validateRelistWindow,
} from "./relisting";

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const NOW = new Date(2026, 4, 10, 12, 0, 0);

function localString(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function windowAt(startOffsetMs, endOffsetMs) {
  return {
    pickupStartTime: localString(new Date(NOW.getTime() + startOffsetMs)),
    pickupEndTime: localString(new Date(NOW.getTime() + endOffsetMs)),
  };
}

describe("validateRelistWindow", () => {
  it("accepts a window that starts soon and ends later", () => {
    const result = validateRelistWindow(windowAt(10 * MINUTE_MS, 2 * HOUR_MS), NOW);

    expect(result).toEqual({ valid: true, errors: {}, message: "" });
  });

  it("requires a start time", () => {
    const result = validateRelistWindow(
      { pickupStartTime: "", pickupEndTime: windowAt(0, HOUR_MS).pickupEndTime },
      NOW,
    );

    expect(result.valid).toBe(false);
    expect(result.errors).toEqual({ start: "Choose a new pickup start time." });
    expect(result.message).toBe("Choose a new pickup start time.");
  });

  it("requires an end time", () => {
    const result = validateRelistWindow(
      { pickupStartTime: windowAt(0, HOUR_MS).pickupStartTime },
      NOW,
    );

    expect(result.valid).toBe(false);
    expect(result.errors).toEqual({ end: "Choose a new pickup end time." });
    expect(result.message).toBe("Choose a new pickup end time.");
  });

  it("rejects unparseable pickup times", () => {
    const badStart = validateRelistWindow(
      { pickupStartTime: "not-a-date", pickupEndTime: windowAt(0, HOUR_MS).pickupEndTime },
      NOW,
    );
    const badEnd = validateRelistWindow(
      { pickupStartTime: windowAt(0, HOUR_MS).pickupStartTime, pickupEndTime: "garbage" },
      NOW,
    );

    expect(badStart.errors).toEqual({
      start: "Enter a valid pickup start date and time.",
    });
    expect(badEnd.errors).toEqual({
      end: "Enter a valid pickup end date and time.",
    });
  });

  it("requires the end to be strictly after the start", () => {
    const equal = validateRelistWindow(windowAt(HOUR_MS, HOUR_MS), NOW);
    const backwards = validateRelistWindow(windowAt(2 * HOUR_MS, HOUR_MS), NOW);

    expect(equal.errors).toEqual({
      window: "Pickup end time must be later than the start time.",
    });
    expect(backwards.errors).toEqual({
      window: "Pickup end time must be later than the start time.",
    });
  });

  it("rejects a start that is already in the past", () => {
    const result = validateRelistWindow(windowAt(-5 * MINUTE_MS, HOUR_MS), NOW);

    expect(result.valid).toBe(false);
    expect(result.errors.start).toBe(
      "Pickup start time must not be in the past.",
    );
    expect(result.errors.end).toBeUndefined();
  });

  it("rejects an end that is already in the past", () => {
    // Minute-resolution strings: the start sits exactly on the tolerance edge
    // and the end lands on "now", so only the end rule fails.
    const result = validateRelistWindow(
      windowAt(-RELIST_CLOCK_TOLERANCE_MS, 0),
      NOW,
    );

    expect(result.valid).toBe(false);
    expect(result.errors).toEqual({
      end: "Pickup end time must be in the future.",
    });
  });

  it("allows the 60 second clock tolerance and nothing older", () => {
    const inside = validateRelistWindow(
      windowAt(-RELIST_CLOCK_TOLERANCE_MS + 1000, HOUR_MS),
      NOW,
    );
    const outside = validateRelistWindow(
      windowAt(-RELIST_CLOCK_TOLERANCE_MS - 1000, HOUR_MS),
      NOW,
    );

    expect(inside.valid).toBe(true);
    expect(outside.valid).toBe(false);
    expect(outside.errors.start).toBe(
      "Pickup start time must not be in the past.",
    );
  });

  it("reports the first failure in rule order", () => {
    const missingBoth = validateRelistWindow({}, NOW);
    const orderingThenPast = validateRelistWindow(
      windowAt(-2 * HOUR_MS, -3 * HOUR_MS),
      NOW,
    );

    expect(missingBoth.message).toBe("Choose a new pickup start time.");
    expect(orderingThenPast.errors.window).toBeDefined();
    expect(orderingThenPast.errors.start).toBeDefined();
    expect(orderingThenPast.message).toBe(
      "Pickup end time must be later than the start time.",
    );
  });

  it("takes `now` as an argument instead of reading the clock", () => {
    const window = windowAt(10 * MINUTE_MS, 2 * HOUR_MS);

    expect(validateRelistWindow(window, NOW).valid).toBe(true);

    const later = new Date(NOW.getTime() + 3 * HOUR_MS);
    const stale = validateRelistWindow(window, later);

    expect(stale.valid).toBe(false);
    expect(stale.errors.start).toBe(
      "Pickup start time must not be in the past.",
    );
    expect(stale.errors.end).toBe("Pickup end time must be in the future.");
  });

  it("does not mutate the window it is given", () => {
    const window = windowAt(-5 * MINUTE_MS, HOUR_MS);
    const snapshot = { ...window };

    validateRelistWindow(window, NOW);

    expect(window).toEqual(snapshot);
  });
});

describe("buildRelistPayload", () => {
  const RELIST_WINDOW = {
    pickupStartTime: "2026-05-10T13:00",
    pickupEndTime: "2026-05-10T15:00",
  };

  const LISTING = {
    id: "listing-1",
    foodName: "Soup",
    quantity: 4,
    description: "Warm",
    businessId: "business-1",
    createdAt: "timestamp",
    image: "data:image/png;base64,abc",
    allergens: ["Wheat"],
    noAllergens: false,
    preparedDate: "2026-05-10",
    handlingNotes: "Keep cold",
    businessName: "Green Leaf Cafe",
    pickupAddress: "12 Main St",
    pickupArea: "10010",
  };

  it("writes exactly the window and the available status", () => {
    const payload = buildRelistPayload(LISTING, {
      pickupStartTime: "2026-05-10T13:00",
      pickupEndTime: "2026-05-10T15:00",
    });

    expect(payload).toEqual({
      pickupStartTime: "2026-05-10T13:00",
      pickupEndTime: "2026-05-10T15:00",
      status: "available",
    });
    expect(Object.keys(payload).sort()).toEqual([
      "pickupEndTime",
      "pickupStartTime",
      "status",
    ]);
  });

  it("never copies identity, food details or the pickup snapshot", () => {
    const payload = buildRelistPayload(LISTING, {
      pickupStartTime: "2026-05-10T13:00",
      pickupEndTime: "2026-05-10T15:00",
    });

    for (const key of [
      "id",
      "businessId",
      "createdAt",
      "foodName",
      "quantity",
      "description",
      "image",
      "allergens",
      "noAllergens",
      "preparedDate",
      "handlingNotes",
      "businessName",
      "pickupAddress",
      "pickupArea",
    ]) {
      expect(payload).not.toHaveProperty(key);
    }
  });

  it("does not mutate the listing or the window", () => {
    const window = {
      pickupStartTime: "2026-05-10T13:00",
      pickupEndTime: "2026-05-10T15:00",
    };
    const listingSnapshot = { ...LISTING };
    const windowSnapshot = { ...window };

    buildRelistPayload(LISTING, window);

    expect(LISTING).toEqual(listingSnapshot);
    expect(window).toEqual(windowSnapshot);
  });

  it("leaves out editable fields that match what is already stored", () => {
    const payload = buildRelistPayload(LISTING, RELIST_WINDOW, {
      foodName: LISTING.foodName,
      quantity: LISTING.quantity,
      description: LISTING.description,
      allergens: [...LISTING.allergens],
      noAllergens: LISTING.noAllergens,
      preparedDate: LISTING.preparedDate,
      handlingNotes: LISTING.handlingNotes,
      image: LISTING.image,
    });

    expect(Object.keys(payload).sort()).toEqual([
      "pickupEndTime",
      "pickupStartTime",
      "status",
    ]);
  });

  it("includes changed food details with the right types", () => {
    const payload = buildRelistPayload(LISTING, RELIST_WINDOW, {
      foodName: "Roasted squash soup",
      quantity: "9",
      description: "Rebatched today",
    });

    expect(payload.foodName).toBe("Roasted squash soup");
    expect(payload.quantity).toBe(9);
    expect(typeof payload.quantity).toBe("number");
    expect(payload.description).toBe("Rebatched today");
    expect(payload).not.toHaveProperty("noAllergens");
  });

  it("compares allergen arrays by value", () => {
    const changed = buildRelistPayload(LISTING, RELIST_WINDOW, {
      allergens: ["Wheat", "Milk"],
    });
    const identical = buildRelistPayload(LISTING, RELIST_WINDOW, {
      allergens: ["Wheat"],
    });

    expect(changed.allergens).toEqual(["Wheat", "Milk"]);
    expect(identical).not.toHaveProperty("allergens");
    expect(changed.allergens).not.toBe(LISTING.allergens);
  });

  it("never writes identity or pickup snapshot fields", () => {
    const payload = buildRelistPayload(LISTING, RELIST_WINDOW, {
      businessId: "business-2",
      createdAt: "timestamp",
      updatedAt: "timestamp",
      businessName: "Somewhere Else",
      pickupAddress: "1 Other St",
      pickupArea: "99999",
      pickupLocation: { latitude: 1, longitude: 2 },
      status: "claimed",
    });

    for (const key of [
      "businessId",
      "createdAt",
      "updatedAt",
      "businessName",
      "pickupAddress",
      "pickupArea",
      "pickupLocation",
    ]) {
      expect(payload).not.toHaveProperty(key);
    }
    expect(payload.status).toBe("available");
  });

  it("writes what is passed when no listing is available to compare", () => {
    const withValue = buildRelistPayload(null, RELIST_WINDOW, {
      description: "Rebatched today",
      preparedDate: "",
    });
    const withUndefined = buildRelistPayload(null, RELIST_WINDOW, {
      description: undefined,
      handlingNotes: undefined,
    });

    expect(withValue.description).toBe("Rebatched today");
    expect(withValue).toHaveProperty("preparedDate", "");
    expect(withUndefined).not.toHaveProperty("description");
    expect(withUndefined).not.toHaveProperty("handlingNotes");
  });

  it("lets a legacy listing relist with no safety edits", () => {
    const legacy = {
      id: "legacy-1",
      foodName: "Legacy loaf",
      quantity: 2,
      description: "Old but fine",
    };

    const payload = buildRelistPayload(legacy, RELIST_WINDOW, {
      foodName: legacy.foodName,
      quantity: legacy.quantity,
      description: legacy.description,
      allergens: [],
      noAllergens: false,
      preparedDate: "",
      handlingNotes: "",
      image: "",
    });

    expect(Object.keys(payload).sort()).toEqual([
      "pickupEndTime",
      "pickupStartTime",
      "status",
    ]);
  });
});
