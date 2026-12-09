// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  getRecipientActiveDeliveries,
  sendCommunicationPrompt,
} from "../services/communicationService";
import RecipientMessages from "./RecipientMessages";

vi.mock("../services/communicationService", () => ({
  getRecipientActiveDeliveries: vi.fn(),
  sendCommunicationPrompt: vi.fn(),
}));

const RECIPIENT = { uid: "recipient-1", role: "recipient" };

describe("RecipientMessages — US11 and US48", () => {
  beforeEach(() => {
    vi.mocked(getRecipientActiveDeliveries).mockResolvedValue([
      {
        id: "delivery-1",
        foodSummary: "Soup",
        deliveryArea: "10011",
        status: "accepted",
        volunteerId: "volunteer-1",
      },
    ]);
    vi.mocked(sendCommunicationPrompt).mockResolvedValue({
      message: "I'm at the door",
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("sends a preset message without asking the recipient to type", async () => {
    const user = userEvent.setup();
    render(<RecipientMessages profile={RECIPIENT} />);

    await user.click(
      await screen.findByRole("button", { name: "I'm at the door" }),
    );

    expect(sendCommunicationPrompt).toHaveBeenCalledWith(
      "delivery-1",
      "recipient-1",
      "at-the-door",
    );
    expect(
      await screen.findByText("I'm at the door was sent to your volunteer."),
    ).toBeInTheDocument();
  });

  it("prevents a second send while the first request is still running", async () => {
    const user = userEvent.setup();
    let finishSend;
    vi.mocked(sendCommunicationPrompt).mockImplementation(
      () =>
        new Promise((resolve) => {
          finishSend = resolve;
        }),
    );

    render(<RecipientMessages profile={RECIPIENT} />);
    const button = await screen.findByRole("button", { name: "Please call me" });
    await user.click(button);
    await user.click(button);

    expect(sendCommunicationPrompt).toHaveBeenCalledTimes(1);
    finishSend({ message: "Please call me" });
  });

  it("keeps the delivery on screen when sending fails", async () => {
    const user = userEvent.setup();
    vi.mocked(sendCommunicationPrompt).mockRejectedValue({
      code: "permission-denied",
    });

    render(<RecipientMessages profile={RECIPIENT} />);
    await user.click(
      await screen.findByRole("button", { name: "Please call me" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You do not have permission to do that.",
    );
    expect(screen.getByRole("heading", { name: "Soup" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Please call me" }),
    ).toBeEnabled();
  });

  it("explains when no volunteer has accepted yet", async () => {
    vi.mocked(getRecipientActiveDeliveries).mockResolvedValue([]);
    render(<RecipientMessages profile={RECIPIENT} />);

    expect(
      await screen.findByText(
        "You can send a message after a volunteer accepts your delivery.",
      ),
    ).toBeInTheDocument();
  });
});
