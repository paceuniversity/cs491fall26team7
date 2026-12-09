// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import NavigateWithCard from "./NavigateWithCard";

const ORIGIN = { latitude: 40.82, longitude: -73.94 };
const PICKUP_TARGET = {
  kind: "pickup",
  location: { latitude: 40.7411, longitude: -73.9897 },
  address: "12 Main St",
  label: "Pick up at Green Leaf Cafe",
};

const original = {
  userAgent: navigator.userAgent,
  platform: navigator.platform,
  maxTouchPoints: navigator.maxTouchPoints,
};

function stubNavigator(values) {
  for (const [key, value] of Object.entries(values)) {
    Object.defineProperty(navigator, key, { configurable: true, value });
  }
}

afterEach(() => {
  stubNavigator(original);
  cleanup();
});

describe("NavigateWithCard", () => {
  it("shows the destination and both links with the live origin", () => {
    const { container } = render(
      <NavigateWithCard
        destination={PICKUP_TARGET}
        origin={ORIGIN}
        label="Pickup: Green Leaf Cafe — 12 Main St"
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Navigate with" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Pickup: Green Leaf Cafe — 12 Main St"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Opens your maps app with this trip already filled in."),
    ).toBeInTheDocument();

    const google = screen.getByRole("link", { name: /Google Maps/ });
    const apple = screen.getByRole("link", { name: /Apple Maps/ });

    expect(google).toHaveAttribute(
      "href",
      "https://www.google.com/maps/dir/?api=1&origin=40.82,-73.94&destination=40.7411,-73.9897&travelmode=driving",
    );
    expect(apple).toHaveAttribute(
      "href",
      "https://maps.apple.com/?saddr=40.82,-73.94&daddr=40.7411,-73.9897&dirflg=d",
    );
    for (const link of [google, apple]) {
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }

    // Desktop: Google is suggested and listed first.
    expect(container.querySelector(".navigate-with-suggested")?.textContent)
      .toBe("Suggested");
    expect(
      screen.getAllByRole("link").map((link) => link.getAttribute("href"))[0],
    ).toBe(google.getAttribute("href"));
  });

  it("omits the origin when there is no position", () => {
    render(<NavigateWithCard destination={PICKUP_TARGET} label="Pickup: X" />);

    expect(
      screen.getByRole("link", { name: /Google Maps/ }).getAttribute("href"),
    ).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=40.7411,-73.9897&travelmode=driving",
    );
    expect(
      screen.getByRole("link", { name: /Apple Maps/ }).getAttribute("href"),
    ).toBe("https://maps.apple.com/?daddr=40.7411,-73.9897&dirflg=d");
  });

  it("can hand off an address when there are no coordinates", () => {
    render(
      <NavigateWithCard
        destination={{ location: null, address: "9 Elm St, Brooklyn" }}
        label="Drop-off: Alex Doe"
      />,
    );

    expect(
      screen.getByRole("link", { name: /Google Maps/ }).getAttribute("href"),
    ).toContain("destination=9%20Elm%20St%2C%20Brooklyn");
    expect(
      screen.getByRole("link", { name: /Apple Maps/ }).getAttribute("href"),
    ).toContain("daddr=9%20Elm%20St%2C%20Brooklyn");
  });

  it("shows a disabled state instead of a dead link", () => {
    const { container } = render(
      <NavigateWithCard destination={{ location: null, address: "" }} />,
    );

    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(
      /no address or coordinates to navigate to/i,
    );
    expect(container.querySelector(".navigate-with-actions")).toBeNull();
    expect(
      screen.queryByText("Opens your maps app with this trip already filled in."),
    ).toBeNull();
  });

  it("puts Apple first on an Apple device", () => {
    stubNavigator({
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15",
      platform: "iPhone",
      maxTouchPoints: 5,
    });

    const { container } = render(
      <NavigateWithCard destination={PICKUP_TARGET} label="Pickup: X" />,
    );

    const links = screen.getAllByRole("link");

    expect(links[0]).toHaveAccessibleName(/Apple Maps/);
    expect(links[1]).toHaveAccessibleName(/Google Maps/);
    expect(
      container.querySelector(".navigate-with-suggested")?.closest("a"),
    ).toBe(links[0]);
  });
});
