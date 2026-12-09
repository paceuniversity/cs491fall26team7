import { beforeEach, describe, expect, it, vi } from "vitest";
import { collection, getDocs, onSnapshot, runTransaction, where } from "firebase/firestore";
import {
  acceptDeliveryRequest,
  getAssignedDeliveries,
  getAvailableDeliveryOpportunities,
  getCompletedDeliveries,
  shareVolunteerLocation,
  subscribeBusinessDeliveries,
  updateDeliveryStatus,
} from "./deliveryService";

vi.mock("../firebase", () => ({ db: {} }));

vi.mock("firebase/firestore", () => ({
  collection: vi.fn((_db, name) => ({ __type: "collection", name })),
  doc: vi.fn((_db, collectionName, id) => ({ __type: "doc", collectionName, id })),
  getDocs: vi.fn(),
  onSnapshot: vi.fn(),
  query: vi.fn((ref, ...constraints) => ({ __type: "query", ref, constraints })),
  runTransaction: vi.fn(),
  serverTimestamp: vi.fn(() => "timestamp"),
  where: vi.fn((field, operator, value) => ({ field, operator, value })),
}));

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

function docsSnapshot(documents) {
  return {
    docs: documents.map((document) => ({
      id: document.id,
      data: () => {
        const { id, ...rest } = document;
        void id;
        return rest;
      },
    })),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("acceptDeliveryRequest", () => {
  const AVAILABLE_DELIVERY = {
    status: "available",
    foodSummary: "Prepared sandwiches",
    pickupArea: "10010",
  };

  it("accepts an available delivery, records the volunteer name and syncs the parent", async () => {
    const transaction = mockTransaction({
      "deliveryRequests/delivery-1": { ...AVAILABLE_DELIVERY, requestId: "request-1" },
      "foodRequests/request-1": { status: "awaiting_volunteer" },
    });

    const accepted = await acceptDeliveryRequest("delivery-1", "volunteer-1", {
      volunteerName: "Maya Chen",
    });

    expect(transaction.update).toHaveBeenCalledTimes(2);
    expect(transaction.update.mock.calls[0]).toEqual([
      expect.objectContaining({ collectionName: "deliveryRequests", id: "delivery-1" }),
      {
        status: "accepted",
        volunteerId: "volunteer-1",
        volunteerName: "Maya Chen",
        acceptedAt: "timestamp",
        updatedAt: "timestamp",
      },
    ]);
    expect(transaction.update.mock.calls[1]).toEqual([
      expect.objectContaining({ collectionName: "foodRequests", id: "request-1" }),
      {
        status: "volunteer_assigned",
        volunteerId: "volunteer-1",
        volunteerName: "Maya Chen",
        deliveryRequestId: "delivery-1",
        updatedAt: "timestamp",
      },
    ]);
    expect(accepted).toMatchObject({
      id: "delivery-1",
      status: "accepted",
      volunteerId: "volunteer-1",
      volunteerName: "Maya Chen",
    });
  });

  it("accepts a plain string name and defaults to an empty one", async () => {
    const transaction = mockTransaction({
      "deliveryRequests/delivery-1": { ...AVAILABLE_DELIVERY },
    });

    await acceptDeliveryRequest("delivery-1", "volunteer-1", "  Robin Diaz  ");
    expect(transaction.update.mock.calls[0][1]).toMatchObject({
      volunteerName: "Robin Diaz",
    });

    transaction.update.mockClear();
    await acceptDeliveryRequest("delivery-1", "volunteer-1");
    expect(transaction.update.mock.calls[0][1]).toMatchObject({
      volunteerName: "",
    });
  });

  it("leaves standalone deliveries alone", async () => {
    const transaction = mockTransaction({
      "deliveryRequests/delivery-2": { ...AVAILABLE_DELIVERY },
    });

    await acceptDeliveryRequest("delivery-2", "volunteer-1", {
      volunteerName: "Maya Chen",
    });

    expect(transaction.update).toHaveBeenCalledTimes(1);
    expect(transaction.update.mock.calls[0][0]).toMatchObject({
      collectionName: "deliveryRequests",
      id: "delivery-2",
    });
    expect(transaction.update.mock.calls[0][1]).toMatchObject({
      volunteerName: "Maya Chen",
    });
    expect(transaction.update).not.toHaveBeenCalledWith(
      expect.objectContaining({ collectionName: "foodRequests" }),
      expect.anything(),
    );
  });

  it("ignores a parent request that no longer exists", async () => {
    const transaction = mockTransaction({
      "deliveryRequests/delivery-3": { ...AVAILABLE_DELIVERY, requestId: "gone" },
    });

    await acceptDeliveryRequest("delivery-3", "volunteer-1");

    expect(transaction.update).toHaveBeenCalledTimes(1);
  });

  it("cannot accept twice", async () => {
    const transaction = mockTransaction({
      "deliveryRequests/delivery-1": {
        ...AVAILABLE_DELIVERY,
        status: "accepted",
        requestId: "request-1",
      },
    });

    await expect(
      acceptDeliveryRequest("delivery-1", "volunteer-1"),
    ).rejects.toThrow("This delivery has already been accepted.");
    expect(transaction.update).not.toHaveBeenCalled();
  });

  it("refuses a missing delivery", async () => {
    const transaction = mockTransaction({});

    await expect(
      acceptDeliveryRequest("missing", "volunteer-1"),
    ).rejects.toThrow("This delivery request no longer exists.");
    expect(transaction.update).not.toHaveBeenCalled();
  });
});

describe("updateDeliveryStatus", () => {
  it("marks a delivery picked up and syncs the request", async () => {
    const transaction = mockTransaction({
      "deliveryRequests/delivery-4": {
        status: "accepted",
        volunteerId: "volunteer-1",
        requestId: "request-4",
      },
      "foodRequests/request-4": { status: "volunteer_assigned" },
    });

    const updated = await updateDeliveryStatus(
      "delivery-4",
      "volunteer-1",
      "picked-up",
    );

    expect(transaction.update.mock.calls[0]).toEqual([
      expect.objectContaining({ id: "delivery-4" }),
      { status: "picked-up", pickedUpAt: "timestamp", updatedAt: "timestamp" },
    ]);
    expect(transaction.update.mock.calls[1]).toEqual([
      expect.objectContaining({ collectionName: "foodRequests", id: "request-4" }),
      {
        status: "picked_up",
        volunteerId: "volunteer-1",
        deliveryRequestId: "delivery-4",
        updatedAt: "timestamp",
      },
    ]);
    expect(updated.status).toBe("picked-up");
  });

  it("marks a delivery delivered and syncs the request", async () => {
    const transaction = mockTransaction({
      "deliveryRequests/delivery-5": {
        status: "picked-up",
        volunteerId: "volunteer-1",
        requestId: "request-5",
      },
      "foodRequests/request-5": { status: "picked_up" },
    });

    await updateDeliveryStatus("delivery-5", "volunteer-1", "delivered");

    expect(transaction.update.mock.calls[0][1]).toEqual({
      status: "delivered",
      deliveredAt: "timestamp",
      updatedAt: "timestamp",
    });
    expect(transaction.update.mock.calls[1][1]).toEqual({
      status: "delivered",
      volunteerId: "volunteer-1",
      deliveryRequestId: "delivery-5",
      updatedAt: "timestamp",
    });
  });

  it("leaves standalone deliveries alone", async () => {
    const transaction = mockTransaction({
      "deliveryRequests/delivery-6": {
        status: "accepted",
        volunteerId: "volunteer-1",
      },
    });

    await updateDeliveryStatus("delivery-6", "volunteer-1", "picked-up");

    expect(transaction.update).toHaveBeenCalledTimes(1);
    expect(transaction.update).not.toHaveBeenCalledWith(
      expect.objectContaining({ collectionName: "foodRequests" }),
      expect.anything(),
    );
  });

  it("refuses volunteers who are not assigned", async () => {
    const transaction = mockTransaction({
      "deliveryRequests/delivery-7": {
        status: "accepted",
        volunteerId: "volunteer-2",
      },
    });

    await expect(
      updateDeliveryStatus("delivery-7", "volunteer-1", "picked-up"),
    ).rejects.toThrow("Only the assigned volunteer can update this delivery.");
    expect(transaction.update).not.toHaveBeenCalled();
  });

  it("refuses out-of-order status changes", async () => {
    const transaction = mockTransaction({
      "deliveryRequests/delivery-8": {
        status: "accepted",
        volunteerId: "volunteer-1",
      },
    });

    await expect(
      updateDeliveryStatus("delivery-8", "volunteer-1", "delivered"),
    ).rejects.toThrow("This delivery status cannot be updated in that order.");
    expect(transaction.update).not.toHaveBeenCalled();
  });
});

describe("delivery listings", () => {
  it("filters available deliveries by area and sorts by pickup time", async () => {
    getDocs.mockResolvedValue(
      docsSnapshot([
        { id: "late", status: "available", pickupArea: "10010", pickupWindowStart: "2026-12-07T19:00" },
        { id: "early", status: "available", pickupArea: "10010", pickupWindowStart: "2026-12-07T17:00" },
        { id: "elsewhere", status: "available", pickupArea: "90210", pickupWindowStart: "2026-12-07T16:00" },
      ]),
    );

    const available = await getAvailableDeliveryOpportunities("10010");

    expect(where).toHaveBeenCalledWith("status", "==", "available");
    expect(available.map((delivery) => delivery.id)).toEqual(["early", "late"]);
  });

  it("keeps only active assignments for the volunteer", async () => {
    getDocs.mockResolvedValue(
      docsSnapshot([
        { id: "accepted", status: "accepted", volunteerId: "volunteer-1", pickupWindowStart: "2026-12-07T18:00" },
        { id: "picked-up", status: "picked-up", volunteerId: "volunteer-1", pickupWindowStart: "2026-12-07T17:00" },
        { id: "delivered", status: "delivered", volunteerId: "volunteer-1" },
      ]),
    );

    const assigned = await getAssignedDeliveries("volunteer-1");

    expect(where).toHaveBeenCalledWith("volunteerId", "==", "volunteer-1");
    expect(assigned.map((delivery) => delivery.id)).toEqual(["picked-up", "accepted"]);
  });

  it("returns completed deliveries newest first and no-ops without an id", async () => {
    getDocs.mockResolvedValue(
      docsSnapshot([
        { id: "older", status: "delivered", deliveredAt: 100 },
        { id: "newer", status: "delivered", deliveredAt: 200 },
      ]),
    );

    const completed = await getCompletedDeliveries("volunteer-1");
    expect(completed.map((delivery) => delivery.id)).toEqual(["newer", "older"]);

    await expect(getAssignedDeliveries("")).resolves.toEqual([]);
    await expect(getCompletedDeliveries("")).resolves.toEqual([]);
  });
});

describe("shareVolunteerLocation", () => {
  const FIX = { latitude: 40.73, longitude: -73.97 };
  const IN_PROGRESS = {
    status: "accepted",
    volunteerId: "volunteer-1",
    requestId: "request-1",
  };

  it("writes the location on the delivery and the parent request", async () => {
    const transaction = mockTransaction({
      "deliveryRequests/delivery-1": { ...IN_PROGRESS },
      "foodRequests/request-1": { status: "volunteer_assigned" },
    });

    const shared = await shareVolunteerLocation("delivery-1", "volunteer-1", FIX);

    expect(transaction.update).toHaveBeenCalledTimes(2);
    expect(transaction.update.mock.calls[0]).toEqual([
      expect.objectContaining({ collectionName: "deliveryRequests", id: "delivery-1" }),
      {
        volunteerLocation: {
          latitude: 40.73,
          longitude: -73.97,
          updatedAt: "timestamp",
        },
        updatedAt: "timestamp",
      },
    ]);
    expect(transaction.update.mock.calls[1]).toEqual([
      expect.objectContaining({ collectionName: "foodRequests", id: "request-1" }),
      {
        volunteerLocation: {
          latitude: 40.73,
          longitude: -73.97,
          updatedAt: "timestamp",
        },
        updatedAt: "timestamp",
      },
    ]);
    expect(shared.volunteerLocation).toMatchObject(FIX);
  });

  it("skips the parent write when the delivery has no requestId", async () => {
    const transaction = mockTransaction({
      "deliveryRequests/delivery-2": { ...IN_PROGRESS, requestId: undefined },
    });

    await shareVolunteerLocation("delivery-2", "volunteer-1", FIX);

    expect(transaction.update).toHaveBeenCalledTimes(1);
    expect(transaction.update.mock.calls[0][0]).toMatchObject({
      collectionName: "deliveryRequests",
    });
  });

  it("refuses another volunteer's delivery without writing", async () => {
    const transaction = mockTransaction({
      "deliveryRequests/delivery-1": { ...IN_PROGRESS },
    });

    await expect(
      shareVolunteerLocation("delivery-1", "volunteer-2", FIX),
    ).rejects.toThrow("Only the assigned volunteer can share this location.");
    expect(transaction.update).not.toHaveBeenCalled();
  });

  it("refuses a delivery that is not in progress", async () => {
    const transaction = mockTransaction({
      "deliveryRequests/delivery-3": {
        ...IN_PROGRESS,
        status: "delivered",
      },
    });

    await expect(
      shareVolunteerLocation("delivery-3", "volunteer-1", FIX),
    ).rejects.toThrow("This delivery is not in progress.");
    expect(transaction.update).not.toHaveBeenCalled();
  });

  it("rejects invalid coordinates before any transaction", async () => {
    mockTransaction({});

    await expect(
      shareVolunteerLocation("delivery-1", "volunteer-1", {
        latitude: 40.73,
        longitude: Number.NaN,
      }),
    ).rejects.toThrow("A valid location is required.");
    await expect(
      shareVolunteerLocation("delivery-1", "volunteer-1", {}),
    ).rejects.toThrow("A valid location is required.");
    expect(runTransaction).not.toHaveBeenCalled();
  });
});
describe("subscribeBusinessDeliveries", () => {
  it("watches the business's deliveries with one equality filter", () => {
    onSnapshot.mockReturnValue(vi.fn());

    subscribeBusinessDeliveries("business-1", vi.fn(), vi.fn());

    expect(collection).toHaveBeenCalledWith(expect.anything(), "deliveryRequests");
    expect(where).toHaveBeenCalledTimes(1);
    expect(where).toHaveBeenCalledWith("businessId", "==", "business-1");
    expect(onSnapshot).toHaveBeenCalledTimes(1);
  });

  it("maps the rows and sorts them newest first by updatedAt", () => {
    onSnapshot.mockReturnValue(vi.fn());
    const onNext = vi.fn();

    subscribeBusinessDeliveries("business-1", onNext, vi.fn());

    const snapshot = docsSnapshot([
      {
        id: "d-old",
        businessId: "business-1",
        status: "accepted",
        updatedAt: 1_000,
        foodSummary: "Prepared sandwiches",
      },
      {
        id: "d-new",
        businessId: "business-1",
        status: "picked-up",
        updatedAt: 2_000,
        foodSummary: "Prepared sandwiches",
      },
    ]);

    onSnapshot.mock.calls[0][1](snapshot);

    const [deliveries] = onNext.mock.calls[0];
    expect(deliveries.map((delivery) => delivery.id)).toEqual(["d-new", "d-old"]);
    expect(deliveries[0]).toMatchObject({
      id: "d-new",
      businessId: "business-1",
      status: "picked-up",
      updatedAt: 2_000,
      foodSummary: "Prepared sandwiches",
    });
    expect(deliveries[1]).toMatchObject({
      id: "d-old",
      businessId: "business-1",
      status: "accepted",
      updatedAt: 1_000,
    });
    // The snapshot's own array keeps its order.
    expect(snapshot.docs.map((deliveryDocument) => deliveryDocument.id)).toEqual([
      "d-old",
      "d-new",
    ]);
  });

  it("reads Timestamp shapes and keeps unreadable timestamps last", () => {
    onSnapshot.mockReturnValue(vi.fn());
    const onNext = vi.fn();

    subscribeBusinessDeliveries("business-1", onNext, vi.fn());

    onSnapshot.mock.calls[0][1](
      docsSnapshot([
        { id: "no-time", businessId: "business-1", status: "available" },
        { id: "millis", businessId: "business-1", status: "delivered", updatedAt: { toMillis: () => 3_000 } },
        { id: "seconds", businessId: "business-1", status: "accepted", updatedAt: { seconds: 2 } },
        { id: "iso", businessId: "business-1", status: "picked-up", updatedAt: "1970-01-01T00:00:01Z" },
      ]),
    );

    const [deliveries] = onNext.mock.calls[0];
    expect(deliveries.map((delivery) => delivery.id)).toEqual([
      "millis",
      "seconds",
      "iso",
      "no-time",
    ]);
  });

  it("does not subscribe without a business id", () => {
    const stop = subscribeBusinessDeliveries("", vi.fn(), vi.fn());

    expect(onSnapshot).not.toHaveBeenCalled();
    expect(typeof stop).toBe("function");
    expect(() => stop()).not.toThrow();
  });

  it("returns the Firestore unsubscribe", () => {
    const unsubscribe = vi.fn();
    onSnapshot.mockReturnValue(unsubscribe);

    const stop = subscribeBusinessDeliveries("business-1", vi.fn(), vi.fn());
    stop();

    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("forwards onError untouched", () => {
    onSnapshot.mockReturnValue(vi.fn());
    const onError = vi.fn();
    const failure = new Error("permission denied");

    subscribeBusinessDeliveries("business-1", vi.fn(), onError);

    expect(onSnapshot.mock.calls[0][2]).toBe(onError);
    onSnapshot.mock.calls[0][2](failure);
    expect(onError).toHaveBeenCalledWith(failure);
  });
});
