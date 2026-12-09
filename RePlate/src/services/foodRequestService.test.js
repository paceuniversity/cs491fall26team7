import { beforeEach, describe, expect, it, vi } from "vitest";
import { claimFoodListing } from "./foodRequestService";

const transaction = {
  get: vi.fn(),
  update: vi.fn(),
  set: vi.fn(),
};

vi.mock("../firebase", () => ({ db: {} }));

vi.mock("firebase/firestore", () => ({
  collection: vi.fn(() => ({ path: "foodRequests" })),
  doc: vi.fn((parent, ...parts) => ({
    id: parts.at(-1) ?? "request-1",
    path: parts.join("/"),
    parent,
  })),
  runTransaction: vi.fn(async (_db, updateFunction) => updateFunction(transaction)),
  serverTimestamp: vi.fn(() => "server-time"),
}));

describe("claimFoodListing — US45", () => {
  beforeEach(() => {
    transaction.get.mockReset();
    transaction.update.mockReset();
    transaction.set.mockReset();
  });

  it("claims the last portion and marks the listing claimed", async () => {
    transaction.get.mockResolvedValue({
      exists: () => true,
      data: () => ({
        status: "available",
        quantity: 1,
        foodName: "Soup",
        businessId: "business-1",
        activeRecipientIds: [],
      }),
    });

    const result = await claimFoodListing({
      listingId: "listing-1",
      recipientId: "recipient-1",
      method: "pickup",
    });

    expect(transaction.update).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ quantity: 0, status: "claimed" }),
    );
    expect(transaction.set).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        listingId: "listing-1",
        recipientId: "recipient-1",
        quantity: 1,
        status: "requested",
      }),
    );
    expect(result.quantityRemaining).toBe(0);
  });

  it("does not change the listing when it was already claimed", async () => {
    transaction.get.mockResolvedValue({
      exists: () => true,
      data: () => ({ status: "claimed", quantity: 0 }),
    });

    await expect(
      claimFoodListing({ listingId: "listing-1", recipientId: "recipient-1" }),
    ).rejects.toThrow("This food is no longer available.");
    expect(transaction.update).not.toHaveBeenCalled();
    expect(transaction.set).not.toHaveBeenCalled();
  });
});