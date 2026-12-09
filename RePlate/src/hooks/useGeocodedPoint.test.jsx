// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import useGeocodedPoint from "./useGeocodedPoint";
import { clearGeocodeCache } from "../services/geocodingService";

const ADDRESS = "1610 Cortelyou Road, Brooklyn, NY 11226";

function Probe({ point, address, id }) {
  const resolved = useGeocodedPoint(point, address);

  return (
    <div data-testid={id} data-status={resolved.status}>
      {resolved.point
        ? `${resolved.point.latitude},${resolved.point.longitude}`
        : "none"}
    </div>
  );
}

function geocodeAnswer() {
  return Promise.resolve({
    ok: true,
    status: 200,
    json: () =>
      Promise.resolve({
        features: [{ center: [-73.96322, 40.641587], place_name: ADDRESS }],
      }),
  });
}

let fetchMock;

beforeEach(() => {
  clearGeocodeCache();
  fetchMock = vi.fn(() => geocodeAnswer());
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("useGeocodedPoint", () => {
  it("uses the pin it was given without asking anyone", () => {
    render(
      <Probe
        id="end"
        point={{ latitude: 40.7, longitude: -73.9 }}
        address={ADDRESS}
      />,
    );

    expect(screen.getByTestId("end")).toHaveTextContent("40.7,-73.9");
    expect(screen.getByTestId("end")).toHaveAttribute("data-status", "ready");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("resolves an address-only end once, for every surface that needs it", async () => {
    render(
      <>
        <Probe id="first" point={undefined} address={ADDRESS} />
        <Probe id="second" point={undefined} address={`  ${ADDRESS} `} />
        <Probe id="third" point={undefined} address={ADDRESS.toUpperCase()} />
      </>,
    );

    await waitFor(() =>
      expect(screen.getByTestId("first")).toHaveAttribute(
        "data-status",
        "ready",
      ),
    );

    expect(screen.getByTestId("first")).toHaveTextContent("40.641587,-73.96322");
    expect(screen.getByTestId("second")).toHaveTextContent("40.641587,-73.96322");
    expect(screen.getByTestId("third")).toHaveTextContent("40.641587,-73.96322");
    // One network request for the one address, shared by all three surfaces.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports an address that cannot be found", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({}) }),
    );

    render(<Probe id="end" point={undefined} address="12 Nowhere Lane" />);

    await waitFor(() =>
      expect(screen.getByTestId("end")).toHaveAttribute(
        "data-status",
        "unavailable",
      ),
    );
    expect(screen.getByTestId("end")).toHaveTextContent("none");
  });
});
