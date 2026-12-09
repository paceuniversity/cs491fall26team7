import { beforeEach, describe, expect, it, vi } from "vitest";
import { doc, onSnapshot, runTransaction, where } from "firebase/firestore";
import {
  advanceBusinessStatus,
  cancelRequest,
  completePickupRequest,
  createFoodRequest,
  deliveryDocumentFor,
  respondToRequest,
  subscribeBusinessRequests,
  subscribeRecipientRequests,
} from "./requestService";
import { createNotification } from "../domain/notificationService";

vi.mock("../firebase", () => ({ db: {} }));

vi.mock("../domain/notificationService", () => ({
  createNotification: vi.fn(),
}));

vi.mock("firebase/firestore", () => ({
  collection: vi.fn((_db, name) => ({ __type: "collection", name })),
  doc: vi.fn((target, ...rest) => {
    if (rest.length === 0) {
      return {
        __type: "doc",
        collectionName: target?.name,
        id: `${target?.name}-generated`,
      };
    }
    const [collectionName, id] = rest;
    return { __type: "doc", collectionName, id };
  }),
  query: vi.fn((ref, ...constraints) => ({ __type: "query", ref, constraints })),
  where: vi.fn((field, operator, value) => ({ field, operator, value })),
  onSnapshot: vi.fn(),
  runTransaction: vi.fn(),
  serverTimestamp: vi.fn(() => "timestamp"),
}));

const PROFILE = {
  uid: "recipient-1",
  name: "Iris Park",
  email: "iris@example.test",
  eligibility: { status: "verified", eligibilityTypes: ["low-income"] },
};

const INELIGIBLE_PROFILE = {
  uid: "recipient-1",
  name: "Iris Park",
  email: "iris@example.test",
  eligibility: { status: "pending-review", eligibilityTypes: [] },
};

const LISTING = {
  id: "listing-1",
  status: "available",
  businessId: "business-1",
  businessName: "Green Leaf Cafe",
  foodName: "Prepared sandwiches",
  description: "Assorted sandwiches",
  quantity: 12,
  pickupStartTime: "2026-12-07T17:00",
  pickupEndTime: "2026-12-07T19:00",
  pickupAddress: "12 Main St",
  pickupArea: "10010",
  allergens: ["Wheat"],
  noAllergens: false,
  preparedDate: "2026-12-07",
  handlingNotes: "Keep refrigerated",
  image: "data:image/png;base64,abc",
};

const NOW = new Date("2026-12-07T17:30:00");

function mockTransaction(documents = {}) {
  const state = new Map(Object.entries(documents));
  const transaction = {
    get: vi.fn(async (ref) => {
      const stored = state.get(`${ref.collectionName}/${ref.id}`);
      return stored
        ? { exists: () => true, id: ref.id, data: () => ({ ...stored }) }
        : { exists: () => false, id: ref.id, data: () => ({}) };
    }),
    update: vi.fn(),
    set: vi.fn(),
  };

  runTransaction.mockImplementation(async (_db, callback) => callback(transaction));

  return transaction;
}

beforeEach(() => {
  vi.clearAllMocks();
  createNotification.mockResolvedValue(undefined);
});

describe("createFoodRequest", () => {
  it("reserves stock and writes exactly one request document", async () => {
    const transaction = mockTransaction({
      "foodListings/listing-1": { ...LISTING },
    });

    const request = await createFoodRequest(
      { profile: PROFILE, listing: LISTING, quantity: 2, method: "pickup" },
      { now: NOW },
    );

    expect(runTransaction).toHaveBeenCalledTimes(1);
    expect(transaction.update).toHaveBeenCalledTimes(1);
    expect(transaction.update.mock.calls[0][0]).toMatchObject({
      collectionName: "foodListings",
      id: "listing-1",
    });
    expect(transaction.update.mock.calls[0][1]).toEqual({
      quantity: 10,
      updatedAt: "timestamp",
      lastReservationId: "foodRequests-generated",
    });

    expect(transaction.set).toHaveBeenCalledTimes(1);
    const [requestRef, written] = transaction.set.mock.calls[0];
    expect(requestRef).toMatchObject({
      collectionName: "foodRequests",
      id: "foodRequests-generated",
    });
    // The listing must name the request that justified the decrement, so security
    // rules can tie the two writes together.
    expect(transaction.update.mock.calls[0][1].lastReservationId).toBe(
      requestRef.id,
    );
    expect(written).toMatchObject({
      recipientId: "recipient-1",
      recipientName: "Iris Park",
      listingId: "listing-1",
      businessId: "business-1",
      foodName: "Prepared sandwiches",
      quantity: 2,
      method: "pickup",
      status: "pending",
      source: "replate",
      image: "data:image/png;base64,abc",
      createdAt: "timestamp",
      updatedAt: "timestamp",
    });
    expect(written).not.toHaveProperty("deliveryAddress");

    expect(request).toMatchObject({
      id: "foodRequests-generated",
      quantity: 2,
      status: "pending",
      image: "data:image/png;base64,abc",
    });
    expect(createNotification).not.toHaveBeenCalled();
  });

  it("rejects every method for an unverified recipient before any write", async () => {
    const unverifiedProfiles = [
      INELIGIBLE_PROFILE,
      { ...PROFILE, eligibility: { status: "not-eligible", eligibilityTypes: [] } },
      { uid: "recipient-1", name: "Iris Park" },
    ];

    for (const profile of unverifiedProfiles) {
      for (const method of ["pickup", "delivery"]) {
        await expect(
          createFoodRequest(
            {
              profile,
              listing: LISTING,
              quantity: 1,
              method,
              deliveryAddress: "5 Pine St",
            },
            { now: NOW },
          ),
        ).rejects.toThrow(/eligibility/i);
      }
    }

    expect(runTransaction).not.toHaveBeenCalled();
  });

  it("rejects free delivery without a saved or typed address", async () => {
    await expect(
      createFoodRequest(
        { profile: PROFILE, listing: LISTING, quantity: 1, method: "delivery" },
        { now: NOW },
      ),
    ).rejects.toThrow("Add a delivery address before requesting free delivery.");

    await expect(
      createFoodRequest(
        {
          profile: PROFILE,
          listing: LISTING,
          quantity: 1,
          method: "delivery",
          deliveryAddress: "   ",
        },
        { now: NOW },
      ),
    ).rejects.toThrow("Add a delivery address before requesting free delivery.");

    expect(runTransaction).not.toHaveBeenCalled();
  });

  it("rejects delivery for a recipient who is not verified, before any write", async () => {
    mockTransaction({ "foodListings/listing-1": { ...LISTING } });

    const failure = await createFoodRequest(
      {
        profile: INELIGIBLE_PROFILE,
        listing: LISTING,
        quantity: 1,
        method: "delivery",
        deliveryAddress: "5 Pine St",
      },
      { now: NOW },
    ).catch((error) => error);

    expect(failure.message).toBe(
      "Your eligibility is still under review. You'll be able to request food once it's verified.",
    );
    expect(failure.details).toEqual({ eligibilityStatus: "pending-review" });

    expect(runTransaction).not.toHaveBeenCalled();
  });

  it("accepts pickup and delivery from a verified recipient", async () => {
    mockTransaction({ "foodListings/listing-1": { ...LISTING } });
    const pickup = await createFoodRequest(
      { profile: PROFILE, listing: LISTING, quantity: 1, method: "pickup" },
      { now: NOW },
    );
    expect(pickup.status).toBe("pending");

    mockTransaction({ "foodListings/listing-1": { ...LISTING } });
    const delivery = await createFoodRequest(
      {
        profile: PROFILE,
        listing: LISTING,
        quantity: 1,
        method: "delivery",
        deliveryAddress: "5 Pine St",
      },
      { now: NOW },
    );
    expect(delivery.method).toBe("delivery");
    expect(runTransaction).toHaveBeenCalledTimes(2);
  });

  it("rejects when the listing is gone, unavailable or expired", async () => {
    mockTransaction({});
    await expect(
      createFoodRequest(
        { profile: PROFILE, listing: LISTING, quantity: 1 },
        { now: NOW },
      ),
    ).rejects.toThrow("This listing is no longer available.");

    mockTransaction({ "foodListings/listing-1": { ...LISTING, status: "claimed" } });
    await expect(
      createFoodRequest(
        { profile: PROFILE, listing: LISTING, quantity: 1 },
        { now: NOW },
      ),
    ).rejects.toThrow("This listing is no longer available.");

    const expired = mockTransaction({ "foodListings/listing-1": { ...LISTING } });
    await expect(
      createFoodRequest(
        { profile: PROFILE, listing: LISTING, quantity: 1 },
        { now: new Date("2026-12-08T00:00:00") },
      ),
    ).rejects.toThrow("The pickup window for this listing has ended.");
    expect(expired.update).not.toHaveBeenCalled();
    expect(expired.set).not.toHaveBeenCalled();
  });

  it("rejects overselling when the re-read shows less stock", async () => {
    const transaction = mockTransaction({
      "foodListings/listing-1": { ...LISTING, quantity: 1 },
    });

    await expect(
      createFoodRequest(
        { profile: PROFILE, listing: LISTING, quantity: 2 },
        { now: NOW },
      ),
    ).rejects.toThrow("Only 1 servings are available.");

    expect(transaction.update).not.toHaveBeenCalled();
    expect(transaction.set).not.toHaveBeenCalled();
  });

  it("names a distinct reservation on every sequential request", async () => {
    const originalDoc = doc.getMockImplementation();
    let generated = 0;
    doc.mockImplementation((target, ...rest) => {
      if (rest.length === 0) {
        generated += 1;
        return {
          __type: "doc",
          collectionName: target?.name,
          id: `request-seq-${generated}`,
        };
      }
      const [collectionName, id] = rest;
      return { __type: "doc", collectionName, id };
    });

    try {
      const first = mockTransaction({
        "foodListings/listing-1": { ...LISTING },
      });
      await createFoodRequest(
        { profile: PROFILE, listing: LISTING, quantity: 2 },
        { now: NOW },
      );

      const second = mockTransaction({
        "foodListings/listing-1": { ...LISTING, quantity: 10 },
      });
      await createFoodRequest(
        { profile: PROFILE, listing: { ...LISTING, quantity: 10 }, quantity: 2 },
        { now: NOW },
      );

      expect(first.update.mock.calls[0][1]).toEqual({
        quantity: 10,
        updatedAt: "timestamp",
        lastReservationId: "request-seq-1",
      });
      expect(first.set.mock.calls[0][0].id).toBe("request-seq-1");

      expect(second.update.mock.calls[0][1]).toEqual({
        quantity: 8,
        updatedAt: "timestamp",
        lastReservationId: "request-seq-2",
      });
      expect(second.set.mock.calls[0][0].id).toBe("request-seq-2");
    } finally {
      doc.mockImplementation(originalDoc);
    }
  });
});

describe("respondToRequest", () => {
  const PENDING_REQUEST = {
    id: "request-1",
    businessId: "business-1",
    recipientId: "recipient-1",
    status: "pending",
  };

  it("accepts a pending request and notifies the recipient", async () => {
    const transaction = mockTransaction({
      "foodRequests/request-1": { ...PENDING_REQUEST },
    });

    const updated = await respondToRequest("request-1", "business-1", "accepted");

    expect(transaction.update).toHaveBeenCalledWith(
      expect.objectContaining({ collectionName: "foodRequests", id: "request-1" }),
      {
        status: "accepted",
        respondedAt: "timestamp",
        updatedAt: "timestamp",
      },
    );
    expect(updated.status).toBe("accepted");
    expect(createNotification).toHaveBeenCalledWith(
      "recipient-1",
      "request-1",
      "accepted",
    );
  });

  it("declines a pending request", async () => {
    mockTransaction({ "foodRequests/request-1": { ...PENDING_REQUEST } });

    await respondToRequest("request-1", "business-1", "declined");

    expect(createNotification).toHaveBeenCalledWith(
      "recipient-1",
      "request-1",
      "declined",
    );
  });

  it("refuses another business's request without writing", async () => {
    const transaction = mockTransaction({
      "foodRequests/request-1": { ...PENDING_REQUEST },
    });

    await expect(
      respondToRequest("request-1", "business-2", "accepted"),
    ).rejects.toThrow("This request belongs to another business.");
    expect(transaction.update).not.toHaveBeenCalled();
    expect(createNotification).not.toHaveBeenCalled();
  });

  it("refuses to re-handle a request that already moved on", async () => {
    const transaction = mockTransaction({
      "foodRequests/request-1": { ...PENDING_REQUEST, status: "accepted" },
    });

    await expect(
      respondToRequest("request-1", "business-1", "declined"),
    ).rejects.toThrow("This request has already been handled.");
    expect(transaction.update).not.toHaveBeenCalled();
  });
});

describe("advanceBusinessStatus", () => {
  const ACCEPTED_DELIVERY = {
    id: "request-2",
    businessId: "business-1",
    recipientId: "recipient-1",
    recipientName: "Iris Park",
    status: "preparing",
    method: "delivery",
    foodName: "Prepared sandwiches",
    quantity: 2,
    businessName: "Green Leaf Cafe",
    pickupAddress: "12 Main St",
    pickupArea: "10010",
    pickupStartTime: "2026-12-07T17:00",
    pickupEndTime: "2026-12-07T19:00",
    description: "Assorted sandwiches",
    deliveryAddress: "5 Pine St",
    deliveryArea: "11211",
    pickupLocation: { latitude: 40.7411, longitude: -73.9897 },
    deliveryLocation: { latitude: 40.71, longitude: -73.95 },
  };

  it("creates one delivery request and awaits a volunteer for delivery orders", async () => {
    const transaction = mockTransaction({
      "foodRequests/request-2": { ...ACCEPTED_DELIVERY },
    });

    const updated = await advanceBusinessStatus("request-2", "business-1", "ready");

    expect(transaction.update).toHaveBeenCalledWith(
      expect.objectContaining({ id: "request-2" }),
      { status: "awaiting_volunteer", readyAt: "timestamp", updatedAt: "timestamp" },
    );

    expect(transaction.set).toHaveBeenCalledTimes(1);
    const [deliveryRef, delivery] = transaction.set.mock.calls[0];
    expect(deliveryRef).toMatchObject({
      collectionName: "deliveryRequests",
      id: "deliveryRequests-generated",
    });
    expect(delivery).toMatchObject({
      status: "available",
      volunteerId: null,
      requestId: "request-2",
      recipientId: "recipient-1",
      recipientName: "Iris Park",
      foodSummary: "Prepared sandwiches",
      quantity: 2,
      businessName: "Green Leaf Cafe",
      businessId: "business-1",
      pickupAddress: "12 Main St",
      pickupArea: "10010",
      pickupWindowStart: "2026-12-07T17:00",
      pickupWindowEnd: "2026-12-07T19:00",
      description: "Assorted sandwiches",
      deliveryAddress: "5 Pine St",
      deliveryArea: "11211",
      pickupLocation: { latitude: 40.7411, longitude: -73.9897 },
      deliveryLocation: { latitude: 40.71, longitude: -73.95 },
      createdAt: "timestamp",
      updatedAt: "timestamp",
    });

    expect(updated).toMatchObject({
      status: "awaiting_volunteer",
      deliveryId: "deliveryRequests-generated",
    });

    expect(createNotification).toHaveBeenCalledTimes(1);
    expect(createNotification).toHaveBeenCalledWith(
      "recipient-1",
      "request-2",
      "awaiting_volunteer",
      { dedupeKey: "request-2_awaiting_volunteer" },
    );
  });

  it("carries the food photo onto the delivery document", async () => {
    const transaction = mockTransaction({
      "foodRequests/request-2": {
        ...ACCEPTED_DELIVERY,
        image: "data:image/png;base64,abc",
      },
    });

    await advanceBusinessStatus("request-2", "business-1", "ready");

    const [, delivery] = transaction.set.mock.calls[0];
    expect(delivery.image).toBe("data:image/png;base64,abc");
  });

  it("adds no photo key when the request has no image", async () => {
    const transaction = mockTransaction({
      "foodRequests/request-2": { ...ACCEPTED_DELIVERY },
    });

    await advanceBusinessStatus("request-2", "business-1", "ready");

    const [, delivery] = transaction.set.mock.calls[0];
    expect(delivery).not.toHaveProperty("image");
  });

  it("defaults the business link when the request has no businessId", () => {
    const delivery = deliveryDocumentFor("request-2", {
      ...ACCEPTED_DELIVERY,
      businessId: undefined,
    });

    expect(delivery.businessId).toBe("");
  });

  it("keeps a pickup request ready and creates no delivery document", async () => {
    const transaction = mockTransaction({
      "foodRequests/request-3": {
        ...ACCEPTED_DELIVERY,
        id: "request-3",
        method: "pickup",
      },
    });

    const updated = await advanceBusinessStatus("request-3", "business-1", "ready");

    expect(transaction.update).toHaveBeenCalledWith(
      expect.objectContaining({ id: "request-3" }),
      { status: "ready", readyAt: "timestamp", updatedAt: "timestamp" },
    );
    expect(transaction.set).not.toHaveBeenCalled();
    expect(updated.status).toBe("ready");
    expect(updated).not.toHaveProperty("deliveryId");
    expect(createNotification).toHaveBeenCalledWith(
      "recipient-1",
      "request-3",
      "ready",
    );
  });

  it("never notifies awaiting_volunteer twice for the same request", async () => {
    mockTransaction({
      "foodRequests/request-6": {
        ...ACCEPTED_DELIVERY,
        id: "request-6",
      },
    });

    await advanceBusinessStatus("request-6", "business-1", "ready");

    // The first advance persisted awaiting_volunteer, so the retry sees it.
    mockTransaction({
      "foodRequests/request-6": {
        ...ACCEPTED_DELIVERY,
        id: "request-6",
        status: "awaiting_volunteer",
      },
    });

    await expect(
      advanceBusinessStatus("request-6", "business-1", "ready"),
    ).rejects.toThrow("This request cannot move to that status.");

    expect(createNotification).toHaveBeenCalledTimes(1);
    expect(createNotification.mock.calls[0][2]).toBe("awaiting_volunteer");
    expect(createNotification.mock.calls[0][3]).toEqual({
      dedupeKey: "request-6_awaiting_volunteer",
    });
  });

  it("stamps preparing and enforces the transition table", async () => {
    const transaction = mockTransaction({
      "foodRequests/request-4": {
        ...ACCEPTED_DELIVERY,
        id: "request-4",
        status: "accepted",
      },
    });

    await advanceBusinessStatus("request-4", "business-1", "preparing");
    expect(transaction.update).toHaveBeenCalledWith(
      expect.objectContaining({ id: "request-4" }),
      { status: "preparing", preparingAt: "timestamp", updatedAt: "timestamp" },
    );

    await expect(
      advanceBusinessStatus("request-4", "business-1", "ready"),
    ).rejects.toThrow("This request cannot move to that status.");
  });
});

describe("completePickupRequest", () => {
  it("completes a ready pickup request", async () => {
    const transaction = mockTransaction({
      "foodRequests/request-5": {
        id: "request-5",
        businessId: "business-1",
        recipientId: "recipient-1",
        status: "ready",
        method: "pickup",
      },
    });

    const updated = await completePickupRequest("request-5", "business-1");

    expect(updated.status).toBe("completed");
    expect(transaction.update).toHaveBeenCalledWith(
      expect.objectContaining({ id: "request-5" }),
      { status: "completed", completedAt: "timestamp", updatedAt: "timestamp" },
    );
    expect(createNotification).toHaveBeenCalledWith(
      "recipient-1",
      "request-5",
      "completed",
    );
  });

  it("refuses requests that are not a ready pickup", async () => {
    const transaction = mockTransaction({
      "foodRequests/request-6": {
        id: "request-6",
        businessId: "business-1",
        status: "ready",
        method: "delivery",
      },
    });

    await expect(
      completePickupRequest("request-6", "business-1"),
    ).rejects.toThrow("Only a ready pickup request can be completed.");
    expect(transaction.update).not.toHaveBeenCalled();
  });
});

describe("cancelRequest", () => {
  it("returns the reserved servings and names the request in the listing", async () => {
    const transaction = mockTransaction({
      "foodRequests/request-7": {
        id: "request-7",
        recipientId: "recipient-1",
        listingId: "listing-1",
        status: "accepted",
        quantity: 2,
      },
      "foodListings/listing-1": { quantity: 8 },
    });

    const updated = await cancelRequest("request-7", "recipient-1");

    expect(transaction.get).toHaveBeenCalledTimes(2);
    expect(transaction.update).toHaveBeenCalledTimes(2);
    expect(transaction.update.mock.calls[0]).toEqual([
      expect.objectContaining({ collectionName: "foodListings", id: "listing-1" }),
      { quantity: 10, updatedAt: "timestamp", lastRestorationId: "request-7" },
    ]);
    expect(transaction.update.mock.calls[1]).toEqual([
      expect.objectContaining({ collectionName: "foodRequests", id: "request-7" }),
      { status: "cancelled", cancelledAt: "timestamp", updatedAt: "timestamp" },
    ]);
    expect(updated).toMatchObject({
      id: "request-7",
      status: "cancelled",
      quantity: 2,
    });
  });

  it("refuses to cancel when the listing is gone", async () => {
    const transaction = mockTransaction({
      "foodRequests/request-9": {
        id: "request-9",
        recipientId: "recipient-1",
        listingId: "listing-gone",
        status: "pending",
        quantity: 3,
      },
    });

    const failure = await cancelRequest("request-9", "recipient-1").catch(
      (error) => error,
    );

    expect(failure.message).toBe(
      "This listing is no longer available, so this request can't be cancelled.",
    );
    expect(failure.details).toEqual({ code: "listing-missing" });
    expect(transaction.update).not.toHaveBeenCalled();
  });

  it("refuses another recipient's request or one already too far along", async () => {
    const transaction = mockTransaction({
      "foodRequests/request-8": {
        id: "request-8",
        recipientId: "recipient-1",
        listingId: "listing-1",
        status: "ready",
        quantity: 1,
      },
      "foodListings/listing-1": { quantity: 8 },
    });

    await expect(cancelRequest("request-8", "recipient-2")).rejects.toThrow(
      "This request belongs to another recipient.",
    );
    await expect(cancelRequest("request-8", "recipient-1")).rejects.toThrow(
      "This request can no longer be cancelled.",
    );
    expect(transaction.update).not.toHaveBeenCalled();
  });

  it("keeps stock consistent across reserve, cancel and reserve again", async () => {
    let stock = 10;

    const reserve = mockTransaction({
      "foodListings/listing-1": { ...LISTING, quantity: stock },
    });
    await createFoodRequest(
      { profile: PROFILE, listing: LISTING, quantity: 4 },
      { now: NOW },
    );
    expect(reserve.update.mock.calls[0][1]).toEqual({
      quantity: 6,
      updatedAt: "timestamp",
      lastReservationId: "foodRequests-generated",
    });
    stock = 6;

    const cancel = mockTransaction({
      "foodRequests/request-10": {
        id: "request-10",
        recipientId: "recipient-1",
        listingId: "listing-1",
        status: "pending",
        quantity: 4,
      },
      "foodListings/listing-1": { ...LISTING, quantity: stock },
    });
    await cancelRequest("request-10", "recipient-1");
    expect(cancel.update.mock.calls[0][1]).toEqual({
      quantity: 10,
      updatedAt: "timestamp",
      lastRestorationId: "request-10",
    });
    stock = 10;

    const reserveAgain = mockTransaction({
      "foodListings/listing-1": { ...LISTING, quantity: stock },
    });
    await createFoodRequest(
      { profile: PROFILE, listing: { ...LISTING, quantity: stock }, quantity: 3 },
      { now: NOW },
    );
    expect(reserveAgain.update.mock.calls[0][1]).toEqual({
      quantity: 7,
      updatedAt: "timestamp",
      lastReservationId: "foodRequests-generated",
    });
  });
});

describe("subscriptions", () => {
  it("scopes recipient requests and unsubscribes", () => {
    const unsubscribe = vi.fn();
    onSnapshot.mockReturnValue(unsubscribe);
    const onNext = vi.fn();

    const stop = subscribeRecipientRequests("recipient-1", onNext);

    expect(where).toHaveBeenCalledWith("recipientId", "==", "recipient-1");
    expect(stop).toBe(unsubscribe);
  });

  it("scopes business requests and sorts newest first", () => {
    const unsubscribe = vi.fn();
    onSnapshot.mockImplementation((_query, next) => {
      next({
        docs: [
          { id: "old", data: () => ({ createdAt: 100 }) },
          { id: "new", data: () => ({ createdAt: 300 }) },
        ],
      });
      return unsubscribe;
    });
    const onNext = vi.fn();

    subscribeBusinessRequests("business-1", onNext);

    expect(where).toHaveBeenCalledWith("businessId", "==", "business-1");
    expect(onNext).toHaveBeenCalledWith([
      { id: "new", createdAt: 300 },
      { id: "old", createdAt: 100 },
    ]);
  });

  it("does nothing without an id", () => {
    expect(typeof subscribeRecipientRequests("", vi.fn())).toBe("function");
    expect(onSnapshot).not.toHaveBeenCalled();
  });
});
