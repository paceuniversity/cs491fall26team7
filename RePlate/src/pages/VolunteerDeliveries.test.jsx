// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { getAvailableDeliveryOpportunities } from "../services/deliveryService";
import VolunteerDeliveries from "./VolunteerDeliveries";

vi.mock("../services/deliveryService", () => ({
  getAvailableDeliveryOpportunities: vi.fn(),
}));

const APPROVED_VOLUNTEER = {
  uid: "volunteer-1",
  role: "volunteer",
  status: "approved",
  area: "10010",
};

describe("VolunteerDeliveries — US19", () => {
  beforeEach(() => {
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
