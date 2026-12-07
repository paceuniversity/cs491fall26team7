// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import CountdownBadge from "./CountdownBadge";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const NOW = new Date(2026, 4, 10, 12, 0, 0);

function listingEndingAt(end) {
  return { pickupEndTime: end };
}

function endIn(offsetMs) {
  return new Date(NOW.getTime() + offsetMs);
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("CountdownBadge (controlled)", () => {
  it("shows exactly 24h remaining", () => {
    render(<CountdownBadge listing={listingEndingAt(endIn(24 * HOUR_MS))} now={NOW} />);

    expect(screen.getByText("24h left")).toBeInTheDocument();
    expect(screen.getByText("24h left").closest(".countdown-badge")).not.toHaveClass(
      "countdown-badge--urgent",
    );
  });

  it("shows hours and minutes under 24h", () => {
    render(
      <CountdownBadge
        listing={listingEndingAt(endIn(23 * HOUR_MS + 45 * MINUTE_MS))}
        now={NOW}
      />,
    );

    expect(screen.getByText("23h 45m left")).toBeInTheDocument();
  });

  it("shows minutes and the urgent tone within the last hour", () => {
    render(
      <CountdownBadge listing={listingEndingAt(endIn(45 * MINUTE_MS))} now={NOW} />,
    );

    const badge = screen.getByText("45m left").closest(".countdown-badge");
    expect(badge).toHaveClass("countdown-badge");
    expect(badge).toHaveClass("countdown-badge--urgent");
    expect(badge).toHaveAccessibleName("Pickup ends in 45 minutes");
    expect(badge).not.toHaveAttribute("aria-label");
    expect(badge).toHaveAttribute("aria-live", "off");
  });

  it("hides the compact visible text from assistive tech", () => {
    render(
      <CountdownBadge
        listing={listingEndingAt(endIn(23 * HOUR_MS + 45 * MINUTE_MS))}
        now={NOW}
      />,
    );

    expect(screen.getByText("23h 45m left")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    expect(screen.getByText("Pickup ends in 23 hours 45 minutes")).toHaveClass(
      "countdown-badge-sr",
    );
  });

  it("renders nothing beyond the 24h warning window", () => {
    render(
      <CountdownBadge
        listing={listingEndingAt(endIn(24 * HOUR_MS + MINUTE_MS))}
        now={NOW}
      />,
    );

    expect(document.querySelector(".countdown-badge")).toBeNull();
  });

  it("renders nothing for expired or missing/invalid pickup times", () => {
    const cases = [
      listingEndingAt(endIn(-MINUTE_MS)),
      {},
      { pickupEndTime: "" },
      { pickupEndTime: "garbage" },
      { pickupEndTime: null },
      "not-a-listing",
      null,
    ];

    for (const listing of cases) {
      expect(() =>
        render(<CountdownBadge listing={listing} now={NOW} />),
      ).not.toThrow();
      expect(document.querySelector(".countdown-badge")).toBeNull();
      cleanup();
    }
  });

  it("accepts a Firestore Timestamp-shaped end", () => {
    render(
      <CountdownBadge
        listing={listingEndingAt({ toDate: () => endIn(2 * HOUR_MS) })}
        now={NOW}
      />,
    );

    expect(screen.getByText("2h left")).toBeInTheDocument();
  });

  it("does not start a timer when controlled", () => {
    vi.useFakeTimers();
    render(<CountdownBadge listing={listingEndingAt(endIn(2 * HOUR_MS))} now={NOW} />);

    expect(vi.getTimerCount()).toBe(0);
    expect(screen.getByText("2h left")).toBeInTheDocument();
  });
});

describe("CountdownBadge (uncontrolled clock)", () => {
  it("ticks with fake timers and cleans up on unmount", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW.getTime()));

    const { unmount } = render(
      <CountdownBadge
        listing={listingEndingAt(
          new Date(NOW.getTime() + HOUR_MS + 59 * MINUTE_MS + 30 * 1000),
        )}
      />,
    );

    expect(screen.getByText("2h left")).toBeInTheDocument();
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    act(() => {
      vi.setSystemTime(new Date(NOW.getTime() + 30 * 1000));
      vi.advanceTimersByTime(30000);
    });

    expect(screen.getByText("1h 59m left")).toBeInTheDocument();

    unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(() => vi.advanceTimersByTime(60000)).not.toThrow();
  });
});
