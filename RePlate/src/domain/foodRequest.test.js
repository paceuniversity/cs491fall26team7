import { describe, expect, it } from "vitest";
import { normalizeRequestMethod, planFoodClaim } from "./foodRequest";

const LISTING = {
  status: "available",
  quantity: 2,
  activeRecipientIds: [],
};

describe("food claims — US45", () => {
  it("reserves one portion without making the quantity negative", () => {
    expect(planFoodClaim(LISTING, "recipient-1")).toEqual({
      quantity: 1,
      status: "available",
      activeRecipientIds: ["recipient-1"],
    });
  });

  it("marks the listing claimed when the last portion is reserved", () => {
    expect(planFoodClaim({ ...LISTING, quantity: 1 }, "recipient-1")).toEqual({
      quantity: 0,
      status: "claimed",
      activeRecipientIds: ["recipient-1"],
    });
  });

  it("rejects a second request from the same recipient", () => {
    const firstClaim = planFoodClaim(LISTING, "recipient-1");

    expect(() =>
      planFoodClaim({ ...LISTING, ...firstClaim }, "recipient-1"),
    ).toThrow("You already requested this food.");
  });

  it("rejects a listing that is already claimed", () => {
    expect(() =>
      planFoodClaim({ ...LISTING, quantity: 0, status: "claimed" }, "recipient-2"),
    ).toThrow("This food is no longer available.");
  });

  it("accepts only pickup or delivery", () => {
    expect(normalizeRequestMethod("delivery")).toBe("delivery");
    expect(() => normalizeRequestMethod("shipping")).toThrow(
      "Choose pickup or delivery.",
    );
  });
});