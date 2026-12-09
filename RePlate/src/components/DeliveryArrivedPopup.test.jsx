// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DeliveryArrivedPopup from "./DeliveryArrivedPopup";
import { subscribeRecipientRequests } from "../services/requestService";

vi.mock("../services/requestService", () => ({
  subscribeRecipientRequests: vi.fn(),
}));

vi.mock("../firebase", () => ({ db: {} }));

vi.mock("firebase/firestore", () => ({
  doc: vi.fn((_db, collection, id) => ({ __type: "listing", collection, id })),
  getDoc: vi.fn(),
}));

const DISMISSED_KEY = "replate:dismissed-arrivals";
const PROFILE = { uid: "recipient-1", role: "recipient" };
const HOUR_MS = 60 * 60 * 1000;

function hoursAgo(hours) {
  return Date.now() - hours * HOUR_MS;
}

function arrivedRequest(overrides = {}) {
  return {
    id: "request-1",
    foodName: "Prepared sandwiches",
    businessName: "Green Leaf Cafe",
    quantity: 2,
    method: "delivery",
    status: "delivered",
    deliveredAt: new Date(hoursAgo(1)).toISOString(),
    ...overrides,
  };
}

let listener = null;

beforeEach(() => {
  listener = null;
  window.localStorage.clear();
  subscribeRecipientRequests.mockImplementation((_uid, onNext) => {
    listener = onNext;
    return () => {
      listener = null;
    };
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.localStorage.clear();
  document.body.style.overflow = "";
});

function renderPopup(overrides = {}) {
  const onNavigate = vi.fn();
  const view = render(
    <DeliveryArrivedPopup profile={PROFILE} onNavigate={onNavigate} {...overrides} />,
  );

  return { onNavigate, ...view };
}

function emit(rows) {
  act(() => {
    listener?.(rows);
  });
}

function storedDismissed() {
  return JSON.parse(window.localStorage.getItem(DISMISSED_KEY));
}

describe("DeliveryArrivedPopup eligibility", () => {
  it("announces a delivery that arrived an hour ago", () => {
    renderPopup();
    emit([arrivedRequest()]);

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleName("Your order has arrived!");
    const title = screen.getByRole("heading", { name: "Your order has arrived!" });
    expect(title).toBeInTheDocument();
    expect(title.textContent.replace(/\s+/g, " ").trim()).toBe(
      "Your order has arrived!",
    );
    expect(title.querySelector(".delivery-arrived-bang")?.textContent).toBe("!");
    expect(screen.getByText("Enjoy your meal.")).toBeInTheDocument();
    expect(screen.getByText("Prepared sandwiches")).toBeInTheDocument();
    expect(screen.getByText("Green Leaf Cafe")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Got it" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View order" })).toBeInTheDocument();
    expect(
      document.querySelector(".delivery-arrived-overlay .request-thumb"),
    ).not.toBeNull();
  });

  it("celebrates with an eyebrow, the badge and a 72px photo", () => {
    renderPopup();
    emit([arrivedRequest()]);

    expect(screen.getByText("Order delivered")).toBeInTheDocument();
    expect(
      screen.getByText("Order delivered", { selector: ".delivery-arrived-eyebrow" }),
    ).toBeInTheDocument();

    const badge = document.querySelector(".delivery-arrived-badge");
    expect(badge).not.toBeNull();
    expect(badge).toHaveAttribute("aria-hidden", "true");
    expect(badge.querySelector("i.bi-check-lg")).not.toBeNull();

    const confetti = document.querySelectorAll(".delivery-arrived-confetti span");
    expect(confetti).toHaveLength(6);

    const thumb = document.querySelector(".delivery-arrived-thumb");
    expect(thumb).not.toBeNull();
    expect(thumb).toHaveClass("request-thumb");
    expect(thumb.style.width).toBe("72px");
    expect(thumb.style.height).toBe("72px");
  });

  it("shows the delivery address only when the request has one", () => {
    renderPopup();
    emit([arrivedRequest({ deliveryAddress: "5 Pine St" })]);

    expect(screen.getByText("Delivered to 5 Pine St")).toBeInTheDocument();
  });

  it("does not invent an address line without one", () => {
    renderPopup();
    emit([arrivedRequest({ deliveryAddress: undefined })]);

    expect(screen.queryByText(/Delivered to/)).not.toBeInTheDocument();
    expect(document.querySelector(".delivery-arrived-address")).toBeNull();
  });

  it("wires the headline and the greeting as the dialog's name and description", () => {
    renderPopup();
    emit([arrivedRequest()]);

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAccessibleName("Your order has arrived!");
    expect(dialog).toHaveAccessibleDescription("Enjoy your meal.");
  });

  it("stays quiet for an order that finished 30 hours ago", () => {
    renderPopup();
    emit([
      arrivedRequest({
        status: "completed",
        deliveredAt: undefined,
        completedAt: hoursAgo(30),
      }),
    ]);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("stays quiet for a cancelled request", () => {
    renderPopup();
    emit([arrivedRequest({ status: "cancelled" })]);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("stays quiet for an order that was already dismissed", () => {
    window.localStorage.setItem(DISMISSED_KEY, JSON.stringify(["request-1"]));

    renderPopup();
    emit([arrivedRequest()]);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("survives a corrupt stored list and still announces the order", () => {
    window.localStorage.setItem(DISMISSED_KEY, "{oops");

    renderPopup();
    emit([arrivedRequest()]);

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Your order has arrived!" }),
    ).toBeInTheDocument();
  });

  it("subscribes to nothing without a signed-in recipient", () => {
    renderPopup({ profile: null });
    emit([arrivedRequest()]);

    expect(subscribeRecipientRequests).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("DeliveryArrivedPopup dismissing", () => {
  it("remembers Got it and closes the card", async () => {
    const user = userEvent.setup();
    renderPopup();
    emit([arrivedRequest()]);

    await user.click(screen.getByRole("button", { name: "Got it" }));

    expect(storedDismissed()).toEqual(["request-1"]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens My Orders from View order", async () => {
    const user = userEvent.setup();
    const { onNavigate } = renderPopup();
    emit([arrivedRequest()]);

    await user.click(screen.getByRole("button", { name: "View order" }));

    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(onNavigate).toHaveBeenCalledWith("my-requests");
    expect(storedDismissed()).toEqual(["request-1"]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes with Escape", async () => {
    const user = userEvent.setup();
    renderPopup();
    emit([arrivedRequest()]);

    await user.keyboard("{Escape}");

    expect(storedDismissed()).toEqual(["request-1"]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes with the backdrop", async () => {
    const user = userEvent.setup();
    renderPopup();
    emit([arrivedRequest()]);

    await user.click(screen.getByRole("button", { name: "Close" }));

    expect(storedDismissed()).toEqual(["request-1"]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes with the X button", async () => {
    const user = userEvent.setup();
    renderPopup();
    emit([arrivedRequest()]);

    await user.click(screen.getByRole("button", { name: "Close popup" }));

    expect(storedDismissed()).toEqual(["request-1"]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("does not re-open for the same order on a later snapshot", async () => {
    const user = userEvent.setup();
    renderPopup();
    emit([arrivedRequest()]);

    await user.click(screen.getByRole("button", { name: "Got it" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    emit([arrivedRequest()]);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
