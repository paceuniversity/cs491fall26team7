// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { lazy } from "react";
import { describe, expect, it, vi, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MapPanel from "./MapPanel";

// React captures the global reportError hook when react-dom loads and reports
// recoverable render errors through it even when a boundary handles them.
// Stub it before the imports above evaluate so jsdom test output stays clean.
vi.hoisted(() => {
  globalThis.reportError = () => {};
});

afterEach(() => {
  cleanup();
});

function ThrowingChild() {
  throw new Error("map failed");
}

const flakyState = { shouldThrow: true };

function FlakyChild() {
  if (flakyState.shouldThrow) {
    throw new Error("first render fails");
  }

  return <span>map ready</span>;
}

describe("MapPanel", () => {
  it("renders its children when they resolve", () => {
    render(
      <MapPanel>
        <div>map</div>
      </MapPanel>,
    );

    expect(screen.getByText("map")).toBeInTheDocument();
  });

  it("shows a loading indicator while a lazy child is pending", () => {
    const PendingMap = lazy(() => new Promise(() => {}));

    render(
      <MapPanel>
        <PendingMap />
      </MapPanel>,
    );

    expect(screen.getByText("Loading map…")).toBeInTheDocument();
    expect(screen.queryByText("never rendered")).not.toBeInTheDocument();
  });

  it("shows an unavailable panel when the child throws", () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    render(
      <MapPanel>
        <ThrowingChild />
      </MapPanel>,
    );

    expect(screen.getByText(/Map unavailable right now\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();

    consoleSpy.mockRestore();
  });

  it("re-renders the children after pressing Try again", async () => {
    const user = userEvent.setup();
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    flakyState.shouldThrow = true;

    render(
      <MapPanel>
        <FlakyChild />
      </MapPanel>,
    );

    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();

    flakyState.shouldThrow = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(screen.getByText("map ready")).toBeInTheDocument();

    consoleSpy.mockRestore();
  });
});
