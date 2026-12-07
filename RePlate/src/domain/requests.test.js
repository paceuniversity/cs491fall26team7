import { describe, expect, it } from "vitest";
import {
  REQUEST_METHOD,
  REQUEST_STATUS,
  VOLUNTEER_SYNC,
  buildRequestSnapshot,
  canBusinessAdvance,
  canRequestFood,
  canRequestFreeDelivery,
  deliveryUnavailableReason,
  isActiveRequest,
  isDeliveryMethod,
  isPickupMethod,
  recipientCanCancel,
  recipientEligibilityStatus,
  requestStatusLabel,
  requestUnavailableReason,
  validateRequestQuantity,
} from "./requests";

const LISTING = {
  id: "listing-1",
  businessId: "business-1",
  businessName: "Green Leaf Cafe",
  foodName: "Prepared sandwiches",
  description: "Assorted sandwiches",
  quantity: 12,
  pickupStartTime: "2026-12-07T17:00",
  pickupEndTime: "2026-12-07T19:00",
  pickupAddress: "12 Main St",
  pickupArea: "10010",
  pickupLocation: { latitude: 40.7411, longitude: -73.9897 },
  allergens: ["Wheat"],
  noAllergens: false,
  preparedDate: "2026-12-07",
  handlingNotes: "Keep refrigerated",
};

const PROFILE = {
  uid: "recipient-1",
  name: "Iris Park",
  email: "iris@example.test",
  eligibility: { status: "verified", eligibilityTypes: ["low-income"] },
};

describe("request statuses", () => {
  it("defines every status and method literal", () => {
    expect(Object.values(REQUEST_STATUS)).toEqual([
      "pending",
      "accepted",
      "declined",
      "preparing",
      "ready",
      "awaiting_volunteer",
      "volunteer_assigned",
      "picked_up",
      "delivered",
      "completed",
      "cancelled",
    ]);
    expect(Object.values(REQUEST_METHOD)).toEqual(["pickup", "delivery"]);
    // No "out for delivery" step exists in the volunteer flow.
    expect(Object.values(REQUEST_STATUS)).not.toContain("out_for_delivery");
  });

  it("labels every status and falls back for unknown ones", () => {
    expect(requestStatusLabel(REQUEST_STATUS.PENDING)).toBe(
      "Pending business approval",
    );
    expect(requestStatusLabel(REQUEST_STATUS.ACCEPTED)).toBe("Accepted");
    expect(requestStatusLabel(REQUEST_STATUS.DECLINED)).toBe("Declined");
    expect(requestStatusLabel(REQUEST_STATUS.PREPARING)).toBe("Preparing");
    expect(requestStatusLabel(REQUEST_STATUS.READY)).toBe("Ready for pickup");
    expect(requestStatusLabel(REQUEST_STATUS.AWAITING_VOLUNTEER)).toBe(
      "Awaiting volunteer",
    );
    expect(requestStatusLabel(REQUEST_STATUS.VOLUNTEER_ASSIGNED)).toBe(
      "Volunteer assigned",
    );
    expect(requestStatusLabel(REQUEST_STATUS.PICKED_UP)).toBe("Picked up");
    expect(requestStatusLabel(REQUEST_STATUS.DELIVERED)).toBe("Delivered");
    expect(requestStatusLabel(REQUEST_STATUS.COMPLETED)).toBe("Completed");
    expect(requestStatusLabel(REQUEST_STATUS.CANCELLED)).toBe("Cancelled");
    expect(requestStatusLabel("nonsense")).toBe("Unknown");
    expect(requestStatusLabel(undefined)).toBe("Unknown");
  });
});

describe("business transitions", () => {
  it("allows only the documented business moves", () => {
    expect(canBusinessAdvance("pending", "accepted")).toBe(true);
    expect(canBusinessAdvance("pending", "declined")).toBe(true);
    expect(canBusinessAdvance("accepted", "preparing")).toBe(true);
    expect(canBusinessAdvance("accepted", "declined")).toBe(true);
    expect(canBusinessAdvance("preparing", "ready")).toBe(true);
  });

  it("rejects skips, repeats and unknown pairs", () => {
    expect(canBusinessAdvance("pending", "ready")).toBe(false);
    expect(canBusinessAdvance("pending", "preparing")).toBe(false);
    expect(canBusinessAdvance("accepted", "ready")).toBe(false);
    expect(canBusinessAdvance("ready", "preparing")).toBe(false);
    expect(canBusinessAdvance("declined", "accepted")).toBe(false);
    expect(canBusinessAdvance("cancelled", "accepted")).toBe(false);
    expect(canBusinessAdvance("nonsense", "accepted")).toBe(false);
  });
});

describe("status helpers", () => {
  it("lets recipients cancel only early requests", () => {
    expect(recipientCanCancel("pending")).toBe(true);
    expect(recipientCanCancel("accepted")).toBe(true);
    expect(recipientCanCancel("preparing")).toBe(true);
    expect(recipientCanCancel("ready")).toBe(false);
    expect(recipientCanCancel("picked_up")).toBe(false);
    expect(recipientCanCancel("completed")).toBe(false);
    expect(recipientCanCancel("unknown")).toBe(false);
  });

  it("treats only open requests as active", () => {
    expect(isActiveRequest("pending")).toBe(true);
    expect(isActiveRequest("preparing")).toBe(true);
    expect(isActiveRequest("awaiting_volunteer")).toBe(true);
    expect(isActiveRequest("volunteer_assigned")).toBe(true);
    expect(isActiveRequest("picked_up")).toBe(true);
    expect(isActiveRequest("declined")).toBe(false);
    expect(isActiveRequest("cancelled")).toBe(false);
    expect(isActiveRequest("delivered")).toBe(false);
    expect(isActiveRequest("completed")).toBe(false);
  });

  it("knows the fulfilment methods", () => {
    expect(isPickupMethod("pickup")).toBe(true);
    expect(isDeliveryMethod("pickup")).toBe(false);
    expect(isDeliveryMethod("delivery")).toBe(true);
    expect(isPickupMethod("delivery")).toBe(false);
  });

  it("maps volunteer delivery statuses onto request statuses", () => {
    expect(VOLUNTEER_SYNC).toEqual({
      accepted: "volunteer_assigned",
      "picked-up": "picked_up",
      delivered: "delivered",
    });
  });
});

describe("recipient eligibility", () => {
  it("reads the modern eligibility map", () => {
    expect(recipientEligibilityStatus({ eligibility: { status: "verified" } })).toBe(
      "verified",
    );
    expect(
      recipientEligibilityStatus({ eligibility: { status: "pending-review" } }),
    ).toBe("pending-review");
    expect(
      recipientEligibilityStatus({ eligibility: { status: "not-eligible" } }),
    ).toBe("not-eligible");
  });

  it("maps the legacy field and missing data", () => {
    expect(recipientEligibilityStatus({ eligibilityStatus: "pending" })).toBe(
      "pending-review",
    );
    expect(recipientEligibilityStatus({ eligibilityStatus: "pending-review" })).toBe(
      "pending-review",
    );
    expect(recipientEligibilityStatus({})).toBe("missing");
    expect(recipientEligibilityStatus(null)).toBe("missing");
  });

  it("allows free delivery only for verified recipients", () => {
    expect(canRequestFreeDelivery(PROFILE)).toBe(true);
    expect(
      canRequestFreeDelivery({ eligibility: { status: "pending-review" } }),
    ).toBe(false);
    expect(
      canRequestFreeDelivery({ eligibility: { status: "not-eligible" } }),
    ).toBe(false);
    expect(canRequestFreeDelivery({})).toBe(false);
    expect(canRequestFreeDelivery({ eligibilityStatus: "pending" })).toBe(false);
  });

  it("explains why delivery is unavailable", () => {
    expect(deliveryUnavailableReason(PROFILE)).toBe(
      "Free delivery is available to verified eligible recipients.",
    );
    expect(
      deliveryUnavailableReason({ eligibility: { status: "pending-review" } }),
    ).toMatch(/still under review/);
    expect(
      deliveryUnavailableReason({ eligibility: { status: "not-eligible" } }),
    ).toMatch(/not eligible/);
    expect(deliveryUnavailableReason({})).toMatch(/Check your eligibility/);
  });

  it("lets only verified recipients request food", () => {
    expect(canRequestFood(PROFILE)).toBe(true);
    expect(canRequestFood({ eligibility: { status: "pending-review" } })).toBe(
      false,
    );
    expect(canRequestFood({ eligibility: { status: "not-eligible" } })).toBe(
      false,
    );
    expect(canRequestFood({})).toBe(false);
    expect(canRequestFood(null)).toBe(false);
    expect(canRequestFood({ eligibilityStatus: "pending" })).toBe(false);
  });

  it("explains why food requests are unavailable in every state", () => {
    expect(requestUnavailableReason(PROFILE)).toBe(
      "Your eligibility must be verified before you can request food.",
    );
    expect(
      requestUnavailableReason({ eligibility: { status: "pending-review" } }),
    ).toBe(
      "Your eligibility is still under review. You'll be able to request food once it's verified.",
    );
    expect(
      requestUnavailableReason({ eligibility: { status: "not-eligible" } }),
    ).toBe("Check your eligibility to request free food.");
    expect(requestUnavailableReason({})).toBe(
      "Check your eligibility to request free food.",
    );
  });
});

describe("validateRequestQuantity", () => {
  it("accepts whole numbers within stock", () => {
    expect(validateRequestQuantity(3, 12)).toEqual({
      valid: true,
      errors: {},
      message: "",
    });
    expect(validateRequestQuantity("4", 12).valid).toBe(true);
    expect(validateRequestQuantity(" 4 ", 12).valid).toBe(true);
    expect(validateRequestQuantity(12, 12).valid).toBe(true);
  });

  it("rejects empty, zero, negative and fractional values", () => {
    expect(validateRequestQuantity("", 12).errors.quantity).toMatch(
      /how many servings/i,
    );
    expect(validateRequestQuantity(null, 12).errors.quantity).toBeDefined();
    expect(validateRequestQuantity("abc", 12).errors.quantity).toBeDefined();
    expect(validateRequestQuantity(0, 12).errors.quantity).toBe(
      "Request at least 1 serving.",
    );
    expect(validateRequestQuantity(-2, 12).errors.quantity).toBe(
      "Request at least 1 serving.",
    );
    expect(validateRequestQuantity(1.5, 12).errors.quantity).toBe(
      "Enter a whole number of servings.",
    );
  });

  it("rejects requests above the available quantity", () => {
    expect(validateRequestQuantity(13, 12).errors.quantity).toBe(
      "Only 12 servings are available.",
    );
    expect(validateRequestQuantity(1, 0).errors.quantity).toBe(
      "This listing has no servings left.",
    );
    expect(validateRequestQuantity(1, 0).valid).toBe(false);
  });

  it("exposes the first message and does not mutate anything", () => {
    const result = validateRequestQuantity(20, 5);

    expect(result.message).toBe("Only 5 servings are available.");
    expect(result.valid).toBe(false);
  });
});

describe("buildRequestSnapshot", () => {
  it("builds a pickup request document", () => {
    const snapshot = buildRequestSnapshot(LISTING, {
      quantity: 2,
      method: REQUEST_METHOD.PICKUP,
      profile: PROFILE,
      now: new Date("2026-12-07T12:00:00"),
    });

    expect(snapshot).toEqual({
      recipientId: "recipient-1",
      recipientName: "Iris Park",
      recipientEmail: "iris@example.test",
      businessId: "business-1",
      businessName: "Green Leaf Cafe",
      listingId: "listing-1",
      foodName: "Prepared sandwiches",
      description: "Assorted sandwiches",
      quantity: 2,
      method: "pickup",
      status: "pending",
      pickupStartTime: "2026-12-07T17:00",
      pickupEndTime: "2026-12-07T19:00",
      pickupAddress: "12 Main St",
      pickupArea: "10010",
      pickupLocation: { latitude: 40.7411, longitude: -73.9897 },
      allergens: ["Wheat"],
      noAllergens: false,
      preparedDate: "2026-12-07",
      handlingNotes: "Keep refrigerated",
      total: "FREE",
      source: "replate",
    });
    expect(snapshot).not.toHaveProperty("deliveryAddress");
    expect(snapshot).not.toHaveProperty("deliveryArea");
    expect(snapshot).not.toHaveProperty("deliveryLocation");
  });

  it("adds the delivery fields only for delivery requests", () => {
    const snapshot = buildRequestSnapshot(LISTING, {
      quantity: 1,
      method: REQUEST_METHOD.DELIVERY,
      profile: PROFILE,
      deliveryAddress: {
        formattedAddress: "5 Pine St",
        area: "11211",
        location: { latitude: 40.71, longitude: -73.95 },
      },
    });

    expect(snapshot.method).toBe("delivery");
    expect(snapshot.deliveryAddress).toBe("5 Pine St");
    expect(snapshot.deliveryArea).toBe("11211");
    expect(snapshot.deliveryLocation).toEqual({
      latitude: 40.71,
      longitude: -73.95,
    });
  });

  it("accepts a plain formatted delivery address string", () => {
    const snapshot = buildRequestSnapshot(LISTING, {
      quantity: 1,
      method: REQUEST_METHOD.DELIVERY,
      profile: PROFILE,
      deliveryAddress: "5 Pine St, Apt 2B",
    });

    expect(snapshot.deliveryAddress).toBe("5 Pine St, Apt 2B");
    expect(snapshot.deliveryArea).toBe("");
    expect(snapshot).not.toHaveProperty("deliveryLocation");
  });

  it("keeps the structured address area but omits missing coordinates", () => {
    const snapshot = buildRequestSnapshot(LISTING, {
      quantity: 1,
      method: REQUEST_METHOD.DELIVERY,
      profile: PROFILE,
      deliveryAddress: {
        formattedAddress: "9 Elm St",
        apartment: "4",
        area: "11211",
      },
    });

    expect(snapshot.deliveryAddress).toBe("9 Elm St");
    expect(snapshot.deliveryArea).toBe("11211");
    expect(snapshot).not.toHaveProperty("deliveryLocation");
  });

  it("ignores incomplete coordinates on the structured address", () => {
    const snapshot = buildRequestSnapshot(LISTING, {
      quantity: 1,
      method: REQUEST_METHOD.DELIVERY,
      profile: PROFILE,
      deliveryAddress: {
        formattedAddress: "9 Elm St",
        area: "11211",
        location: { latitude: 40.71 },
      },
    });

    expect(snapshot.deliveryArea).toBe("11211");
    expect(snapshot).not.toHaveProperty("deliveryLocation");
  });

  it("falls back to firstName and tolerates missing listing data", () => {
    const snapshot = buildRequestSnapshot(
      { id: "listing-2", quantity: 3 },
      { quantity: 1, profile: { uid: "r2", firstName: "Maya" } },
    );

    expect(snapshot.recipientName).toBe("Maya");
    expect(snapshot.recipientEmail).toBe("");
    expect(snapshot.businessId).toBe("");
    expect(snapshot.allergens).toEqual([]);
    expect(snapshot).not.toHaveProperty("pickupLocation");
    expect(snapshot.method).toBe("pickup");
  });

  it("copies arrays and never mutates its inputs", () => {
    const listing = { ...LISTING, allergens: ["Wheat", "Milk"] };
    const listingSnapshot = { ...listing, allergens: [...listing.allergens] };
    const profileSnapshot = { ...PROFILE };

    const snapshot = buildRequestSnapshot(listing, {
      quantity: 1,
      profile: PROFILE,
    });
    snapshot.allergens.push("Egg");
    snapshot.pickupLocation.latitude = 0;

    expect(listing).toEqual(listingSnapshot);
    expect(PROFILE).toEqual(profileSnapshot);
    expect(listing.allergens).toEqual(["Wheat", "Milk"]);
    expect(listing.pickupLocation.latitude).toBe(40.7411);
  });
});
