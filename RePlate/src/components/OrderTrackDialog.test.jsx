// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { doc, getDoc, onSnapshot } from "firebase/firestore";
import OrderTrackDialog from "./OrderTrackDialog";
import { geocodeAddress } from "../services/geocodingService";

vi.mock("../firebase", () => ({ db: {} }));

vi.mock("firebase/firestore", () => ({
  doc: vi.fn((_db, collection, id) => ({ __type: "listing", collection, id })),
  getDoc: vi.fn(),
  // The delivery map subscribes to the request document for the volunteer fix.
  onSnapshot: vi.fn(() => () => {}),
}));

const { deliveryRouteMapMock } = vi.hoisted(() => ({
  deliveryRouteMapMock: vi.fn((props) => (
    <div data-testid="route-map">{props.title}</div>
  )),
}));

vi.mock("./DeliveryRouteMap.jsx", () => ({
  default: deliveryRouteMapMock,
}));

const { pickupRouteDialogMock } = vi.hoisted(() => ({
  pickupRouteDialogMock: vi.fn(() => <div data-testid="pickup-route-dialog" />),
}));

vi.mock("./PickupRouteDialog", () => ({
  default: pickupRouteDialogMock,
}));

// The pickup map asks for a route only once a position exists; these tests have
// none, so the mock keeps jsdom from ever reaching the network.
vi.mock("../services/routeService", () => ({
  fetchRoute: vi.fn().mockResolvedValue(null),
}));
// Addresses resolve through the geocoder; these tests supply their own answer.
vi.mock("../services/geocodingService", () => ({
  geocodeAddress: vi.fn().mockResolvedValue(null),
}));


const PROFILE = { uid: "recipient-1", role: "recipient" };

function buildRequest(overrides = {}) {
  return {
    id: "request-1",
    foodName: "Prepared sandwiches",
    businessName: "Green Leaf Cafe",
    quantity: 2,
    method: "delivery",
    status: "volunteer_assigned",
    volunteerName: "Maya Chen",
    deliveryAddress: "5 Pine St",
    createdAt: 200,
    pickupLocation: { latitude: 40.7411, longitude: -73.9897 },
    deliveryLocation: { latitude: 40.71, longitude: -73.95 },
    volunteerLocation: { latitude: 40.73, longitude: -73.97 },
    ...overrides,
  };
}

function renderDialog(request = buildRequest(), overrides = {}) {
  const onClose = vi.fn();
  const onNavigate = vi.fn();
  const view = render(
    <OrderTrackDialog
      request={request}
      profile={PROFILE}
      onClose={onClose}
      onNavigate={onNavigate}
      {...overrides}
    />,
  );

  return { onClose, onNavigate, ...view };
}

let opener;

// Defaults to "this listing has no photo", so a test only has to set up the
// listing read it actually cares about.
function noListingPhoto() {
  return { exists: () => false, data: () => ({}) };
}

function listingSnapshot(image) {
  return { exists: () => true, data: () => ({ image }) };
}

beforeEach(() => {
  getDoc.mockResolvedValue(noListingPhoto());
  opener = document.createElement("button");
  opener.textContent = "Open order";
  document.body.appendChild(opener);
  opener.focus();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  opener.remove();
  document.body.style.overflow = "";
});

describe("OrderTrackDialog content", () => {
  it("renders the three-message headline, steps and map props", async () => {
    renderDialog();

    const dialog = screen.getByRole("dialog", { name: "Prepared sandwiches" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(
      screen.getByText("Heading your way", { selector: ".order-track-status" }),
    ).toBeInTheDocument();

    const steps = Array.from(document.querySelectorAll(".order-track-step")).map(
      (step) => `${step.className.split("--")[1]} :: ${step.textContent}`,
    );
    expect(steps).toEqual([
      "done :: Preparing your order",
      "current :: Heading your way",
      "upcoming :: Almost here!",
      "upcoming :: Delivered",
    ]);

    expect(await screen.findByTestId("route-map")).toBeInTheDocument();
    await waitFor(() => expect(deliveryRouteMapMock).toHaveBeenCalled());
    expect(deliveryRouteMapMock.mock.calls.at(-1)[0]).toMatchObject({
      pickup: { latitude: 40.7411, longitude: -73.9897 },
      dropoff: { latitude: 40.71, longitude: -73.95 },
      live: { latitude: 40.73, longitude: -73.97 },
      title: "Delivery progress",
    });

    expect(screen.getByText("Volunteer: Maya Chen")).toBeInTheDocument();
    expect(screen.getByText("5 Pine St")).toBeInTheDocument();
    expect(screen.getByText(/2 servings/)).toBeInTheDocument();
    expect(screen.getByText(/Free delivery/)).toBeInTheDocument();
  });

  it("shows the map fallback when a delivery has no pins", async () => {
    renderDialog(
      buildRequest({
        pickupLocation: undefined,
        deliveryLocation: undefined,
        volunteerLocation: undefined,
        deliveryAddress: undefined,
      }),
    );

    expect(
      await screen.findByText(
        "Map appears once the pickup and delivery addresses are set.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("route-map")).not.toBeInTheDocument();
  });

  it("uses pickup wording for a pickup request", async () => {
    renderDialog(
      buildRequest({
        method: "pickup",
        status: "ready",
        deliveryAddress: undefined,
        pickupAddress: "12 Main St",
      }),
    );

    expect(
      screen.getByText("Ready for pickup", { selector: ".order-track-status" }),
    ).toBeInTheDocument();
    expect(screen.getByText("12 Main St")).toBeInTheDocument();
    // A pickup order shows the business preview where a delivery shows its map.
    expect(await screen.findByTestId("route-map")).toHaveTextContent(
      "Pickup map for Green Leaf Cafe",
    );
  });

  it("maps an address-only delivery once the geocoder answers", async () => {
    geocodeAddress
      .mockResolvedValueOnce({ latitude: 40.7411, longitude: -73.9897 })
      .mockResolvedValueOnce({ latitude: 40.71, longitude: -73.95 });

    renderDialog(
      buildRequest({
        pickupLocation: undefined,
        deliveryLocation: undefined,
        volunteerLocation: undefined,
        deliveryAddress: "5 Pine St, Brooklyn, NY 11215",
        pickupAddress: "12 Main St, Brooklyn, NY 11215",
      }),
    );

    await waitFor(() =>
      expect(deliveryRouteMapMock.mock.calls.length).toBeGreaterThan(0),
    );
    expect(deliveryRouteMapMock.mock.calls.at(-1)[0]).toMatchObject({
      pickup: { latitude: 40.7411, longitude: -73.9897 },
      dropoff: { latitude: 40.71, longitude: -73.95 },
      title: "Delivery progress",
    });
    expect(geocodeAddress).toHaveBeenCalledWith(
      "12 Main St, Brooklyn, NY 11215",
    );
    expect(geocodeAddress).toHaveBeenCalledWith(
      "5 Pine St, Brooklyn, NY 11215",
    );
  });

  it("waits for a fresh volunteer fix, then draws it on the delivery map", async () => {
    renderDialog(
      buildRequest({
        status: "volunteer_assigned",
        volunteerLocation: undefined,
        volunteerName: "Maya Chen",
      }),
    );

    expect(
      screen.getByText("Waiting for the volunteer's location…"),
    ).toBeInTheDocument();

    const snapshotCallback = onSnapshot.mock.calls.at(-1)[1];
    act(() => {
      snapshotCallback({
        data: () => ({
          volunteerLocation: {
            latitude: 40.725,
            longitude: -73.965,
            updatedAt: new Date(),
          },
        }),
      });
    });

    await waitFor(() =>
      expect(deliveryRouteMapMock.mock.calls.at(-1)[0].live).toEqual({
        latitude: 40.725,
        longitude: -73.965,
      }),
    );
    expect(
      screen.queryByText("Waiting for the volunteer's location…"),
    ).not.toBeInTheDocument();
    // The recipient's own dot stays off until they enable it.
    expect(deliveryRouteMapMock.mock.calls.at(-1)[0].viewer).toBeUndefined();
  });

  it("opens the pickup route from Enlarge map without closing the order", async () => {
    const user = userEvent.setup();
    renderDialog(
      buildRequest({
        method: "pickup",
        status: "ready",
        deliveryAddress: undefined,
        pickupAddress: "12 Main St",
      }),
    );

    await user.click(
      await screen.findByRole("button", { name: "Enlarge map" }),
    );

    expect(pickupRouteDialogMock).toHaveBeenCalledTimes(1);
    expect(pickupRouteDialogMock.mock.calls[0][0]).toMatchObject({
      request: expect.objectContaining({ id: "request-1", method: "pickup" }),
    });
    // The order window's pickup map draws: never the thumbnail variant, and no
    // route geometry until the position and the lookup exist.
    const mapProps = deliveryRouteMapMock.mock.calls.at(-1)[0];
    expect(mapProps.variant ?? "navigation").not.toBe("minimal");
    expect(mapProps.pickupLabel).toBe("Pickup");
    expect(mapProps.routeGeometry).toBeUndefined();
  });

  it("shows no map and no route for a pickup without a pin", () => {
    renderDialog(
      buildRequest({
        method: "pickup",
        pickupLocation: undefined,
        deliveryAddress: undefined,
        pickupAddress: "12 Main St",
      }),
    );

    expect(screen.getByText("12 Main St")).toBeInTheDocument();
    expect(screen.queryByTestId("route-map")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Open the route/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(
        "Map appears once the pickup and delivery addresses are set.",
      ),
    ).not.toBeInTheDocument();
  });

  it("ticks every step of a delivered order and none while preparing", () => {
    const { unmount } = renderDialog(buildRequest({ status: "delivered" }));

    const deliveredSteps = Array.from(
      document.querySelectorAll(".order-track-step"),
    );
    expect(deliveredSteps).toHaveLength(4);
    // The last step stays current after delivery, so its tick lives in the
    // current dot: four ticks across four steps.
    expect(deliveredSteps[3].className).toContain("--current");
    expect(
      document.querySelectorAll(".order-track-step-dot .bi-check-lg"),
    ).toHaveLength(4);

    unmount();

    renderDialog(buildRequest({ status: "preparing" }));

    expect(document.querySelectorAll(".order-track-step")).toHaveLength(4);
    expect(
      document.querySelectorAll(".order-track-step-dot .bi-check-lg"),
    ).toHaveLength(0);
  });

  it("names the finished state Delivered in the status and the last step", () => {
    renderDialog(buildRequest({ status: "delivered" }));

    expect(
      screen.getByText("Delivered", { selector: ".order-track-status" }),
    ).toBeInTheDocument();
    expect(
      Array.from(document.querySelectorAll(".order-track-step-label")).at(-1)
        .textContent,
    ).toBe("Delivered");
  });
});

describe("OrderTrackDialog delivery status matrix", () => {
  const evidence = {
    deliveryAddress: "9 Elm St",
    deliveryLocation: { latitude: 40.71, longitude: -73.95 },
    volunteerId: "v1",
    volunteerName: "Maya",
    deliveryRequestId: "d1",
  };

  const cases = [
    ["delivery method", { ...evidence, method: "delivery", status: "completed" }, "Delivered"],
    ["no method, full evidence", { ...evidence, method: undefined, status: "completed" }, "Delivered"],
    ["capitalised method", { method: "Delivery", status: "completed" }, "Delivered"],
    ["deliveryRequest method", { method: "deliveryRequest", status: "completed" }, "Delivered"],
    ["dash-cased method", { method: "delivery-request", status: "completed" }, "Delivered"],
    ["address-only evidence", { deliveryAddress: "9 Elm St", method: undefined, status: "completed" }, "Delivered"],
    ["delivered status", { ...evidence, method: "delivery", status: "delivered" }, "Delivered"],
    ["bare delivered status", { method: undefined, status: "delivered" }, "Delivered"],
    ["pickup completed", { method: "pickup", status: "completed" }, "Picked up"],
  ];

  it.each(cases)("prints %s as %s", (label, request, expected) => {
    renderDialog(
      buildRequest({
        ...request,
        deliveryLocation: request.deliveryLocation ?? undefined,
        volunteerName: request.volunteerName ?? undefined,
      }),
    );

    expect(
      screen.getByText(expected, { selector: ".order-track-status" }),
    ).toBeInTheDocument();
    expect(
      Array.from(document.querySelectorAll(".order-track-step-label")).at(-1)
        .textContent,
    ).toBe(expected);
  });
});

describe("OrderTrackDialog photo", () => {
  it("shows the request's own photo and no placeholder", () => {
    const { container } = renderDialog(
      buildRequest({ image: "https://example.com/window.jpg" }),
    );

    const photo = container.querySelector(".order-track-header-thumb");
    expect(photo).toHaveClass("request-thumb");
    expect(photo.tagName).toBe("IMG");
    expect(photo).toHaveAttribute("src", "https://example.com/window.jpg");
    expect(photo).toHaveAccessibleName(
      "Prepared sandwiches from Green Leaf Cafe",
    );
    expect(
      container.querySelector(".request-thumb--placeholder"),
    ).not.toBeInTheDocument();
    expect(container.querySelector(".order-track-thumb")).not.toBeInTheDocument();
    expect(getDoc).not.toHaveBeenCalled();
  });

  it("falls back to the listing photo when the request has none", async () => {
    getDoc.mockResolvedValue(listingSnapshot("https://example.com/window.jpg"));

    const { container } = renderDialog(
      buildRequest({ listingId: "listing-dialog-1" }),
    );

    await waitFor(() => {
      expect(container.querySelector(".order-track-header-thumb")).toHaveAttribute(
        "src",
        "https://example.com/window.jpg",
      );
    });

    expect(doc).toHaveBeenCalledWith(
      expect.anything(),
      "foodListings",
      "listing-dialog-1",
    );
    expect(
      container.querySelector(".request-thumb--placeholder"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("img", {
        name: "Prepared sandwiches from Green Leaf Cafe",
      }),
    ).toBeInTheDocument();
  });

  it("shows the basket placeholder when there is no photo at all", () => {
    const { container } = renderDialog();

    const photo = container.querySelector(".order-track-header-thumb");
    expect(photo).toHaveClass("request-thumb--placeholder");
    expect(photo.querySelector("i.bi-basket")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(getDoc).not.toHaveBeenCalled();
  });

  it("puts the small photo first in the header, beside the names", () => {
    const { container } = renderDialog(
      buildRequest({ image: "https://example.com/window.jpg" }),
    );

    const header = container.querySelector(".order-track-header");
    expect(header).not.toBeNull();
    expect(Array.from(header.children).map((child) => child.className)).toEqual([
      "request-thumb order-track-header-thumb",
      "order-track-header-text",
    ]);

    const thumb = header.querySelector(".order-track-header-thumb");
    const text = header.querySelector(".order-track-header-text");
    expect(thumb.compareDocumentPosition(text)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(header.firstElementChild).toBe(thumb);
    expect(header.lastElementChild).toBe(text);
    expect(text.querySelector("h2")?.textContent).toBe("Prepared sandwiches");
    expect(text.querySelector(".order-track-business")?.textContent).toBe(
      "Green Leaf Cafe",
    );
  });

  it("no longer renders the wide banner photo", () => {
    const { container } = renderDialog(
      buildRequest({ image: "https://example.com/window.jpg" }),
    );

    expect(container.querySelector(".order-track-photo")).toBeNull();
    expect(container.querySelector(".order-track-summary")).toBeNull();
    expect(container.querySelectorAll(".order-track-header img")).toHaveLength(1);
  });
});

describe("OrderTrackDialog route progress", () => {
  it("shows the calculating chip until the map reports a route", async () => {
    renderDialog();

    expect(screen.getByText("Calculating route…")).toBeInTheDocument();

    expect(await screen.findByTestId("route-map")).toBeInTheDocument();

    const { onRoute } = deliveryRouteMapMock.mock.calls.at(-1)[0];
    act(() => {
      onRoute({ distanceMeters: 1000, durationSeconds: 180 });
    });

    expect(screen.queryByText("Calculating route…")).not.toBeInTheDocument();
    expect(screen.getByTestId("route-map")).toBeInTheDocument();
  });

  it("hides the chip when the route fails to resolve", async () => {
    renderDialog();

    expect(await screen.findByTestId("route-map")).toBeInTheDocument();

    const { onRoute } = deliveryRouteMapMock.mock.calls.at(-1)[0];
    act(() => {
      onRoute(null);
    });

    expect(screen.queryByText("Calculating route…")).not.toBeInTheDocument();
    expect(screen.getByTestId("route-map")).toBeInTheDocument();
  });

  it("never shows the chip without coordinates", async () => {
    renderDialog(
      buildRequest({
        pickupLocation: undefined,
        deliveryLocation: undefined,
        volunteerLocation: undefined,
        deliveryAddress: undefined,
      }),
    );

    expect(screen.queryByText("Calculating route…")).not.toBeInTheDocument();
    expect(
      await screen.findByText(
        "Map appears once the pickup and delivery addresses are set.",
      ),
    ).toBeInTheDocument();
  });
});

describe("OrderTrackDialog closing", () => {
  it("closes with the X button", async () => {
    const user = userEvent.setup();
    const { onClose } = renderDialog();

    await user.click(screen.getByRole("button", { name: "Close order" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes with Escape", async () => {
    const user = userEvent.setup();
    const { onClose } = renderDialog();

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes with the shaded backdrop but not when the card is clicked", async () => {
    const user = userEvent.setup();
    const { onClose } = renderDialog();

    await user.click(screen.getByRole("dialog"));
    expect(onClose).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole("button", { name: "Close the order window" }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes with the quiet Close action", async () => {
    const user = userEvent.setup();
    const { onClose } = renderDialog();

    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("navigates to all orders and closes", async () => {
    const user = userEvent.setup();
    const { onClose, onNavigate } = renderDialog();

    await user.click(screen.getByRole("button", { name: "All orders" }));

    expect(onNavigate).toHaveBeenCalledWith("my-requests");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("OrderTrackDialog focus and scroll", () => {
  it("locks body scroll, focuses the card and restores both on close", async () => {
    const { unmount } = renderDialog();

    await waitFor(() =>
      expect(screen.getByRole("dialog")).toHaveFocus(),
    );
    expect(document.body.style.overflow).toBe("hidden");

    unmount();

    expect(document.body.style.overflow).toBe("");
    expect(opener).toHaveFocus();
  });

  it("traps Tab inside the dialog", async () => {
    const user = userEvent.setup();
    renderDialog();

    const buttons = Array.from(
      screen.getByRole("dialog").querySelectorAll("button:not([disabled])"),
    );
    const last = buttons[buttons.length - 1];

    last.focus();
    await user.tab();

    expect(screen.getByRole("dialog")).toContainElement(
      document.activeElement,
    );
  });
});
