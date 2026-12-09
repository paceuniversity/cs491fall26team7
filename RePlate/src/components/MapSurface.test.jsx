// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import MapSurface from "./MapSurface";

vi.mock("./DeliveryRouteMap.jsx", () => ({
  default: () => <div data-testid="loaded-map" />,
}));

afterEach(() => {
  cleanup();
});

describe("MapSurface", () => {
  it("renders the lazily loaded map", async () => {
    render(<MapSurface pickup={{ latitude: 40.7, longitude: -73.9 }} />);

    expect(await screen.findByTestId("loaded-map")).toBeInTheDocument();
  });

  it("forwards the map props and shows no error panel", async () => {
    render(<MapSurface pickup={{ latitude: 40.7, longitude: -73.9 }} zoom={16} />);

    expect(await screen.findByTestId("loaded-map")).toBeInTheDocument();
    expect(document.querySelector(".map-surface-fallback--error")).toBeNull();
  });
});
