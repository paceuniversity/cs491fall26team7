// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { saveEligibilityResult } from "../services/eligibilityService";
import EligibilityVerification from "./EligibilityVerification";

vi.mock("../services/eligibilityService", () => ({
  saveEligibilityResult: vi.fn(),
}));

describe("EligibilityVerification", () => {
  beforeEach(() => {
    vi.mocked(saveEligibilityResult).mockResolvedValue();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("checks and saves a verified synthetic record", async () => {
    const user = userEvent.setup();
    render(<EligibilityVerification userId="recipient-1" role="recipient" />);

    await user.type(screen.getByLabelText("Verification code"), "RPL-1001");
    await user.type(screen.getByLabelText("Last name"), "Rivera");
    await user.type(screen.getByLabelText("Date of birth"), "1988-04-12");
    await user.click(
      screen.getByRole("button", { name: "Check eligibility" }),
    );

    expect(await screen.findByText("Verified")).toBeInTheDocument();
    expect(saveEligibilityResult).toHaveBeenCalledWith(
      "recipient-1",
      expect.objectContaining({
        status: "verified",
        eligibilityTypes: ["low-income", "disability"],
      }),
    );
  });

  it("shows accessible errors when required fields are missing", async () => {
    const user = userEvent.setup();
    render(<EligibilityVerification userId="recipient-1" role="recipient" />);

    await user.click(
      screen.getByRole("button", { name: "Check eligibility" }),
    );

    expect(screen.getAllByRole("alert")).toHaveLength(3);
    expect(saveEligibilityResult).not.toHaveBeenCalled();
  });
});
