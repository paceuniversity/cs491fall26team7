import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { relistListing } from "./businessService";

vi.mock("../firebase", () => ({ db: {} }));

vi.mock("firebase/firestore", () => ({
  collection: vi.fn((_db, name) => ({ __type: "collection", name })),
  doc: vi.fn((_db, collectionName, id) => ({
    __type: "doc",
    collectionName,
    id,
  })),
  addDoc: vi.fn(),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  serverTimestamp: vi.fn(),
  writeBatch: vi.fn(),
}));

const NOW = new Date(2026, 4, 10, 12, 0, 0);
const HOUR_MS = 60 * 60 * 1000;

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

beforeEach(() => {
  vi.clearAllMocks();
  serverTimestamp.mockReturnValue("timestamp");
  updateDoc.mockResolvedValue(undefined);
});

describe("relistListing", () => {
  it("updates the existing listing with only the new window", async () => {
    const window = windowAt(10 * 60 * 1000, 2 * HOUR_MS);

    const result = await relistListing("listing-1", window, { now: NOW });

    expect(updateDoc).toHaveBeenCalledTimes(1);
    const [ref, payload] = updateDoc.mock.calls[0];
    expect(ref).toMatchObject({ __type: "doc", id: "listing-1" });
    expect(ref.collectionName).toBe("foodListings");
    expect(payload).toEqual({
      pickupStartTime: window.pickupStartTime,
      pickupEndTime: window.pickupEndTime,
      status: "available",
      updatedAt: "timestamp",
    });
    expect(Object.keys(payload).sort()).toEqual([
      "pickupEndTime",
      "pickupStartTime",
      "status",
      "updatedAt",
    ]);
    expect(addDoc).not.toHaveBeenCalled();
    expect(setDoc).not.toHaveBeenCalled();
    expect(result).toEqual({ id: "listing-1", ...window, status: "available" });
  });

  it("rejects a window with a missing start before touching Firestore", async () => {
    const promise = relistListing(
      "listing-1",
      { pickupStartTime: "", pickupEndTime: windowAt(0, HOUR_MS).pickupEndTime },
      { now: NOW },
    );

    await expect(promise).rejects.toThrow("Choose a new pickup start time.");
    await expect(promise).rejects.toMatchObject({
      details: { valid: false, errors: { start: "Choose a new pickup start time." } },
    });
    expect(updateDoc).not.toHaveBeenCalled();
    expect(addDoc).not.toHaveBeenCalled();
    expect(setDoc).not.toHaveBeenCalled();
  });

  it("rejects an end that is not after the start", async () => {
    await expect(
      relistListing("listing-1", windowAt(2 * HOUR_MS, HOUR_MS), { now: NOW }),
    ).rejects.toThrow("Pickup end time must be later than the start time.");
    expect(updateDoc).not.toHaveBeenCalled();
  });

  it("rejects a window that has already ended", async () => {
    await expect(
      relistListing("listing-1", windowAt(-60 * 1000, 0), { now: NOW }),
    ).rejects.toThrow("Pickup end time must be in the future.");
    expect(updateDoc).not.toHaveBeenCalled();
  });

  it("surfaces a Firestore failure to the caller", async () => {
    updateDoc.mockRejectedValueOnce(new Error("permission-denied"));

    await expect(
      relistListing("listing-1", windowAt(HOUR_MS, 2 * HOUR_MS), { now: NOW }),
    ).rejects.toThrow("permission-denied");
  });

  it("writes only the window when the edited fields match the listing", async () => {
    const window = windowAt(HOUR_MS, 2 * HOUR_MS);
    const listing = {
      id: "listing-1",
      foodName: "Soup",
      quantity: 4,
      description: "Warm",
      allergens: ["Wheat"],
      noAllergens: false,
      preparedDate: "2026-05-10",
      handlingNotes: "Keep cold",
      image: "data:image/png;base64,abc",
    };

    const result = await relistListing(
      "listing-1",
      {
        ...window,
        foodName: listing.foodName,
        quantity: listing.quantity,
        description: listing.description,
        allergens: [...listing.allergens],
        noAllergens: listing.noAllergens,
        preparedDate: listing.preparedDate,
        handlingNotes: listing.handlingNotes,
        image: listing.image,
      },
      { now: NOW, listing },
    );

    expect(updateDoc).toHaveBeenCalledTimes(1);
    const [, payload] = updateDoc.mock.calls[0];
    expect(payload).toEqual({ ...window, status: "available", updatedAt: "timestamp" });
    expect(addDoc).not.toHaveBeenCalled();
    expect(setDoc).not.toHaveBeenCalled();
    expect(result).toEqual({ id: "listing-1", ...window, status: "available" });
  });

  it("writes passed edits when no original listing is supplied", async () => {
    const window = windowAt(HOUR_MS, 2 * HOUR_MS);

    await relistListing(
      "listing-1",
      { ...window, description: "Rebatched today", handlingNotes: undefined },
      { now: NOW },
    );

    const [, payload] = updateDoc.mock.calls[0];
    expect(payload).toEqual({
      ...window,
      status: "available",
      description: "Rebatched today",
      updatedAt: "timestamp",
    });
  });

  it("writes a food detail the business actually changed", async () => {
    const window = windowAt(HOUR_MS, 2 * HOUR_MS);
    const listing = {
      id: "listing-1",
      foodName: "Soup",
      quantity: 4,
      description: "Warm",
    };

    await relistListing(
      "listing-1",
      { ...window, description: "Rebatched today" },
      { now: NOW, listing },
    );

    expect(updateDoc).toHaveBeenCalledTimes(1);
    const [, payload] = updateDoc.mock.calls[0];
    expect(payload).toEqual({
      ...window,
      status: "available",
      description: "Rebatched today",
      updatedAt: "timestamp",
    });
    expect(addDoc).not.toHaveBeenCalled();
    expect(setDoc).not.toHaveBeenCalled();
  });
});
