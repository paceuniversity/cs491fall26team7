// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  acceptDeliveryRequest,
  getAssignedDeliveries,
  getAvailableDeliveryOpportunities,
  getCompletedDeliveries,
  updateDeliveryStatus,
} from "../services/deliveryService";
import VolunteerDeliveries from "./VolunteerDeliveries";
import { signOut } from "firebase/auth";

vi.mock("firebase/auth", () => ({
  getAuth: vi.fn(() => ({ currentUser: { uid: "volunteer-1", email: "maya@example.test" } })),
  signOut: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../services/deliveryService", () => ({
  acceptDeliveryRequest: vi.fn(),
  getAssignedDeliveries: vi.fn(),
  getAvailableDeliveryOpportunities: vi.fn(),
  getCompletedDeliveries: vi.fn(),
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
    vi.mocked(getCompletedDeliveries).mockResolvedValue([]);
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
      { volunteerName: "" },
    );
    expect(
      await screen.findByText(
        "Prepared sandwiches was added to your assigned deliveries.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("Prepared sandwiches")).not.toBeInTheDocument();
  });

  it("sends the volunteer name when accepting", async () => {
    const user = userEvent.setup();
    render(
      <VolunteerDeliveries
        profile={{ ...APPROVED_VOLUNTEER, name: "Maya Chen" }}
      />,
    );

    await user.click(
      await screen.findByRole("button", { name: "Accept delivery" }),
    );

    expect(acceptDeliveryRequest).toHaveBeenCalledWith(
      "delivery-1",
      "volunteer-1",
      { volunteerName: "Maya Chen" },
    );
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

  it("flags an opportunity that matched without any area information", async () => {
    vi.mocked(getAvailableDeliveryOpportunities).mockResolvedValue([
      {
        id: "delivery-area-less",
        foodSummary: "Surprise pastry box",
        quantity: 4,
        pickupWindowStart: "2026-11-10T17:00:00.000Z",
      },
    ]);

    render(<VolunteerDeliveries profile={APPROVED_VOLUNTEER} />);

    expect(
      await screen.findByText("Surprise pastry box"),
    ).toBeInTheDocument();
    expect(screen.getByText("Area not specified")).toBeInTheDocument();
  });

  it("does not flag an opportunity that has a known area", async () => {
    render(<VolunteerDeliveries profile={APPROVED_VOLUNTEER} />);

    expect(await screen.findByText("Prepared sandwiches")).toBeInTheDocument();
    expect(screen.queryByText("Area not specified")).not.toBeInTheDocument();
  });

  it("greets the volunteer by first name", async () => {
    render(
      <VolunteerDeliveries
        profile={{ ...APPROVED_VOLUNTEER, name: "Lavisha Gehani" }}
      />,
    );

    expect(
      await screen.findByRole("heading", { name: "Welcome back, Lavisha" }),
    ).toBeInTheDocument();
  });

  it("summarizes available, accepted and completed deliveries", async () => {
    vi.mocked(getAssignedDeliveries).mockResolvedValue([
      {
        id: "delivery-3",
        foodSummary: "Rice trays",
        status: "accepted",
        volunteerId: "volunteer-1",
      },
    ]);
    vi.mocked(getCompletedDeliveries).mockResolvedValue([
      {
        id: "delivery-4",
        foodSummary: "Soup pots",
        status: "delivered",
        volunteerId: "volunteer-1",
        deliveredAt: "2026-11-01T15:00:00.000Z",
      },
      {
        id: "delivery-5",
        foodSummary: "Bread crates",
        status: "delivered",
        volunteerId: "volunteer-1",
        deliveredAt: "2026-11-02T15:00:00.000Z",
      },
    ]);

    render(<VolunteerDeliveries profile={APPROVED_VOLUNTEER} />);

    const stats = await screen.findByRole("region", {
      name: "Delivery summary",
    });
    const availableCard = within(stats).getByText("Available").closest("article");
    const acceptedCard = within(stats).getByText("Accepted").closest("article");
    const completedCard = within(stats)
      .getByText("Completed")
      .closest("article");

    expect(within(availableCard).getByText("1")).toBeInTheDocument();
    expect(within(acceptedCard).getByText("1")).toBeInTheDocument();
    expect(await within(completedCard).findByText("2")).toBeInTheDocument();
  });

  it("shows pickup and drop-off details without a map when no coordinates exist", async () => {
    vi.mocked(getAvailableDeliveryOpportunities).mockResolvedValue([]);
    vi.mocked(getAssignedDeliveries).mockResolvedValue([
      {
        id: "delivery-6",
        foodSummary: "Soup tray",
        status: "accepted",
        volunteerId: "volunteer-1",
        pickupAddress: "12 Main St",
        deliveryAddress: "88 Oak Ave",
      },
    ]);

    render(<VolunteerDeliveries profile={APPROVED_VOLUNTEER} />);

    expect(await screen.findByText("Soup tray")).toBeInTheDocument();
    expect(screen.getByText("Pickup")).toBeInTheDocument();
    expect(screen.getByText("12 Main St")).toBeInTheDocument();
    expect(screen.getByText("Drop-off")).toBeInTheDocument();
    expect(screen.getByText("88 Oak Ave")).toBeInTheDocument();
    expect(document.querySelector(".leaflet-container")).toBeNull();
  });
});

describe("VolunteerDeliveries account menu", () => {
  const NAMED_VOLUNTEER = { ...APPROVED_VOLUNTEER, name: "Maya Chen" };

  beforeEach(() => {
    cleanup();
  });

  it("opens the shared account menu from the hero", async () => {
    const user = userEvent.setup();
    render(<VolunteerDeliveries profile={NAMED_VOLUNTEER} />);

    await user.click(screen.getByRole("button", { name: "Account menu" }));

    const dialog = screen.getByRole("dialog", { name: "Maya Chen" });
    expect(
      within(dialog).getByRole("button", { name: /^settings/i }),
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByRole("button", { name: /change password/i }),
    ).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: /^settings/i }));

    const settings = screen.getByRole("dialog", { name: "Account Settings" });
    expect(
      within(settings).getByRole("button", { name: /change password/i }),
    ).toBeInTheDocument();
  });

  it("logs out only after the confirmation and navigates home", async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    render(
      <VolunteerDeliveries profile={NAMED_VOLUNTEER} onNavigate={onNavigate} />,
    );

    await user.click(screen.getByRole("button", { name: "Account menu" }));
    await user.click(screen.getByRole("button", { name: "Log Out" }));

    const confirm = screen.getByRole("dialog", {
      name: "Log out of RePlate?",
    });
    expect(signOut).not.toHaveBeenCalled();

    await user.click(
      within(confirm).getByRole("button", { name: "Confirm Log Out" }),
    );

    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith("home"));
    expect(signOut).toHaveBeenCalledTimes(1);
  });
});
