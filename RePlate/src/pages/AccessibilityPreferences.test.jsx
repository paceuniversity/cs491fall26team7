// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DEFAULT_ACCESSIBILITY_PREFERENCES } from "../domain/accessibilityPreferences";
import {
  getAccessibilityPreferences,
  saveAccessibilityPreferences,
} from "../services/accessibilityService";
import AccessibilityPreferences from "./AccessibilityPreferences";


vi.mock("../services/accessibilityService", () => ({
  getAccessibilityPreferences: vi.fn(),
  saveAccessibilityPreferences: vi.fn(),
}));

describe("AccessibilityPreferences", () => {
  beforeEach(() => {
    vi.mocked(getAccessibilityPreferences).mockResolvedValue({
      ...DEFAULT_ACCESSIBILITY_PREFERENCES,
    });
    vi.mocked(saveAccessibilityPreferences).mockImplementation(
      async (_userId, preferences) => preferences,
    );
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("loads and saves accessibility and delivery needs", async () => {
    const user = userEvent.setup();
    render(<AccessibilityPreferences userId="recipient-1" role="recipient" />);

    await screen.findByRole("heading", {
      name: "Accessibility and delivery preferences",
    });
    await user.click(screen.getByLabelText("I use a screen reader"));
    await user.click(screen.getByLabelText("Leave the delivery at my door"));
    await user.type(
      screen.getByLabelText("Additional instructions (optional)"),
      "Please use the side entrance.",
    );
    await user.click(screen.getByRole("button", { name: "Save preferences" }));

    expect(saveAccessibilityPreferences).toHaveBeenCalledWith(
      "recipient-1",
      expect.objectContaining({
        screenReader: true,
        contactlessDropoff: true,
        additionalNotes: "Please use the side entrance.",
      }),
    );
    expect(
      await screen.findByText(
        "Your accessibility and delivery preferences were saved.",
      ),
    ).toBeInTheDocument();
  });

  it("blocks non-recipient accounts", async () => {
    render(<AccessibilityPreferences userId="business-1" role="business" />);

    expect(
      await screen.findByText(
        "Sign in with a recipient account to manage accessibility preferences.",
      ),
    ).toHaveAttribute("role", "alert");
    expect(getAccessibilityPreferences).not.toHaveBeenCalled();
  });
});
