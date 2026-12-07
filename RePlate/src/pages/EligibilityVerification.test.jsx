// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import EligibilityVerification from "./EligibilityVerification";

vi.mock("../firebase", () => ({ db: {} }));

vi.mock("firebase/firestore", () => ({
  doc: vi.fn((_db, collectionName, id) => ({ collectionName, id })),
  getDoc: vi.fn(),
}));

vi.mock("../services/eligibilityService", () => ({
  saveEligibilityResult: vi.fn(),
}));

function renderPage(profile) {
  return render(
    <EligibilityVerification
      profile={profile}
      userId={profile?.uid}
      role={profile?.role}
      setPage={vi.fn()}
    />,
  );
}

const BASE_PROFILE = { uid: "recipient-1", role: "recipient", name: "Maya Chen" };

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("EligibilityVerification gating", () => {
  it("shows a verified summary instead of the form", () => {
    renderPage({
      ...BASE_PROFILE,
      eligibility: {
        status: "verified",
        eligibilityTypes: ["low-income", "disability"],
        reviewedAt: new Date("2026-12-01T12:00:00"),
      },
    });

    expect(
      screen.getByRole("heading", { name: "Your eligibility is verified" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Approved for: Low-income assistance and Disability assistance\./),
    ).toBeInTheDocument();
    expect(screen.getByText(/Confirmed December 1, 2026\./)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Check eligibility" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Verification code")).not.toBeInTheDocument();
  });

  it("shows an under-review summary and asks for no action", () => {
    renderPage({
      ...BASE_PROFILE,
      eligibility: { status: "pending-review", eligibilityTypes: [] },
    });

    expect(
      screen.getByRole("heading", {
        name: "Your eligibility application is under review",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/No action is needed from you/)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Check eligibility" }),
    ).not.toBeInTheDocument();
  });

  it("treats the legacy pending status as under review", () => {
    renderPage({ ...BASE_PROFILE, eligibilityStatus: "pending" });

    expect(
      screen.getByRole("heading", {
        name: "Your eligibility application is under review",
      }),
    ).toBeInTheDocument();
  });

  it("still shows the form for a not-eligible recipient", () => {
    renderPage({
      ...BASE_PROFILE,
      eligibility: { status: "not-eligible", eligibilityTypes: [] },
    });

    expect(
      screen.getByRole("button", { name: "Check eligibility" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Verification code")).toBeInTheDocument();
  });

  it("shows the form when eligibility was never started", () => {
    renderPage(BASE_PROFILE);

    expect(
      screen.getByRole("button", { name: "Check eligibility" }),
    ).toBeInTheDocument();
  });
});
