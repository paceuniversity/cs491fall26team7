// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import useLocationSharing, {
  resetLocationSharing,
  storageKeyFor,
} from "./useLocationSharing";
import LocationToggle from "../components/LocationToggle";

const UID = "recipient-1";
const KEY = storageKeyFor(UID);

function Probe({ userId = UID }) {
  const sharing = useLocationSharing(userId);

  return (
    <>
      <span data-testid="status">{sharing.status}</span>
      {sharing.position && (
        <span data-testid="point">
          {sharing.position.latitude},{sharing.position.longitude}
        </span>
      )}
      <LocationToggle
        status={sharing.status}
        enabled={sharing.enabled}
        onEnable={sharing.enable}
        onDisable={sharing.disable}
      />
    </>
  );
}

let watch;

function installWatch() {
  watch = { success: null, error: null, watchPosition: vi.fn(), clearWatch: vi.fn() };
  watch.watchPosition.mockImplementation((onSuccess, onError) => {
    watch.success = onSuccess;
    watch.error = onError;
    return 7;
  });
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: { watchPosition: watch.watchPosition, clearWatch: watch.clearWatch },
  });
}

function fix(coords = { latitude: 40.7, longitude: -73.9 }) {
  act(() => watch.success?.({ coords }));
}

function installPermissions(state) {
  const status = {
    state,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };

  Object.defineProperty(navigator, "permissions", {
    configurable: true,
    value: { query: vi.fn(() => Promise.resolve(status)) },
  });

  return {
    status,
    change(next) {
      status.state = next;
      const handler = status.addEventListener.mock.calls.find(
        ([event]) => event === "change",
      )?.[1];
      act(() => handler?.({ target: status }));
    },
  };
}

beforeEach(() => {
  localStorage.clear();
  resetLocationSharing();
  installWatch();
});

afterEach(() => {
  cleanup();
  resetLocationSharing();
  vi.restoreAllMocks();
  delete navigator.geolocation;
  delete navigator.permissions;
});

describe("useLocationSharing persistence", () => {
  it("remembers the choice and starts one watcher", async () => {
    const user = userEvent.setup();
    installPermissions("prompt");
    render(<Probe />);

    expect(localStorage.getItem(KEY)).toBeNull();
    // Nothing was asked for until the recipient said yes.
    expect(watch.watchPosition).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Enable location" }));

    await waitFor(() => expect(watch.watchPosition).toHaveBeenCalledTimes(1));
    expect(watch.watchPosition.mock.calls[0][2]).toMatchObject({
      enableHighAccuracy: true,
    });
    expect(localStorage.getItem(KEY)).toBe("on");

    fix();
    expect(await screen.findByTestId("point")).toHaveTextContent("40.7,-73.9");
    expect(screen.getByText("Location on")).toBeInTheDocument();
  });

  it("starts again from the stored choice after a refresh, with no prompt", async () => {
    localStorage.setItem(KEY, "on");
    installPermissions("prompt");

    render(<Probe />);

    await waitFor(() => expect(watch.watchPosition).toHaveBeenCalledTimes(1));
    expect(
      screen.queryByRole("button", { name: "Enable location" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Stop sharing" }),
    ).toBeInTheDocument();

    fix();
    expect(await screen.findByText("Location on")).toBeInTheDocument();
  });

  it("clears the choice and stops the watcher on Stop sharing", async () => {
    const user = userEvent.setup();
    installPermissions("prompt");
    render(<Probe />);

    // One click on either surface is enough for both.
    await user.click(
      screen.getAllByRole("button", { name: "Enable location" })[0],
    );
    await waitFor(() => expect(watch.watchPosition).toHaveBeenCalledTimes(1));
    fix();
    await screen.findByText("Location on");

    await user.click(screen.getByRole("button", { name: "Stop sharing" }));

    expect(watch.clearWatch).toHaveBeenCalledWith(7);
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(
      screen.getByRole("button", { name: "Enable location" }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("point")).not.toBeInTheDocument();
  });

  it("treats a browser-level denial as blocked and forgets the choice", async () => {
    localStorage.setItem(KEY, "on");
    installPermissions("denied");

    render(<Probe />);

    await waitFor(() =>
      expect(
        screen.getByText(/Location is blocked for this site/),
      ).toBeInTheDocument(),
    );
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(watch.watchPosition).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Enable location" }),
    ).toBeInTheDocument();
  });

  it("stops everything when the permission changes to denied", async () => {
    const permission = installPermissions("granted");
    render(<Probe />);

    // Granted: sharing starts without an explicit click.
    await waitFor(() => expect(watch.watchPosition).toHaveBeenCalledTimes(1));
    fix();
    await screen.findByText("Location on");
    localStorage.setItem(KEY, "on");

    permission.change("denied");

    expect(watch.clearWatch).toHaveBeenCalledWith(7);
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(
      screen.getByText(/Location is blocked for this site/),
    ).toBeInTheDocument();
    expect(screen.queryByText("Location on")).not.toBeInTheDocument();
  });

  it("shares one session and one watcher across surfaces", async () => {
    const user = userEvent.setup();
    installPermissions("prompt");
    render(
      <>
        <Probe />
        <Probe />
      </>,
    );

    // One click on either surface is enough for both.
    await user.click(
      screen.getAllByRole("button", { name: "Enable location" })[0],
    );
    await waitFor(() => expect(watch.watchPosition).toHaveBeenCalledTimes(1));
    fix();

    expect(await screen.findAllByText("Location on")).toHaveLength(2);
    expect(watch.watchPosition).toHaveBeenCalledTimes(1);
  });

  it("stops the watcher when the last surface goes away", async () => {
    const user = userEvent.setup();
    installPermissions("prompt");
    const { unmount } = render(<Probe />);

    await user.click(screen.getByRole("button", { name: "Enable location" }));
    await waitFor(() => expect(watch.watchPosition).toHaveBeenCalledTimes(1));

    unmount();

    expect(watch.clearWatch).toHaveBeenCalledWith(7);
  });

  it("keeps working when localStorage refuses to read or write", async () => {
    const user = userEvent.setup();
    installPermissions("prompt");
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage blocked");
    });

    render(<Probe />);

    // One click on either surface is enough for both.
    await user.click(
      screen.getAllByRole("button", { name: "Enable location" })[0],
    );
    await waitFor(() => expect(watch.watchPosition).toHaveBeenCalledTimes(1));
    fix();
    expect(await screen.findByText("Location on")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Stop sharing" }));
    expect(
      screen.getByRole("button", { name: "Enable location" }),
    ).toBeInTheDocument();
  });
});
