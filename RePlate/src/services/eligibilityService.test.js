import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteField, doc, serverTimestamp, updateDoc } from "firebase/firestore";
import { saveEligibilityResult } from "./eligibilityService";

const DELETED = { __sentinel: "deleteField" };

vi.mock("../firebase", () => ({ db: {} }));

vi.mock("firebase/firestore", () => ({
  deleteField: vi.fn(() => DELETED),
  doc: vi.fn((_db, collectionName, id) => ({ collectionName, id })),
  serverTimestamp: vi.fn(() => "timestamp"),
  updateDoc: vi.fn(),
}));

function payloadOfFirstWrite() {
  return updateDoc.mock.calls[0][1];
}

describe("saveEligibilityResult", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateDoc.mockResolvedValue(undefined);
  });

  it("downgrades a verified result to pending review and clears reviewedAt", async () => {
    const saved = await saveEligibilityResult("recipient-1", {
      status: "verified",
      eligibilityTypes: ["low-income"],
      message: "Eligibility verified for: Low-income assistance.",
    });

    expect(doc).toHaveBeenCalledWith({}, "users", "recipient-1");
    expect(updateDoc).toHaveBeenCalledTimes(1);
    expect(payloadOfFirstWrite()).toEqual({
      "eligibility.status": "pending-review",
      "eligibility.eligibilityTypes": ["low-income"],
      "eligibility.checkedAt": "timestamp",
      "eligibility.reviewedAt": DELETED,
    });
    expect(deleteField).toHaveBeenCalledTimes(1);

    expect(saved).toEqual({
      status: "pending-review",
      eligibilityTypes: ["low-income"],
      message: "Your eligibility check was submitted for review.",
    });
  });

  it("never writes a verified status anywhere in the payload", async () => {
    await saveEligibilityResult("recipient-1", {
      status: "verified",
      eligibilityTypes: ["disability"],
      message: "Eligibility verified for: Disability assistance.",
    });

    const payload = payloadOfFirstWrite();

    expect(Object.keys(payload)).toEqual([
      "eligibility.status",
      "eligibility.eligibilityTypes",
      "eligibility.checkedAt",
      "eligibility.reviewedAt",
    ]);
    expect(Object.values(payload)).not.toContain("verified");
    expect(JSON.stringify(payload)).not.toContain("verified");
  });

  it("persists pending-review unchanged", async () => {
    const saved = await saveEligibilityResult("recipient-1", {
      status: "pending-review",
      eligibilityTypes: [],
      message:
        "We could not confirm your eligibility automatically. Your application has been sent for manual review.",
    });

    expect(payloadOfFirstWrite()).toEqual({
      "eligibility.status": "pending-review",
      "eligibility.eligibilityTypes": [],
      "eligibility.checkedAt": "timestamp",
      "eligibility.reviewedAt": DELETED,
    });
    expect(saved).toEqual({
      status: "pending-review",
      eligibilityTypes: [],
      message:
        "We could not confirm your eligibility automatically. Your application has been sent for manual review.",
    });
  });

  it("persists not-eligible unchanged", async () => {
    const saved = await saveEligibilityResult("recipient-1", {
      status: "not-eligible",
      eligibilityTypes: ["low-income", "unknown-type"],
      message:
        "The synthetic record does not currently qualify for assistance.",
    });

    expect(payloadOfFirstWrite()).toEqual({
      "eligibility.status": "not-eligible",
      "eligibility.eligibilityTypes": ["low-income"],
      "eligibility.checkedAt": "timestamp",
      "eligibility.reviewedAt": DELETED,
    });
    expect(saved.status).toBe("not-eligible");
    expect(saved.eligibilityTypes).toEqual(["low-income"]);
  });

  it("rejects a missing user or unknown status without writing", async () => {
    await expect(
      saveEligibilityResult("", { status: "pending-review", eligibilityTypes: [] }),
    ).rejects.toThrow("You must be signed in to save an eligibility result.");

    await expect(
      saveEligibilityResult("recipient-1", {
        status: "approved",
        eligibilityTypes: [],
      }),
    ).rejects.toThrow("Invalid eligibility status.");

    expect(updateDoc).not.toHaveBeenCalled();
    expect(serverTimestamp).not.toHaveBeenCalled();
  });
});
