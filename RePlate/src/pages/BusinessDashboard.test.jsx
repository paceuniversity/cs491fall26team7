// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import {
  addDoc,
  onSnapshot,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import { signOut } from "firebase/auth";
import { auth } from "../firebase";
import { updateAccountProfile } from "../services/accountService";
import {
  advanceBusinessStatus,
  completePickupRequest,
  respondToRequest,
  subscribeBusinessRequests,
} from "../services/requestService";

vi.mock("../services/requestService", () => ({
  advanceBusinessStatus: vi.fn(),
  completePickupRequest: vi.fn(),
  respondToRequest: vi.fn(),
  subscribeBusinessRequests: vi.fn(),
}));
import {
  saveBusinessLocation,
  relistListing,
  updateListingsPickupSnapshot,
} from "../services/businessService";
import { searchAddresses } from "../services/geocodingService";
import BusinessDashboard from "./BusinessDashboard";
import { subscribeBusinessDeliveries } from "../services/deliveryService";

const { newOrderAlertMock } = vi.hoisted(() => ({
  newOrderAlertMock: vi.fn(() => null),
}));

vi.mock("../components/NewOrderAlert.jsx", () => ({
  default: newOrderAlertMock,
}));

vi.mock("../firebase", () => ({
  auth: { currentUser: { uid: "business-1", email: "owner@greenleaf.test" } },
  db: {},
}));

vi.mock("firebase/auth", () => ({
  signOut: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../services/accountService", () => ({
  updateBusinessProfile: vi.fn(),
  updateAccountProfile: vi.fn(),
}));

vi.mock("firebase/firestore", () => ({
  collection: vi.fn((_db, name) => ({ __type: "collection", name })),
  doc: vi.fn((_db, collectionName, id) => ({
    __type: collectionName === "users" ? "user" : "listing",
    collectionName,
    id,
  })),
  query: vi.fn(() => ({ __type: "listings" })),
  where: vi.fn((field, operator, value) => ({ field, operator, value })),
  onSnapshot: vi.fn(),
  addDoc: vi.fn(),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn(),
  serverTimestamp: vi.fn(),
  getDoc: vi.fn(() => Promise.resolve({ exists: () => false, data: () => ({}) })),
}));

vi.mock("../services/geocodingService", () => ({
  searchAddresses: vi.fn(),
}));

vi.mock("../services/deliveryService", () => ({
  subscribeBusinessDeliveries: vi.fn(),
}));

vi.mock("../services/routeService", () => ({
  fetchRoute: vi.fn(() => Promise.resolve(null)),
}));

vi.mock("../services/businessService", () => ({
  saveBusinessLocation: vi.fn(),
  relistListing: vi.fn(),
  updateListingsPickupSnapshot: vi.fn(),
}));

const { deliveryRouteMapMock } = vi.hoisted(() => ({
  deliveryRouteMapMock: vi.fn(() => null),
}));

vi.mock("../components/DeliveryRouteMap.jsx", () => ({
  default: deliveryRouteMapMock,
}));

const PROFILE = {
  businessName: "Green Leaf Cafe",
  businessType: "restaurant",
  address: "12 Main St, New York, NY 10010",
  role: "business",
};

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

function localString(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const LISTING = {
  id: "listing-1",
  foodName: "Prepared sandwiches",
  quantity: 12,
  description: "Assorted sandwiches",
  status: "available",
  pickupStartTime: localString(new Date(Date.now() - HOUR_MS)),
  pickupEndTime: localString(new Date(Date.now() + 3 * HOUR_MS)),
  businessId: "business-1",
};

const GEOCODED_RESULT = {
  id: "photon-1",
  label: "99 Broadway, Brooklyn, NY 11211",
  location: {
    formattedAddress: "99 Broadway, Brooklyn, NY 11211",
    street: "99 Broadway",
    unit: "",
    city: "Brooklyn",
    state: "NY",
    zip: "11211",
    latitude: 40.7101,
    longitude: -73.9573,
  },
};

const LOCATION_WITH_PIN = {
  formattedAddress: "12 Main St, New York, NY 10010",
  street: "12 Main St",
  city: "New York",
  state: "NY",
  zip: "10010",
  latitude: 40.7411,
  longitude: -73.9897,
};

function locationCard() {
  return document.querySelector("#business-location");
}

function embeddedFrame(root = document) {
  return root?.querySelector('iframe[title="RePlate map"]') ?? null;
}

let listingsListener = null;
let profileListener = null;
let requestsListener = null;
let deliveriesListener = null;
let initialProfile = null;

async function saveEditedListing(user, updatedName) {
  await screen.findByText("Prepared sandwiches");
  await user.click(screen.getByRole("button", { name: "Edit" }));

  const dialog = screen.getByRole("dialog");
  const nameInput = within(dialog).getByLabelText("Food name");
  await user.clear(nameInput);
  await user.type(nameInput, updatedName);
  await user.click(within(dialog).getByLabelText("No major allergens"));
  await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
}

function emitProfile(profile) {
  act(() => {
    profileListener({
      exists: () => true,
      id: "business-1",
      data: () => ({ ...profile }),
    });
  });
}

function emitRequests(rows) {
  act(() => {
    requestsListener?.(rows);
  });
}

function emitDeliveries(rows) {
  act(() => {
    deliveriesListener?.(rows);
  });
}

function requestFixture(overrides = {}) {
  return {
    id: "request-1",
    businessId: "business-1",
    recipientId: "recipient-1",
    recipientName: "Maya Chen",
    foodName: "Requested soup",
    quantity: 2,
    method: "pickup",
    status: "pending",
    pickupStartTime: "2026-12-07T17:00",
    pickupEndTime: "2026-12-07T19:00",
    pickupAddress: "12 Main St",
    createdAt: "2026-12-07T12:00",
    ...overrides,
  };
}

function lastMapProps() {
  const calls = deliveryRouteMapMock.mock.calls;
  return calls.length ? calls[calls.length - 1][0] : null;
}

beforeEach(() => {
  listingsListener = null;
  profileListener = null;
  requestsListener = null;
  deliveriesListener = null;
  subscribeBusinessRequests.mockImplementation((_businessId, onNext) => {
    requestsListener = onNext;
    return () => {
      requestsListener = null;
    };
  });
  subscribeBusinessDeliveries.mockImplementation((_businessId, onNext) => {
    deliveriesListener = onNext;
    return () => {
      deliveriesListener = null;
    };
  });
  respondToRequest.mockResolvedValue({});
  advanceBusinessStatus.mockResolvedValue({});
  completePickupRequest.mockResolvedValue({});
  serverTimestamp.mockReturnValue("timestamp");
  addDoc.mockResolvedValue({ id: "new-listing" });
  updateDoc.mockResolvedValue({});
  searchAddresses.mockResolvedValue([]);
  saveBusinessLocation.mockResolvedValue({});
  updateListingsPickupSnapshot.mockResolvedValue(1);
  relistListing.mockResolvedValue({});
  updateAccountProfile.mockResolvedValue({});
  initialProfile = PROFILE;

  onSnapshot.mockImplementation((ref, onNext) => {
    if (ref?.__type === "user") {
      profileListener = onNext;
      onNext({
        exists: () => true,
        id: "business-1",
        data: () => ({ ...initialProfile }),
      });
    }

    if (ref?.__type === "listings") {
      listingsListener = onNext;
      onNext({
        docs: [{ id: LISTING.id, data: () => ({ ...LISTING }) }],
      });
    }

    return () => {};
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe("BusinessDashboard", () => {
  it("renders the branded dashboard with the business greeting and listings", async () => {
    render(<BusinessDashboard mode="listings" />);

    expect(
      await screen.findByRole("heading", {
        name: "Welcome back, Green Leaf Cafe",
      }),
    ).toBeInTheDocument();
    expect(await screen.findByText("Prepared sandwiches")).toBeInTheDocument();
    expect(
      document.querySelector(".business-topbar .replate-logo"),
    ).toHaveTextContent("RePlate");
    expect(screen.getByText("Business")).toBeInTheDocument();
  });

  it("renders the shared RePlate wordmark in the topbar", async () => {
    render(<BusinessDashboard mode="listings" />);

    await screen.findByText("Prepared sandwiches");

    const brand = document.querySelector(".business-topbar .business-brand");
    const logo = brand.querySelector(".replate-logo");

    expect(logo).not.toBeNull();
    expect(logo).toHaveClass("replate-logo--header");
    expect(logo).toHaveTextContent("RePlate");
    expect(within(logo).getByText("Re")).toBeInTheDocument();
    expect(within(logo).getByText("Plate")).toBeInTheDocument();
    expect(document.querySelector(".business-brand-badge")).toBeNull();
    expect(
      within(brand).getByText("Business"),
    ).toHaveClass("business-brand-pill");
  });

  it("opens the add dialog and validates an empty submission", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard mode="listings" />);

    await screen.findByText("Prepared sandwiches");
    await user.click(
      screen.getByRole("button", { name: /Add food listing/i }),
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Add listing" }));

    expect(
      await screen.findByText("Please enter the food name"),
    ).toBeInTheDocument();
    expect(addDoc).not.toHaveBeenCalled();
  });

  it("shows the legacy address with a no-map-pin note", async () => {
    render(<BusinessDashboard mode="orders" />);

    await waitFor(() =>
      expect(document.querySelector(".business-sidebar")).not.toBeNull(),
    );
    const card = locationCard();
    expect(card).not.toBeNull();

    expect(within(card).getByText("No map pin yet")).toBeInTheDocument();
    expect(
      within(card).getByText("12 Main St, New York, NY 10010"),
    ).toBeInTheDocument();
    expect(
      within(card).getByText(/Saved at registration, no map pin yet/),
    ).toBeInTheDocument();
  });

  it("saves an edited location for the signed-in business", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard mode="orders" />);

    await waitFor(() =>
      expect(document.querySelector(".business-sidebar")).not.toBeNull(),
    );
    searchAddresses.mockClear();
    saveBusinessLocation.mockClear();
    const card = locationCard();

    await user.click(
      within(card).getByRole("button", { name: "Update location" }),
    );

    const street = within(card).getByLabelText("Street address");
    await user.clear(street);
    await user.type(street, "99 Broadway");

    const city = within(card).getByLabelText("City");
    await user.clear(city);
    await user.type(city, "Brooklyn");

    const state = within(card).getByLabelText("State");
    await user.clear(state);
    await user.type(state, "NY");

    const zip = within(card).getByLabelText("ZIP code");
    await user.clear(zip);
    await user.type(zip, "11211");

    await user.click(
      within(card).getByRole("button", { name: "Save location" }),
    );

    await waitFor(() =>
      expect(saveBusinessLocation).toHaveBeenCalledTimes(1),
    );
    expect(saveBusinessLocation).toHaveBeenCalledWith(
      "business-1",
      expect.objectContaining({
        street: "99 Broadway",
        city: "Brooklyn",
        state: "NY",
        zip: "11211",
      }),
    );

    expect(
      await screen.findByText(
        "Business location saved and 1 listing(s) updated.",
      ),
    ).toBeInTheDocument();
    expect(updateListingsPickupSnapshot).toHaveBeenCalledWith(
      "business-1",
      ["listing-1"],
      expect.objectContaining({ street: "99 Broadway", zip: "11211" }),
      "Green Leaf Cafe",
    );
  });

  it("updates the existing listing by id and preserves untouched fields", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard mode="listings" />);

    await saveEditedListing(user, "Prepared sandwiches (updated)");

    expect(updateDoc).toHaveBeenCalledTimes(1);
    const [listingRef, payload] = updateDoc.mock.calls[0];

    expect(listingRef).toMatchObject({ __type: "listing", id: "listing-1" });
    expect(payload).toMatchObject({
      foodName: "Prepared sandwiches (updated)",
      quantity: 12,
      description: "Assorted sandwiches",
      pickupStartTime: LISTING.pickupStartTime,
      pickupEndTime: LISTING.pickupEndTime,
      noAllergens: true,
      allergens: [],
    });
    expect(payload).toHaveProperty("updatedAt");
    for (const key of ["businessId", "status", "createdAt", "image"]) {
      expect(payload).not.toHaveProperty(key);
    }

    expect(
      await screen.findByText("Food listing updated."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("surfaces validation failures inside the dialog", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard mode="listings" />);

    await screen.findByText("Prepared sandwiches");
    await user.click(screen.getByRole("button", { name: "Edit" }));

    const dialog = screen.getByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );

    expect(
      await within(dialog).findByText(
        "Please fix the highlighted fields before saving.",
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        "Select the allergens this food contains, or check 'No major allergens'.",
      ),
    ).toBeInTheDocument();
    expect(updateDoc).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("refreshes the card from the Firestore snapshot after saving", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard mode="listings" />);

    await saveEditedListing(user, "Prepared sandwiches (updated)");

    act(() => {
      listingsListener({
        docs: [
          {
            id: LISTING.id,
            data: () => ({
              ...LISTING,
              foodName: "Prepared sandwiches (updated)",
            }),
          },
        ],
      });
    });

    expect(
      await screen.findByText("Prepared sandwiches (updated)"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Prepared sandwiches")).not.toBeInTheDocument();
  });

  it("renders a pin-accurate map in the location card", async () => {
    render(<BusinessDashboard mode="orders" />);
    await waitFor(() =>
      expect(document.querySelector(".business-sidebar")).not.toBeNull(),
    );

    emitProfile({ ...PROFILE, location: LOCATION_WITH_PIN });

    const card = await waitFor(() => {
      const node = locationCard();
      expect(node).not.toBeNull();
      return node;
    });

    await waitFor(() => expect(deliveryRouteMapMock).toHaveBeenCalled());
    const props = lastMapProps();

    expect(props.pickup).toEqual({ latitude: 40.7411, longitude: -73.9897 });
    expect(props.dropoff).toBeFalsy();
    expect(props.zoom).toBe(17);
    expect(props.variant).toBe("minimal");
    expect(props.interactive).toBe(false);
    // The card is ours, not the hosted frame: only the dialog embeds that.
    expect(embeddedFrame(card)).toBeNull();
  });

  it("makes the preview map itself the trigger for the large map", async () => {
    const user = userEvent.setup();
    initialProfile = { ...PROFILE, location: LOCATION_WITH_PIN };
    render(<BusinessDashboard mode="orders" />);

    await waitFor(() =>
      expect(document.querySelector(".business-sidebar")).not.toBeNull(),
    );

    const mapWrapper = document.querySelector(".business-location-map");
    const trigger = within(mapWrapper).getByRole("button", {
      name: "Open large map of 12 Main St, New York, NY 10010",
    });

    expect(trigger).toHaveClass("business-map-trigger");
    expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
    // The old badge is gone: the map itself is the affordance.
    expect(screen.queryByText("Open large map")).not.toBeInTheDocument();
    expect(document.querySelector(".business-map-trigger-hint")).toBeNull();

    await user.click(trigger);

    expect(
      screen.getByRole("dialog", { name: /Green Leaf Cafe/i }),
    ).toBeInTheDocument();
  });

  it("invites the business to add a map location when none is saved", async () => {
    render(<BusinessDashboard mode="orders" />);
    await waitFor(() =>
      expect(document.querySelector(".business-sidebar")).not.toBeNull(),
    );

    emitProfile({
      businessName: "Green Leaf Cafe",
      businessType: "restaurant",
      role: "business",
    });

    expect(
      await screen.findByText(/No map location yet\./),
    ).toBeInTheDocument();
    expect(deliveryRouteMapMock).not.toHaveBeenCalled();
  });

  it("previews the selected address on the map before saving", async () => {
    const user = userEvent.setup();
    searchAddresses.mockResolvedValue([GEOCODED_RESULT]);
    render(<BusinessDashboard mode="orders" />);

    const card = await waitFor(() => {
      const node = locationCard();
      expect(node).not.toBeNull();
      return node;
    });

    await user.click(
      within(card).getByRole("button", { name: "Update location" }),
    );

    const search = within(card).getByLabelText("Search for your address");
    await user.type(search, "99 Broadway");

    const suggestion = await screen.findByRole("button", {
      name: "99 Broadway, Brooklyn, NY 11211",
    });
    await user.click(suggestion);

    await waitFor(() => expect(deliveryRouteMapMock).toHaveBeenCalled());
    const props = lastMapProps();

    expect(props.pickup).toEqual({ latitude: 40.7101, longitude: -73.9573 });
    expect(props.title).toBe("Selected business location");
    expect(
      screen.getByText(/Preview of the selected address/),
    ).toBeInTheDocument();
  });

  it("follows a new location snapshot on the card", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard mode="orders" />);
    await waitFor(() =>
      expect(document.querySelector(".business-sidebar")).not.toBeNull(),
    );

    emitProfile({ ...PROFILE, location: LOCATION_WITH_PIN });
    await waitFor(() =>
      expect(
        within(locationCard()).getByRole("button", {
          name: "Open large map of 12 Main St, New York, NY 10010",
        }),
      ).toBeInTheDocument(),
    );

    const card = locationCard();
    await user.click(
      within(card).getByRole("button", { name: "Update location" }),
    );
    await user.click(
      within(card).getByRole("button", { name: "Save location" }),
    );

    emitProfile({
      ...PROFILE,
      location: {
        ...LOCATION_WITH_PIN,
        formattedAddress: "99 Broadway, Brooklyn, NY 11211",
        street: "99 Broadway",
        city: "Brooklyn",
        zip: "11211",
        latitude: 40.7101,
        longitude: -73.9573,
      },
    });

    await waitFor(() =>
      expect(
        within(locationCard()).getByRole("button", {
          name: "Open large map of 99 Broadway, Brooklyn, NY 11211",
        }),
      ).toBeInTheDocument(),
    );
  });

  it("backfills coordinates for a saved address without a map pin", async () => {
    searchAddresses.mockResolvedValue([
      {
        id: "hit-1",
        label: "12 Main St",
        location: {
          formattedAddress: "12 Main St, New York, NY 10010",
          street: "12 Main St",
          city: "New York",
          state: "NY",
          zip: "10010",
          latitude: 40.7411,
          longitude: -73.9897,
        },
      },
    ]);

    render(<BusinessDashboard mode="orders" />);
    await waitFor(() =>
      expect(document.querySelector(".business-sidebar")).not.toBeNull(),
    );

    await waitFor(() =>
      expect(saveBusinessLocation).toHaveBeenCalledWith(
        "business-1",
        expect.objectContaining({
          latitude: 40.7411,
          longitude: -73.9897,
        }),
      ),
    );
    expect(searchAddresses).toHaveBeenCalledWith(
      "12 Main St, New York, NY 10010",
      { limit: 1 },
    );

    emitProfile({ ...PROFILE, location: LOCATION_WITH_PIN });

    await waitFor(() => expect(deliveryRouteMapMock).toHaveBeenCalled());
    expect(
      within(locationCard()).queryByText(/No map location yet\./),
    ).toBeNull();
  });

  it("does not geocode a business that already has valid coordinates", async () => {
    initialProfile = { ...PROFILE, location: LOCATION_WITH_PIN };
    render(<BusinessDashboard mode="orders" />);

    await waitFor(() =>
      expect(document.querySelector(".business-sidebar")).not.toBeNull(),
    );
    await waitFor(() => expect(deliveryRouteMapMock).toHaveBeenCalled());

    expect(searchAddresses).not.toHaveBeenCalled();
    expect(saveBusinessLocation).not.toHaveBeenCalled();
  });

  it("stays quiet for a business with no saved address", async () => {
    initialProfile = {
      businessName: "Green Leaf Cafe",
      businessType: "restaurant",
      role: "business",
    };
    render(<BusinessDashboard mode="orders" />);

    expect(
      await screen.findByText(/No map location yet\./),
    ).toBeInTheDocument();
    expect(searchAddresses).not.toHaveBeenCalled();
    expect(saveBusinessLocation).not.toHaveBeenCalled();
    expect(deliveryRouteMapMock).not.toHaveBeenCalled();
  });

  it("does not re-geocode the same address on repeated snapshots", async () => {
    searchAddresses.mockResolvedValue([
      { id: "hit-1", label: "12 Main St", location: { ...LOCATION_WITH_PIN } },
    ]);

    render(<BusinessDashboard mode="listings" />);
    await screen.findByText("Prepared sandwiches");
    await waitFor(() => expect(searchAddresses).toHaveBeenCalledTimes(1));

    emitProfile({ ...PROFILE });
    emitProfile({ ...PROFILE });

    expect(searchAddresses).toHaveBeenCalledTimes(1);
  });

  it("opens the large map from the preview and closes it with the X", async () => {
    const user = userEvent.setup();
    initialProfile = { ...PROFILE, location: LOCATION_WITH_PIN };
    render(<BusinessDashboard mode="orders" />);

    await waitFor(() =>
      expect(document.querySelector(".business-sidebar")).not.toBeNull(),
    );
    const trigger = screen.getByRole("button", {
      name: "Open large map of 12 Main St, New York, NY 10010",
    });

    await user.click(trigger);

    const dialog = screen.getByRole("dialog", { name: /Green Leaf Cafe/i });
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAttribute("aria-modal", "true");

    await waitFor(() => expect(lastMapProps()).not.toBeNull());
    const props = lastMapProps();

    expect(props.pickup).toEqual({ latitude: 40.7411, longitude: -73.9897 });
    expect(props.dropoff).toBeFalsy();
    expect(props.zoom).toBe(17);
    expect(props.interactive).toBe(true);
    // The dialog owns the viewport, so the wheel zooms the map there; the small
    // inline cards keep it off so page scrolling is not hijacked.
    expect(props.scrollWheelZoom).toBe(true);
    expect(props.pickupLabel).toContain("Green Leaf Cafe");
    expect(props.title).toContain("Pickup location for");
    // Our own map is what the dialog shows; the hosted frame is the fallback.
    expect(embeddedFrame(dialog)).toBeNull();
    expect(
      within(dialog).queryByText(/Showing the shared RePlate map/),
    ).toBeNull();

    // The map sits in a real box: the body, the map wrapper and the panel that
    // holds the canvas. A zero-height (or zero-width) chain blanks the canvas.
    const mapBox = dialog.querySelector(".business-map-fullscreen-map");
    expect(mapBox).not.toBeNull();
    expect(mapBox.querySelector(".map-panel")).not.toBeNull();
    expect(mapBox).not.toHaveStyle({ height: "0px" });
    expect(mapBox).not.toHaveStyle({ width: "0px" });

    await user.click(within(dialog).getByRole("button", { name: "Close map" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("lets the dialog map box grow to the dialog, with a non-zero height", () => {
    const css = readFileSync("src/pages/BusinessDashboard.css", "utf8");

    const mapRule = css.match(/\.business-map-fullscreen-map \{[^}]*\}/);
    expect(mapRule).not.toBeNull();
    expect(mapRule[0]).toMatch(/flex:\s*1 1 auto;/);
    expect(mapRule[0]).toMatch(/min-height:\s*min\(320px, 55vh\)/);

    // The panel is a flex item: without growing it, its percentage-width
    // children measure zero and the canvas is painted 0px wide.
    const panelRule = css.match(
      /\.business-map-fullscreen-map \.map-panel,[^}]*?\{[^}]*\}/,
    );
    expect(panelRule).not.toBeNull();
    expect(panelRule[0]).toMatch(/flex:\s*1 1 auto;/);
    expect(panelRule[0]).toMatch(/min-width:\s*0;/);
    expect(panelRule[0]).toMatch(/min-height:\s*min\(320px, 55vh\)/);
  });

  it("leaves the hosted fallback to the map component", async () => {
    const user = userEvent.setup();
    initialProfile = { ...PROFILE, location: LOCATION_WITH_PIN };
    render(<BusinessDashboard mode="orders" />);

    await waitFor(() =>
      expect(document.querySelector(".business-sidebar")).not.toBeNull(),
    );
    await user.click(screen.getByRole("button", { name: /Open large map of/i }));

    const dialog = screen.getByRole("dialog", { name: /Green Leaf Cafe/i });
    await waitFor(() => expect(lastMapProps()).not.toBeNull());

    // The modal renders our map; DeliveryRouteMap owns the iframe fallback, so
    // the page neither renders an iframe nor reacts to map failures itself.
    expect(lastMapProps().onMapError).toBeUndefined();
    expect(embeddedFrame(dialog)).toBeNull();
    expect(document.querySelector(".business-map-fallback")).toBeNull();
  });

  it("mounts the detailed map again on every opening", async () => {
    const user = userEvent.setup();
    initialProfile = { ...PROFILE, location: LOCATION_WITH_PIN };
    render(<BusinessDashboard mode="orders" />);

    await waitFor(() =>
      expect(document.querySelector(".business-sidebar")).not.toBeNull(),
    );
    const trigger = screen.getByRole("button", { name: /Open large map of/i });

    await user.click(trigger);
    const dialog = screen.getByRole("dialog", { name: /Green Leaf Cafe/i });
    await waitFor(() => expect(lastMapProps().zoom).toBe(17));
    const callsAfterFirstOpen = deliveryRouteMapMock.mock.calls.length;

    await user.click(within(dialog).getByRole("button", { name: "Close map" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );

    await user.click(trigger);

    await waitFor(() =>
      expect(deliveryRouteMapMock.mock.calls.length).toBeGreaterThan(
        callsAfterFirstOpen,
      ),
    );
    expect(lastMapProps().zoom).toBe(17);
    expect(lastMapProps().pickup).toEqual({
      latitude: 40.7411,
      longitude: -73.9897,
    });
  });

  it("closes the large map on Escape and restores focus to the preview", async () => {
    const user = userEvent.setup();
    initialProfile = { ...PROFILE, location: LOCATION_WITH_PIN };
    render(<BusinessDashboard mode="orders" />);

    await waitFor(() =>
      expect(document.querySelector(".business-sidebar")).not.toBeNull(),
    );
    const trigger = screen.getByRole("button", { name: /Open large map of/i });
    await user.click(trigger);

    expect(
      screen.getByRole("dialog", { name: /Green Leaf Cafe/i }),
    ).toBeInTheDocument();

    await user.keyboard("{Escape}");

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(trigger).toHaveFocus();
  });

  it("closes the large map when the dimmed backdrop is clicked", async () => {
    const user = userEvent.setup();
    initialProfile = { ...PROFILE, location: LOCATION_WITH_PIN };
    render(<BusinessDashboard mode="orders" />);

    await waitFor(() =>
      expect(document.querySelector(".business-sidebar")).not.toBeNull(),
    );
    await user.click(screen.getByRole("button", { name: /Open large map of/i }));

    const dialog = screen.getByRole("dialog", { name: /Green Leaf Cafe/i });
    await user.click(dialog.parentElement);

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("labels and saves the suite field", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard mode="orders" />);

    const card = await waitFor(() => {
      const node = locationCard();
      expect(node).not.toBeNull();
      return node;
    });

    await waitFor(() =>
      expect(document.querySelector(".business-sidebar")).not.toBeNull(),
    );
    searchAddresses.mockClear();
    saveBusinessLocation.mockClear();

    await user.click(
      within(card).getByRole("button", { name: "Update location" }),
    );

    expect(
      within(card).getByLabelText("Suite / Unit / Floor (optional)"),
    ).toBeInTheDocument();

    const street = within(card).getByLabelText("Street address");
    await user.clear(street);
    await user.type(street, "12 Main St");

    const city = within(card).getByLabelText("City");
    await user.clear(city);
    await user.type(city, "New York");

    const state = within(card).getByLabelText("State");
    await user.type(state, "NY");

    const zip = within(card).getByLabelText("ZIP code");
    await user.type(zip, "10010");

    const suite = within(card).getByLabelText("Suite / Unit / Floor (optional)");
    await user.type(suite, "Apt 5B");

    await user.click(
      within(card).getByRole("button", { name: "Save location" }),
    );

    await waitFor(() => expect(saveBusinessLocation).toHaveBeenCalled());
    expect(saveBusinessLocation).toHaveBeenCalledWith(
      "business-1",
      expect.objectContaining({ unit: "Apt 5B" }),
    );

    emitProfile({
      ...PROFILE,
      location: { ...LOCATION_WITH_PIN, unit: "Apt 5B" },
    });

    await user.click(
      within(card).getByRole("button", { name: "Update location" }),
    );

    expect(
      within(card).getByLabelText("Suite / Unit / Floor (optional)").value,
    ).toBe("Apt 5B");
  });
});

describe("BusinessDashboard listing tabs", () => {
  function listingAimingAt(
    id,
    foodName,
    startOffsetMs,
    endOffsetMs,
    overrides = {},
  ) {
    return {
      id,
      foodName,
      quantity: 4,
      description: `${foodName} description`,
      status: "available",
      businessId: "business-1",
      pickupStartTime: localString(new Date(Date.now() + startOffsetMs)),
      pickupEndTime: localString(new Date(Date.now() + endOffsetMs)),
      ...overrides,
    };
  }

  function emitListings(rows) {
    act(() => {
      listingsListener({
        docs: rows.map((row) => ({ id: row.id, data: () => ({ ...row }) })),
      });
    });
  }

  function listingTab(name) {
    return screen.getByRole("tab", { name: new RegExp(`^${name}`) });
  }

  it("keeps upcoming and open listings in the Active tab", () => {
    render(<BusinessDashboard mode="listings" />);
    emitListings([
      listingAimingAt("upcoming", "Upcoming soup", HOUR_MS, 3 * HOUR_MS),
      listingAimingAt("open", "Open stew", -HOUR_MS, 2 * HOUR_MS),
    ]);

    expect(screen.getByText("Upcoming soup")).toBeInTheDocument();
    expect(screen.getByText("Open stew")).toBeInTheDocument();
    expect(listingTab("Active")).toHaveTextContent(/^Active\s*2$/);
    expect(listingTab("Expired")).toHaveTextContent(/^Expired\s*0$/);
    expect(listingTab("Active")).toHaveAttribute("aria-selected", "true");
    expect(listingTab("Expired")).toHaveAttribute("aria-selected", "false");
    expect(screen.getByRole("tabpanel")).toHaveAttribute(
      "aria-labelledby",
      "business-listing-tab-active",
    );
    expect(screen.getByRole("tablist")).toHaveAccessibleName(
      "Food listings by status",
    );
  });

  it("moves expired listings to the Expired tab with an Expired label", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard mode="listings" />);
    emitListings([
      listingAimingAt("expired", "Yesterday soup", -5 * HOUR_MS, -3 * HOUR_MS),
    ]);

    expect(screen.queryByText("Yesterday soup")).not.toBeInTheDocument();
    expect(listingTab("Active")).toHaveTextContent(/^Active\s*0$/);
    expect(listingTab("Expired")).toHaveTextContent(/^Expired\s*1$/);

    await user.click(listingTab("Expired"));

    const card = screen
      .getByText("Yesterday soup")
      .closest(".business-listing-card");
    expect(card).toHaveClass("business-listing-card--expired");
    expect(within(card).getByText("Expired")).toHaveClass(
      "business-listing-status--expired",
    );
    expect(listingTab("Expired")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveAttribute(
      "aria-labelledby",
      "business-listing-tab-expired",
    );
    expect(
      document.querySelector(".business-listings .business-count-pill"),
    ).toHaveTextContent(
      "1",
    );
  });

  it("never files listings with missing or invalid pickup times as Expired", () => {
    render(<BusinessDashboard mode="listings" />);
    emitListings([
      { ...listingAimingAt("missing", "Mystery box", 0, 0), pickupStartTime: undefined, pickupEndTime: undefined },
      listingAimingAt("invalid", "Bad date stew", 0, 0, {
        pickupStartTime: "not-a-date",
        pickupEndTime: "",
      }),
      listingAimingAt("expired", "Old pie", -6 * HOUR_MS, -4 * HOUR_MS),
    ]);

    expect(listingTab("Active")).toHaveTextContent(/^Active\s*2$/);
    expect(listingTab("Expired")).toHaveTextContent(/^Expired\s*1$/);

    expect(screen.getByText("Mystery box")).toBeInTheDocument();
    expect(screen.getByText("Bad date stew")).toBeInTheDocument();
    expect(screen.getAllByText("Available")).toHaveLength(2);
    expect(
      document.querySelector(".business-listing-status--expired"),
    ).toBeNull();
  });

  it("switches cards between tabs and follows keyboard navigation", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard mode="listings" />);
    emitListings([
      listingAimingAt("open", "Open stew", -HOUR_MS, 2 * HOUR_MS),
      listingAimingAt("expired", "Old pie", -6 * HOUR_MS, -4 * HOUR_MS),
    ]);

    expect(screen.getByText("Open stew")).toBeInTheDocument();
    expect(screen.queryByText("Old pie")).not.toBeInTheDocument();

    listingTab("Active").focus();
    await user.keyboard("{ArrowRight}");

    expect(listingTab("Expired")).toHaveAttribute("aria-selected", "true");
    expect(listingTab("Expired")).toHaveFocus();
    expect(screen.getByText("Old pie")).toBeInTheDocument();
    expect(screen.queryByText("Open stew")).not.toBeInTheDocument();

    await user.keyboard("{Home}");
    expect(listingTab("Active")).toHaveAttribute("aria-selected", "true");
    expect(listingTab("Active")).toHaveFocus();
    expect(screen.getByText("Open stew")).toBeInTheDocument();

    await user.keyboard("{End}");
    expect(listingTab("Expired")).toHaveAttribute("aria-selected", "true");
  });

  it("moves a listing to Expired when its pickup window ends, without a refresh", () => {
    const base = new Date(2026, 4, 10, 12, 0, 0);
    vi.useFakeTimers();
    vi.setSystemTime(base);

    render(<BusinessDashboard mode="listings" />);
    emitListings([
      listingAimingAt("soon", "Soon soup", -HOUR_MS, 30 * 1000),
      listingAimingAt("later", "Later stew", -HOUR_MS, 5 * HOUR_MS),
    ]);

    expect(listingTab("Active")).toHaveTextContent(/^Active\s*2$/);
    expect(listingTab("Expired")).toHaveTextContent(/^Expired\s*0$/);
    expect(screen.getByText("Soon soup")).toBeInTheDocument();

    act(() => {
      vi.setSystemTime(new Date(base.getTime() + 60 * 1000));
      vi.advanceTimersByTime(60 * 1000);
    });

    expect(listingTab("Active")).toHaveTextContent(/^Active\s*1$/);
    expect(listingTab("Expired")).toHaveTextContent(/^Expired\s*1$/);
    expect(screen.queryByText("Soon soup")).not.toBeInTheDocument();
    expect(screen.getByText("Later stew")).toBeInTheDocument();

    fireEvent.click(listingTab("Expired"));

    expect(screen.getByText("Soon soup")).toBeInTheDocument();
    expect(
      document.querySelector(".business-listings .business-count-pill"),
    ).toHaveTextContent(
      "1",
    );
  });

  it("returns an expired listing to Active once its pickup window is edited", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard mode="listings" />);
    emitListings([
      listingAimingAt("expired", "Rescuable soup", -6 * HOUR_MS, -4 * HOUR_MS),
    ]);

    await user.click(listingTab("Expired"));
    await user.click(screen.getByRole("button", { name: "Edit" }));

    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Pickup start time"), {
      target: {
        value: localString(new Date(Date.now() + HOUR_MS)),
      },
    });
    fireEvent.change(within(dialog).getByLabelText("Pickup end time"), {
      target: {
        value: localString(new Date(Date.now() + 2 * HOUR_MS)),
      },
    });
    await user.click(within(dialog).getByLabelText("No major allergens"));
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(updateDoc).toHaveBeenCalledTimes(1);

    act(() => {
      listingsListener({
        docs: [
          {
            id: "expired",
            data: () => ({
              ...listingAimingAt(
                "expired",
                "Rescuable soup",
                HOUR_MS,
                2 * HOUR_MS,
              ),
            }),
          },
        ],
      });
    });

    expect(listingTab("Active")).toHaveTextContent(/^Active\s*1$/);
    expect(listingTab("Expired")).toHaveTextContent(/^Expired\s*0$/);
    expect(screen.queryByText("Rescuable soup")).not.toBeInTheDocument();

    await user.click(listingTab("Active"));
    expect(screen.getByText("Rescuable soup")).toBeInTheDocument();
  });

  it("shows one calm empty state per tab, never both", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard mode="listings" />);
    emitListings([
      listingAimingAt("expired", "Old pie", -6 * HOUR_MS, -4 * HOUR_MS),
    ]);

    expect(screen.getByText("No food listings yet")).toBeInTheDocument();
    expect(screen.queryByText("No expired listings")).not.toBeInTheDocument();

    await user.click(listingTab("Expired"));
    expect(screen.getByText("Old pie")).toBeInTheDocument();
    expect(screen.queryByText("No expired listings")).not.toBeInTheDocument();

    emitListings([
      listingAimingAt("open", "Open stew", -HOUR_MS, 2 * HOUR_MS),
    ]);

    expect(screen.getByText("No expired listings")).toBeInTheDocument();
    expect(
      screen.getByText(/pickup window has ended/i),
    ).toBeInTheDocument();
    expect(screen.queryByText("No food listings yet")).not.toBeInTheDocument();
  });
});

describe("BusinessDashboard relisting", () => {
  function expiredListing(overrides = {}) {
    return {
      id: "expired-1",
      foodName: "Yesterday soup",
      quantity: 6,
      description: "Rich broth",
      status: "available",
      noAllergens: true,
      preparedDate: "2026-12-01",
      handlingNotes: "Keep refrigerated",
      image: "data:image/png;base64,abc",
      businessId: "business-1",
      pickupStartTime: localString(new Date(Date.now() - 5 * HOUR_MS)),
      pickupEndTime: localString(new Date(Date.now() - 3 * HOUR_MS)),
      ...overrides,
    };
  }

  function openListing() {
    return {
      id: "open-1",
      foodName: "Open stew",
      quantity: 3,
      description: "Still warm",
      status: "available",
      noAllergens: true,
      businessId: "business-1",
      pickupStartTime: localString(new Date(Date.now() - HOUR_MS)),
      pickupEndTime: localString(new Date(Date.now() + 2 * HOUR_MS)),
    };
  }

  function emitListings(rows) {
    act(() => {
      listingsListener({
        docs: rows.map((row) => ({ id: row.id, data: () => ({ ...row }) })),
      });
    });
  }

  function listingTab(name) {
    return screen.getByRole("tab", { name: new RegExp(`^${name}`) });
  }

  async function openRelistDialog(user) {
    await user.click(listingTab("Expired"));
    await user.click(screen.getByRole("button", { name: "Relist" }));
    return screen.getByRole("dialog", { name: "Relist listing" });
  }

  function setWindow(dialog, startOffsetMs, endOffsetMs) {
    fireEvent.change(within(dialog).getByLabelText("Pickup start time"), {
      target: {
        value: localString(new Date(Date.now() + startOffsetMs)),
      },
    });
    fireEvent.change(within(dialog).getByLabelText("Pickup end time"), {
      target: {
        value: localString(new Date(Date.now() + endOffsetMs)),
      },
    });
  }

  it("offers Relist on expired cards only", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard mode="listings" />);
    emitListings([openListing(), expiredListing()]);

    expect(
      screen.queryByRole("button", { name: "Relist" }),
    ).not.toBeInTheDocument();

    await user.click(listingTab("Expired"));

    const card = screen
      .getByText("Yesterday soup")
      .closest(".business-listing-card");
    expect(within(card).getByRole("button", { name: "Relist" })).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });

  it("prefills the food details and clears the old pickup window", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard mode="listings" />);
    emitListings([expiredListing()]);

    const dialog = await openRelistDialog(user);

    expect(within(dialog).getByLabelText("Food name")).toHaveValue(
      "Yesterday soup",
    );
    expect(within(dialog).getByLabelText("Quantity")).toHaveValue(6);
    expect(within(dialog).getByLabelText("Description")).toHaveValue(
      "Rich broth",
    );
    expect(within(dialog).getByLabelText("No major allergens")).toBeChecked();
    expect(within(dialog).getByLabelText("Prepared date (optional)")).toHaveValue(
      "2026-12-01",
    );
    expect(within(dialog).getByLabelText("Handling notes (optional)")).toHaveValue(
      "Keep refrigerated",
    );
    expect(within(dialog).getByAltText("Food preview")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Pickup start time")).toHaveValue("");
    expect(within(dialog).getByLabelText("Pickup end time")).toHaveValue("");
    expect(
      within(dialog).getByText(/previous one has ended/i),
    ).toBeInTheDocument();
  });

  it("blocks a relist with no pickup window at all", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard mode="listings" />);
    emitListings([expiredListing()]);

    const dialog = await openRelistDialog(user);
    await user.click(
      within(dialog).getByRole("button", { name: "Relist listing" }),
    );

    expect(
      within(dialog).getAllByText("Choose a new pickup start time.").length,
    ).toBeGreaterThan(0);
    expect(
      within(dialog).getAllByText("Choose a new pickup end time.").length,
    ).toBeGreaterThan(0);
    expect(relistListing).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("blocks a past start, an end before the start and a past window", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard mode="listings" />);
    emitListings([expiredListing()]);

    const dialog = await openRelistDialog(user);
    const submit = within(dialog).getByRole("button", {
      name: "Relist listing",
    });

    setWindow(dialog, -2 * HOUR_MS, 2 * HOUR_MS);
    await user.click(submit);
    expect(
      within(dialog).getAllByText("Pickup start time must not be in the past.")
        .length,
    ).toBeGreaterThan(0);
    expect(relistListing).not.toHaveBeenCalled();

    setWindow(dialog, 2 * HOUR_MS, HOUR_MS);
    await user.click(submit);
    expect(
      within(dialog).getAllByText(
        "Pickup end time must be later than the start time.",
      ).length,
    ).toBeGreaterThan(0);
    expect(relistListing).not.toHaveBeenCalled();

    setWindow(dialog, -2 * HOUR_MS, -30 * 60 * 1000);
    await user.click(submit);
    expect(
      within(dialog).getAllByText("Pickup end time must be in the future.")
        .length,
    ).toBeGreaterThan(0);
    expect(relistListing).not.toHaveBeenCalled();
  });

  it("relists a valid window and switches back to the Active tab", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard mode="listings" />);
    emitListings([expiredListing()]);

    const dialog = await openRelistDialog(user);
    setWindow(dialog, HOUR_MS, 2 * HOUR_MS);
    const start = localString(new Date(Date.now() + HOUR_MS));
    const end = localString(new Date(Date.now() + 2 * HOUR_MS));

    await user.click(
      within(dialog).getByRole("button", { name: "Relist listing" }),
    );

    await waitFor(() => expect(relistListing).toHaveBeenCalledTimes(1));
    expect(relistListing).toHaveBeenCalledWith(
      "expired-1",
      { pickupStartTime: start, pickupEndTime: end },
      { listing: expect.objectContaining({ id: "expired-1" }) },
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Listing relisted.")).toBeInTheDocument();
    expect(listingTab("Active")).toHaveAttribute("aria-selected", "true");

    act(() => {
      listingsListener({
        docs: [
          {
            id: "expired-1",
            data: () => ({
              ...expiredListing({
                pickupStartTime: start,
                pickupEndTime: end,
              }),
            }),
          },
        ],
      });
    });

    expect(listingTab("Active")).toHaveTextContent(/^Active\s*1$/);
    expect(listingTab("Expired")).toHaveTextContent(/^Expired\s*0$/);
    expect(screen.getByText("Yesterday soup")).toBeInTheDocument();

    await user.click(listingTab("Expired"));
    expect(screen.queryByText("Yesterday soup")).not.toBeInTheDocument();
  });

  it("keeps the dialog open and shows the error when the write fails", async () => {
    const user = userEvent.setup();
    relistListing.mockRejectedValueOnce(new Error("Listing could not be saved."));
    render(<BusinessDashboard mode="listings" />);
    emitListings([expiredListing()]);

    const dialog = await openRelistDialog(user);
    setWindow(dialog, HOUR_MS, 2 * HOUR_MS);
    await user.click(
      within(dialog).getByRole("button", { name: "Relist listing" }),
    );

    await waitFor(() =>
      expect(
        within(dialog).getByText("Listing could not be saved."),
      ).toBeInTheDocument(),
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(listingTab("Expired")).toHaveAttribute("aria-selected", "true");
  });

  it("relists a legacy listing that has no allergen data", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard mode="listings" />);
    emitListings([
      {
        id: "legacy-1",
        foodName: "Legacy loaf",
        quantity: 2,
        description: "Old but fine",
        status: "available",
        businessId: "business-1",
        pickupStartTime: localString(new Date(Date.now() - 5 * HOUR_MS)),
        pickupEndTime: localString(new Date(Date.now() - 3 * HOUR_MS)),
      },
    ]);

    const dialog = await openRelistDialog(user);
    setWindow(dialog, HOUR_MS, 2 * HOUR_MS);
    await user.click(
      within(dialog).getByRole("button", { name: "Relist listing" }),
    );

    await waitFor(() => expect(relistListing).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Listing relisted.")).toBeInTheDocument();
    expect(
      screen.queryByText(/Select the allergens this food contains/),
    ).not.toBeInTheDocument();

    const [, args] = relistListing.mock.calls[0];
    expect(Object.keys(args).sort()).toEqual([
      "pickupEndTime",
      "pickupStartTime",
    ]);
  });

  it("writes a description edited during the relist", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard mode="listings" />);
    emitListings([expiredListing()]);

    const dialog = await openRelistDialog(user);
    const description = within(dialog).getByLabelText("Description");
    await user.clear(description);
    await user.type(description, "Rebatched today");
    setWindow(dialog, HOUR_MS, 2 * HOUR_MS);
    await user.click(
      within(dialog).getByRole("button", { name: "Relist listing" }),
    );

    await waitFor(() => expect(relistListing).toHaveBeenCalledTimes(1));
    const [, args] = relistListing.mock.calls[0];
    expect(args).toMatchObject({ description: "Rebatched today" });
    expect(args).not.toHaveProperty("foodName");
    expect(args).not.toHaveProperty("quantity");
    expect(args).not.toHaveProperty("allergens");
    expect(args).not.toHaveProperty("image");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("blocks a changed safety field that is no longer valid", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard mode="listings" />);
    emitListings([expiredListing()]);

    const dialog = await openRelistDialog(user);
    setWindow(dialog, HOUR_MS, 2 * HOUR_MS);
    const tomorrow = new Date(Date.now() + 24 * HOUR_MS)
      .toISOString()
      .slice(0, 10);
    fireEvent.change(within(dialog).getByLabelText("Prepared date (optional)"), {
      target: { value: tomorrow },
    });
    await user.click(
      within(dialog).getByRole("button", { name: "Relist listing" }),
    );

    expect(
      within(dialog).getAllByText(
        "The prepared date can't be in the future.",
      ).length,
    ).toBeGreaterThan(0);
    expect(relistListing).not.toHaveBeenCalled();
  });
});

describe("BusinessDashboard countdown badge", () => {
  const BADGE_DAY_MS = 24 * HOUR_MS;

  function listingWindow(id, foodName, startOffsetMs, endOffsetMs, overrides = {}) {
    return {
      id,
      foodName,
      quantity: 4,
      description: `${foodName} description`,
      status: "available",
      noAllergens: true,
      businessId: "business-1",
      pickupStartTime: localString(new Date(Date.now() + startOffsetMs)),
      pickupEndTime: localString(new Date(Date.now() + endOffsetMs)),
      ...overrides,
    };
  }

  function emitListings(rows) {
    act(() => {
      listingsListener({
        docs: rows.map((row) => ({ id: row.id, data: () => ({ ...row }) })),
      });
    });
  }

  function listingTab(name) {
    return screen.getByRole("tab", { name: new RegExp(`^${name}`) });
  }

  it("shows 24h left when the window ends exactly a day out", () => {
    const base = new Date(2026, 4, 10, 12, 0, 0);
    vi.useFakeTimers();
    vi.setSystemTime(base);

    render(<BusinessDashboard mode="listings" />);
    emitListings([listingWindow("day", "Day stew", -HOUR_MS, BADGE_DAY_MS)]);

    expect(screen.getByText("24h left")).toBeInTheDocument();
    expect(screen.getByText("24h left").closest(".countdown-badge")).not.toHaveClass(
      "countdown-badge--urgent",
    );
  });

  it("shows 1h 30m left for a window ending in 90 minutes", () => {
    const base = new Date(2026, 4, 10, 12, 0, 0);
    vi.useFakeTimers();
    vi.setSystemTime(base);

    render(<BusinessDashboard mode="listings" />);
    emitListings([
      listingWindow("soon", "Soon soup", -HOUR_MS, 90 * MINUTE_MS),
    ]);

    expect(screen.getByText("1h 30m left")).toBeInTheDocument();
  });

  it("switches to the urgent tone inside the last hour", () => {
    const base = new Date(2026, 4, 10, 12, 0, 0);
    vi.useFakeTimers();
    vi.setSystemTime(base);

    render(<BusinessDashboard mode="listings" />);
    emitListings([
      listingWindow("urgent", "Urgent pie", -HOUR_MS, 45 * MINUTE_MS),
    ]);

    const badge = screen.getByText("45m left").closest(".countdown-badge");
    expect(badge).toHaveClass("countdown-badge--urgent");
    expect(badge).toHaveAccessibleName("Pickup ends in 45 minutes");
  });

  it("renders nothing when the window is more than a day out", () => {
    const base = new Date(2026, 4, 10, 12, 0, 0);
    vi.useFakeTimers();
    vi.setSystemTime(base);

    render(<BusinessDashboard mode="listings" />);
    emitListings([listingWindow("far", "Far stew", -HOUR_MS, 30 * HOUR_MS)]);

    expect(screen.getByText("Far stew")).toBeInTheDocument();
    expect(document.querySelector(".countdown-badge")).toBeNull();
  });

  it("keeps expired cards in the Expired tab without a badge", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard mode="listings" />);
    emitListings([
      listingWindow("expired", "Old pie", -5 * HOUR_MS, -3 * HOUR_MS),
    ]);

    await user.click(listingTab("Expired"));

    const card = screen.getByText("Old pie").closest(".business-listing-card");
    expect(within(card).getByText("Expired")).toBeInTheDocument();
    expect(card.querySelector(".countdown-badge")).toBeNull();
  });

  it("renders nothing for missing or invalid pickup times", () => {
    render(<BusinessDashboard mode="listings" />);
    emitListings([
      listingWindow("missing", "Mystery box", 0, 0, {
        pickupStartTime: undefined,
        pickupEndTime: undefined,
      }),
      listingWindow("invalid", "Bad date stew", 0, 0, {
        pickupStartTime: "not-a-date",
        pickupEndTime: "",
      }),
    ]);

    expect(screen.getByText("Mystery box")).toBeInTheDocument();
    expect(screen.getByText("Bad date stew")).toBeInTheDocument();
    expect(document.querySelector(".countdown-badge")).toBeNull();
  });

  it("re-evaluates the badge when the relist snapshot brings a new window", () => {
    render(<BusinessDashboard mode="listings" />);
    emitListings([
      listingWindow("relisted", "Later soup", -HOUR_MS, 2 * HOUR_MS),
    ]);

    expect(screen.getByText("2h left")).toBeInTheDocument();

    act(() => {
      listingsListener({
        docs: [
          {
            id: "relisted",
            data: () => ({
              ...listingWindow("relisted", "Later soup", HOUR_MS, 3 * HOUR_MS),
            }),
          },
        ],
      });
    });

    expect(screen.getByText("3h left")).toBeInTheDocument();
    expect(screen.queryByText("2h left")).not.toBeInTheDocument();
    expect(document.querySelectorAll(".countdown-badge")).toHaveLength(1);
  });
});

describe("BusinessDashboard account menu", () => {
  afterEach(() => {
    auth.currentUser = { uid: "business-1", email: "owner@greenleaf.test" };
  });

  function identityButton() {
    return document.querySelector(".business-identity-button");
  }

  async function openMenu(user) {
    await screen.findByText("Prepared sandwiches");
    await user.click(identityButton());
    return screen.getByRole("dialog", { name: "Green Leaf Cafe" });
  }

  it("shows a clickable business identity in the topbar", async () => {
    render(<BusinessDashboard mode="listings" />);
    await screen.findByText("Prepared sandwiches");

    const button = identityButton();

    expect(button).toBeInTheDocument();
    expect(button).toHaveAttribute("aria-haspopup", "dialog");
    expect(button).toHaveTextContent("Green Leaf Cafe");
    expect(button).toHaveTextContent("owner@greenleaf.test");
    expect(button.querySelector("i.bi-person-circle")).not.toBeNull();
    expect(document.querySelector(".business-account-chip")).toBeNull();
  });

  it("opens a centered account card with settings and logout", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard mode="listings" />);

    const dialog = await openMenu(user);

    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(
      within(dialog).getByRole("button", { name: /business settings/i }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "Log Out" }),
    ).toBeInTheDocument();
    expect(document.querySelector(".business-logout-button")).toBeNull();
  });

  it("asks for confirmation instead of signing out straight away", async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    render(<BusinessDashboard onNavigate={onNavigate} mode="listings" />);

    const menu = await openMenu(user);
    await user.click(within(menu).getByRole("button", { name: "Log Out" }));

    const confirm = screen.getByRole("dialog", {
      name: "Log out of RePlate?",
    });

    expect(
      within(confirm).getByText("Are you sure you want to log out?"),
    ).toBeInTheDocument();
    expect(signOut).not.toHaveBeenCalled();
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it("returns to the menu on Cancel without signing out", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard mode="listings" />);

    const menu = await openMenu(user);
    await user.click(within(menu).getByRole("button", { name: "Log Out" }));

    const confirm = screen.getByRole("dialog", { name: "Log out of RePlate?" });
    await user.click(within(confirm).getByRole("button", { name: "Cancel" }));

    expect(
      screen.getByRole("dialog", { name: "Green Leaf Cafe" }),
    ).toBeInTheDocument();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("signs out only after the destructive confirm, then navigates home", async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    let resolveSignOut;
    signOut.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSignOut = resolve;
        }),
    );

    render(<BusinessDashboard onNavigate={onNavigate} mode="listings" />);
    const menu = await openMenu(user);
    await user.click(within(menu).getByRole("button", { name: "Log Out" }));

    const confirm = screen.getByRole("dialog", { name: "Log out of RePlate?" });
    await user.click(
      within(confirm).getByRole("button", { name: "Confirm Log Out" }),
    );

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(signOut).toHaveBeenCalledWith(auth);
    expect(onNavigate).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: /signing out/i }),
    ).toBeDisabled();

    await act(async () => {
      resolveSignOut();
    });

    expect(onNavigate).toHaveBeenCalledWith("home");
  });

  it("keeps the confirmation open when signOut fails", async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    signOut.mockRejectedValueOnce(new Error("network down"));

    render(<BusinessDashboard onNavigate={onNavigate} mode="listings" />);
    const menu = await openMenu(user);
    await user.click(within(menu).getByRole("button", { name: "Log Out" }));

    const confirm = screen.getByRole("dialog", { name: "Log out of RePlate?" });
    await user.click(
      within(confirm).getByRole("button", { name: "Confirm Log Out" }),
    );

    await waitFor(() =>
      expect(errorSpy).toHaveBeenCalledWith("Logout failed:", expect.any(Error)),
    );
    expect(onNavigate).not.toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", { name: "Log out of RePlate?" }),
    ).toBeInTheDocument();
    expect(
      within(confirm).getByRole("button", { name: "Confirm Log Out" }),
    ).not.toBeDisabled();

    errorSpy.mockRestore();
  });

  it("closes the confirmation on Escape without signing out", async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    render(<BusinessDashboard onNavigate={onNavigate} mode="listings" />);

    const menu = await openMenu(user);
    await user.click(within(menu).getByRole("button", { name: "Log Out" }));

    expect(
      screen.getByRole("dialog", { name: "Log out of RePlate?" }),
    ).toBeInTheDocument();

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(signOut).not.toHaveBeenCalled();
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it("opens business settings prefilled with Save disabled until dirty", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard mode="listings" />);

    const menu = await openMenu(user);
    await user.click(within(menu).getByRole("button", { name: /business settings/i }));

    const dialog = screen.getByRole("dialog", { name: "Business Settings" });

    expect(within(dialog).getByLabelText("Business name")).toHaveValue(
      "Green Leaf Cafe",
    );
    expect(within(dialog).getByLabelText("Business type")).toHaveValue(
      "restaurant",
    );
    expect(within(dialog).getByLabelText("Phone (optional)")).toHaveValue("");
    expect(
      within(dialog).getByLabelText("Street address (optional)"),
    ).toHaveValue("12 Main St, New York, NY 10010");
    expect(
      within(dialog).getByRole("button", { name: "Save changes" }),
    ).toBeDisabled();

    await user.type(within(dialog).getByLabelText("Business name"), " Cafe");
    expect(
      within(dialog).getByRole("button", { name: "Save changes" }),
    ).not.toBeDisabled();
  });

  it("blocks an invalid phone number before saving", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard mode="listings" />);

    const menu = await openMenu(user);
    await user.click(within(menu).getByRole("button", { name: /business settings/i }));

    const dialog = screen.getByRole("dialog", { name: "Business Settings" });
    await user.type(within(dialog).getByLabelText("Phone (optional)"), "555-12");
    await user.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );

    expect(
      within(dialog).getAllByText(
        "Enter a phone number with at least 10 digits.",
      ).length,
    ).toBeGreaterThan(0);
    expect(updateAccountProfile).not.toHaveBeenCalled();
  });

  it("saves only the changed fields and returns to the menu", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard mode="listings" />);

    const menu = await openMenu(user);
    await user.click(within(menu).getByRole("button", { name: /business settings/i }));

    const dialog = screen.getByRole("dialog", { name: "Business Settings" });
    const name = within(dialog).getByLabelText("Business name");
    await user.clear(name);
    await user.type(name, "Green Leaf Kitchen");
    await user.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );

    await waitFor(() =>
      expect(updateAccountProfile).toHaveBeenCalledTimes(1),
    );
    expect(updateAccountProfile).toHaveBeenCalledWith("business-1", "business", {
      businessName: "Green Leaf Kitchen",
    });

    const backOnMenu = screen.getByRole("dialog", { name: "Green Leaf Cafe" });
    expect(
      within(backOnMenu).getByRole("status"),
    ).toHaveTextContent("Business profile updated.");
    expect(
      within(backOnMenu).getByRole("button", { name: /business settings/i }),
    ).toBeInTheDocument();
  });

  it("keeps the settings open and shows the error when saving fails", async () => {
    const user = userEvent.setup();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    updateAccountProfile.mockRejectedValueOnce(new Error("Save failed."));

    render(<BusinessDashboard mode="listings" />);
    const menu = await openMenu(user);
    await user.click(within(menu).getByRole("button", { name: /business settings/i }));

    const dialog = screen.getByRole("dialog", { name: "Business Settings" });
    const phone = within(dialog).getByLabelText("Phone (optional)");
    await user.type(phone, "5551234567");
    await user.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );

    await waitFor(() =>
      expect(within(dialog).getByText("Save failed.")).toBeInTheDocument(),
    );
    expect(screen.getByRole("dialog", { name: "Business Settings" })).toBe(
      dialog,
    );
    expect(phone).toHaveValue("5551234567");
    expect(errorSpy).toHaveBeenCalled();
    expect(screen.queryByText("Business profile updated.")).toBeNull();

    errorSpy.mockRestore();
  });

  it("closes on Escape and returns focus to the identity button", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard mode="listings" />);

    await screen.findByText("Prepared sandwiches");
    const opener = identityButton();
    await user.click(opener);

    expect(screen.getByRole("dialog", { name: "Green Leaf Cafe" })).toBeInTheDocument();

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it("shows a sign-in panel instead of the dashboard when signed out", async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    auth.currentUser = null;

    render(<BusinessDashboard onNavigate={onNavigate} mode="listings" />);

    expect(
      screen.getByRole("heading", { name: "Sign in to manage your listings" }),
    ).toBeInTheDocument();
    expect(document.querySelector(".business-identity-button")).toBeNull();
    expect(document.querySelector(".business-signed-out")).not.toBeNull();

    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(onNavigate).toHaveBeenCalledWith("login");
    expect(signOut).not.toHaveBeenCalled();
  });
});

describe("BusinessDashboard view modes", () => {
  it("defaults to the order console without the listing manager", async () => {
    render(<BusinessDashboard />);

    expect(
      await screen.findByRole("heading", { name: "Incoming requests" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Your food listings" }),
    ).toBeNull();
    expect(screen.queryByRole("tablist")).toBeNull();
    // The shell is shared.
    expect(screen.getByText("Business", { selector: ".business-brand-pill" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Green Leaf Cafe/ }),
    ).toBeInTheDocument();
  });

  it("orders mode keeps the filters, rows and courier block", async () => {
    render(<BusinessDashboard mode="orders" />);
    await screen.findByRole("heading", { name: "Incoming requests" });

    expect(screen.getByRole("group", { name: "Filter orders" })).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Your food listings" }),
    ).toBeNull();
  });

  it("orders mode carries the pickup-location card beside the orders", async () => {
    render(<BusinessDashboard mode="orders" />);
    await screen.findByRole("heading", { name: "Incoming requests" });

    const layout = document.querySelector(".business-orders-layout");
    expect(layout).not.toBeNull();

    const card = layout.querySelector(".business-sidebar");
    expect(card).not.toBeNull();
    expect(
      within(card).getByRole("heading", { name: "Pickup location" }),
    ).toBeInTheDocument();
    expect(
      within(card).getByRole("button", { name: /Update location/i }),
    ).toBeInTheDocument();
    // The layout holds both the order console and the location card.
    expect(layout.querySelector("#business-orders")).not.toBeNull();
  });

  it("listings mode shows the listing manager and no request UI", async () => {
    render(<BusinessDashboard mode="listings" />);

    expect(
      await screen.findByRole("heading", { name: "Your food listings" }),
    ).toBeInTheDocument();
    // The pickup-location card lives with the orders now.
    expect(document.querySelector(".business-sidebar")).toBeNull();
    expect(document.querySelector(".business-orders-layout")).toBeNull();
    expect(screen.getByRole("tablist")).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Incoming requests" }),
    ).toBeNull();
    expect(screen.queryByRole("group", { name: "Filter orders" })).toBeNull();
    expect(screen.queryByText("Live deliveries")).toBeNull();
    // The shell is shared.
    expect(screen.getByText("Business", { selector: ".business-brand-pill" })).toBeInTheDocument();
  });
});

describe("BusinessDashboard incoming requests", () => {
  afterEach(() => {
    auth.currentUser = { uid: "business-1", email: "owner@greenleaf.test" };
  });

  async function renderOrdersPage() {
    render(<BusinessDashboard mode="orders" />);
    await screen.findByRole("heading", { name: "Incoming requests" });
  }

  function requestCard(foodName) {
    return screen.getByText(foodName).closest(".business-request-card");
  }

  it("subscribes for the signed-in business only", async () => {
    auth.currentUser = null;
    render(<BusinessDashboard mode="listings" />);
    expect(subscribeBusinessRequests).not.toHaveBeenCalled();

    auth.currentUser = { uid: "business-1", email: "owner@greenleaf.test" };
    cleanup();
    await renderOrdersPage();

    expect(subscribeBusinessRequests).toHaveBeenCalledTimes(1);
    expect(subscribeBusinessRequests).toHaveBeenCalledWith(
      "business-1",
      expect.any(Function),
      expect.any(Function),
    );
  });

  it("shows loading, then the empty state", async () => {
    await renderOrdersPage();

    expect(screen.getByText("Loading incoming requests...")).toBeInTheDocument();

    emitRequests([]);

    expect(screen.getByText("No requests yet")).toBeInTheDocument();
    expect(
      screen.getByText("When a recipient requests your food it shows up here."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("0 active requests")).toHaveTextContent("0");
  });

  it("ignores requests belonging to another business", async () => {
    await renderOrdersPage();

    emitRequests([
      requestFixture({ id: "request-1", foodName: "Requested soup" }),
      requestFixture({
        id: "request-2",
        businessId: "business-2",
        foodName: "Foreign pie",
      }),
    ]);

    expect(screen.getByText("Requested soup")).toBeInTheDocument();
    expect(screen.queryByText("Foreign pie")).not.toBeInTheDocument();
    expect(screen.getByLabelText("1 active requests")).toHaveTextContent("1");
  });

  it("accepts and declines pending requests", async () => {
    const user = userEvent.setup();
    await renderOrdersPage();

    emitRequests([
      requestFixture({ id: "request-1", foodName: "Requested soup" }),
      requestFixture({ id: "request-2", foodName: "Second soup" }),
    ]);

    await user.click(
      within(requestCard("Requested soup")).getByRole("button", {
        name: "Accept",
      }),
    );
    await waitFor(() =>
      expect(respondToRequest).toHaveBeenCalledWith(
        "request-1",
        "business-1",
        "accepted",
      ),
    );
    expect(screen.getByText("Request accepted.")).toBeInTheDocument();

    await user.click(
      within(requestCard("Second soup")).getByRole("button", {
        name: "Decline",
      }),
    );
    await waitFor(() =>
      expect(respondToRequest).toHaveBeenCalledWith(
        "request-2",
        "business-1",
        "declined",
      ),
    );
    expect(screen.getByText("Request declined.")).toBeInTheDocument();
  });

  it("advances an accepted request to preparing and ready", async () => {
    const user = userEvent.setup();
    await renderOrdersPage();

    emitRequests([
      requestFixture({ id: "request-1", status: "accepted" }),
    ]);

    await user.click(
      within(requestCard("Requested soup")).getByRole("button", {
        name: "Mark preparing",
      }),
    );
    await waitFor(() =>
      expect(advanceBusinessStatus).toHaveBeenCalledWith(
        "request-1",
        "business-1",
        "preparing",
      ),
    );

    emitRequests([requestFixture({ id: "request-1", status: "preparing" })]);

    await user.click(
      within(requestCard("Requested soup")).getByRole("button", {
        name: "Mark ready",
      }),
    );
    await waitFor(() =>
      expect(advanceBusinessStatus).toHaveBeenCalledWith(
        "request-1",
        "business-1",
        "ready",
      ),
    );
    expect(advanceBusinessStatus).toHaveBeenCalledTimes(2);
  });

  it("shows awaiting volunteer for a delivery request with no actions", async () => {
    await renderOrdersPage();

    emitRequests([
      requestFixture({
        id: "request-1",
        method: "delivery",
        status: "awaiting_volunteer",
        deliveryAddress: "5 Pine St",
      }),
    ]);

    const card = requestCard("Requested soup");

    expect(within(card).getByText("Awaiting volunteer")).toBeInTheDocument();
    expect(within(card).getByText("Free delivery")).toBeInTheDocument();
    expect(within(card).getByText("5 Pine St")).toBeInTheDocument();
    // No order actions are offered on this row; the details toggle is the only
    // button it carries.
    expect(
      within(card)
        .queryAllByRole("button")
        .map((button) => button.textContent.trim()),
    ).toEqual(["Details"]);
  });

  it("shows the assigned volunteer and flags an incomplete delivery location", async () => {
    await renderOrdersPage();

    emitRequests([
      requestFixture({
        id: "request-1",
        method: "delivery",
        status: "volunteer_assigned",
        deliveryAddress: "5 Pine St",
        deliveryArea: "11211",
        volunteerId: "volunteer-1",
        volunteerName: "Maya Chen",
      }),
      requestFixture({
        id: "request-2",
        foodName: "Second soup",
        method: "delivery",
        status: "awaiting_volunteer",
        deliveryAddress: "5 Pine St",
      }),
    ]);

    const assigned = requestCard("Requested soup");
    expect(
      assigned.querySelector(".business-request-volunteer"),
    ).toHaveTextContent("Volunteer: Maya Chen");
    expect(
      within(assigned).queryByText(/Location incomplete/),
    ).not.toBeInTheDocument();

    const waiting = requestCard("Second soup");
    expect(
      within(waiting).getByText("Waiting for a volunteer"),
    ).toBeInTheDocument();
    expect(
      within(waiting).getByText(
        "Location incomplete: volunteers may not see this delivery",
      ),
    ).toBeInTheDocument();
  });

  it("shows a volunteer line without a name when only the id is stored", async () => {
    await renderOrdersPage();

    emitRequests([
      requestFixture({
        id: "request-1",
        method: "delivery",
        status: "volunteer_assigned",
        deliveryAddress: "5 Pine St",
        deliveryArea: "11211",
        volunteerId: "volunteer-2",
      }),
    ]);

    expect(
      requestCard("Requested soup").querySelector(".business-request-volunteer"),
    ).toHaveTextContent("Volunteer assigned");
  });

  it("completes a ready pickup request", async () => {
    const user = userEvent.setup();
    await renderOrdersPage();

    emitRequests([requestFixture({ id: "request-1", status: "ready" })]);

    await user.click(
      within(requestCard("Requested soup")).getByRole("button", {
        name: "Mark completed",
      }),
    );
    await waitFor(() =>
      expect(completePickupRequest).toHaveBeenCalledWith(
        "request-1",
        "business-1",
      ),
    );
    expect(screen.getByText("Pickup completed.")).toBeInTheDocument();
  });

  it("renders the status labels for every stage, one filter at a time", async () => {
    const user = userEvent.setup();
    await renderOrdersPage();

    emitRequests([
      requestFixture({ id: "r-pending", foodName: "Pending food", status: "pending" }),
      requestFixture({ id: "r-declined", foodName: "Declined food", status: "declined" }),
      requestFixture({ id: "r-picked", foodName: "Picked food", status: "picked_up" }),
      requestFixture({ id: "r-done", foodName: "Done food", status: "completed" }),
      requestFixture({ id: "r-assigned", foodName: "Assigned food", method: "delivery", status: "volunteer_assigned" }),
    ]);

    // Pending orders are waiting, so New is the default filter.
    expect(screen.getByText("Pending business approval")).toBeInTheDocument();
    expect(screen.queryByText("Declined")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^New\b/ })).toHaveTextContent("1");
    expect(screen.getByRole("button", { name: /^Active\b/ })).toHaveTextContent("2");
    expect(screen.getByRole("button", { name: /^Completed\b/ })).toHaveTextContent(
      "2",
    );

    await user.click(screen.getByRole("button", { name: /^Active\b/ }));
    // Scope to the orders list: main's Donation confirmations panel also names
    // the finished stages in its own list.
    const orders = document.querySelector("#business-orders");
    expect(within(orders).getByText("Picked up")).toBeInTheDocument();
    expect(within(orders).getByText("Volunteer assigned")).toBeInTheDocument();
    expect(screen.queryByText("Pending business approval")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Completed\b/ }));
    expect(screen.getByText("Declined")).toBeInTheDocument();
    expect(
      screen.getByText("Completed", { selector: ".business-request-status" }),
    ).toBeInTheDocument();

    // Declined and completed drop out of the active count.
    expect(screen.getByLabelText("3 active requests")).toHaveTextContent("3");
  });

  it("hands the alert the loaded orders, never a half-loaded list", async () => {
    await renderOrdersPage();

    // Nothing has arrived yet: the alert must not seed from an empty array.
    expect(newOrderAlertMock.mock.calls.at(-1)[0].requests).toBeUndefined();

    emitRequests([requestFixture({ id: "request-1", status: "pending" })]);

    const props = newOrderAlertMock.mock.calls.at(-1)[0];
    expect(props.requests).toHaveLength(1);
    expect(props.requests[0]).toMatchObject({ id: "request-1", status: "pending" });
    expect(typeof props.onViewOrders).toBe("function");
  });

  it("offers a three-chip order filter that defaults to the waiting work", async () => {
    const user = userEvent.setup();
    await renderOrdersPage();

    const group = screen.getByRole("group", { name: "Filter orders" });
    expect(within(group).getAllByRole("button")).toHaveLength(3);

    emitRequests([
      requestFixture({ id: "request-1", status: "pending" }),
      requestFixture({ id: "request-2", foodName: "Second soup", status: "preparing" }),
      requestFixture({ id: "request-3", foodName: "Old soup", status: "completed" }),
    ]);

    const chip = (name) => screen.getByRole("button", { name: new RegExp(`^${name}\\b`) });
    expect(chip("New")).toHaveAttribute("aria-pressed", "true");
    expect(chip("Active")).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByText("Old soup")).not.toBeInTheDocument();

    await user.click(chip("Active"));
    expect(screen.getByText("Second soup")).toBeInTheDocument();
    expect(screen.queryByText("Requested soup")).not.toBeInTheDocument();

    await user.click(chip("Completed"));
    expect(screen.getByText("Old soup")).toBeInTheDocument();
    expect(screen.queryByText("Second soup")).not.toBeInTheDocument();
  });

  it("falls back to the Active filter when nothing is waiting", async () => {
    await renderOrdersPage();

    emitRequests([requestFixture({ id: "request-1", status: "preparing" })]);

    expect(screen.getByRole("button", { name: /^Active\b/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByText("Requested soup")).toBeInTheDocument();
  });

  it("switches to the New filter when the alert asks to view orders", async () => {
    await renderOrdersPage();

    emitRequests([
      requestFixture({ id: "request-1", status: "pending" }),
      requestFixture({ id: "request-2", foodName: "Second soup", status: "completed" }),
    ]);

    act(() => {
      newOrderAlertMock.mock.calls.at(-1)[0].onViewOrders();
    });

    expect(screen.getByRole("button", { name: /^New\b/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByText("Requested soup")).toBeInTheDocument();
    expect(screen.queryByText("Second soup")).not.toBeInTheDocument();
  });

  it("expands and collapses a row's details", async () => {
    const user = userEvent.setup();
    await renderOrdersPage();

    emitRequests([requestFixture({ id: "request-1", status: "pending" })]);

    const row = requestCard("Requested soup");
    expect(row).toHaveAttribute("data-collapsed", "true");

    const toggle = within(row).getByRole("button", { name: "Details" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    await user.click(toggle);

    expect(row).toHaveAttribute("data-collapsed", "false");
    expect(
      within(row).getByRole("button", { name: "Hide details" }),
    ).toHaveAttribute("aria-expanded", "true");

    await user.click(within(row).getByRole("button", { name: "Hide details" }));
    expect(row).toHaveAttribute("data-collapsed", "true");
  });

  it("shows live courier tracking for an accepted delivery of this business", async () => {
    await renderOrdersPage();

    emitRequests([
      requestFixture({
        id: "request-1",
        method: "delivery",
        status: "volunteer_assigned",
        foodName: "Requested soup",
      }),
    ]);
    emitDeliveries([
      {
        id: "delivery-1",
        requestId: "request-1",
        businessId: "business-1",
        status: "accepted",
        volunteerName: "Maya Chen",
        pickupLocation: { latitude: 40.7411, longitude: -73.9897 },
        deliveryLocation: { latitude: 40.71, longitude: -73.95 },
      },
    ]);

    expect(subscribeBusinessDeliveries).toHaveBeenCalledWith(
      "business-1",
      expect.any(Function),
      expect.any(Function),
    );
    expect(
      screen.getByRole("heading", { name: "Live deliveries" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Driver: Maya Chen")).toBeInTheDocument();
    expect(screen.getByText("Driver picking up")).toBeInTheDocument();
  });

  it("keeps the courier section hidden when nothing is live", async () => {
    await renderOrdersPage();

    emitRequests([
      requestFixture({ id: "request-1", method: "delivery", status: "awaiting_volunteer" }),
    ]);
    // Still on the marketplace, not accepted by anyone yet.
    emitDeliveries([
      {
        id: "delivery-1",
        requestId: "request-1",
        businessId: "business-1",
        status: "available",
      },
    ]);

    expect(screen.queryByRole("heading", { name: "Live deliveries" })).toBeNull();
    expect(screen.queryByText(/Driver:/)).toBeNull();
  });

  it("ignores deliveries whose order is not one of this business's", async () => {
    await renderOrdersPage();

    emitRequests([
      requestFixture({ id: "request-1", method: "delivery", status: "volunteer_assigned" }),
    ]);
    // The linked request is unknown here, so the card cannot be trusted to be ours.
    emitDeliveries([
      {
        id: "delivery-2",
        requestId: "request-other",
        businessId: "business-2",
        status: "accepted",
        volunteerName: "Someone else",
      },
    ]);

    expect(screen.queryByRole("heading", { name: "Live deliveries" })).toBeNull();
    expect(screen.queryByText("Someone else")).toBeNull();
  });

  it("shows the failure message and re-enables the actions", async () => {
    const user = userEvent.setup();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    respondToRequest.mockRejectedValueOnce(
      new Error("This request has already been handled."),
    );
    await renderOrdersPage();

    emitRequests([requestFixture({ id: "request-1" })]);

    const accept = within(requestCard("Requested soup")).getByRole("button", {
      name: "Accept",
    });
    await user.click(accept);

    await waitFor(() =>
      expect(
        screen.getByText("This request has already been handled."),
      ).toBeInTheDocument(),
    );
    expect(
      within(requestCard("Requested soup")).getByRole("button", {
        name: "Accept",
      }),
    ).not.toBeDisabled();

    errorSpy.mockRestore();
  });
});
