// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getDoc, onSnapshot } from "firebase/firestore";
import RecipientBrowsePage from "./RecipientBrowsePage";

vi.mock("../firebase", () => ({
  auth: { currentUser: { uid: "recipient-1" } },
  db: {},
}));

vi.mock("firebase/auth", () => ({
  onAuthStateChanged: vi.fn((_auth, callback) => {
    callback({ uid: "recipient-1" });
    return () => {};
  }),
}));

vi.mock("firebase/firestore", () => ({
  collection: vi.fn((_db, name) => ({ __type: "collection", name })),
  query: vi.fn((ref, ...constraints) => ({ __type: "listings", ref, constraints })),
  where: vi.fn((field, operator, value) => ({ field, operator, value })),
  onSnapshot: vi.fn(),
  doc: vi.fn((_db, name, id) => ({ __type: name, id })),
  getDoc: vi.fn(),
  updateDoc: vi.fn(),
  deleteField: vi.fn(() => "delete-field"),
  serverTimestamp: vi.fn(() => "timestamp"),
}));

const PROFILE = { uid: "recipient-1", role: "recipient", firstName: "Maya" };

function localString(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const NOW = new Date();
const TODAY_START = new Date(
  NOW.getFullYear(),
  NOW.getMonth(),
  NOW.getDate(),
  10,
  0,
);
const TOMORROW_START = new Date(
  NOW.getFullYear(),
  NOW.getMonth(),
  NOW.getDate() + 1,
  10,
  0,
);
const TODAY_END = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate(), 23, 59);
const TOMORROW_END = new Date(
  NOW.getFullYear(),
  NOW.getMonth(),
  NOW.getDate() + 1,
  23,
  59,
);

function pickupListing(id, foodName, start, end) {
  return {
    id,
    foodName,
    description: `${foodName} description`,
    status: "available",
    quantity: 2,
    pickupStartTime: start ? localString(start) : undefined,
    pickupEndTime: end ? localString(end) : undefined,
  };
}

const BREAD = {
  id: "listing-1",
  foodName: "Fresh sourdough",
  status: "available",
  quantity: 4,
  description: "Baked this morning",
  businessName: "Green Leaf Cafe",
  pickupArea: "10010",
  pickupStartTime: localString(new Date(NOW.getTime() - 60 * 60 * 1000)),
  pickupEndTime: localString(new Date(NOW.getTime() + 60 * 60 * 1000)),
  allergens: ["Wheat"],
  image: "data:image/png;base64,abc",
};

const SALAD = {
  id: "listing-2",
  foodName: "Garden salad",
  status: "available",
  quantity: 2,
  description: "Crisp greens",
  noAllergens: true,
  pickupStartTime: localString(new Date(NOW.getTime() + 60 * 60 * 1000)),
  pickupEndTime: localString(new Date(NOW.getTime() + 2 * 60 * 60 * 1000)),
};

let listingsListener = null;

beforeEach(() => {
  listingsListener = null;
  getDoc.mockResolvedValue({ exists: () => false, data: () => ({}) });
  onSnapshot.mockImplementation((ref, next) => {
    listingsListener = next;
    return () => {};
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

function renderPage(profile = PROFILE) {
  return render(<RecipientBrowsePage profile={profile} />);
}

function emitListings(rows) {
  act(() => {
    listingsListener({
      docs: rows.map(({ id, ...rest }) => ({
        id,
        data: () => ({ ...rest }),
      })),
    });
  });
}


describe("RecipientBrowsePage", () => {
  it("shows skeleton placeholders until the first listings snapshot", () => {
    renderPage();

    expect(screen.getByRole("status")).toHaveTextContent(
      "Finding available food...",
    );
    expect(
      screen.queryByRole("button", { name: "Request Food" }),
    ).not.toBeInTheDocument();
  });

  it("renders the shared RePlate wordmark in the header", () => {
    renderPage();

    const logo = document
      .querySelector(".recipient-header")
      .querySelector(".replate-logo");

    expect(logo).not.toBeNull();
    expect(logo).toHaveClass("replate-logo--header");
    expect(logo).toHaveTextContent("RePlate");
    expect(within(logo).getByText("Re")).toBeInTheDocument();
    expect(within(logo).getByText("Plate")).toBeInTheDocument();
  });

  it("renders listings from the Firestore snapshot", () => {
    renderPage();
    emitListings([BREAD]);

    expect(
      screen.getByRole("heading", { level: 3, name: "Fresh sourdough" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Quantity 4")).toBeInTheDocument();
    expect(screen.getByText("Green Leaf Cafe")).toBeInTheDocument();
    expect(screen.getByText("10010")).toBeInTheDocument();
    expect(screen.getByText("Contains: Wheat")).toBeInTheDocument();
    expect(screen.getByAltText("Fresh sourdough from Green Leaf Cafe")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Request Food" })).toBeInTheDocument();
    expect(
      screen.queryByText("Finding available food..."),
    ).not.toBeInTheDocument();
  });

  it("filters listings live and offers a clear action when nothing matches", async () => {
    const user = userEvent.setup();
    renderPage();
    emitListings([BREAD, SALAD]);

    const search = screen.getByLabelText("Search available food");
    await user.type(search, "sourdough");

    expect(
      screen.getByRole("heading", { level: 3, name: "Fresh sourdough" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { level: 3, name: "Garden salad" }),
    ).not.toBeInTheDocument();

    await user.clear(search);
    await user.type(search, "zzz");

    expect(
      screen.getByRole("heading", { level: 3, name: "No food matches your search and filters" }),
    ).toBeInTheDocument();

    const noMatch = screen
      .getByRole("heading", { level: 3, name: "No food matches your search and filters" })
      .closest(".recipient-empty");
    await user.click(
      within(noMatch).getByRole("button", { name: "Clear search" }),
    );

    expect(
      screen.getByRole("heading", { level: 3, name: "Garden salad" }),
    ).toBeInTheDocument();
  });

  it("opens the request modal and closes it with the close button", async () => {
    const user = userEvent.setup();
    renderPage();
    emitListings([BREAD]);

    const trigger = screen.getByRole("button", { name: "Request Food" });
    await user.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Request Food" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    await waitFor(() => expect(dialog).toHaveFocus());
    expect(within(dialog).getByText("Food Safety")).toBeInTheDocument();
    expect(within(dialog).getByText("Contains: Wheat")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Free Delivery" })).toBeDisabled();
    expect(
      within(dialog).getByRole("button", { name: "Confirm Food Request" }),
    ).toBeDisabled();

    await user.click(within(dialog).getByRole("button", { name: "Close" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("attaches the request footer to the bottom of the dialog", async () => {
    const user = userEvent.setup();
    renderPage();
    emitListings([BREAD]);

    await user.click(screen.getByRole("button", { name: "Request Food" }));

    const dialog = screen.getByRole("dialog", { name: "Request Food" });
    const footer = dialog.querySelector(".request-window-footer");

    expect(footer).not.toBeNull();
    expect(footer.parentElement).toBe(dialog);
    expect(within(footer).getByText("Total")).toBeInTheDocument();
    expect(within(footer).getByText("FREE")).toBeInTheDocument();
    expect(
      within(footer).getByRole("button", { name: "Confirm Food Request" }),
    ).toBeDisabled();
    expect(
      within(footer).getByText(/You can cancel an eligible request later/),
    ).toBeInTheDocument();
  });

  it("closes the request modal on Escape", async () => {
    const user = userEvent.setup();
    renderPage();
    emitListings([BREAD]);

    await user.click(screen.getByRole("button", { name: "Request Food" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes the request modal when the backdrop is clicked", async () => {
    const user = userEvent.setup();
    renderPage();
    emitListings([BREAD]);

    await user.click(screen.getByRole("button", { name: "Request Food" }));
    await user.click(
      screen.getByRole("button", { name: "Close request dialog" }),
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("traps Tab focus inside the request dialog", async () => {
    const user = userEvent.setup();
    renderPage();
    emitListings([BREAD]);

    await user.click(screen.getByRole("button", { name: "Request Food" }));

    const dialog = screen.getByRole("dialog", { name: "Request Food" });
    const close = within(dialog).getByRole("button", { name: "Close" });
    const pickup = within(dialog).getByRole("button", { name: "Pickup" });

    await waitFor(() => expect(dialog).toHaveFocus());

    await user.tab();
    expect(close).toHaveFocus();

    await user.tab();
    expect(pickup).toHaveFocus();

    await user.tab();
    expect(close).toHaveFocus();
  });

  it("shows the empty state when there are no available listings", () => {
    renderPage();
    emitListings([]);

    expect(
      screen.getByRole("heading", { level: 3, name: "No food is available right now" }),
    ).toBeInTheDocument();
  });

  it("shows the real count of available listings", () => {
    renderPage();
    emitListings([BREAD, SALAD]);

    expect(screen.getByLabelText("2 listings")).toHaveTextContent("2");
    expect(screen.queryByText(/available now/i)).not.toBeInTheDocument();
  });

  it("filters by Today and Tomorrow pickup days", async () => {
    const user = userEvent.setup();
    renderPage();
    emitListings([
      pickupListing("today", "Today stew", TODAY_START, TODAY_END),
      pickupListing(
        "tomorrow",
        "Tomorrow pie",
        TOMORROW_START,
        TOMORROW_END,
      ),
    ]);

    await user.click(screen.getByRole("button", { name: "Today" }));
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(1);
    expect(screen.getByText("Today stew")).toBeInTheDocument();
    expect(screen.getByLabelText("1 listings")).toHaveTextContent("1");

    await user.click(screen.getByRole("button", { name: "Tomorrow" }));
    expect(screen.getByText("Tomorrow pie")).toBeInTheDocument();
    expect(screen.queryByText("Today stew")).not.toBeInTheDocument();
  });

  it("filters by availability around the current time", async () => {
    const user = userEvent.setup();
    renderPage();

    const openStart = new Date(NOW.getTime() - 2 * 60 * 60 * 1000);
    const openEnd = new Date(NOW.getTime() + 2 * 60 * 60 * 1000);
    const upcomingStart = new Date(NOW.getTime() + 5 * 60 * 60 * 1000);

    emitListings([
      pickupListing("open", "Open meal", openStart, openEnd),
      pickupListing("upcoming", "Upcoming meal", upcomingStart, null),
    ]);

    await user.click(screen.getByRole("button", { name: "Open now" }));
    expect(screen.getByText("Open meal")).toBeInTheDocument();
    expect(screen.queryByText("Upcoming meal")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Upcoming" }));
    expect(screen.getByText("Upcoming meal")).toBeInTheDocument();
    expect(screen.queryByText("Open meal")).not.toBeInTheDocument();
  });

  it("keeps listings without pickup times visible only under Any availability", async () => {
    const user = userEvent.setup();
    renderPage();
    emitListings([
      {
        id: "no-times",
        foodName: "Mystery box",
        description: "No window",
        status: "available",
        quantity: 1,
      },
    ]);

    expect(screen.getByText("Mystery box")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Open now" }));

    expect(screen.queryByText("Mystery box")).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        level: 3,
        name: "No food matches your search and filters",
      }),
    ).toBeInTheDocument();
  });

  it("clears filters and restores every listing", async () => {
    const user = userEvent.setup();
    renderPage();
    emitListings([
      pickupListing("today", "Today stew", TODAY_START, TODAY_END),
      pickupListing("tomorrow", "Tomorrow pie", TOMORROW_START, TOMORROW_END),
    ]);

    await user.click(screen.getByRole("button", { name: "Today" }));
    expect(screen.getByLabelText("1 listings")).toHaveTextContent("1");

    const filterRow = document.querySelector(".recipient-filter-bar");
    await user.click(
      within(filterRow).getByRole("button", { name: "Clear filters" }),
    );

    expect(screen.getByLabelText("2 listings")).toHaveTextContent("2");
    expect(screen.getByText("Today stew")).toBeInTheDocument();
    expect(screen.getByText("Tomorrow pie")).toBeInTheDocument();
    expect(filterRow).toHaveFocus();
  });

  it("keeps both filter groups in the filter bar", () => {
    renderPage();
    const bar = document.querySelector(".recipient-filter-bar");

    expect(
      within(bar).getByRole("group", { name: "Filter by pickup day" }),
    ).toBeInTheDocument();
    expect(
      within(bar).getByRole("group", { name: "Filter by availability" }),
    ).toBeInTheDocument();
  });

  it("keeps search in the header and filters and clears there", async () => {
    const user = userEvent.setup();
    renderPage();
    emitListings([BREAD, SALAD]);

    const search = screen.getByLabelText("Search available food");
    expect(search.closest(".recipient-header")).not.toBeNull();

    await user.type(search, "sourdough");
    expect(screen.getByText("Fresh sourdough")).toBeInTheDocument();
    expect(screen.queryByText("Garden salad")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByText("Garden salad")).toBeInTheDocument();
  });

  it("toggles fulfilment mode and explains delivery is not live", async () => {
    const user = userEvent.setup();
    renderPage();

    const delivery = screen.getByRole("button", { name: "Delivery" });
    const pickup = screen.getByRole("button", { name: "Pickup" });
    expect(pickup).toHaveAttribute("aria-pressed", "true");

    await user.click(delivery);

    expect(delivery).toHaveAttribute("aria-pressed", "true");
    expect(pickup).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText(/pickup-only for now/i)).toBeInTheDocument();
    expect(screen.getByText(/check your eligibility/i)).toBeInTheDocument();

    await user.click(pickup);

    expect(screen.queryByText(/pickup-only for now/i)).not.toBeInTheDocument();
  });

  it("uses verified eligibility copy in the delivery note", async () => {
    const user = userEvent.setup();
    renderPage({
      ...PROFILE,
      eligibility: { status: "verified", eligibilityTypes: ["low-income"] },
    });

    await user.click(screen.getByRole("button", { name: "Delivery" }));

    expect(
      screen.getByText(/free delivery will open for verified recipients/i),
    ).toBeInTheDocument();
  });

  it("maps legacy pending eligibility to under review in the delivery note", async () => {
    const user = userEvent.setup();
    renderPage({ ...PROFILE, eligibilityStatus: "pending" });

    await user.click(screen.getByRole("button", { name: "Delivery" }));

    expect(
      screen.getByText(/eligibility is still under review/i),
    ).toBeInTheDocument();
  });

  it("reflects the fulfilment mode in the location chip and popup copy", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: /set location/i }));

    expect(
      screen.getByRole("heading", { name: "Set Your Pickup Location" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/find food donations near you/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delivery" }));

    // Switching mode counts as an outside click, so the popup closes.
    expect(
      screen.queryByRole("heading", { name: "Set Your Pickup Location" }),
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /set delivery address/i }),
    );

    expect(
      screen.getByRole("heading", { name: "Set Your Delivery Address" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/single saved address/i)).toBeInTheDocument();
    expect(
      screen.getByText("Delivery address", {
        selector: ".recipient-location-prefix",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /set delivery address/i }),
    ).toBeInTheDocument();
  });

  it("offers both clear actions when search and filters match nothing", async () => {
    const user = userEvent.setup();
    renderPage();
    emitListings([
      pickupListing("today", "Today stew", TODAY_START, TODAY_END),
      pickupListing("tomorrow", "Tomorrow pie", TOMORROW_START, TOMORROW_END),
    ]);

    await user.click(screen.getByRole("button", { name: "Today" }));
    await user.type(screen.getByLabelText("Search available food"), "zzz");

    const emptyCard = screen
      .getByRole("heading", {
        level: 3,
        name: "No food matches your search and filters",
      })
      .closest(".recipient-empty");

    expect(within(emptyCard).getByText(/your search and today/i)).toBeInTheDocument();

    await user.click(
      within(emptyCard).getByRole("button", { name: "Clear search" }),
    );

    expect(screen.getByText("Today stew")).toBeInTheDocument();
    expect(screen.queryByText("Tomorrow pie")).not.toBeInTheDocument();
    expect(screen.getByLabelText("1 listings")).toHaveTextContent("1");

    await user.click(
      within(document.querySelector(".recipient-filter-bar")).getByRole(
        "button",
        { name: "Clear filters" },
      ),
    );

    expect(screen.getByLabelText("2 listings")).toHaveTextContent("2");
    expect(screen.getByText("Tomorrow pie")).toBeInTheDocument();
  });

  it("opens the request modal with delivery still disabled", async () => {
    const user = userEvent.setup();
    renderPage();
    emitListings([BREAD]);

    await user.click(screen.getByRole("button", { name: "Request Food" }));

    const dialog = screen.getByRole("dialog", { name: "Request Food" });
    expect(
      within(dialog).getByRole("button", { name: "Free Delivery" }),
    ).toBeDisabled();
    expect(
      within(dialog).getByRole("button", { name: "Confirm Food Request" }),
    ).toBeDisabled();
  });

  it("never renders expired listings, even with 'any' filters", () => {
    renderPage();
    emitListings([
      pickupListing(
        "expired",
        "Yesterday stew",
        new Date(NOW.getTime() - 3 * 60 * 60 * 1000),
        new Date(NOW.getTime() - 2 * 60 * 60 * 1000),
      ),
    ]);

    expect(screen.queryByText("Yesterday stew")).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        level: 3,
        name: "No food is available right now",
      }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("0 listings")).toHaveTextContent("0");
  });

  it("never renders non-available listings or zero-quantity listings", () => {
    renderPage();
    emitListings([
      { ...BREAD, id: "claimed", status: "claimed", foodName: "Claimed cake" },
      { ...BREAD, id: "missing-status", status: undefined, foodName: "Hidden pie" },
      { ...BREAD, id: "zero", quantity: 0, foodName: "Empty soup" },
    ]);

    expect(screen.queryByText("Claimed cake")).not.toBeInTheDocument();
    expect(screen.queryByText("Hidden pie")).not.toBeInTheDocument();
    expect(screen.queryByText("Empty soup")).not.toBeInTheDocument();
    expect(screen.getByLabelText("0 listings")).toHaveTextContent("0");
  });

  it("no longer offers an Ended availability chip", () => {
    renderPage();

    expect(
      screen.queryByRole("button", { name: "Ended" }),
    ).not.toBeInTheDocument();

    const availabilityGroup = screen.getByRole("group", {
      name: "Filter by availability",
    });
    expect(
      within(availabilityGroup)
        .getAllByRole("button")
        .map((button) => button.textContent.replace("✓ ", "").trim()),
    ).toEqual(["Any availability", "Open now", "Upcoming"]);
  });

  it("excludes hidden listings from the count pill", () => {
    renderPage();
    emitListings([
      BREAD,
      {
        ...SALAD,
        id: "expired",
        pickupStartTime: localString(new Date(NOW.getTime() - 3 * 60 * 60 * 1000)),
        pickupEndTime: localString(new Date(NOW.getTime() - 2 * 60 * 60 * 1000)),
      },
      { ...SALAD, id: "zero", quantity: 0 },
      { ...SALAD, id: "claimed", status: "claimed" },
    ]);

    expect(screen.getByLabelText("1 listings")).toHaveTextContent("1");
    expect(screen.getByText("Fresh sourdough")).toBeInTheDocument();
  });

  it("removes a listing that expires while the page is open and closes its modal", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 4, 10, 12, 0, 0));

    renderPage();
    emitListings([
      pickupListing(
        "soon",
        "Soon soup",
        new Date(2026, 4, 10, 11, 0),
        new Date(2026, 4, 10, 12, 0, 30),
      ),
    ]);

    expect(screen.getByText("Soon soup")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Request Food" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    act(() => {
      vi.setSystemTime(new Date(2026, 4, 10, 12, 1, 0));
      vi.advanceTimersByTime(30000);
    });

    expect(screen.queryByText("Soon soup")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows a countdown badge only for listings ending within 24h", () => {
    renderPage();
    emitListings([
      pickupListing(
        "near",
        "Soon soup",
        new Date(Date.now() - 60 * 60 * 1000),
        new Date(Date.now() + 90 * 60 * 1000),
      ),
      pickupListing(
        "far",
        "Later stew",
        new Date(Date.now() - 60 * 60 * 1000),
        new Date(Date.now() + 48 * 60 * 60 * 1000),
      ),
    ]);

    const nearCard = screen.getByText("Soon soup").closest(".recipient-food-card");
    const farCard = screen.getByText("Later stew").closest(".recipient-food-card");

    expect(within(nearCard).getByText(/left$/)).toBeInTheDocument();
    expect(within(farCard).queryByText(/left$/)).not.toBeInTheDocument();
    expect(document.querySelectorAll(".countdown-badge")).toHaveLength(1);
  });
});

describe("RecipientBrowsePage account menu", () => {
  it("hides the account button when there is no profile", () => {
    renderPage(null);

    expect(
      screen.queryByRole("button", { name: "Account menu" }),
    ).not.toBeInTheDocument();
  });

  it("opens the shared account menu from the header", async () => {
    const user = userEvent.setup();
    renderPage({ ...PROFILE, name: "Maya Chen" });

    const button = screen.getByRole("button", { name: "Account menu" });
    expect(button).toHaveAttribute("aria-haspopup", "dialog");

    await user.click(button);

    const dialog = screen.getByRole("dialog", { name: "Maya Chen" });
    expect(
      within(dialog).getByRole("button", { name: /^settings/i }),
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByRole("button", { name: /change password/i }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "Log Out" }),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: /^settings/i }));

    const settings = screen.getByRole("dialog", { name: "Account Settings" });
    expect(
      within(settings).getByRole("button", { name: /change password/i }),
    ).toBeInTheDocument();
  });

  it("opens the account settings view with the name prefilled", async () => {
    const user = userEvent.setup();
    renderPage({ ...PROFILE, name: "Maya Chen" });

    await user.click(screen.getByRole("button", { name: "Account menu" }));
    await user.click(screen.getByRole("button", { name: /^settings/i }));

    const dialog = screen.getByRole("dialog", { name: "Account Settings" });
    expect(within(dialog).getByLabelText("Full name")).toHaveValue("Maya Chen");
    expect(within(dialog).getByText("Eligibility status")).toBeInTheDocument();
  });
});

describe("RecipientBrowsePage location popup", () => {
  function popup() {
    return screen.queryByRole("heading", { name: "Set Your Pickup Location" });
  }

  async function openPopup(user) {
    await user.click(screen.getByRole("button", { name: /set location/i }));
    expect(popup()).toBeInTheDocument();
  }

  it("closes when the user clicks outside the popup", async () => {
    const user = userEvent.setup();
    renderPage();

    await openPopup(user);

    fireEvent.mouseDown(document.body);

    expect(popup()).not.toBeInTheDocument();
  });

  it("closes when the user clicks another header control", async () => {
    const user = userEvent.setup();
    renderPage();

    await openPopup(user);

    fireEvent.mouseDown(screen.getByLabelText("Search available food"));

    expect(popup()).not.toBeInTheDocument();
  });

  it("stays open while the user works inside the popup", async () => {
    const user = userEvent.setup();
    renderPage();

    await openPopup(user);

    fireEvent.mouseDown(screen.getByLabelText("Search for your address"));

    expect(popup()).toBeInTheDocument();
  });

  it("closes on Escape", async () => {
    const user = userEvent.setup();
    renderPage();

    await openPopup(user);

    fireEvent.keyDown(document.body, { key: "Escape" });

    expect(popup()).not.toBeInTheDocument();
  });

  it("still toggles from its trigger without reopening", async () => {
    const user = userEvent.setup();
    renderPage();

    const trigger = screen.getByRole("button", { name: /set location/i });
    await user.click(trigger);
    expect(popup()).toBeInTheDocument();

    await user.click(trigger);
    expect(popup()).not.toBeInTheDocument();

    await user.click(trigger);
    expect(popup()).toBeInTheDocument();
  });
});
