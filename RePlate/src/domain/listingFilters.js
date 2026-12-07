import {
  PHASES,
  getListingPhase,
  parseListingDate,
} from "./listingLifecycle";

export const DEFAULT_FILTERS = Object.freeze({
  pickupDate: "any",
  availability: "any",
});

export const PICKUP_DATE_OPTIONS = Object.freeze([
  { value: "any", label: "Any time" },
  { value: "today", label: "Today" },
  { value: "tomorrow", label: "Tomorrow" },
  { value: "next7", label: "Next 7 days" },
]);

export const AVAILABILITY_OPTIONS = Object.freeze([
  { value: "any", label: "Any availability" },
  { value: "open", label: "Open now" },
  { value: "upcoming", label: "Upcoming" },
]);

const AVAILABILITY_PHASE = Object.freeze({
  open: PHASES.ACTIVE,
  upcoming: PHASES.UPCOMING,
});

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

// Thin alias so existing imports of the old parser keep working.
export const parsePickupDate = parseListingDate;

export function getPickupWindow(listing) {
  return {
    start: parsePickupDate(listing?.pickupStartTime),
    end: parsePickupDate(listing?.pickupEndTime),
  };
}

function startOfLocalDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function localDayKey(date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

export function matchesPickupDateFilter(listing, preset, now = new Date()) {
  if (preset === "any" || preset === undefined || preset === null) return true;

  const { start, end } = getPickupWindow(listing);
  const reference = start ?? end;
  if (!reference) return false;

  const today = startOfLocalDay(now);

  if (preset === "today") return localDayKey(reference) === localDayKey(today);

  const tomorrow = new Date(today.getTime() + ONE_DAY_MS);
  if (preset === "tomorrow") {
    return localDayKey(reference) === localDayKey(tomorrow);
  }

  if (preset === "next7") {
    const lastDay = new Date(today.getTime() + 6 * ONE_DAY_MS);
    const day = startOfLocalDay(reference);
    return day >= today && day <= lastDay;
  }

  return true;
}

// Unrecognised values (including the retired "ended") behave like "any" so a
// stale value can never blank the feed.
export function matchesAvailabilityFilter(listing, value, now = new Date()) {
  const phase = AVAILABILITY_PHASE[value];
  if (!phase) return true;

  return getListingPhase(listing, now) === phase;
}

function matchesSearch(listing, searchText) {
  if (!searchText) return true;

  const needle = searchText.trim().toLowerCase();
  if (!needle) return true;

  return (
    (listing?.foodName || "").toLowerCase().includes(needle) ||
    (listing?.description || "").toLowerCase().includes(needle)
  );
}

function numericQuantity(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function filterListings(
  listings,
  { searchText = "", pickupDate = "any", availability = "any" } = {},
  now = new Date(),
) {
  if (!Array.isArray(listings)) return [];

  return listings.filter((listing) => {
    if (listing?.status !== "available") return false;

    const quantity = numericQuantity(listing?.quantity);
    if (quantity !== null && quantity <= 0) return false;

    if (getListingPhase(listing, now) === PHASES.EXPIRED) return false;

    return (
      matchesSearch(listing, searchText) &&
      matchesPickupDateFilter(listing, pickupDate, now) &&
      matchesAvailabilityFilter(listing, availability, now)
    );
  });
}
