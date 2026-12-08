import { describe, expect, it } from "vitest";
import { friendlyError } from "./userErrors";

describe("friendlyError — US48", () => {
  it("turns permission failures into a message the user can act on", () => {
    expect(
      friendlyError({ code: "permission-denied" }, "Please try again."),
    ).toBe("You do not have permission to do that.");
  });

  it("keeps a safe application message", () => {
    expect(
      friendlyError(
        new Error("You already requested this food."),
        "Please try again.",
      ),
    ).toBe("You already requested this food.");
  });

  it("hides messages that contain personal information", () => {
    expect(
      friendlyError(
        new Error("No match for verificationCode RPL-1001"),
        "Verification could not be completed.",
      ),
    ).toBe("Verification could not be completed.");
  });

  it("uses the fallback when the failure has no safe detail", () => {
    expect(friendlyError({}, "Please try again.")).toBe("Please try again.");
  });
});