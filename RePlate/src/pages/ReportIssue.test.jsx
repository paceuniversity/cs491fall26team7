// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { addDoc } from "firebase/firestore";
import ReportIssue from "./ReportIssue";

vi.mock("../firebase", () => ({
  auth: { currentUser: { uid: "user-1" } },
  db: {},
}));

vi.mock("firebase/firestore", () => ({
  collection: vi.fn(() => "reports-collection"),
  addDoc: vi.fn(() => Promise.resolve({ id: "report-1" })),
  serverTimestamp: vi.fn(() => "timestamp"),
}));

const setPage = vi.fn();

function profileFor(role) {
  return { uid: "user-1", role };
}

function renderPage(role) {
  return render(<ReportIssue profile={profileFor(role)} setPage={setPage} />);
}

function options() {
  const select = screen.getByLabelText(/Report Category/);

  return within(select)
    .getAllByRole("option")
    .map((option) => option.textContent);
}

beforeEach(() => {
  vi.mocked(addDoc).mockClear();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ReportIssue categories", () => {
  it("shows the recipient list to a recipient", () => {
    renderPage("recipient");

    expect(options()).toEqual([
      "Select a category",
      "Theft or Missing Food",
      "Misuse or Misconduct",
      "Food Safety Concern",
      "Delivery Concern",
      "Inaccurate Listing",
      "Other",
    ]);
    expect(options()).not.toContain("Recipient Unreachable");
  });

  it("shows the business list to a business", () => {
    renderPage("business");

    expect(options()).toContain("Volunteer Conduct or No-Show");
    expect(options()).toContain("Orders or Requests Not Updating");
    expect(options()).not.toContain("Wrong or Missing Listing Details");
    expect(options()).not.toContain("Theft or Missing Food");
    expect(options()).not.toContain("Recipient Unreachable");
  });

  it("shows the volunteer list to a volunteer", () => {
    renderPage("volunteer");

    expect(options()).toContain("Recipient Unreachable");
    expect(options()).toContain("App or Map/Navigation Problem");
    expect(options()).not.toContain("Theft or Missing Food");
    expect(options()).not.toContain("Volunteer Conduct or No-Show");
  });
});

describe("ReportIssue submission", () => {
  async function submit(role, categoryLabel, description) {
    const user = userEvent.setup();

    renderPage(role);

    await user.selectOptions(
      screen.getByLabelText(/Report Category/),
      await screen.findByRole("option", { name: categoryLabel }),
    );
    await user.type(screen.getByLabelText(/Description/), description);
    await user.click(screen.getByRole("button", { name: "Submit Report" }));

    return user;
  }

  it("stores the chosen recipient category id", async () => {
    await submit("recipient", "Theft or Missing Food", "My box was empty.");

    await waitFor(() => expect(addDoc).toHaveBeenCalledTimes(1));

    expect(addDoc).toHaveBeenCalledWith(
      "reports-collection",
      expect.objectContaining({
        reporterId: "user-1",
        reporterRole: "recipient",
        category: "theft",
        description: "My box was empty.",
        status: "pending",
      }),
    );
    expect(
      await screen.findByText(/report has been submitted successfully/i),
    ).toBeInTheDocument();
  });

  it("stores the chosen business category id", async () => {
    await submit(
      "business",
      "Orders or Requests Not Updating",
      "No one collected the order.",
    );

    await waitFor(() => expect(addDoc).toHaveBeenCalledTimes(1));

    expect(addDoc).toHaveBeenCalledWith(
      "reports-collection",
      expect.objectContaining({
        reporterRole: "business",
        category: "order_sync",
      }),
    );
  });

  it("requires a category before submitting", async () => {
    const user = userEvent.setup();

    renderPage("volunteer");
    await user.type(
      screen.getByLabelText(/Description/),
      "I could not reach anyone.",
    );
    // Submit the form directly so the empty required select does not stop the
    // browser-level validation before the handler's own guard runs.
    fireEvent.submit(document.querySelector("form.report-form"));

    expect(addDoc).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(
      /complete all required fields/i,
    );
  });
});
