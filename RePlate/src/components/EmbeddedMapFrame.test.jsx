// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import EmbeddedMapFrame from "./EmbeddedMapFrame";

const HOSTED_MAP_URL =
  "https://b9477927-d7ca-45b7-b638-e42bc0a870f5.mapbox.site/";

function frame() {
  return document.querySelector("iframe");
}

function setOnline(value) {
  Object.defineProperty(window.navigator, "onLine", {
    configurable: true,
    value,
  });
}

beforeEach(() => {
  setOnline(true);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setOnline(true);
  vi.restoreAllMocks();
});

describe("EmbeddedMapFrame", () => {
  it("embeds the hosted map with the attributes the browser needs", () => {
    render(<EmbeddedMapFrame />);

    const iframe = frame();
    expect(iframe).not.toBeNull();
    expect(iframe).toHaveAttribute("src", HOSTED_MAP_URL);
    expect(iframe).toHaveAttribute("title", "RePlate map");
    expect(iframe).toHaveAttribute("allow", "geolocation");
    expect(iframe).toHaveAttribute("loading", "lazy");
    expect(iframe).toHaveAttribute(
      "referrerpolicy",
      "no-referrer-when-downgrade",
    );
    expect(iframe).toHaveClass("embedded-map-frame");
    expect(iframe.closest(".embedded-map")).not.toBeNull();
    expect(iframe).toHaveAttribute("allowfullscreen");
  });

  it("accepts a custom source, title and class", () => {
    render(
      <EmbeddedMapFrame
        src="https://example.test/map"
        title="Custom map"
        className="business-extra"
      />,
    );

    const iframe = frame();
    expect(iframe).toHaveAttribute("src", "https://example.test/map");
    expect(iframe).toHaveAttribute("title", "Custom map");
    expect(iframe.closest(".embedded-map")).toHaveClass("business-extra");
  });

  it("shows a loading skeleton until the frame reports load", () => {
    const { container } = render(<EmbeddedMapFrame />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading map…");

    act(() => {
      fireEvent.load(frame());
    });

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(container.querySelector(".embedded-map-skeleton")).toBeNull();
    expect(frame()).not.toBeNull();
  });

  it("shows the fallback on an error and rebuilds the frame on Try again", () => {
    render(<EmbeddedMapFrame />);
    const firstFrame = frame();

    act(() => {
      fireEvent.error(firstFrame);
    });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "The map could not be loaded. Check your connection and try again.",
    );
    expect(frame()).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    const secondFrame = frame();
    expect(secondFrame).not.toBeNull();
    expect(secondFrame).not.toBe(firstFrame);
    expect(secondFrame).toHaveAttribute("src", HOSTED_MAP_URL);
    expect(screen.getByRole("status")).toHaveTextContent("Loading map…");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("falls back when the frame never loads within 15s", () => {
    vi.useFakeTimers();
    render(<EmbeddedMapFrame />);

    expect(frame()).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(14999);
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1);
    });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "The map could not be loaded.",
    );
    expect(frame()).toBeNull();
  });

  it("clears the timeout once the frame loads", () => {
    vi.useFakeTimers();
    render(<EmbeddedMapFrame />);

    act(() => {
      fireEvent.load(frame());
    });
    act(() => {
      vi.advanceTimersByTime(20000);
    });

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(frame()).not.toBeNull();
  });

  it("starts in the fallback when the browser is offline", () => {
    setOnline(false);

    render(<EmbeddedMapFrame />);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "The map could not be loaded.",
    );
    expect(frame()).toBeNull();
  });

  it("keeps the frame out of the pointer path when it is not interactive", () => {
    render(<EmbeddedMapFrame interactive={false} />);

    expect(frame()).toHaveClass("embedded-map-frame--static");

    cleanup();
    render(<EmbeddedMapFrame />);

    expect(frame()).not.toHaveClass("embedded-map-frame--static");
  });

  it("stops its timer when it unmounts", () => {
    vi.useFakeTimers();
    const clear = vi.spyOn(window, "clearTimeout");
    const { unmount } = render(<EmbeddedMapFrame />);

    unmount();

    expect(clear).toHaveBeenCalled();
  });
});
