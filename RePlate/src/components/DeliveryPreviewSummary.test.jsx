// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import DeliveryPreviewSummary from "./DeliveryPreviewSummary";
import { fetchRoute } from "../services/routeService";

vi.mock("../services/routeService", () => ({
  fetchRoute: vi.fn(),
}));

const DELIVERY = {
  id: "delivery-1",
  foodSummary: "Prepared sandwiches",
  pickupLocation: { latitude: 40.7411, longitude: -73.9897 },
  deliveryLocation: { latitude: 40.71, longitude: -73.95 },
};

const ROUTE = { distanceMeters: 5200, durationSeconds: 720, points: [] };

beforeEach(() => {
  vi.mocked(fetchRoute).mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("DeliveryPreviewSummary", () => {
  it("shows a skeleton while the route is being fetched", async () => {
    vi.mocked(fetchRoute).mockReturnValue(new Promise(() => {}));

    const { container } = render(<DeliveryPreviewSummary delivery={DELIVERY} />);

    expect(
      screen.getByText("Calculating the drive…"),
    ).toBeInTheDocument();
    expect(container.querySelector(".delivery-preview-shimmer")).not.toBeNull();
    expect(screen.queryByText(/km/)).toBeNull();
  });

  it("shows distance, drive time and arrival for a resolved route", async () => {
    // Only the clock is faked: waitFor still needs real timers to poll.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 0, 15, 18, 41, 0));
    vi.mocked(fetchRoute).mockResolvedValue(ROUTE);

    render(<DeliveryPreviewSummary delivery={DELIVERY} />);

    await waitFor(() =>
      expect(
        screen.getByText("5.2 km · 12 min drive · arrive by 6:53 PM"),
      ).toBeInTheDocument(),
    );
  });

  it("asks for the business to recipient leg exactly once", async () => {
    vi.mocked(fetchRoute).mockResolvedValue(ROUTE);

    const { rerender } = render(<DeliveryPreviewSummary delivery={DELIVERY} />);
    await screen.findByText(/5.2 km/);

    // A new object with the same id and points is the same delivery.
    rerender(<DeliveryPreviewSummary delivery={{ ...DELIVERY }} />);
    rerender(<DeliveryPreviewSummary delivery={{ ...DELIVERY }} />);

    expect(fetchRoute).toHaveBeenCalledTimes(1);
    expect(fetchRoute).toHaveBeenCalledWith(
      DELIVERY.pickupLocation,
      DELIVERY.deliveryLocation,
      expect.anything(),
    );
  });

  it("asks again when it is handed a different delivery", async () => {
    vi.mocked(fetchRoute).mockResolvedValue(ROUTE);

    const { rerender } = render(<DeliveryPreviewSummary delivery={DELIVERY} />);
    await screen.findByText(/5.2 km/);

    rerender(
      <DeliveryPreviewSummary
        delivery={{
          ...DELIVERY,
          id: "delivery-2",
          deliveryLocation: { latitude: 40.72, longitude: -73.96 },
        }}
      />,
    );

    await waitFor(() => expect(fetchRoute).toHaveBeenCalledTimes(2));
  });

  it("says the route is unavailable when the request fails", async () => {
    vi.mocked(fetchRoute).mockResolvedValue(null);

    render(<DeliveryPreviewSummary delivery={DELIVERY} />);

    expect(await screen.findByText("Route unavailable")).toBeInTheDocument();
    expect(screen.queryByText(/min drive/)).toBeNull();
  });

  it("does not fetch, and says so, when the coordinates are missing", async () => {
    render(
      <DeliveryPreviewSummary
        delivery={{ ...DELIVERY, deliveryLocation: null }}
      />,
    );

    expect(await screen.findByText("Route unavailable")).toBeInTheDocument();
    expect(fetchRoute).not.toHaveBeenCalled();
  });

  it("shows a distance without a duration rather than inventing minutes", async () => {
    vi.mocked(fetchRoute).mockResolvedValue({
      distanceMeters: 5200,
      durationSeconds: null,
    });

    render(<DeliveryPreviewSummary delivery={DELIVERY} />);

    const line = await screen.findByText("5.2 km");
    expect(line).toBeInTheDocument();
    expect(line.textContent).not.toContain("min");
  });

  it("does not update after unmounting mid-request", async () => {
    let resolveRoute;
    vi.mocked(fetchRoute).mockReturnValue(
      new Promise((resolve) => {
        resolveRoute = resolve;
      }),
    );

    const { unmount } = render(<DeliveryPreviewSummary delivery={DELIVERY} />);
    unmount();
    resolveRoute(ROUTE);

    // Nothing to assert beyond the absence of a React state-update warning:
    // the cancelled flag and the aborted controller keep it quiet.
    expect(fetchRoute).toHaveBeenCalledTimes(1);
  });
});
