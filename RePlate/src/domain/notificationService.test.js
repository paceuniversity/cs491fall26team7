import { beforeEach, describe, expect, it, vi } from "vitest";
import { addDoc, doc, setDoc } from "firebase/firestore";
import { createNotification } from "./notificationService";

vi.mock("../firebase", () => ({ db: {} }));

vi.mock("firebase/firestore", () => ({
  addDoc: vi.fn(),
  collection: vi.fn((_db, name) => ({ __type: "collection", name })),
  doc: vi.fn((_db, collectionName, id) => ({ __type: "doc", collectionName, id })),
  serverTimestamp: vi.fn(() => "timestamp"),
  setDoc: vi.fn(),
}));

describe("createNotification", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    addDoc.mockResolvedValue({ id: "generated" });
    setDoc.mockResolvedValue(undefined);
  });

  it("writes a plain notification document without a dedupe key", async () => {
    await createNotification("recipient-1", "request-1", "accepted");

    expect(addDoc).toHaveBeenCalledTimes(1);
    expect(setDoc).not.toHaveBeenCalled();
    expect(addDoc.mock.calls[0][1]).toMatchObject({
      recipientId: "recipient-1",
      requestId: "request-1",
      message: "Your food request has been accepted!",
      type: "accepted",
      read: false,
    });
  });

  it("merges into a deterministic document when a dedupe key is given", async () => {
    await createNotification("recipient-1", "request-1", "awaiting_volunteer", {
      dedupeKey: "request-1_awaiting_volunteer",
    });

    expect(addDoc).not.toHaveBeenCalled();
    expect(setDoc).toHaveBeenCalledTimes(1);
    expect(doc).toHaveBeenCalledWith({}, "notifications", "request-1_awaiting_volunteer");
    expect(setDoc.mock.calls[0][1]).toMatchObject({
      recipientId: "recipient-1",
      requestId: "request-1",
      message: "A volunteer will be matched to your delivery soon.",
      type: "awaiting_volunteer",
      read: false,
    });
    expect(setDoc.mock.calls[0][2]).toEqual({ merge: true });
  });

  it("rejects an unknown status", async () => {
    await expect(
      createNotification("recipient-1", "request-1", "lost-in-transit"),
    ).rejects.toThrow("Invalid notification status.");
    expect(addDoc).not.toHaveBeenCalled();
    expect(setDoc).not.toHaveBeenCalled();
  });
});
