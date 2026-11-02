import { describe, expect, it } from "vitest";
import {
  DEFAULT_ACCESSIBILITY_PREFERENCES,
  normalizeAccessibilityPreferences,
} from "./accessibilityPreferences";

describe("US04 accessibility preferences", () => {
  it("provides optional defaults for every preference", () => {
    expect(DEFAULT_ACCESSIBILITY_PREFERENCES).toEqual({
      screenReader: false,
      largeControls: false,
      reducedMotion: false,
      stepFreeAccess: false,
      contactlessDropoff: false,
      callOnArrival: false,
      textOnlyCommunication: false,
      inHomeAssistance: false,
      additionalNotes: "",
    });
  });

  it("normalizes saved values and trims notes", () => {
    expect(
      normalizeAccessibilityPreferences({
        screenReader: true,
        contactlessDropoff: 1,
        additionalNotes: "  Please use the side entrance.  ",
      }),
    ).toMatchObject({
      screenReader: true,
      contactlessDropoff: true,
      callOnArrival: false,
      additionalNotes: "Please use the side entrance.",
    });
  });

  it("limits additional instructions to 500 characters", () => {
    const result = normalizeAccessibilityPreferences({
      additionalNotes: "a".repeat(600),
    });

    expect(result.additionalNotes).toHaveLength(500);
  });
});