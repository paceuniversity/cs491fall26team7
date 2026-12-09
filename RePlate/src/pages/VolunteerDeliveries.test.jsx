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
  shareVolunteerLocation,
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
  shareVolunteerLocation: vi.fn(),
  updateDeliveryStatus: vi.fn(),
}));

import { fetchRoute } from "../services/routeService";

vi.mock("../services/routeService", () => ({
  fetchRoute: vi.fn(),
}));

const { deliveryRouteMapMock } = vi.hoisted(() => ({
  deliveryRouteMapMock: vi.fn(() => null),
}));

vi.mock("../components/DeliveryRouteMap.jsx", () => ({
  default: deliveryRouteMapMock,
}));

function lastMapProps() {
  const calls = deliveryRouteMapMock.mock.calls;
  return calls.length ? calls[calls.length - 1][0] : null;
}

const ROUTED_DELIVERY = {
  id: "delivery-2",
  foodSummary: "Grocery box",
  status: "accepted",
  volunteerId: "volunteer-1",
  pickupLocation: { latitude: 40.7411, longitude: -73.9897 },
  deliveryLocation: { latitude: 40.71, longitude: -73.95 },
};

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
    vi.mocked(fetchRoute).mockResolvedValue(null);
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

  it("never says Area not specified, on any card", async () => {
    vi.mocked(getAvailableDeliveryOpportunities).mockResolvedValue([
      {
        id: "delivery-area-less",
        foodSummary: "Surprise pastry box",
        quantity: 4,
        pickupWindowStart: "2026-11-10T17:00:00.000Z",
      },
    ]);
    vi.mocked(getAssignedDeliveries).mockResolvedValue([
      {
        id: "delivery-8",
        foodSummary: "Grocery box",
        status: "accepted",
        volunteerId: "volunteer-1",
      },
    ]);

    render(<VolunteerDeliveries profile={APPROVED_VOLUNTEER} />);

    expect(await screen.findByText("Surprise pastry box")).toBeInTheDocument();
    expect(await screen.findByText("Grocery box")).toBeInTheDocument();
    expect(screen.queryByText("Area not specified")).toBeNull();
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
    expect(document.querySelector(".mapboxgl-map")).toBeNull();
  });
});

describe("VolunteerDeliveries recipient privacy", () => {
  beforeEach(() => {
    vi.mocked(getAvailableDeliveryOpportunities).mockResolvedValue([]);
    vi.mocked(getAssignedDeliveries).mockResolvedValue([]);
    vi.mocked(getCompletedDeliveries).mockResolvedValue([]);
    vi.mocked(fetchRoute).mockResolvedValue(null);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  const AVAILABLE = {
    id: "delivery-7",
    foodSummary: "Prepared sandwiches",
    status: "available",
    businessName: "Green Leaf Cafe",
    pickupAddress: "12 Main St",
    pickupArea: "10010",
    pickupLocation: { latitude: 40.7411, longitude: -73.9897 },
    recipientName: "Sam Reed",
    deliveryAddress: "88 Oak Ave",
    deliveryArea: "11215",
    deliveryLocation: { latitude: 40.71, longitude: -73.95 },
    pickupWindowStart: "2026-11-10T17:00:00.000Z",
  };

  const ASSIGNED = {
    id: "delivery-8",
    foodSummary: "Grocery box",
    status: "accepted",
    volunteerId: "volunteer-1",
    businessName: "Green Leaf Cafe",
    pickupAddress: "12 Main St",
    pickupArea: "10010",
    pickupLocation: { latitude: 40.7411, longitude: -73.9897 },
    recipientName: "Alex Doe",
    deliveryAddress: "9 Elm St",
    deliveryArea: "11215",
    deliveryLocation: { latitude: 40.7, longitude: -73.94 },
  };

  it("shows a volunteer only the delivery area before accepting", async () => {
    vi.mocked(getAvailableDeliveryOpportunities).mockResolvedValue([AVAILABLE]);
    vi.mocked(getAssignedDeliveries).mockResolvedValue([]);

    render(<VolunteerDeliveries profile={APPROVED_VOLUNTEER} />);

    const card = (await screen.findByText("Prepared sandwiches")).closest(
      "article",
    );

    expect(within(card).getByText("Delivery area")).toBeInTheDocument();
    expect(within(card).getByText("11215")).toBeInTheDocument();
    expect(within(card).getByText("12 Main St")).toBeInTheDocument();

    // Not before acceptance: the street, the recipient, or a map link to it.
    expect(within(card).queryByText("88 Oak Ave")).toBeNull();
    expect(within(card).queryByText("Sam Reed")).toBeNull();
    expect(within(card).queryByText("Drop-off")).toBeNull();
    expect(card.querySelector('a[href*="destination"]')).toBeNull();
    expect(card.innerHTML).not.toContain("88 Oak Ave");
  });

  it("labels the preview pins without naming the recipient", async () => {
    vi.mocked(getAvailableDeliveryOpportunities).mockResolvedValue([AVAILABLE]);

    render(<VolunteerDeliveries profile={APPROVED_VOLUNTEER} />);

    await screen.findByText("Prepared sandwiches");

    const props = await waitFor(() => {
      const value = lastMapProps();
      expect(value).not.toBeNull();
      return value;
    });

    expect(props.pickupLabel).toBe("Pickup");
    expect(props.dropoffLabel).toBe("Drop-off");
    expect(props.arcFallback).toBe(true);
    expect(props.arcStyle).toBe("dashed");
    expect(props.variant).toBe("minimal");
    expect(props.compact).toBe(true);

    // Nothing on the preview may spell the recipient's name or street.
    const labels = JSON.stringify([
      props.pickupLabel,
      props.dropoffLabel,
      props.title,
    ]);
    expect(labels).not.toContain("Sam Reed");
    expect(labels).not.toContain("88 Oak Ave");
  });

  it("never puts the business name on a preview pin", async () => {
    vi.mocked(getAvailableDeliveryOpportunities).mockResolvedValue([AVAILABLE]);

    render(<VolunteerDeliveries profile={APPROVED_VOLUNTEER} />);

    await screen.findByText("Prepared sandwiches");

    const props = await waitFor(() => {
      const value = lastMapProps();
      expect(value).not.toBeNull();
      return value;
    });

    expect(props.pickupLabel).toBe("Pickup");
    expect(props.dropoffLabel).toBe("Drop-off");
    expect(JSON.stringify([props.pickupLabel, props.dropoffLabel])).not.toContain(
      "Green Leaf Cafe",
    );
  });

  it("keeps the full address and the recipient name on an assigned card", async () => {
    vi.mocked(getAvailableDeliveryOpportunities).mockResolvedValue([]);
    vi.mocked(getAssignedDeliveries).mockResolvedValue([ASSIGNED]);

    render(<VolunteerDeliveries profile={APPROVED_VOLUNTEER} />);

    const card = (await screen.findByText("Grocery box")).closest("article");

    expect(within(card).getByText("Drop-off")).toBeInTheDocument();
    expect(within(card).getByText("9 Elm St")).toBeInTheDocument();
    expect(within(card).getByText("Alex Doe")).toBeInTheDocument();
    // No map link on an assigned card any more.
    expect(card.querySelector('a[href*="destination"]')).toBeNull();
  });
});

describe("VolunteerDeliveries navigation hand-off", () => {
  const ASSIGNED = {
    id: "delivery-8",
    foodSummary: "Grocery box",
    status: "accepted",
    volunteerId: "volunteer-1",
    businessName: "Green Leaf Cafe",
    pickupAddress: "12 Main St",
    pickupLocation: { latitude: 40.7411, longitude: -73.9897 },
    recipientName: "Alex Doe",
    deliveryAddress: "9 Elm St",
    deliveryLocation: { latitude: 40.71, longitude: -73.95 },
  };

  beforeEach(() => {
    vi.mocked(getAvailableDeliveryOpportunities).mockResolvedValue([]);
    vi.mocked(getCompletedDeliveries).mockResolvedValue([]);
    vi.mocked(getAssignedDeliveries).mockResolvedValue([{ ...ASSIGNED }]);
    vi.mocked(fetchRoute).mockResolvedValue(null);
  });

  const originalGeolocation = navigator.geolocation;

  afterEach(() => {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: originalGeolocation,
    });
    cleanup();
    vi.clearAllMocks();
  });

  it("starts the location watch as soon as a delivery is accepted", async () => {
    const user = userEvent.setup();
    const watchPosition = vi.fn((success) => {
      success({ coords: { latitude: 40.75, longitude: -73.98 } });
      return 7;
    });
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { watchPosition, clearWatch: vi.fn() },
    });

    vi.mocked(getAssignedDeliveries).mockResolvedValue([]);
    vi.mocked(getAvailableDeliveryOpportunities).mockResolvedValue([
      {
        id: "delivery-9",
        foodSummary: "Prepared sandwiches",
        quantity: 12,
        status: "available",
        pickupArea: "10010",
        deliveryArea: "10010",
        pickupLocation: { latitude: 40.7411, longitude: -73.9897 },
        deliveryLocation: { latitude: 40.71, longitude: -73.95 },
      },
    ]);
    vi.mocked(acceptDeliveryRequest).mockResolvedValue({
      id: "delivery-9",
      status: "accepted",
      volunteerId: "volunteer-1",
      pickupLocation: { latitude: 40.7411, longitude: -73.9897 },
    });
    vi.mocked(shareVolunteerLocation).mockResolvedValue({});

    render(<VolunteerDeliveries profile={APPROVED_VOLUNTEER} />);

    await user.click(
      await screen.findByRole("button", { name: "Accept delivery" }),
    );

    // No navigation visit needed: the watch starts on acceptance.
    await waitFor(() => expect(watchPosition).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(shareVolunteerLocation).toHaveBeenCalledWith(
        "delivery-9",
        "volunteer-1",
        { latitude: 40.75, longitude: -73.98 },
      ),
    );
  });

  it("hands one assigned delivery to the navigation page", async () => {
    const user = userEvent.setup();
    const onOpenNavigation = vi.fn();

    render(
      <VolunteerDeliveries
        profile={APPROVED_VOLUNTEER}
        onOpenNavigation={onOpenNavigation}
      />,
    );

    await user.click(
      await screen.findByRole("button", { name: "Open navigation" }),
    );

    expect(onOpenNavigation).toHaveBeenCalledWith("delivery-8");
  });

  it("no longer hosts the multi-stop route plan", async () => {
    render(<VolunteerDeliveries profile={APPROVED_VOLUNTEER} />);

    await screen.findByText("Grocery box");

    expect(document.querySelector(".volunteer-route")).toBeNull();
    expect(screen.queryByText("Recommended route")).toBeNull();
  });

  it("keeps the card's status and labels instead of the inline journey map", async () => {
    render(<VolunteerDeliveries profile={APPROVED_VOLUNTEER} />);

    const card = (await screen.findByText("Grocery box")).closest("article");

    expect(within(card).getByText("Status: Accepted")).toBeInTheDocument();
    expect(within(card).getByText("Accepted")).toBeInTheDocument();
    expect(within(card).getByText("9 Elm St")).toBeInTheDocument();
    expect(
      within(card).getByRole("button", { name: "Open navigation" }),
    ).toBeInTheDocument();

    // The driving surface lives on the navigation page now: no stage chip and
    // no journey panel. The card keeps its own compact preview map instead.
    expect(document.querySelector(".journey-panel")).toBeNull();
    expect(screen.queryByText("Stage 1 of 2")).toBeNull();
    expect(screen.queryByText("Area not specified")).toBeNull();
    expect(card.querySelector('a[href*="destination"]')).toBeNull();

    const props = await waitFor(() => {
      const value = lastMapProps();
      expect(value).not.toBeNull();
      return value;
    });
    expect(props.pickupLabel).toBe("Pickup");
    expect(props.dropoffLabel).toBe("Drop-off");
    expect(props.arcStyle).toBe("dashed");
    expect(props.variant).toBe("minimal");
    // The distance/ETA line routes the business -> recipient preview leg.
    await waitFor(() => expect(fetchRoute).toHaveBeenCalled());
  });
});

describe("VolunteerDeliveries account menu", () => {
  const NAMED_VOLUNTEER = { ...APPROVED_VOLUNTEER, name: "Maya Chen" };

  beforeEach(() => {
    cleanup();
    vi.mocked(getAvailableDeliveryOpportunities).mockResolvedValue([]);
    vi.mocked(getAssignedDeliveries).mockResolvedValue([]);
    vi.mocked(getCompletedDeliveries).mockResolvedValue([]);
    vi.mocked(fetchRoute).mockResolvedValue(null);
  });

  it("puts the logo and account control in a top row above the hero", () => {
    render(<VolunteerDeliveries profile={APPROVED_VOLUNTEER} />);

    const topbar = document.querySelector(".delivery-topbar");

    expect(topbar).not.toBeNull();
    expect(topbar.querySelector(".replate-logo")).not.toBeNull();
    expect(
      within(topbar).getByRole("button", { name: "Account menu" }),
    ).toBeInTheDocument();
    expect(
      topbar.compareDocumentPosition(document.querySelector(".delivery-hero")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // The account button moved out of the hero actions; there is only one.
    expect(
      document.querySelectorAll('[aria-label="Account menu"]'),
    ).toHaveLength(1);
  });

  it("opens the shared account menu from the top row", async () => {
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

  it("keeps an available card free of an ETA", async () => {
    vi.mocked(getAvailableDeliveryOpportunities).mockResolvedValue([
      {
        ...ROUTED_DELIVERY,
        id: "delivery-1",
        status: "awaiting_volunteer",
        volunteerId: null,
      },
    ]);

    render(<VolunteerDeliveries profile={APPROVED_VOLUNTEER} />);

    const map = await waitFor(() => {
      const props = lastMapProps();
      expect(props ?? null).not.toBeNull();
      return props;
    });

    expect(map.zoom).toBe(14);
    // The map draws pins and the crescent only; the card's preview line owns
    // the distance and arrival, and says so honestly when routing gives
    // nothing.
    expect(map.onRoute).toBeUndefined();
    expect(screen.queryByText(/Arrive by/)).not.toBeInTheDocument();
    expect(await screen.findByText("Route unavailable")).toBeInTheDocument();
  });
});
