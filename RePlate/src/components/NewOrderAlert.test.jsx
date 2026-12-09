// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import NewOrderAlert from "./NewOrderAlert";

// The banner is how a business hears about a request that arrived while they
// were already looking at the dashboard, so these tests pin down when it is
// allowed to speak: never for the orders that were on the page at load, never
// twice for the same order, and never as a surprise sound.
const SEEN_KEY = "replate:business-seen-orders";
const CHIME_REPEAT_MS = 2500;

const originalAudioContext = window.AudioContext;
const originalWebkitAudioContext = window.webkitAudioContext;

// Every context the component creates, so a test can inspect the last one.
let contexts = [];

// Stand-in for Web Audio: suspended until the visitor clicks, which is exactly
// what a browser does before the first gesture.
class MockAudioContext {
  constructor() {
    this.state = "suspended";
    this.currentTime = 0;
    this.destination = { name: "destination" };
    this.resume = vi.fn(() => {
      this.state = "running";
      return Promise.resolve();
    });
    this.close = vi.fn(() => {
      this.state = "closed";
      return Promise.resolve();
    });
    this.createOscillator = vi.fn(() => ({
      type: "sine",
      frequency: { value: 0, setValueAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    }));
    this.createGain = vi.fn(() => ({
      gain: {
        value: 1,
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
      disconnect: vi.fn(),
    }));

    contexts.push(this);
  }
}

function pendingRow(id, foodName, overrides = {}) {
  return {
    id,
    foodName,
    quantity: 2,
    recipientName: "Ada",
    status: "pending",
    createdAt: "2026-12-08T09:00:00.000Z",
    businessId: "business-1",
    ...overrides,
  };
}

const SANDWICHES = pendingRow("request-1", "Prepared sandwiches");
const SOUP = pendingRow("request-2", "Tomato soup");
const SALAD = pendingRow("request-3", "Garden salad");

function renderAlert(initialRequests, overrides = {}) {
  const onViewOrders = vi.fn();
  const onAcknowledge = vi.fn();
  const props = { onViewOrders, onAcknowledge, ...overrides };
  const view = render(<NewOrderAlert requests={initialRequests} {...props} />);

  const rerenderWith = (requests) =>
    view.rerender(<NewOrderAlert requests={requests} {...props} />);

  return { ...view, rerenderWith, onViewOrders, onAcknowledge };
}

// A snapshot that is already on screen, then the one that arrives later.
function renderThenArrive(firstRequests, laterRequests) {
  const alert = renderAlert(firstRequests);
  alert.rerenderWith(laterRequests);
  return alert;
}

function storedSeenIds() {
  const raw = window.localStorage.getItem(SEEN_KEY);
  return raw === null ? null : JSON.parse(raw);
}

function setDocumentHidden(hidden) {
  Object.defineProperty(document, "hidden", {
    configurable: true,
    get: () => hidden,
  });
}

function emitVisibilityChange() {
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

beforeEach(() => {
  contexts = [];
  window.localStorage.clear();
  window.AudioContext = MockAudioContext;
  delete window.webkitAudioContext;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  window.localStorage.clear();

  if (originalAudioContext === undefined) delete window.AudioContext;
  else window.AudioContext = originalAudioContext;

  if (originalWebkitAudioContext === undefined) delete window.webkitAudioContext;
  else window.webkitAudioContext = originalWebkitAudioContext;

  // The test that fakes a hidden tab installs an own property on `document`.
  delete document.hidden;
});

describe("NewOrderAlert detection", () => {
  it("seeds silently from the first snapshot", () => {
    renderAlert([SANDWICHES, SOUP]);

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(window.localStorage.getItem(SEEN_KEY)).toBeNull();
  });

  it("stays quiet for a snapshot that only repeats known ids", () => {
    renderThenArrive([SANDWICHES, SOUP], [SANDWICHES, SOUP]);

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("announces a request that arrives later", () => {
    renderThenArrive([SANDWICHES], [SANDWICHES, SALAD]);

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByText("1 new order")).toBeInTheDocument();
    expect(
      screen.getByText("Garden salad", { selector: ".new-order-alert-foods" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("A recipient is waiting for your reply."),
    ).toBeInTheDocument();
  });

  it("names both requests when two arrive at once", () => {
    renderThenArrive([SANDWICHES], [SANDWICHES, SOUP, SALAD]);

    expect(screen.getByText("2 new orders")).toBeInTheDocument();

    const foods = screen.getByText(/Tomato soup/, {
      selector: ".new-order-alert-foods",
    });
    expect(foods.textContent).toContain("Tomato soup");
    expect(foods.textContent).toContain("Garden salad");
    expect(
      screen.getByText("Recipients are waiting for your reply."),
    ).toBeInTheDocument();
  });

  it("caps the food names at two and marks the rest", () => {
    renderThenArrive(
      [SANDWICHES],
      [SANDWICHES, SOUP, SALAD, pendingRow("request-4", "Fruit boxes")],
    );

    expect(screen.getByText("3 new orders")).toBeInTheDocument();

    const foods = document.querySelector(".new-order-alert-foods");
    expect(foods.textContent).toContain("Tomato soup");
    expect(foods.textContent).toContain("Garden salad");
    expect(foods.textContent).toContain("and 1 more");
    expect(foods.textContent).not.toContain("Fruit boxes");
  });

  it("never fires twice for the same id, even across a dismissal", async () => {
    const user = userEvent.setup();
    const alert = renderThenArrive([SANDWICHES], [SANDWICHES, SOUP]);

    expect(screen.getByText("1 new order")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // The same snapshot arriving again (a later render) must stay silent.
    alert.rerenderWith([SANDWICHES, SOUP]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // ...but a genuinely new order still gets through, exactly once.
    alert.rerenderWith([SANDWICHES, SOUP, SALAD]);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByText("1 new order")).toBeInTheDocument();
  });

  it("stays quiet for ids a previous visit already dismissed", () => {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(["request-2"]));

    renderAlert([SANDWICHES, SOUP]);

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    // Seeding never writes: only a dismissal does.
    expect(storedSeenIds()).toEqual(["request-2"]);
  });

  it("ignores rows with no usable id", () => {
    renderThenArrive(
      [SANDWICHES],
      [
        SANDWICHES,
        pendingRow("", "Anonymous order"),
        { ...pendingRow("request-9", "Anonymous order"), id: undefined },
      ],
    );

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("ignores requests that are not pending", () => {
    renderThenArrive(
      [SANDWICHES],
      [
        SANDWICHES,
        pendingRow("request-5", "Accepted food", { status: "accepted" }),
        pendingRow("request-6", "Cancelled food", { status: "cancelled" }),
      ],
    );

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("renders nothing for a missing requests prop", () => {
    const { container } = renderAlert(undefined);

    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("survives a corrupt stored list", () => {
    window.localStorage.setItem(SEEN_KEY, "{not json");

    renderThenArrive([SANDWICHES], [SANDWICHES, SOUP]);

    expect(screen.getByText("1 new order")).toBeInTheDocument();
  });
});

describe("NewOrderAlert dismissal", () => {
  it("hides on Dismiss and remembers the id", async () => {
    const user = userEvent.setup();
    const alert = renderThenArrive([SANDWICHES], [SANDWICHES, SOUP]);

    await user.click(screen.getByRole("button", { name: "Dismiss" }));

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(storedSeenIds()).toEqual(["request-2"]);
    expect(alert.onAcknowledge).toHaveBeenCalledTimes(1);
    expect(alert.onViewOrders).not.toHaveBeenCalled();
  });

  it("keeps the ids an earlier visit stored when it writes", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(["request-old"]));

    renderThenArrive([SANDWICHES], [SANDWICHES, SOUP]);
    await user.click(screen.getByRole("button", { name: "Dismiss" }));

    expect(storedSeenIds()).toEqual(["request-old", "request-2"]);
  });

  it("calls onViewOrders once, then dismisses itself", async () => {
    const user = userEvent.setup();
    const alert = renderThenArrive([SANDWICHES], [SANDWICHES, SOUP]);

    await user.click(screen.getByRole("button", { name: "View orders" }));

    expect(alert.onViewOrders).toHaveBeenCalledTimes(1);
    expect(alert.onAcknowledge).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(storedSeenIds()).toEqual(["request-2"]);
  });

  it("stays up until it is dismissed", () => {
    const alert = renderThenArrive([SANDWICHES], [SANDWICHES, SOUP]);

    // Later snapshots that only repeat seen ids must not take it away.
    alert.rerenderWith([SANDWICHES, SOUP]);

    expect(screen.getByRole("alert")).toBeInTheDocument();
  });
});

describe("NewOrderAlert sound", () => {
  it("shows the enable button while the browser waits for a gesture", () => {
    renderThenArrive([SANDWICHES], [SANDWICHES, SOUP]);

    expect(
      screen.getByRole("button", { name: "Enable alert sound" }),
    ).toBeInTheDocument();
    expect(contexts).toHaveLength(1);
    expect(contexts[0].state).toBe("suspended");
    expect(contexts[0].createOscillator).not.toHaveBeenCalled();
  });

  it("starts the chime only after the enable button is clicked", async () => {
    const user = userEvent.setup();
    renderThenArrive([SANDWICHES], [SANDWICHES, SOUP]);

    const context = contexts[0];
    expect(context.createOscillator).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Enable alert sound" }));

    expect(context.resume).toHaveBeenCalled();
    expect(context.createOscillator).toHaveBeenCalled();
    expect(
      screen.queryByRole("button", { name: "Enable alert sound" }),
    ).not.toBeInTheDocument();
  });

  it("repeats the chime on a timer and stops it when unmounted", () => {
    vi.useFakeTimers();

    const alert = renderThenArrive([SANDWICHES], [SANDWICHES, SOUP]);
    fireEvent.click(screen.getByRole("button", { name: "Enable alert sound" }));

    const context = contexts[0];
    const firstChime = context.createOscillator.mock.calls.length;
    expect(firstChime).toBeGreaterThan(0);

    act(() => {
      vi.advanceTimersByTime(CHIME_REPEAT_MS);
    });
    const secondChime = context.createOscillator.mock.calls.length;
    expect(secondChime).toBeGreaterThan(firstChime);

    alert.unmount();

    // The interval is the only timer the banner owns, and it is gone.
    expect(vi.getTimerCount()).toBe(0);
    expect(context.close).toHaveBeenCalled();

    vi.advanceTimersByTime(CHIME_REPEAT_MS * 4);
    expect(context.createOscillator.mock.calls.length).toBe(secondChime);
  });

  it("stops the chime when dismissed and does not start it again", () => {
    vi.useFakeTimers();

    renderThenArrive([SANDWICHES], [SANDWICHES, SOUP]);
    fireEvent.click(screen.getByRole("button", { name: "Enable alert sound" }));

    const context = contexts[0];
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));

    const atDismiss = context.createOscillator.mock.calls.length;
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // Four more chime slots go by without a single tone.
    vi.advanceTimersByTime(CHIME_REPEAT_MS * 4);
    expect(context.createOscillator.mock.calls.length).toBe(atDismiss);
  });

  it("pauses while the tab is hidden and resumes when it is visible", () => {
    vi.useFakeTimers();

    renderThenArrive([SANDWICHES], [SANDWICHES, SOUP]);
    fireEvent.click(screen.getByRole("button", { name: "Enable alert sound" }));

    const context = contexts[0];
    act(() => {
      vi.advanceTimersByTime(CHIME_REPEAT_MS);
    });
    const beforeHiding = context.createOscillator.mock.calls.length;
    expect(beforeHiding).toBeGreaterThan(0);

    setDocumentHidden(true);
    emitVisibilityChange();

    vi.advanceTimersByTime(CHIME_REPEAT_MS * 4);
    expect(context.createOscillator.mock.calls.length).toBe(beforeHiding);

    setDocumentHidden(false);
    emitVisibilityChange();
    act(() => {
      vi.advanceTimersByTime(CHIME_REPEAT_MS);
    });
    expect(context.createOscillator.mock.calls.length).toBeGreaterThan(beforeHiding);
  });

  it("falls back to a muted note when the browser has no Web Audio", () => {
    delete window.AudioContext;
    delete window.webkitAudioContext;

    renderThenArrive([SANDWICHES], [SANDWICHES, SOUP]);

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(
      screen.getByText("Sound isn't available in this browser."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Enable alert sound" }),
    ).not.toBeInTheDocument();
    expect(contexts).toHaveLength(0);
  });

  it("falls back to the muted note when the constructor throws", () => {
    window.AudioContext = vi.fn(() => {
      throw new Error("audio blocked");
    });

    renderThenArrive([SANDWICHES], [SANDWICHES, SOUP]);

    expect(
      screen.getByText("Sound isn't available in this browser."),
    ).toBeInTheDocument();
  });
});
