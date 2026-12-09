import { describe, expect, it } from "vitest";
import {
  ALMOST_THERE_THRESHOLD_METERS,
  REQUEST_METHOD,
  REQUEST_STATUS,
  VOLUNTEER_SYNC,
  buildRequestSnapshot,
  canBusinessAdvance,
  canRequestFood,
  canRequestFreeDelivery,
  deliveryUnavailableReason,
  hasPickupWindow,
  initialRequestMethod,
  isActiveRequest,
  isAlmostThere,
  isDeliveryMethod,
  isPickupMethod,
  recipientCanCancel,
  REQUEST_TABS,
  groupRequestsByCategory,
  recipientEligibilityStatus,
  recipientProgressSteps,
  recipientStatusLabel,
  requestCategory,
  requestProgressSteps,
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

// Fixtures for the derived "Almost here!" state. The dropoff sits due south of
// the pickup, and every volunteer point is a pure latitude offset from the
// dropoff so the distances are unambiguous (0.002 degrees of latitude ~222 m):
//   +0.0018 deg            -> ~200 m
//   +0.0081 deg            -> ~901 m
//   +0.00449660802959 deg  -> 500 m
//   +0.004505601245655 deg -> 501 m
const PICKUP_POINT = { latitude: 40.7411, longitude: -73.9897 };
const DROPOFF_POINT = { latitude: 40.71, longitude: -73.95 };
const VOLUNTEER_NEAR_POINT = { latitude: 40.7118, longitude: -73.95 };
const VOLUNTEER_FAR_POINT = { latitude: 40.7181, longitude: -73.95 };
const VOLUNTEER_EXACTLY_500M_POINT = {
  latitude: 40.71449660802959,
  longitude: -73.95,
};
const VOLUNTEER_501M_POINT = {
  latitude: 40.714505601245655,
  longitude: -73.95,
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
    expect(recipientCanCancel("awaiting_volunteer")).toBe(false);
    expect(recipientCanCancel("volunteer_assigned")).toBe(false);
    expect(recipientCanCancel("picked_up")).toBe(false);
    expect(recipientCanCancel("delivered")).toBe(false);
    expect(recipientCanCancel("completed")).toBe(false);
    expect(recipientCanCancel("cancelled")).toBe(false);
    expect(recipientCanCancel("declined")).toBe(false);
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

describe("request categories and tabs", () => {
  it("exposes the three My Orders tabs", () => {
    expect(REQUEST_TABS).toEqual([
      { id: "active", label: "Active" },
      { id: "completed", label: "Completed" },
      { id: "cancelled", label: "Cancelled" },
    ]);
  });

  it("maps every status to the right category", () => {
    const table = [
      [REQUEST_STATUS.PENDING, "active"],
      [REQUEST_STATUS.ACCEPTED, "active"],
      [REQUEST_STATUS.PREPARING, "active"],
      [REQUEST_STATUS.READY, "active"],
      [REQUEST_STATUS.AWAITING_VOLUNTEER, "active"],
      [REQUEST_STATUS.VOLUNTEER_ASSIGNED, "active"],
      [REQUEST_STATUS.PICKED_UP, "active"],
      [REQUEST_STATUS.DELIVERED, "completed"],
      [REQUEST_STATUS.COMPLETED, "completed"],
      [REQUEST_STATUS.CANCELLED, "cancelled"],
      [REQUEST_STATUS.DECLINED, "cancelled"],
    ];

    table.forEach(([status, category]) => {
      expect(requestCategory(status)).toBe(category);
    });
  });

  it("treats an unknown status as active so nothing disappears", () => {
    expect(requestCategory("lost-in-transit")).toBe("active");
    expect(requestCategory(undefined)).toBe("active");
  });

  it("groups requests in input order", () => {
    const requests = [
      { id: "a1", status: REQUEST_STATUS.PENDING },
      { id: "c1", status: REQUEST_STATUS.CANCELLED },
      { id: "d1", status: REQUEST_STATUS.COMPLETED },
      { id: "a2", status: REQUEST_STATUS.PICKED_UP },
      { id: "x1", status: REQUEST_STATUS.DECLINED },
      { id: "u1", status: "mystery" },
    ];

    const groups = groupRequestsByCategory(requests);

    expect(groups.active.map((request) => request.id)).toEqual([
      "a1",
      "a2",
      "u1",
    ]);
    expect(groups.completed.map((request) => request.id)).toEqual(["d1"]);
    expect(groups.cancelled.map((request) => request.id)).toEqual(["c1", "x1"]);
    expect(groupRequestsByCategory(null)).toEqual({
      active: [],
      completed: [],
      cancelled: [],
    });
  });
});

describe("requestProgressSteps", () => {
  const states = (request) =>
    requestProgressSteps(request).map((step) => `${step.key}:${step.state}`);

  it("walks a pickup request through its five steps", () => {
    expect(states({ method: "pickup", status: REQUEST_STATUS.PENDING })).toEqual([
      "submitted:current",
      "accepted:upcoming",
      "preparing:upcoming",
      "ready:upcoming",
      "completed:upcoming",
    ]);
    expect(states({ method: "pickup", status: REQUEST_STATUS.ACCEPTED })).toEqual([
      "submitted:done",
      "accepted:current",
      "preparing:upcoming",
      "ready:upcoming",
      "completed:upcoming",
    ]);
    expect(states({ method: "pickup", status: REQUEST_STATUS.PREPARING })).toEqual([
      "submitted:done",
      "accepted:done",
      "preparing:current",
      "ready:upcoming",
      "completed:upcoming",
    ]);
    expect(states({ method: "pickup", status: REQUEST_STATUS.READY })).toEqual([
      "submitted:done",
      "accepted:done",
      "preparing:done",
      "ready:current",
      "completed:upcoming",
    ]);
    expect(states({ method: "pickup", status: REQUEST_STATUS.COMPLETED })).toEqual([
      "submitted:done",
      "accepted:done",
      "preparing:done",
      "ready:done",
      "completed:current",
    ]);
  });

  it("walks a delivery request through its seven steps", () => {
    expect(
      states({ method: "delivery", status: REQUEST_STATUS.READY }),
    ).toEqual([
      "submitted:done",
      "accepted:done",
      "preparing:done",
      "ready:current",
      "volunteer_assigned:upcoming",
      "picked_up:upcoming",
      "delivered:upcoming",
    ]);
    expect(
      states({ method: "delivery", status: REQUEST_STATUS.AWAITING_VOLUNTEER }),
    ).toEqual([
      "submitted:done",
      "accepted:done",
      "preparing:done",
      "ready:current",
      "volunteer_assigned:upcoming",
      "picked_up:upcoming",
      "delivered:upcoming",
    ]);
    expect(
      states({ method: "delivery", status: REQUEST_STATUS.VOLUNTEER_ASSIGNED }),
    ).toEqual([
      "submitted:done",
      "accepted:done",
      "preparing:done",
      "ready:done",
      "volunteer_assigned:current",
      "picked_up:upcoming",
      "delivered:upcoming",
    ]);
    expect(
      states({ method: "delivery", status: REQUEST_STATUS.PICKED_UP }),
    ).toEqual([
      "submitted:done",
      "accepted:done",
      "preparing:done",
      "ready:done",
      "volunteer_assigned:done",
      "picked_up:current",
      "delivered:upcoming",
    ]);
    expect(
      states({ method: "delivery", status: REQUEST_STATUS.DELIVERED }),
    ).toEqual([
      "submitted:done",
      "accepted:done",
      "preparing:done",
      "ready:done",
      "volunteer_assigned:done",
      "picked_up:done",
      "delivered:current",
    ]);
  });

  it("closes cancelled and declined requests with a terminal step", () => {
    const pickup = requestProgressSteps({
      method: "pickup",
      status: REQUEST_STATUS.CANCELLED,
    });
    expect(pickup.map((step) => `${step.key}:${step.state}`)).toEqual([
      "submitted:done",
      "accepted:upcoming",
      "preparing:upcoming",
      "ready:upcoming",
      "completed:upcoming",
      "cancelled:current",
    ]);

    const delivery = requestProgressSteps({
      method: "delivery",
      status: REQUEST_STATUS.DECLINED,
    });
    expect(delivery[delivery.length - 1]).toEqual({
      key: "cancelled",
      label: "Cancelled",
      state: "current",
    });
  });

  it("defaults to pickup and tolerates missing input", () => {
    expect(states({ status: REQUEST_STATUS.PENDING })[0]).toBe(
      "submitted:current",
    );
    expect(requestProgressSteps(null)).toEqual([]);
    expect(states({ method: "pickup", status: "mystery" })[0]).toBe(
      "submitted:current",
    );
  });
});

describe("buildRequestSnapshot image", () => {
  it("keeps a non-empty listing image", () => {
    const snapshot = buildRequestSnapshot(
      { ...LISTING, image: "  data:image/png;base64,abc  " },
      { quantity: 1, profile: PROFILE },
    );

    expect(snapshot.image).toBe("data:image/png;base64,abc");
  });

  it("omits a missing, empty or non-string image", () => {
    expect(
      buildRequestSnapshot(LISTING, { quantity: 1, profile: PROFILE }),
    ).not.toHaveProperty("image");
    expect(
      buildRequestSnapshot(
        { ...LISTING, image: "   " },
        { quantity: 1, profile: PROFILE },
      ),
    ).not.toHaveProperty("image");
    expect(
      buildRequestSnapshot(
        { ...LISTING, image: 42 },
        { quantity: 1, profile: PROFILE },
      ),
    ).not.toHaveProperty("image");
  });
});

describe("recipientStatusLabel", () => {
  const DELIVERY_TABLE = [
    ["pending", "Preparing your order"],
    ["accepted", "Preparing your order"],
    ["preparing", "Preparing your order"],
    ["ready", "Preparing your order"],
    ["awaiting_volunteer", "Preparing your order"],
    ["volunteer_assigned", "Heading your way"],
    ["picked_up", "Heading your way"],
    ["delivered", "Delivered"],
    ["completed", "Delivered"],
    ["cancelled", "Cancelled"],
    ["declined", "Cancelled"],
  ];

  const PICKUP_TABLE = [
    ["pending", "Preparing your order"],
    ["accepted", "Preparing your order"],
    ["preparing", "Preparing your order"],
    ["ready", "Ready for pickup"],
    // A pickup request never learns about volunteers, so these fall back to the
    // default copy or to the collected outcome instead of volunteer wording.
    ["awaiting_volunteer", "Preparing your order"],
    ["volunteer_assigned", "Picked up"],
    ["picked_up", "Picked up"],
    ["delivered", "Picked up"],
    ["completed", "Picked up"],
    ["cancelled", "Cancelled"],
    ["declined", "Cancelled"],
  ];

  const CLOSE_DELIVERY = {
    method: "delivery",
    status: "picked_up",
    volunteerLocation: VOLUNTEER_NEAR_POINT,
    deliveryLocation: DROPOFF_POINT,
    pickupLocation: PICKUP_POINT,
  };

  it("maps every delivery status to its recipient message", () => {
    DELIVERY_TABLE.forEach(([status, label]) => {
      expect(recipientStatusLabel({ status, method: "delivery" })).toBe(label);
      expect(recipientStatusLabel(status, "delivery")).toBe(label);
    });

    // Delivery only ever shows four messages plus the closed state.
    const messages = new Set(DELIVERY_TABLE.map(([, label]) => label));
    expect(messages).toEqual(
      new Set([
        "Preparing your order",
        "Heading your way",
        "Delivered",
        "Cancelled",
      ]),
    );
  });

  it("maps every pickup status", () => {
    PICKUP_TABLE.forEach(([status, label]) => {
      expect(recipientStatusLabel({ status, method: "pickup" })).toBe(label);
      expect(recipientStatusLabel(status, "pickup")).toBe(label);
    });
  });

  it("covers every status of both methods", () => {
    const allStatuses = Object.values(REQUEST_STATUS).sort();

    expect(DELIVERY_TABLE.map(([status]) => status).sort()).toEqual(allStatuses);
    expect(PICKUP_TABLE.map(([status]) => status).sort()).toEqual(allStatuses);
  });

  it("says Almost here! only for a picked-up delivery next to the dropoff", () => {
    expect(recipientStatusLabel(CLOSE_DELIVERY)).toBe("Almost here!");

    // 900 m out: still on the way.
    expect(
      recipientStatusLabel({
        ...CLOSE_DELIVERY,
        volunteerLocation: VOLUNTEER_FAR_POINT,
      }),
    ).toBe("Heading your way");

    // The pair form cannot carry the locations, so it keeps the old copy.
    expect(recipientStatusLabel("picked_up", "delivery")).toBe(
      "Heading your way",
    );
    expect(
      recipientStatusLabel({ status: "picked_up", method: "delivery" }),
    ).toBe("Heading your way");
  });

  it("never says Almost here! without usable coordinates", () => {
    expect(
      recipientStatusLabel({ ...CLOSE_DELIVERY, volunteerLocation: null }),
    ).toBe("Heading your way");
    expect(
      recipientStatusLabel({ ...CLOSE_DELIVERY, volunteerLocation: undefined }),
    ).toBe("Heading your way");
    expect(
      recipientStatusLabel({
        ...CLOSE_DELIVERY,
        volunteerLocation: { latitude: Number.NaN, longitude: -73.95 },
      }),
    ).toBe("Heading your way");
    expect(
      recipientStatusLabel({
        ...CLOSE_DELIVERY,
        volunteerLocation: { latitude: "40.7", longitude: undefined },
      }),
    ).toBe("Heading your way");
    expect(
      recipientStatusLabel({
        ...CLOSE_DELIVERY,
        deliveryLocation: { latitude: Number.POSITIVE_INFINITY, longitude: -73.95 },
      }),
    ).toBe("Heading your way");
    expect(
      recipientStatusLabel({ ...CLOSE_DELIVERY, deliveryLocation: undefined }),
    ).toBe("Heading your way");
  });

  it("never says Almost here! for a pickup or a not-yet-picked-up delivery", () => {
    // Same coordinates, wrong method: a pickup has no dropoff run.
    expect(
      recipientStatusLabel({ ...CLOSE_DELIVERY, method: "pickup" }),
    ).toBe("Picked up");
    expect(
      recipientStatusLabel({ ...CLOSE_DELIVERY, method: "pickup" }, "delivery"),
    ).toBe("Picked up");

    // Same coordinates, wrong status: the volunteer is only assigned so far.
    expect(
      recipientStatusLabel({
        ...CLOSE_DELIVERY,
        status: "volunteer_assigned",
      }),
    ).toBe("Heading your way");
    expect(
      recipientStatusLabel({ ...CLOSE_DELIVERY, status: "delivered" }),
    ).toBe("Delivered");
  });

  it("falls back to the preparing message for unknown input", () => {
    expect(recipientStatusLabel({ status: "mystery" })).toBe(
      "Preparing your order",
    );
    expect(recipientStatusLabel(null)).toBe("Preparing your order");
    expect(recipientStatusLabel(undefined, "delivery")).toBe(
      "Preparing your order",
    );
  });
});

describe("isAlmostThere", () => {
  const CLOSE_DELIVERY = {
    method: "delivery",
    status: "picked_up",
    volunteerLocation: VOLUNTEER_NEAR_POINT,
    deliveryLocation: DROPOFF_POINT,
  };

  it("is true only for a picked-up delivery near the dropoff", () => {
    expect(isAlmostThere(CLOSE_DELIVERY)).toBe(true);

    // ~901 m out.
    expect(
      isAlmostThere({ ...CLOSE_DELIVERY, volunteerLocation: VOLUNTEER_FAR_POINT }),
    ).toBe(false);

    // Right coordinates, explicitly a pickup: never "Almost here!".
    expect(isAlmostThere({ ...CLOSE_DELIVERY, method: "pickup" })).toBe(false);
    // A missing method still reads as a delivery from the delivery evidence, so
    // the shared rule and the status label agree.
    expect(isAlmostThere({ ...CLOSE_DELIVERY, method: undefined })).toBe(true);

    // Right coordinates, wrong status.
    [
      "pending",
      "accepted",
      "preparing",
      "ready",
      "awaiting_volunteer",
      "volunteer_assigned",
      "delivered",
      "completed",
      "cancelled",
      "declined",
    ].forEach((status) => {
      expect(isAlmostThere({ ...CLOSE_DELIVERY, status })).toBe(false);
    });
  });

  it("treats the default 500 m threshold as inclusive", () => {
    expect(ALMOST_THERE_THRESHOLD_METERS).toBe(500);

    // ~500 m away: still "almost there".
    expect(
      isAlmostThere({
        ...CLOSE_DELIVERY,
        volunteerLocation: VOLUNTEER_EXACTLY_500M_POINT,
      }),
    ).toBe(true);

    // ~501 m away: no longer "almost there".
    expect(
      isAlmostThere({
        ...CLOSE_DELIVERY,
        volunteerLocation: VOLUNTEER_501M_POINT,
      }),
    ).toBe(false);
  });

  it("accepts a threshold override", () => {
    const far = { ...CLOSE_DELIVERY, volunteerLocation: VOLUNTEER_FAR_POINT };

    expect(isAlmostThere(far, 1000)).toBe(true);
    expect(isAlmostThere(far, 901)).toBe(true);
    expect(isAlmostThere(far, 900)).toBe(false);
    expect(isAlmostThere(CLOSE_DELIVERY, 250)).toBe(true);
    expect(isAlmostThere(CLOSE_DELIVERY, 100)).toBe(false);
    expect(isAlmostThere(CLOSE_DELIVERY, 0)).toBe(false);
    expect(
      isAlmostThere(
        { ...CLOSE_DELIVERY, volunteerLocation: VOLUNTEER_501M_POINT },
        502,
      ),
    ).toBe(true);
  });

  it("is false for a non-finite threshold", () => {
    [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY].forEach(
      (threshold) => {
        expect(isAlmostThere(CLOSE_DELIVERY, threshold)).toBe(false);
      },
    );

    // A numeric string or a missing value is not a usable threshold; the missing
    // one falls back to the 500 m default.
    expect(isAlmostThere(CLOSE_DELIVERY, "500")).toBe(false);
    expect(isAlmostThere(CLOSE_DELIVERY, null)).toBe(false);
    expect(isAlmostThere(CLOSE_DELIVERY, undefined)).toBe(true);
  });

  it("is false when either coordinate is missing or unusable", () => {
    [
      { volunteerLocation: null },
      { volunteerLocation: undefined },
      { volunteerLocation: {} },
      { volunteerLocation: { latitude: 40.7118 } },
      { volunteerLocation: { latitude: Number.NaN, longitude: -73.95 } },
      { volunteerLocation: { latitude: Number.POSITIVE_INFINITY, longitude: -73.95 } },
      { volunteerLocation: { latitude: "not-a-number", longitude: -73.95 } },
      { volunteerLocation: { latitude: 91, longitude: -73.95 } },
      { volunteerLocation: { latitude: 40.7118, longitude: 181 } },
      { deliveryLocation: null },
      { deliveryLocation: undefined },
      { deliveryLocation: {} },
      { deliveryLocation: { longitude: -73.95 } },
      { deliveryLocation: { latitude: Number.NaN, longitude: -73.95 } },
      { deliveryLocation: { latitude: 40.71, longitude: Number.NaN } },
    ].forEach((override) => {
      expect(isAlmostThere({ ...CLOSE_DELIVERY, ...override })).toBe(false);
    });
  });

  it("mirrors what distanceKm accepts for coordinate shapes", () => {
    // distanceKm/toPoint read numeric strings and the { lat, lng } shape, so
    // those locations really are usable points.
    expect(
      isAlmostThere({
        ...CLOSE_DELIVERY,
        volunteerLocation: { latitude: "40.7118", longitude: "-73.95" },
      }),
    ).toBe(true);
    expect(
      isAlmostThere({
        ...CLOSE_DELIVERY,
        volunteerLocation: { lat: 40.7118, lng: -73.95 },
      }),
    ).toBe(true);

    // A bare string is not a point, and neither is a stringified pair.
    expect(
      isAlmostThere({ ...CLOSE_DELIVERY, volunteerLocation: "40.7118" }),
    ).toBe(false);
    expect(
      isAlmostThere({ ...CLOSE_DELIVERY, volunteerLocation: "40.7118,-73.95" }),
    ).toBe(false);
    expect(
      isAlmostThere({ ...CLOSE_DELIVERY, deliveryLocation: "-73.95" }),
    ).toBe(false);
  });

  it("never throws on garbage input", () => {
    [null, undefined, "picked_up", 42, [], {}, true].forEach((request) => {
      expect(isAlmostThere(request)).toBe(false);
      expect(isAlmostThere(request, 500)).toBe(false);
    });

    expect(
      isAlmostThere({ ...CLOSE_DELIVERY, volunteerLocation: 42 }),
    ).toBe(false);
    expect(
      isAlmostThere({ ...CLOSE_DELIVERY, volunteerLocation: ["40.7118", "-73.95"] }),
    ).toBe(false);
    expect(
      isAlmostThere({ ...CLOSE_DELIVERY, deliveryLocation: () => DROPOFF_POINT }),
    ).toBe(false);
  });

  it("is a pure function of its arguments", () => {
    const request = { ...CLOSE_DELIVERY };
    const snapshot = JSON.stringify(request);

    expect(isAlmostThere(request)).toBe(true);
    expect(isAlmostThere(request)).toBe(true);
    expect(JSON.stringify(request)).toBe(snapshot);
    expect(recipientStatusLabel(request)).toBe("Almost here!");
    expect(request).not.toHaveProperty("status_text");
  });
});

describe("Delivered presentation for legacy delivery documents", () => {
  it("reads a method-less delivery as Delivered, not Picked up", () => {
    const legacy = {
      status: "delivered",
      deliveryAddress: "9 Elm St",
      deliveryLocation: { latitude: 40.71, longitude: -73.95 },
    };

    expect(recipientStatusLabel(legacy)).toBe("Delivered");
    expect(screenLikeSteps(legacy)).toContain("Delivered");
  });

  it("reads a bare delivered status as Delivered", () => {
    expect(recipientStatusLabel({ status: "delivered" })).toBe("Delivered");
    expect(
      recipientProgressSteps({ status: "delivered" }).map((step) => step.label),
    ).toContain("Delivered");
  });

  it("keeps an explicit pickup request on the pickup wording", () => {
    expect(
      recipientStatusLabel({ status: "completed", method: "pickup" }),
    ).toBe("Picked up");
  });

  function screenLikeSteps(request) {
    return recipientProgressSteps(request).map((step) => step.label);
  }
});

describe("recipientProgressSteps", () => {
  const states = (request) =>
    recipientProgressSteps(request).map((step) => `${step.label}:${step.state}`);

  const CLOSE_DELIVERY = {
    method: "delivery",
    status: "picked_up",
    volunteerLocation: VOLUNTEER_NEAR_POINT,
    deliveryLocation: DROPOFF_POINT,
    pickupLocation: PICKUP_POINT,
  };

  const DELIVERY_LABELS = [
    "Preparing your order",
    "Heading your way",
    "Almost here!",
    "Delivered",
  ];

  it("walks a delivery through four steps", () => {
    const preparing = [
      "Preparing your order:current",
      "Heading your way:upcoming",
      "Almost here!:upcoming",
      "Delivered:upcoming",
    ];

    expect(recipientProgressSteps({ method: "delivery", status: "preparing" }).map((s) => s.label)).toEqual(
      DELIVERY_LABELS,
    );
    expect(states({ method: "delivery", status: "pending" })).toEqual(preparing);
    expect(states({ method: "delivery", status: "accepted" })).toEqual(preparing);
    expect(states({ method: "delivery", status: "preparing" })).toEqual(preparing);
    // Ready and awaiting a volunteer are still "being prepared" for a delivery.
    expect(states({ method: "delivery", status: "ready" })).toEqual(preparing);
    expect(states({ method: "delivery", status: "awaiting_volunteer" })).toEqual(preparing);

    const heading = [
      "Preparing your order:done",
      "Heading your way:current",
      "Almost here!:upcoming",
      "Delivered:upcoming",
    ];

    expect(states({ method: "delivery", status: "volunteer_assigned" })).toEqual(heading);
    // Without locations a picked-up delivery cannot know how close it is.
    expect(states({ method: "delivery", status: "picked_up" })).toEqual(heading);
  });

  it("moves a picked-up delivery on to Almost here! when the volunteer is close", () => {
    expect(states(CLOSE_DELIVERY)).toEqual([
      "Preparing your order:done",
      "Heading your way:done",
      "Almost here!:current",
      "Delivered:upcoming",
    ]);

    // 900 m out: still on "Heading your way".
    expect(
      states({ ...CLOSE_DELIVERY, volunteerLocation: VOLUNTEER_FAR_POINT }),
    ).toEqual([
      "Preparing your order:done",
      "Heading your way:current",
      "Almost here!:upcoming",
      "Delivered:upcoming",
    ]);

    // Missing or unusable coordinates behave like the far case.
    [
      { volunteerLocation: null },
      { volunteerLocation: undefined },
      { volunteerLocation: { latitude: Number.NaN, longitude: -73.95 } },
      { volunteerLocation: { latitude: "40.7", longitude: undefined } },
      { deliveryLocation: null },
      { deliveryLocation: { latitude: Number.POSITIVE_INFINITY, longitude: -73.95 } },
    ].forEach((override) => {
      expect(states({ ...CLOSE_DELIVERY, ...override })).toEqual([
        "Preparing your order:done",
        "Heading your way:current",
        "Almost here!:upcoming",
        "Delivered:upcoming",
      ]);
    });
  });

  it("never lights Almost here! for a pickup or a not-yet-picked-up delivery", () => {
    // Same volunteer/dropoff geometry, but the recipient collects in person.
    expect(states({ ...CLOSE_DELIVERY, method: "pickup" })).toEqual([
      "Preparing your order:done",
      "Ready for pickup:done",
      "Picked up:current",
    ]);

    // Same geometry, but the volunteer only just accepted.
    expect(states({ ...CLOSE_DELIVERY, status: "volunteer_assigned" })).toEqual([
      "Preparing your order:done",
      "Heading your way:current",
      "Almost here!:upcoming",
      "Delivered:upcoming",
    ]);

    // A delivery that is merely ready cannot reach it either.
    expect(states({ ...CLOSE_DELIVERY, status: "ready" })).toEqual([
      "Preparing your order:current",
      "Heading your way:upcoming",
      "Almost here!:upcoming",
      "Delivered:upcoming",
    ]);
  });

  it("walks a pickup through three steps", () => {
    const preparing = [
      "Preparing your order:current",
      "Ready for pickup:upcoming",
      "Picked up:upcoming",
    ];

    expect(recipientProgressSteps({ method: "pickup", status: "pending" }).map((s) => s.label)).toEqual(
      ["Preparing your order", "Ready for pickup", "Picked up"],
    );
    expect(states({ method: "pickup", status: "pending" })).toEqual(preparing);
    expect(states({ method: "pickup", status: "accepted" })).toEqual(preparing);
    expect(states({ method: "pickup", status: "preparing" })).toEqual(preparing);

    const ready = [
      "Preparing your order:done",
      "Ready for pickup:current",
      "Picked up:upcoming",
    ];

    expect(states({ method: "pickup", status: "ready" })).toEqual(ready);
    expect(states({ method: "pickup", status: "awaiting_volunteer" })).toEqual(ready);

    const collected = [
      "Preparing your order:done",
      "Ready for pickup:done",
      "Picked up:current",
    ];

    expect(states({ method: "pickup", status: "volunteer_assigned" })).toEqual(collected);
    expect(states({ method: "pickup", status: "picked_up" })).toEqual(collected);
    expect(states({ method: "pickup", status: "delivered" })).toEqual(collected);
    expect(states({ method: "pickup", status: "completed" })).toEqual(collected);
  });

  it("maps every status of both methods to an existing step", () => {
    const deliveryStates = [
      "Preparing your order:current",
      "Heading your way:current",
      "Almost here!:current",
      "Delivered:current",
    ];
    const pickupStates = [
      "Preparing your order:current",
      "Ready for pickup:current",
      "Picked up:current",
    ];

    Object.values(REQUEST_STATUS)
      .filter(
        (status) =>
          status !== REQUEST_STATUS.CANCELLED && status !== REQUEST_STATUS.DECLINED,
      )
      .forEach((status) => {
        const delivery = states({ method: "delivery", status });
        const pickup = states({ method: "pickup", status });

        expect(deliveryStates).toContain(
          delivery.find((entry) => entry.endsWith(":current")),
        );
        expect(pickupStates).toContain(
          pickup.find((entry) => entry.endsWith(":current")),
        );
      });
  });

  it("lights the terminal step when an order is finished", () => {
    const delivered = recipientProgressSteps({ method: "delivery", status: "delivered" });

    expect(delivered).toHaveLength(4);
    expect(delivered.slice(0, -1).every((step) => step.state === "done")).toBe(true);
    expect(delivered.at(-1)).toEqual({
      key: "delivered",
      label: "Delivered",
      state: "current",
      complete: true,
    });

    // Completed deliveries land on the same terminal step.
    expect(
      recipientProgressSteps({ method: "delivery", status: "completed" }),
    ).toEqual(delivered);

    const completed = recipientProgressSteps({ method: "pickup", status: "completed" });

    expect(completed).toHaveLength(3);
    expect(completed.slice(0, -1).every((step) => step.state === "done")).toBe(true);
    expect(completed.at(-1)).toEqual({
      key: "picked-up",
      label: "Picked up",
      state: "current",
      complete: true,
    });
  });

  it("flags finished steps complete so the trackers can tick them", () => {
    const completes = (request) =>
      recipientProgressSteps(request).map((step) => step.complete);

    // A finished delivery ticks all four, terminal step included.
    expect(completes({ method: "delivery", status: "delivered" })).toEqual([
      true,
      true,
      true,
      true,
    ]);

    // Completed and picked-up pickups both finish on the terminal step.
    expect(completes({ method: "pickup", status: "completed" })).toEqual([
      true,
      true,
      true,
    ]);
    expect(completes({ method: "pickup", status: "picked_up" })).toEqual([
      true,
      true,
      true,
    ]);

    // Still preparing: nothing has finished, and the current step is not last.
    const preparing = recipientProgressSteps({
      method: "pickup",
      status: "preparing",
    });
    expect(preparing.map((step) => step.state)).toEqual([
      "current",
      "upcoming",
      "upcoming",
    ]);
    expect(preparing.map((step) => step.complete)).toEqual([false, false, false]);

    // Heading your way is mid-journey: current, but not the outcome yet.
    const heading = recipientProgressSteps({
      method: "delivery",
      status: "picked_up",
    });
    expect(heading[1]).toMatchObject({
      label: "Heading your way",
      state: "current",
      complete: false,
    });
    expect(heading.map((step) => step.complete)).toEqual([
      true,
      false,
      false,
      false,
    ]);

    // Almost here!: close to the dropoff, but the order has not landed.
    const almostThere = recipientProgressSteps(CLOSE_DELIVERY);
    expect(almostThere[2]).toMatchObject({
      label: "Almost here!",
      state: "current",
      complete: false,
    });
    expect(almostThere.map((step) => step.complete)).toEqual([
      true,
      true,
      false,
      false,
    ]);

    // A cancelled order is a dead end: only the first step happened, and the
    // added Cancelled step never reads as finished.
    expect(completes({ method: "delivery", status: "cancelled" })).toEqual([
      true,
      false,
      false,
      false,
      false,
    ]);
    expect(completes({ method: "pickup", status: "declined" })).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });

  it("closes cancelled and declined orders with a current Cancelled step", () => {
    // The cancelled branch keeps the whole delivery list, so no step disappears.
    ["cancelled", "declined"].forEach((status) => {
      expect(states({ method: "delivery", status })).toEqual([
        "Preparing your order:done",
        "Heading your way:upcoming",
        "Almost here!:upcoming",
        "Delivered:upcoming",
        "Cancelled:current",
      ]);
      expect(states({ method: "pickup", status })).toEqual([
        "Preparing your order:done",
        "Ready for pickup:upcoming",
        "Picked up:upcoming",
        "Cancelled:current",
      ]);
    });

    // A cancelled delivery that happens to be near the dropoff stays cancelled.
    expect(
      states({ ...CLOSE_DELIVERY, status: "cancelled" }).at(-1),
    ).toBe("Cancelled:current");
  });

  it("tolerates missing input", () => {
    expect(recipientProgressSteps(null)).toEqual([]);
    expect(states({ status: "mystery" })[0]).toBe(
      "Preparing your order:current",
    );
  });
});

describe("initialRequestMethod", () => {
  const WITH_WINDOW = { pickupStartTime: "2026-12-07T17:00" };
  const WITHOUT_WINDOW = { pickupStartTime: "  ", pickupEndTime: "" };

  it("preselects delivery when the toggle is on delivery", () => {
    expect(
      initialRequestMethod({
        mode: "delivery",
        listing: WITH_WINDOW,
        deliveryAllowed: true,
      }),
    ).toEqual({ method: REQUEST_METHOD.DELIVERY, note: "" });
  });

  it("preselects pickup when the toggle is on pickup", () => {
    expect(
      initialRequestMethod({
        mode: "pickup",
        listing: WITH_WINDOW,
        deliveryAllowed: true,
      }),
    ).toEqual({ method: REQUEST_METHOD.PICKUP, note: "" });
  });

  it("falls back to pickup and explains when delivery is impossible", () => {
    const choice = initialRequestMethod({
      mode: "delivery",
      listing: WITH_WINDOW,
      deliveryAllowed: false,
    });

    expect(choice.method).toBe(REQUEST_METHOD.PICKUP);
    expect(choice.note).toMatch(/delivery isn't available/i);
  });

  it("falls back to delivery when the listing has no pickup window", () => {
    const choice = initialRequestMethod({
      mode: "pickup",
      listing: WITHOUT_WINDOW,
      deliveryAllowed: true,
    });

    expect(choice.method).toBe(REQUEST_METHOD.DELIVERY);
    expect(choice.note).toMatch(/no pickup window/i);
  });

  it("stays on pickup when no method could be honoured", () => {
    const choice = initialRequestMethod({
      mode: "pickup",
      listing: WITHOUT_WINDOW,
      deliveryAllowed: false,
    });

    expect(choice.method).toBe(REQUEST_METHOD.PICKUP);
    expect(choice.note).toMatch(/no pickup window/i);
  });

  it("reads a pickup window from either end of the range", () => {
    expect(hasPickupWindow({ pickupEndTime: "2026-12-07T19:00" })).toBe(true);
    expect(hasPickupWindow({ pickupStartTime: "2026-12-07T17:00" })).toBe(true);
    expect(hasPickupWindow({})).toBe(false);
    expect(hasPickupWindow(undefined)).toBe(false);
  });
});
