// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  acceptDeliveryRequest,
  getAssignedDeliveries,
  getAvailableDeliveryOpportunities,
  updateDeliveryStatus,
} from "../services/deliveryService";
import VolunteerDeliveries from "./VolunteerDeliveries";

vi.mock("../services/deliveryService", () => ({
  acceptDeliveryRequest: vi.fn(),
  getAssignedDeliveries: vi.fn(),
  getAvailableDeliveryOpportunities: vi.fn(),
  updateDeliveryStatus: vi.fn(),
}));

const APPROVED_VOLUNTEER = {
  uid: "volunteer-1",
  role: "volunteer",
  status: "approved",
  area: "10010",
};

describe("VolunteerDeliveries", () => {
  beforeEach(() => {
    vi.mocked(acceptDeliveryRequest).mockResolvedValue({
      id: "delivery-1",
      status: "accepted",
      volunteerId: "volunteer-1",
    });
    vi.mocked(getAvailableDeliveryOpportunities).mockResolvedValue([
      {
        id: "delivery-1",
        foodSummary: "Prepared sandwiches",
        quantity: 12,
        pickupArea: "10010",
        deliveryArea: "10010",
        pickupWindowStart: "2026-11-10T17:00:00.000Z",
      },
    ]);
    vi.mocked(getAssignedDeliveries).mockResolvedValue([]);
    vi.mocked(updateDeliveryStatus).mockResolvedValue({
      id: "delivery-2",
      foodSummary: "Grocery box",
      status: "picked-up",
      volunteerId: "volunteer-1",
    });
  });

  it("allows an approved volunteer to accept an available delivery", async () => {
    const user = userEvent.setup();
    render(<VolunteerDeliveries profile={APPROVED_VOLUNTEER} />);

    await user.click(
      await screen.findByRole("button", { name: "Accept delivery" }),
    );

    expect(acceptDeliveryRequest).toHaveBeenCalledWith(
      "delivery-1",
      "volunteer-1",
    );
    expect(
      await screen.findByText(
        "Prepared sandwiches was added to your assigned deliveries.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("Prepared sandwiches")).not.toBeInTheDocument();
  });

  it("updates an assigned delivery from accepted to picked up", async () => {
    const user = userEvent.setup();
    vi.mocked(getAvailableDeliveryOpportunities).mockResolvedValue([]);
    vi.mocked(getAssignedDeliveries).mockResolvedValue([
      {
        id: "delivery-2",
        foodSummary: "Grocery box",
        pickupArea: "10010",
        deliveryArea: "10010",
        status: "accepted",
        volunteerId: "volunteer-1",
      },
    ]);

    render(<VolunteerDeliveries profile={APPROVED_VOLUNTEER} />);
    await user.click(
      await screen.findByRole("button", { name: "Mark as picked up" }),
    );

    expect(updateDeliveryStatus).toHaveBeenCalledWith(
      "delivery-2",
      "volunteer-1",
      "picked-up",
    );
    expect(await screen.findByText("Status: Picked up")).toBeInTheDocument();
  });

  it("marks a picked-up delivery as delivered", async () => {
    const user = userEvent.setup();
    vi.mocked(getAvailableDeliveryOpportunities).mockResolvedValue([]);
    vi.mocked(getAssignedDeliveries).mockResolvedValue([
      {
        id: "delivery-2",
        foodSummary: "Grocery box",
        status: "picked-up",
        volunteerId: "volunteer-1",
      },
    ]);
    vi.mocked(updateDeliveryStatus).mockResolvedValue({
      id: "delivery-2",
      foodSummary: "Grocery box",
      status: "delivered",
      volunteerId: "volunteer-1",
    });

    render(<VolunteerDeliveries profile={APPROVED_VOLUNTEER} />);
    await user.click(
      await screen.findByRole("button", { name: "Mark as delivered" }),
    );

    expect(updateDeliveryStatus).toHaveBeenCalledWith(
      "delivery-2",
      "volunteer-1",
      "delivered",
    );
    expect(
      await screen.findByText("Grocery box is now delivered."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Status: Picked up")).not.toBeInTheDocument();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows nearby opportunities to an approved volunteer", async () => {
    render(<VolunteerDeliveries profile={APPROVED_VOLUNTEER} />);

    expect(await screen.findByText("Prepared sandwiches")).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(getAvailableDeliveryOpportunities).toHaveBeenCalledWith("10010");
  });

  it("blocks volunteers who have not been approved", () => {
    render(
      <VolunteerDeliveries
        profile={{ ...APPROVED_VOLUNTEER, status: "pending" }}
      />,
    );

    expect(
      screen.getByText(
        "Your volunteer account must be approved before you can view delivery opportunities.",
      ),
    ).toBeInTheDocument();
    expect(getAvailableDeliveryOpportunities).not.toHaveBeenCalled();
    expect(getAssignedDeliveries).not.toHaveBeenCalled();
  });

  it("explains when no nearby deliveries are available", async () => {
    vi.mocked(getAvailableDeliveryOpportunities).mockResolvedValue([]);

    render(<VolunteerDeliveries profile={APPROVED_VOLUNTEER} />);

    expect(
      await screen.findByText(
        "There are no available delivery opportunities in your area right now.",
      ),
    ).toBeInTheDocument();
  });
});
