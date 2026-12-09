// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import useVolunteerLocation from "./useVolunteerLocation";
import { shareVolunteerLocation } from "../services/deliveryService";

vi.mock("../services/deliveryService", () => ({
  shareVolunteerLocation: vi.fn(),
}));

const START = { latitude: 40.7411, longitude: -73.9897 };
// ~111 m north of START.
const MOVED = { latitude: 40.7421, longitude: -73.9897 };

let watchPosition;
let clearWatch;
const originalGeolocation = navigator.geolocation;

function installGeolocation(options = {}) {
  watchPosition = vi.fn(() => 7);
  clearWatch = vi.fn();
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: { watchPosition, clearWatch, ...options },
  });
}

function fix(latitude, longitude, accuracy = 12) {
  return { coords: { latitude, longitude, accuracy } };
}

beforeEach(() => {
  vi.mocked(shareVolunteerLocation).mockReset();
  vi.mocked(shareVolunteerLocation).mockResolvedValue({});
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 0, 15, 18, 0, 0));
  installGeolocation();
});

afterEach(() => {
  cleanup();
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: originalGeolocation,
  });
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function renderLocation(props = {}) {
  return renderHook(
    ({ enabled, deliveryId, userId, share }) =>
      useVolunteerLocation({ enabled, deliveryId, userId, share }),
    {
      initialProps: {
        enabled: true,
        deliveryId: "delivery-1",
        userId: "volunteer-1",
        share: true,
        ...props,
      },
    },
  );
}

describe("useVolunteerLocation", () => {
  it("starts exactly one watcher with the driving options", () => {
    const { result } = renderLocation();

    expect(watchPosition).toHaveBeenCalledTimes(1);
    expect(watchPosition).toHaveBeenCalledWith(
      expect.any(Function),
      expect.any(Function),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
    expect(result.current.status).toBe("active");
    expect(result.current.position).toBeNull();
  });

  it("publishes each position and shares it", () => {
    const { result } = renderLocation();
    const onPosition = watchPosition.mock.calls[0][0];

    act(() => onPosition(fix(START.latitude, START.longitude)));

    expect(result.current.position).toEqual({
      latitude: START.latitude,
      longitude: START.longitude,
      accuracy: 12,
      updatedAt: Date.now(),
    });
    expect(result.current.status).toBe("active");
    expect(shareVolunteerLocation).toHaveBeenCalledTimes(1);
    expect(shareVolunteerLocation).toHaveBeenCalledWith(
      "delivery-1",
      "volunteer-1",
      { latitude: START.latitude, longitude: START.longitude },
    );
    expect(result.current.lastSharedAt).toBe(Date.now());
  });

  it("keeps the state moving but throttles the database writes", () => {
    const { result } = renderLocation();
    const onPosition = watchPosition.mock.calls[0][0];

    act(() => onPosition(fix(START.latitude, START.longitude)));
    expect(shareVolunteerLocation).toHaveBeenCalledTimes(1);

    // Ten seconds and ~5 m later: the map moves, Firestore does not.
    vi.setSystemTime(new Date(2026, 0, 15, 18, 0, 10));
    act(() => onPosition(fix(START.latitude + 0.00005, START.longitude)));
    expect(shareVolunteerLocation).toHaveBeenCalledTimes(1);
    expect(result.current.position.latitude).toBeCloseTo(
      START.latitude + 0.00005,
      6,
    );

    // A 100 m jump writes immediately, even inside the minute.
    act(() => onPosition(fix(MOVED.latitude, MOVED.longitude)));
    expect(shareVolunteerLocation).toHaveBeenCalledTimes(2);

    // Twenty seconds on, movement is no longer required.
    vi.setSystemTime(new Date(2026, 0, 15, 18, 0, 40));
    act(() => onPosition(fix(MOVED.latitude, MOVED.longitude)));
    expect(shareVolunteerLocation).toHaveBeenCalledTimes(3);
  });

  it("never writes when sharing is off or an id is missing", () => {
    const { rerender } = renderLocation({ share: false });
    const onPosition = watchPosition.mock.calls[0][0];

    act(() => onPosition(fix(START.latitude, START.longitude)));
    expect(shareVolunteerLocation).not.toHaveBeenCalled();

    rerender({ enabled: true, deliveryId: "", userId: "volunteer-1", share: true });
    const nextOnPosition = watchPosition.mock.calls.at(-1)[0];
    act(() => nextOnPosition(fix(START.latitude, START.longitude)));
    expect(shareVolunteerLocation).not.toHaveBeenCalled();
  });

  it("reports a denial, then a retry starts a fresh watcher", () => {
    const { result } = renderLocation();
    const onError = watchPosition.mock.calls[0][1];

    act(() =>
      onError({ code: 1, message: "User denied Geolocation" }),
    );

    expect(result.current.status).toBe("denied");
    expect(result.current.error).toBe("User denied Geolocation");

    act(() => result.current.requestLocation());

    // The retry tears the old watcher down and opens exactly one new one.
    expect(clearWatch).toHaveBeenCalledTimes(1);
    expect(clearWatch).toHaveBeenCalledWith(7);
    expect(watchPosition).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe("active");
    expect(result.current.error).toBe("");
  });

  it("reports a generic failure", () => {
    const { result } = renderLocation();
    const onError = watchPosition.mock.calls[0][1];

    act(() => onError({ code: 3, message: "Timeout expired" }));

    expect(result.current.status).toBe("error");
    expect(result.current.error).toBe("Timeout expired");
  });

  it("swallows a failed write into the error message", async () => {
    vi.mocked(shareVolunteerLocation).mockRejectedValue(
      new Error("This delivery is not in progress."),
    );
    const { result } = renderLocation();
    const onPosition = watchPosition.mock.calls[0][0];

    await act(async () => {
      onPosition(fix(START.latitude, START.longitude));
    });

    expect(result.current.error).toBe("This delivery is not in progress.");
    expect(result.current.status).toBe("active");
  });

  it("does nothing at all when disabled", () => {
    const { result } = renderLocation({ enabled: false });

    expect(watchPosition).not.toHaveBeenCalled();
    expect(result.current.status).toBe("idle");
    expect(result.current.position).toBeNull();
  });

  it("clears the watcher on unmount, once", () => {
    const { unmount } = renderLocation();

    unmount();

    expect(clearWatch).toHaveBeenCalledTimes(1);
    expect(clearWatch).toHaveBeenCalledWith(7);
  });

  it("clears the watcher when the delivery or the flag changes", () => {
    const { rerender } = renderLocation();

    rerender({ enabled: true, deliveryId: "delivery-2", userId: "volunteer-1", share: true });
    expect(clearWatch).toHaveBeenCalledTimes(1);
    expect(watchPosition).toHaveBeenCalledTimes(2);

    // Disabling clears the second watcher and stops.
    rerender({ enabled: false, deliveryId: "delivery-2", userId: "volunteer-1", share: true });
    expect(clearWatch).toHaveBeenCalledTimes(2);
    expect(watchPosition).toHaveBeenCalledTimes(2);
  });

  it("marks an unsupported browser without a watcher", () => {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: undefined,
    });

    const { result } = renderLocation();

    expect(result.current.status).toBe("unsupported");
    expect(watchPosition).not.toHaveBeenCalled();
  });

  it("ignores a fix with no usable coordinates", () => {
    const { result } = renderLocation();
    const onPosition = watchPosition.mock.calls[0][0];

    act(() => onPosition({ coords: { latitude: Number.NaN, longitude: -73 } }));

    expect(result.current.position).toBeNull();
    expect(shareVolunteerLocation).not.toHaveBeenCalled();
  });
});
