// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  addDoc,
  onSnapshot,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import {
  saveBusinessLocation,
  updateListingsPickupSnapshot,
} from "../services/businessService";
import { searchAddresses } from "../services/geocodingService";
import BusinessDashboard from "./BusinessDashboard";

vi.mock("../firebase", () => ({
  auth: { currentUser: { uid: "business-1", email: "owner@greenleaf.test" } },
  db: {},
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
}));

vi.mock("../services/geocodingService", () => ({
  searchAddresses: vi.fn(),
}));

vi.mock("../services/businessService", () => ({
  saveBusinessLocation: vi.fn(),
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

const LISTING = {
  id: "listing-1",
  foodName: "Prepared sandwiches",
  quantity: 12,
  description: "Assorted sandwiches",
  status: "available",
  pickupStartTime: "2026-11-10T17:00",
  pickupEndTime: "2026-11-10T19:00",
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

let listingsListener = null;
let profileListener = null;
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

function lastMapProps() {
  const calls = deliveryRouteMapMock.mock.calls;
  return calls.length ? calls[calls.length - 1][0] : null;
}

beforeEach(() => {
  listingsListener = null;
  profileListener = null;
  serverTimestamp.mockReturnValue("timestamp");
  addDoc.mockResolvedValue({ id: "new-listing" });
  updateDoc.mockResolvedValue({});
  searchAddresses.mockResolvedValue([]);
  saveBusinessLocation.mockResolvedValue({});
  updateListingsPickupSnapshot.mockResolvedValue(1);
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
});

describe("BusinessDashboard", () => {
  it("renders the branded dashboard with the business greeting and listings", async () => {
    render(<BusinessDashboard />);

    expect(
      await screen.findByRole("heading", {
        name: "Welcome back, Green Leaf Cafe",
      }),
    ).toBeInTheDocument();
    expect(await screen.findByText("Prepared sandwiches")).toBeInTheDocument();
    expect(screen.getByText("RePlate")).toBeInTheDocument();
    expect(screen.getByText("Business")).toBeInTheDocument();
  });

  it("opens the add dialog and validates an empty submission", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard />);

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
    render(<BusinessDashboard />);

    await screen.findByText("Prepared sandwiches");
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
    render(<BusinessDashboard />);

    await screen.findByText("Prepared sandwiches");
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
    render(<BusinessDashboard />);

    await saveEditedListing(user, "Prepared sandwiches (updated)");

    expect(updateDoc).toHaveBeenCalledTimes(1);
    const [listingRef, payload] = updateDoc.mock.calls[0];

    expect(listingRef).toMatchObject({ __type: "listing", id: "listing-1" });
    expect(payload).toMatchObject({
      foodName: "Prepared sandwiches (updated)",
      quantity: 12,
      description: "Assorted sandwiches",
      pickupStartTime: "2026-11-10T17:00",
      pickupEndTime: "2026-11-10T19:00",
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
    render(<BusinessDashboard />);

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
    render(<BusinessDashboard />);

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

  it("centres the saved business location on the map at street level", async () => {
    render(<BusinessDashboard />);
    await screen.findByText("Prepared sandwiches");

    emitProfile({ ...PROFILE, location: LOCATION_WITH_PIN });

    await waitFor(() => expect(deliveryRouteMapMock).toHaveBeenCalled());
    const props = lastMapProps();

    expect(props.pickup).toEqual({ latitude: 40.7411, longitude: -73.9897 });
    expect(props.dropoff).toBeFalsy();
    expect(props.zoom).toBe(15);
    expect(props.variant).toBe("minimal");
  });

  it("invites the business to add a map location when none is saved", async () => {
    render(<BusinessDashboard />);
    await screen.findByText("Prepared sandwiches");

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
    render(<BusinessDashboard />);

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

  it("moves the saved marker after a new location snapshot arrives", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard />);
    await screen.findByText("Prepared sandwiches");

    emitProfile({ ...PROFILE, location: LOCATION_WITH_PIN });
    await waitFor(() => expect(deliveryRouteMapMock).toHaveBeenCalled());
    expect(lastMapProps().pickup).toEqual({
      latitude: 40.7411,
      longitude: -73.9897,
    });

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
      expect(lastMapProps().pickup).toEqual({
        latitude: 40.7101,
        longitude: -73.9573,
      }),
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

    render(<BusinessDashboard />);
    await screen.findByText("Prepared sandwiches");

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

    await waitFor(() => {
      expect(lastMapProps()).not.toBeNull();
      expect(lastMapProps().pickup).toEqual({
        latitude: 40.7411,
        longitude: -73.9897,
      });
    });
  });

  it("does not geocode a business that already has valid coordinates", async () => {
    initialProfile = { ...PROFILE, location: LOCATION_WITH_PIN };
    render(<BusinessDashboard />);

    await screen.findByText("Prepared sandwiches");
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
    render(<BusinessDashboard />);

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

    render(<BusinessDashboard />);
    await screen.findByText("Prepared sandwiches");
    await waitFor(() => expect(searchAddresses).toHaveBeenCalledTimes(1));

    emitProfile({ ...PROFILE });
    emitProfile({ ...PROFILE });

    expect(searchAddresses).toHaveBeenCalledTimes(1);
  });

  it("opens the large map from the preview and closes it with the X", async () => {
    const user = userEvent.setup();
    initialProfile = { ...PROFILE, location: LOCATION_WITH_PIN };
    render(<BusinessDashboard />);

    await screen.findByText("Prepared sandwiches");
    const trigger = screen.getByRole("button", {
      name: "Open large map of 12 Main St, New York, NY 10010",
    });
    const callsBeforeExpand = deliveryRouteMapMock.mock.calls.length;

    await user.click(trigger);

    const dialog = screen.getByRole("dialog", { name: /Green Leaf Cafe/i });
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAttribute("aria-modal", "true");

    await waitFor(() =>
      expect(deliveryRouteMapMock.mock.calls.length).toBeGreaterThan(
        callsBeforeExpand,
      ),
    );
    const props = lastMapProps();
    expect(props.pickup).toEqual({ latitude: 40.7411, longitude: -73.9897 });
    expect(props.variant).toBe("minimal");
    expect(props.zoom).toBe(16);
    expect(props.scrollWheelZoom).toBe(true);

    await user.click(within(dialog).getByRole("button", { name: "Close map" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("closes the large map on Escape and restores focus to the preview", async () => {
    const user = userEvent.setup();
    initialProfile = { ...PROFILE, location: LOCATION_WITH_PIN };
    render(<BusinessDashboard />);

    await screen.findByText("Prepared sandwiches");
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
    render(<BusinessDashboard />);

    await screen.findByText("Prepared sandwiches");
    await user.click(screen.getByRole("button", { name: /Open large map of/i }));

    const dialog = screen.getByRole("dialog", { name: /Green Leaf Cafe/i });
    await user.click(dialog.parentElement);

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("labels and saves the suite field", async () => {
    const user = userEvent.setup();
    render(<BusinessDashboard />);

    const card = await waitFor(() => {
      const node = locationCard();
      expect(node).not.toBeNull();
      return node;
    });

    await screen.findByText("Prepared sandwiches");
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
