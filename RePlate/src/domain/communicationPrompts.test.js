import { describe, expect, it } from "vitest";
import {
  COMMUNICATION_PROMPTS,
  buildPromptRecord,
  canReceivePrompts,
  getCommunicationPrompt,
} from "./communicationPrompts";

const DELIVERY = {
  id: "delivery-1",
  recipientId: "recipient-1",
  volunteerId: "volunteer-1",
  status: "accepted",
};

describe("communication prompts — US11", () => {
  it("offers preset messages that do not require typing", () => {
    expect(COMMUNICATION_PROMPTS.map((prompt) => prompt.label)).toEqual([
      "I'm at the door",
      "Please call me",
      "Please leave it at the door",
      "I need a few more minutes",
      "I cannot come to the door",
    ]);
    expect(getCommunicationPrompt("please-call")?.label).toBe("Please call me");
    expect(getCommunicationPrompt("custom")).toBeNull();
  });

  it("allows messages only after a volunteer has accepted", () => {
    expect(canReceivePrompts(DELIVERY)).toBe(true);
    expect(canReceivePrompts({ ...DELIVERY, status: "picked-up" })).toBe(true);
    expect(canReceivePrompts({ ...DELIVERY, status: "available" })).toBe(false);
    expect(canReceivePrompts({ ...DELIVERY, volunteerId: "" })).toBe(false);
  });

  it("stores only the preset message and delivery identifiers", () => {
    const record = buildPromptRecord({
      delivery: DELIVERY,
      recipientId: "recipient-1",
      prompt: getCommunicationPrompt("at-the-door"),
      sentAt: "2026-12-08T15:00:00.000Z",
    });

    expect(record).toEqual({
      deliveryId: "delivery-1",
      recipientId: "recipient-1",
      volunteerId: "volunteer-1",
      promptId: "at-the-door",
      message: "I'm at the door",
      sentAt: "2026-12-08T15:00:00.000Z",
    });
    expect(record).not.toHaveProperty("address");
    expect(record).not.toHaveProperty("verificationCode");
  });

  it("rejects a recipient messaging someone else's delivery", () => {
    expect(() =>
      buildPromptRecord({
        delivery: DELIVERY,
        recipientId: "recipient-2",
        prompt: COMMUNICATION_PROMPTS[0],
        sentAt: "2026-12-08T15:00:00.000Z",
      }),
    ).toThrow("You can only message your own delivery.");
  });
});