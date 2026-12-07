import { beforeEach, describe, expect, it, vi } from "vitest";
import { updateDoc } from "firebase/firestore";
import { updateAccountProfile, updateBusinessProfile } from "./accountService";

vi.mock("../firebase", () => ({ auth: {}, db: {} }));

vi.mock("firebase/auth", () => ({
  createUserWithEmailAndPassword: vi.fn(),
}));

vi.mock("firebase/firestore", () => ({
  doc: vi.fn((_db, collectionName, id) => ({ collectionName, id })),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  serverTimestamp: vi.fn(() => "timestamp"),
}));

beforeEach(() => {
  vi.clearAllMocks();
  updateDoc.mockResolvedValue(undefined);
});

describe("updateBusinessProfile", () => {
  it("updates only the four editable fields on users/{uid}", async () => {
    const saved = await updateBusinessProfile("business-1", {
      businessName: "Green Leaf Cafe",
      businessType: "restaurant",
      phone: "(555) 123-4567",
      address: "12 Main St",
    });

    expect(updateDoc).toHaveBeenCalledTimes(1);
    const [ref, payload] = updateDoc.mock.calls[0];
    expect(ref).toMatchObject({ collectionName: "users", id: "business-1" });
    expect(payload).toEqual({
      businessName: "Green Leaf Cafe",
      businessType: "restaurant",
      phone: "(555) 123-4567",
      address: "12 Main St",
    });
    expect(Object.keys(payload).sort()).toEqual([
      "address",
      "businessName",
      "businessType",
      "phone",
    ]);
    expect(saved).toEqual(payload);
  });

  it("never writes role, location or other profile fields", async () => {
    await updateBusinessProfile("business-1", {
      businessName: "Green Leaf Cafe",
      businessType: "grocery",
      role: "admin",
      location: { latitude: 1, longitude: 2 },
      locationUpdatedAt: "timestamp",
      eligibility: { status: "verified" },
      businessId: "listing-owner",
    });

    const [, payload] = updateDoc.mock.calls[0];
    expect(payload).toEqual({
      businessName: "Green Leaf Cafe",
      businessType: "grocery",
    });
  });

  it("omits blank optional values", async () => {
    await updateBusinessProfile("business-1", {
      businessName: "Green Leaf Cafe",
      businessType: "restaurant",
      phone: "   ",
      address: "",
    });

    const [, payload] = updateDoc.mock.calls[0];
    expect(payload).toEqual({
      businessName: "Green Leaf Cafe",
      businessType: "restaurant",
    });
    expect(payload).not.toHaveProperty("phone");
    expect(payload).not.toHaveProperty("address");
  });

  it("trims the submitted values", async () => {
    const saved = await updateBusinessProfile("business-1", {
      businessName: "  Green Leaf Cafe ",
      phone: " 5551234567 ",
    });

    expect(saved).toEqual({
      businessName: "Green Leaf Cafe",
      phone: "5551234567",
    });
  });

  it("rejects invalid values before touching Firestore", async () => {
    await expect(
      updateBusinessProfile("business-1", { phone: "555-1234" }),
    ).rejects.toThrow("Enter a phone number with at least 10 digits.");
    expect(updateDoc).not.toHaveBeenCalled();
  });

  it("rejects an empty patch", async () => {
    await expect(updateBusinessProfile("business-1", {})).rejects.toThrow(
      "Nothing to update.",
    );
    expect(updateDoc).not.toHaveBeenCalled();
  });

  it("propagates a rejected write", async () => {
    updateDoc.mockRejectedValueOnce(new Error("permission-denied"));

    await expect(
      updateBusinessProfile("business-1", { businessName: "Green Leaf Cafe" }),
    ).rejects.toThrow("permission-denied");
  });
});

describe("updateAccountProfile", () => {
  it("writes the four business keys", async () => {
    const saved = await updateAccountProfile("business-1", "business", {
      businessName: "Green Leaf Cafe",
      businessType: "grocery",
      phone: "(555) 123-4567",
      address: "12 Main St",
    });

    const [ref, payload] = updateDoc.mock.calls[0];
    expect(ref).toMatchObject({ collectionName: "users", id: "business-1" });
    expect(updateDoc).toHaveBeenCalledTimes(1);
    expect(payload).toEqual({
      businessName: "Green Leaf Cafe",
      businessType: "grocery",
      phone: "(555) 123-4567",
      address: "12 Main St",
    });
    expect(saved).toEqual(payload);
  });

  it("writes only the name for a recipient", async () => {
    await updateAccountProfile("recipient-1", "recipient", {
      name: " Iris Park ",
      role: "admin",
      eligibility: { status: "verified" },
      dateOfBirth: "1990-01-01",
    });

    const [, payload] = updateDoc.mock.calls[0];
    expect(payload).toEqual({ name: "Iris Park" });
  });

  it("writes name, phone and area for a volunteer", async () => {
    await updateAccountProfile("volunteer-1", "volunteer", {
      name: "Maya Chen",
      phone: "5559876543",
      area: "Brooklyn",
      status: "approved",
      trainingCompleted: true,
    });

    const [, payload] = updateDoc.mock.calls[0];
    expect(payload).toEqual({
      name: "Maya Chen",
      phone: "5559876543",
      area: "Brooklyn",
    });
  });

  it("omits blank optional values", async () => {
    await updateAccountProfile("volunteer-1", "volunteer", {
      name: "Maya Chen",
      phone: "",
      area: "   ",
    });

    expect(updateDoc.mock.calls[0][1]).toEqual({ name: "Maya Chen" });
  });

  it("rejects invalid input before any write", async () => {
    await expect(
      updateAccountProfile("recipient-1", "recipient", { name: "" }),
    ).rejects.toThrow("Enter your full name.");
    await expect(
      updateAccountProfile("volunteer-1", "volunteer", { phone: "123" }),
    ).rejects.toThrow("Enter a phone number with at least 10 digits.");
    expect(updateDoc).not.toHaveBeenCalled();
  });

  it("rejects an empty patch and propagates write failures", async () => {
    await expect(
      updateAccountProfile("recipient-1", "recipient", {}),
    ).rejects.toThrow("Nothing to update.");

    updateDoc.mockRejectedValueOnce(new Error("permission-denied"));
    await expect(
      updateAccountProfile("recipient-1", "recipient", { name: "Iris" }),
    ).rejects.toThrow("permission-denied");
  });
});
