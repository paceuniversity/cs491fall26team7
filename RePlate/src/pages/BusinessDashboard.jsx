//User story 15: As a business, I want to publish available surplus food listinfs so that eligible recipients can request food before it goes to waste.
//User story 16: As a business, I want to update or remove my food listings so that recipients only see food that is available.
//User story 31: As a business, I want to provide food safety information so that recipients understand allergens and handling details.
import { lazy, useEffect, useMemo, useRef, useState } from "react";
import { auth, db } from "../firebase";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import {
  ALLERGENS,
  EMPTY_FOOD_SAFETY,
  validateFoodSafety,
  describeAllergens,
} from "../services/foodSafety";
import {
  EMPTY_BUSINESS_LOCATION,
  composeAddressLine,
  describeLocation,
  hasCoordinates,
  listingPickupSnapshot,
  locationToForm,
  normalizeStoredLocation,
} from "../domain/businessLocation";
import { searchAddresses } from "../services/geocodingService";
import MapPanel from "../components/MapPanel.jsx";
import CountdownBadge from "../components/CountdownBadge";
import RePlateLogo from "../components/RePlateLogo";
import AccountMenu from "../components/AccountMenu";
import DonationConfirmations from "../components/DonationConfirmations";
import NewOrderAlert from "../components/NewOrderAlert";
import CourierTracking from "../components/CourierTracking";
import useNow from "../hooks/useNow";
import { PHASES, getListingPhase } from "../domain/listingLifecycle";
import { buildRelistPayload, validateRelistWindow } from "../domain/relisting";
import {
  REQUEST_STATUS,
  groupRequestsByCategory,
  isDeliveryMethod,
  requestStatusLabel,
} from "../domain/requests";
import {
  advanceBusinessStatus,
  completePickupRequest,
  respondToRequest,
  subscribeBusinessRequests,
} from "../services/requestService";
import {
  saveBusinessLocation,
  relistListing,
  updateListingsPickupSnapshot,
} from "../services/businessService";
import "./BusinessDashboard.css";

const MapSurface = lazy(() => import("../components/MapSurface.jsx"));

// The listings panel is phase-derived: "active" covers upcoming, open and
// unknown (missing/invalid pickup times), "expired" only covers ended windows.
const LISTING_TABS = Object.freeze([
  { id: "active", label: "Active" },
  { id: "expired", label: "Expired" },
]);
// Order filters. "Completed" is the label for the closed bucket: the domain also
// files declined orders there (requestCategory), so this chip is "finished", not
// "successful" - the mapping itself is untouched.
const ORDER_FILTERS = Object.freeze([
  { id: "new", label: "New" },
  { id: "active", label: "Active" },
  { id: "completed", label: "Completed" },
]);
const FILTER_CHIP_ID = "business-order-filter-";

const TAB_PANEL_ID = "business-listings-panel";
const TAB_ID_PREFIX = "business-listing-tab-";

// Relisting only re-runs the food-safety rules when one of these actually changed.
const RELIST_SAFETY_FIELDS = [
  "allergens",
  "noAllergens",
  "preparedDate",
  "handlingNotes",
];

const EMPTY_FORM = {
  foodName: "",
  quantity: "",
  description: "",
  pickupStartTime: "",
  pickupEndTime: "",
};

const EMPTY_ADDRESS_FORM = {
  street: "",
  unit: "",
  city: "",
  state: "",
  zip: "",
};

const SEARCH_DEBOUNCE_MS = 400;
const MAX_IMAGE_LENGTH = 900000;

function validate(form) {
  const errors = {};

  // Food name must not be empty.
  if (!form.foodName.trim()) {
    errors.foodName = "Please enter the food name";
  }
  // Quantity must be greater than zero.
  if (!form.quantity || form.quantity <= 0) {
    errors.quantity = "Please enter a quantity greater than zero";
  }
  // Description must not be empty.
  if (!form.description.trim()) {
    errors.description = "Please enter a description";
  }
  // Pickup start time must not be empty.
  if (!form.pickupStartTime) {
    errors.pickupStartTime = "Please enter a pickup start time";
  }
  // Pickup end time must not be empty and must be after pickup start time.
  if (!form.pickupEndTime) {
    errors.pickupEndTime = "Please enter a pickup end time";
  } else if (
    form.pickupStartTime &&
    form.pickupEndTime <= form.pickupStartTime
  ) {
    errors.pickupEndTime = "Pickup end time must be after pickup start time";
  }

  return errors;
}

function validateAddressForm(form) {
  const errors = {};

  if (!form.street.trim()) {
    errors.street = "Please enter a street address.";
  }
  if (!form.city.trim()) {
    errors.city = "Please enter a city.";
  }
  if (!form.state.trim()) {
    errors.state = "Please enter a state.";
  }
  if (!form.zip.trim()) {
    errors.zip = "Please enter a ZIP code.";
  }

  return errors;
}

function formatDateTime(value) {
  if (!value) return "Not set";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function formatPickupWindow(listing) {
  if (!listing.pickupStartTime && !listing.pickupEndTime) return "Pickup time not set";
  if (!listing.pickupEndTime) return formatDateTime(listing.pickupStartTime);
  return `${formatDateTime(listing.pickupStartTime)} to ${formatDateTime(listing.pickupEndTime)}`;
}

function requestStatusVariant(status) {
  if (
    status === REQUEST_STATUS.PENDING ||
    status === REQUEST_STATUS.PREPARING ||
    status === REQUEST_STATUS.AWAITING_VOLUNTEER
  ) {
    return "pending";
  }
  if (
    status === REQUEST_STATUS.ACCEPTED ||
    status === REQUEST_STATUS.READY ||
    status === REQUEST_STATUS.VOLUNTEER_ASSIGNED
  ) {
    return "progress";
  }
  if (
    status === REQUEST_STATUS.PICKED_UP ||
    status === REQUEST_STATUS.DELIVERED ||
    status === REQUEST_STATUS.COMPLETED
  ) {
    return "ok";
  }
  return "muted";
}

function formatRequestDate(value) {
  if (!value) return "Not recorded";
  const date =
    typeof value.toDate === "function" ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return "Not recorded";

  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function listingStatusLabel(status) {
  if (status === "available") return "Available";
  if (!status) return "Unavailable";
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function businessTypeLabelFor(businessType) {
  if (businessType === "grocery") return "Grocery store";
  if (businessType === "restaurant") return "Restaurant";
  return "Business";
}

function coordinatesOf(location) {
  return hasCoordinates(location)
    ? { latitude: location.latitude, longitude: location.longitude }
    : null;
}

// One component, two views: the Orders tab is an order console, the Food
// Listings tab is the listing manager. The shell (topbar, hero, stats, dialogs,
// account menu) is shared; the two work areas are mutually exclusive.
export default function BusinessDashboard({
  onNavigate = () => {},
  mode = "orders",
}) {
  const user = auth.currentUser;
  const userId = user?.uid ?? "";

  const [profile, setProfile] = useState(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [listings, setListings] = useState([]);
  const [listingsLoading, setListingsLoading] = useState(true);

  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [safety, setSafety] = useState({ ...EMPTY_FOOD_SAFETY });
  const [errors, setErrors] = useState({});
  const [imagePreview, setImagePreview] = useState("");
  const [imageData, setImageData] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [formStatus, setFormStatus] = useState("");
  const [editingOriginal, setEditingOriginal] = useState(null);
  const [deletingId, setDeletingId] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const [listingTab, setListingTab] = useState("active");
  const [relistId, setRelistId] = useState(null);
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [requests, setRequests] = useState([]);
  const [requestsLoaded, setRequestsLoaded] = useState(false);
  const [requestsError, setRequestsError] = useState("");
  const [requestBusyId, setRequestBusyId] = useState("");
  const [requestMessage, setRequestMessage] = useState("");
  // Which order filter the business picked. Empty means "not chosen yet", so the
  // default can follow the data (New while anything is waiting).
  const [orderFilterChoice, setOrderFilterChoice] = useState("");
  const [expandedRequestId, setExpandedRequestId] = useState("");
  const requestsSectionRef = useRef(null);
  const [requestError, setRequestError] = useState("");

  const [isEditingLocation, setIsEditingLocation] = useState(false);
  const [addressForm, setAddressForm] = useState({ ...EMPTY_ADDRESS_FORM });
  const [addressQuery, setAddressQuery] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [locationCoordinates, setLocationCoordinates] = useState(null);
  const [locationErrors, setLocationErrors] = useState({});
  const [isSavingLocation, setIsSavingLocation] = useState(false);
  const [syncListings, setSyncListings] = useState(true);
  const [locationStatus, setLocationStatus] = useState("");
  const [locationPinNote, setLocationPinNote] = useState("");
  const [locationError, setLocationError] = useState("");
  const [backfillNotice, setBackfillNotice] = useState("");
  const [isMapExpanded, setIsMapExpanded] = useState(false);

  const nameInputRef = useRef(null);
  const backfillAttempts = useRef(new Set());
  const closeExpandedMapRef = useRef(null);
  const mapTriggerRef = useRef(null);
  const mapDialogRef = useRef(null);
  const listingTabRefs = useRef({});

  const businessName = profile?.businessName?.trim() ?? "";
  const businessTypeLabel = businessTypeLabelFor(profile?.businessType);
  const userEmail = user?.email ?? "";


  const storedLocation = normalizeStoredLocation(profile?.location);
  const legacyAddress =
    typeof profile?.address === "string" ? profile.address.trim() : "";
  const businessLocation =
    normalizeStoredLocation(profile?.location) ?? profile?.address;
  const normalizedLocation = normalizeStoredLocation(businessLocation);
  const displayLocation = normalizedLocation ?? EMPTY_BUSINESS_LOCATION;
  const pinSaved = hasCoordinates(displayLocation);
  const savedCoordinates = coordinatesOf(displayLocation);
  const locationLines = describeLocation(displayLocation);
  const isLegacyOnly =
    !storedLocation && normalizeStoredLocation(legacyAddress) !== null;
  const heroAddress = [locationLines.line1, locationLines.line2]
    .filter(Boolean)
    .join(", ");
  const mapMarkerLabel =
    [businessName, heroAddress].filter(Boolean).join(" · ") ||
    "Pickup location";

  const now = useNow(30000);

  const listingEntries = useMemo(
    () =>
      listings.map((listing) => ({
        listing,
        phase: getListingPhase(listing, now),
      })),
    [listings, now],
  );

  // Missing or invalid pickup times resolve to "unknown" and stay in Active with
  // their existing status label: they must never be filed as expired.
  const activeTabEntries = useMemo(
    () => listingEntries.filter(({ phase }) => phase !== PHASES.EXPIRED),
    [listingEntries],
  );
  const expiredTabEntries = useMemo(
    () => listingEntries.filter(({ phase }) => phase === PHASES.EXPIRED),
    [listingEntries],
  );
  const visibleEntries =
    listingTab === "expired" ? expiredTabEntries : activeTabEntries;

  const activeListings = activeTabEntries.length;
  const servingsAvailable = activeTabEntries.reduce(
    (total, { listing }) => total + (Number(listing.quantity) || 0),
    0,
  );
  const withPhotos = listings.filter((listing) => Boolean(listing.image)).length;

  const role = profile?.role ?? "";
  const roleBlocked =
    profileLoaded && Boolean(role) && role !== "business" && role !== "admin";
  const canLoadListings = Boolean(userId) && profileLoaded && !roleBlocked;

  // One profile document only: read the signed-in business profile in place.
  useEffect(() => {
    if (!userId) return undefined;

    const unsubscribe = onSnapshot(
      doc(db, "users", userId),
      (snapshot) => {
        setProfile(
          snapshot.exists() ? { uid: snapshot.id, ...snapshot.data() } : null,
        );
        setProfileLoaded(true);
      },
      (error) => {
        console.error("Error loading business profile:", error);
        setProfile(null);
        setProfileLoaded(true);
        setActionError("Your business profile could not be loaded right now.");
      },
    );

    return unsubscribe;
  }, [userId]);

  useEffect(() => {
    if (!canLoadListings) return undefined;

    const listingsQuery = query(
      collection(db, "foodListings"),
      where("businessId", "==", userId),
    );

    const unsubscribe = onSnapshot(
      listingsQuery,
      (snapshot) => {
        setListings(
          snapshot.docs.map((listingDocument) => ({
            id: listingDocument.id,
            ...listingDocument.data(),
          })),
        );
        setListingsLoading(false);
      },
      (error) => {
        console.error("Error loading listings:", error);
        setActionError("Your listings could not be loaded right now.");
        setListingsLoading(false);
      },
    );

    return unsubscribe;
  }, [canLoadListings, userId]);

  // Incoming requests: same gating as the listings listener, and no state written
  // synchronously in the effect body.
  useEffect(() => {
    if (!canLoadListings) return undefined;

    const unsubscribe = subscribeBusinessRequests(
      userId,
      (nextRequests) => {
        setRequests(
          nextRequests.filter((request) => request.businessId === userId),
        );
        setRequestsLoaded(true);
        setRequestsError("");
      },
      (error) => {
        console.error("Error loading requests:", error);
        setRequestsError("Incoming requests could not be loaded right now.");
        setRequestsLoaded(true);
      },
    );

    return () => {
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, [canLoadListings, userId]);

  // Dialog behaviour: background scroll is locked and the first field receives
  // focus while the dialog is open.
  useEffect(() => {
    if (!isModalOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusTimer = window.setTimeout(() => nameInputRef.current?.focus(), 0);

    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
    };
  }, [isModalOpen]);

  // Escape closes the dialog unless a save is already in flight.
  useEffect(() => {
    if (!isModalOpen) return undefined;

    const handleKeyDown = (event) => {
      if (event.key !== "Escape" || isSaving) return;
      setIsModalOpen(false);
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isModalOpen, isSaving]);

  // Debounced Photon lookup for the location editor.
  useEffect(() => {
    if (!isEditingLocation) return undefined;

    const trimmed = addressQuery.trim();
    if (trimmed.length < 3) return undefined;

    const controller = new AbortController();
    let active = true;

    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      try {
        const results = await searchAddresses(trimmed, {
          signal: controller.signal,
          limit: 5,
        });
        if (active) {
          setSuggestions(results);
          setSearchError("");
        }
      } catch (error) {
        if (active && error.name !== "AbortError") {
          setSuggestions([]);
          setSearchError(
            error.message || "Address search is unavailable right now.",
          );
        }
      } finally {
        if (active) setIsSearching(false);
      }
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [addressQuery, isEditingLocation]);

  // Backfill missing map coordinates for existing businesses, at most once per
  // saved address. A profile that already has coordinates is never touched.
  useEffect(() => {
    if (!userId) return undefined;
    if (profile?.role !== "business") return undefined;
    if (isEditingLocation) return undefined;

    const candidate =
      normalizeStoredLocation(profile?.location) ??
      normalizeStoredLocation(profile?.address);
    if (!candidate) return undefined;
    if (hasCoordinates(candidate)) return undefined;

    const addressText =
      candidate.formattedAddress || composeAddressLine(candidate);
    if (!addressText) return undefined;

    const attemptKey = `${userId}:${addressText}`;
    if (backfillAttempts.current.has(attemptKey)) return undefined;
    backfillAttempts.current.add(attemptKey);

    let cancelled = false;

    async function backfillCoordinates() {
      try {
        const matches = await searchAddresses(addressText, { limit: 1 });
        if (cancelled) return;

        const firstMatch = matches[0];
        if (firstMatch && hasCoordinates(firstMatch.location)) {
          await saveBusinessLocation(userId, {
            ...candidate,
            latitude: firstMatch.location.latitude,
            longitude: firstMatch.location.longitude,
          });
          if (!cancelled) setBackfillNotice("");
          return;
        }

        setBackfillNotice(
          "We could not place your saved address on the map. Choose your address to add a map pin.",
        );
      } catch (error) {
        console.error("Could not geocode the saved business address:", error);
        if (!cancelled) {
          setBackfillNotice(
            "We could not place your saved address on the map. Choose your address to add a map pin.",
          );
        }
      }
    }

    backfillCoordinates();

    return () => {
      cancelled = true;
    };
  }, [profile, isEditingLocation, userId]);

  // Large map dialog: Escape closes it, Tab is trapped inside it, the page
  // scroll is locked while it is open, and focus returns to the preview
  // trigger afterwards.
  useEffect(() => {
    if (!isMapExpanded) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setIsMapExpanded(false);
        return;
      }
      if (event.key !== "Tab") return;

      const dialog = mapDialogRef.current;
      if (!dialog) return;

      const focusable = Array.from(
        dialog.querySelectorAll(
          'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );

      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    const trigger = mapTriggerRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    const focusTimer = window.setTimeout(() => {
      closeExpandedMapRef.current?.focus();
    }, 0);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      trigger?.focus({ preventScroll: true });
    };
  }, [isMapExpanded]);

  function openExpandedMap() {
    setIsMapExpanded(true);
  }

  function resetListingForm() {
    setForm({ ...EMPTY_FORM });
    setSafety({ ...EMPTY_FOOD_SAFETY });
    setErrors({});
    setImagePreview("");
    setImageData("");
    setEditingId(null);
    setEditingOriginal(null);
    setRelistId(null);
  }

  function handleListingTabKeyDown(event) {
    const { key } = event;
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(key)) return;

    event.preventDefault();
    const currentIndex = LISTING_TABS.findIndex((tab) => tab.id === listingTab);
    let nextIndex;

    if (key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % LISTING_TABS.length;
    } else if (key === "ArrowLeft") {
      nextIndex =
        (currentIndex - 1 + LISTING_TABS.length) % LISTING_TABS.length;
    } else if (key === "Home") {
      nextIndex = 0;
    } else {
      nextIndex = LISTING_TABS.length - 1;
    }

    const nextTab = LISTING_TABS[nextIndex].id;
    setListingTab(nextTab);
    listingTabRefs.current[nextTab]?.focus();
  }

  const activeRequestCount = requests.filter(
    (request) =>
      request.status !== REQUEST_STATUS.DECLINED &&
      request.status !== REQUEST_STATUS.CANCELLED &&
      request.status !== REQUEST_STATUS.COMPLETED &&
      request.status !== REQUEST_STATUS.DELIVERED,
  ).length;

  // One pass over the domain buckets: pending is the "new" work, the rest of the
  // active bucket is in progress, and both closed buckets are finished.
  const requestGroups = groupRequestsByCategory(requests);
  const newRequests = requestGroups.active.filter(
    (request) => request.status === REQUEST_STATUS.PENDING,
  );
  const inProgressRequests = requestGroups.active.filter(
    (request) => request.status !== REQUEST_STATUS.PENDING,
  );
  const finishedRequests = [
    ...requestGroups.completed,
    ...requestGroups.cancelled,
  ];
  const orderCounts = {
    new: newRequests.length,
    active: inProgressRequests.length,
    completed: finishedRequests.length,
  };
  const requestsByFilter = {
    new: newRequests,
    active: inProgressRequests,
    completed: finishedRequests,
  };
  const orderFilter =
    orderFilterChoice || (orderCounts.new > 0 ? "new" : "active");
  const visibleRequests = requestsByFilter[orderFilter] ?? newRequests;
  const orderFilterLabel =
    ORDER_FILTERS.find((filter) => filter.id === orderFilter)?.label ?? "";

  // Courier cards look their order up by id; one map keeps the lookup O(1) per
  // delivery without re-creating objects for every card.
  const requestById = useMemo(
    () => new Map(requests.map((request) => [request.id, request])),
    [requests],
  );

  async function runRequestAction(request, successMessage, action) {
    if (!request?.id || requestBusyId) return;

    setRequestBusyId(request.id);
    setRequestMessage("");
    setRequestError("");

    try {
      await action();
      setRequestMessage(successMessage);
    } catch (error) {
      console.error("Request action failed:", error);
      setRequestError(
        error?.message || "That request could not be updated. Please try again.",
      );
    } finally {
      setRequestBusyId("");
    }
  }

  function handleAcceptRequest(request) {
    return runRequestAction(request, "Request accepted.", () =>
      respondToRequest(request.id, userId, "accepted"),
    );
  }

  function handleDeclineRequest(request) {
    return runRequestAction(request, "Request declined.", () =>
      respondToRequest(request.id, userId, "declined"),
    );
  }

  function handlePreparingRequest(request) {
    return runRequestAction(request, "Request marked as preparing.", () =>
      advanceBusinessStatus(request.id, userId, "preparing"),
    );
  }

  function handleReadyRequest(request) {
    return runRequestAction(request, "Request marked ready.", () =>
      advanceBusinessStatus(request.id, userId, "ready"),
    );
  }

  function handleCompleteRequest(request) {
    return runRequestAction(request, "Pickup completed.", () =>
      completePickupRequest(request.id, userId),
    );
  }

  function toggleRequestDetails(requestId) {
    setExpandedRequestId((current) => (current === requestId ? "" : requestId));
  }

  // "View orders" from the new-order alert: jump to the New filter and bring the
  // orders section into view.
  function handleViewOrders() {
    setOrderFilterChoice("new");
    const section = requestsSectionRef.current;
    if (section && typeof section.scrollIntoView === "function") {
      section.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function openAccountMenu() {
    setIsAccountMenuOpen(true);
  }

  function closeAccountMenu() {
    setIsAccountMenuOpen(false);
  }

  function openAddForm() {
    resetListingForm();
    setFormError("");
    setFormStatus("");
    setIsModalOpen(true);
  }

  function handleEdit(listing) {
    setForm({
      foodName: listing.foodName ?? "",
      quantity: listing.quantity ?? "",
      description: listing.description ?? "",
      pickupStartTime: listing.pickupStartTime ?? "",
      pickupEndTime: listing.pickupEndTime ?? "",
    });
    setSafety({
      allergens: listing.allergens || [],
      noAllergens: listing.noAllergens || false,
      preparedDate: listing.preparedDate || "",
      handlingNotes: listing.handlingNotes || "",
    });
    setImagePreview(listing.image || "");
    setImageData(listing.image || "");
    setEditingId(listing.id);
    setEditingOriginal(listing);
    setErrors({});
    setFormError("");
    setFormStatus("");
    setActionError("");
    setIsModalOpen(true);
  }

  function openRelistForm(listing) {
    handleEdit(listing);
    // The old window has ended, so both times must be chosen fresh.
    setForm((current) => ({
      ...current,
      pickupStartTime: "",
      pickupEndTime: "",
    }));
    setRelistId(listing.id);
  }

  function closeModal() {
    if (isSaving) return;
    setIsModalOpen(false);
    setErrors({});
    setFormError("");
    setFormStatus("");
    setRelistId(null);
  }

  // Moves focus to the first invalid control after the inline errors render.
  function focusFirstInvalidControl(validationErrors) {
    const fieldIdByKey = {
      foodName: "foodName",
      quantity: "quantity",
      description: "description",
      pickupStartTime: "pickupStartTime",
      pickupEndTime: "pickupEndTime",
      preparedDate: "preparedDate",
      handlingNotes: "handlingNotes",
      allergens: "noAllergens",
    };
    const firstKey = Object.keys(validationErrors).find(
      (key) => fieldIdByKey[key],
    );
    if (!firstKey) return;

    const element = document.getElementById(fieldIdByKey[firstKey]);
    if (!element) return;

    if (typeof element.scrollIntoView === "function") {
      element.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    element.focus({ preventScroll: true });
  }

  function handleChange(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  }

  function handleSafetyChange(event) {
    const { name, value } = event.target;
    setSafety((current) => ({ ...current, [name]: value }));
  }

  function toggleAllergen(allergen) {
    setSafety((current) => ({
      ...current,
      allergens: current.allergens.includes(allergen)
        ? current.allergens.filter((item) => item !== allergen)
        : [...current.allergens, allergen],
    }));
  }

  function toggleNoAllergens(event) {
    const { checked } = event.target;
    setSafety((current) => ({
      ...current,
      noAllergens: checked,
      allergens: [],
    }));
  }

  function handleImageChange(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();

    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";

      if (result.length > MAX_IMAGE_LENGTH) {
        setImagePreview("");
        setImageData("");
        setErrors((current) => ({
          ...current,
          image: "This photo is too large. Please choose a smaller image.",
        }));
        return;
      }

      setImagePreview(result);
      setImageData(result);
      setErrors((current) => ({ ...current, image: "" }));
    };

    reader.readAsDataURL(file);
  }

  // Relist mode writes the new pickup window only: the food details already on
  // the document stay exactly as they are.
  async function handleRelistSubmit() {
    setFormError("");
    setFormStatus("");

    const pickupWindow = {
      pickupStartTime: form.pickupStartTime,
      pickupEndTime: form.pickupEndTime,
    };
    const windowCheck = validateRelistWindow(pickupWindow);

    // Only real edits to the food details are sent, so untouched fields are
    // never rewritten and an untouched legacy allergen state never blocks.
    const payloadPreview = buildRelistPayload(editingOriginal, pickupWindow, {
      foodName: form.foodName,
      quantity: Number(form.quantity),
      description: form.description,
      allergens: safety.allergens,
      noAllergens: safety.noAllergens,
      preparedDate: safety.preparedDate,
      handlingNotes: safety.handlingNotes.trim(),
      image: imageData,
    });

    const safetyChanged = RELIST_SAFETY_FIELDS.some(
      (field) => field in payloadPreview,
    );
    const newErrors = safetyChanged ? { ...validateFoodSafety(safety) } : {};

    if (windowCheck.errors.start) {
      newErrors.pickupStartTime = windowCheck.errors.start;
    }
    if (windowCheck.errors.end) {
      newErrors.pickupEndTime = windowCheck.errors.end;
    }
    if (windowCheck.errors.window) {
      newErrors.pickupWindow = windowCheck.errors.window;
    }

    setErrors(newErrors);

    if (Object.keys(newErrors).length > 0) {
      setFormError(
        windowCheck.valid
          ? "Please fix the highlighted fields before saving."
          : windowCheck.message,
      );
      window.requestAnimationFrame(() => focusFirstInvalidControl(newErrors));
      return;
    }

    const changedFields = { ...payloadPreview };
    delete changedFields.pickupStartTime;
    delete changedFields.pickupEndTime;
    delete changedFields.status;

    setIsSaving(true);
    setActionError("");
    setStatusMessage("");

    try {
      await relistListing(
        relistId,
        { ...pickupWindow, ...changedFields },
        { listing: editingOriginal },
      );
      resetListingForm();
      setIsModalOpen(false);
      setListingTab("active");
      setStatusMessage("Listing relisted.");
    } catch (error) {
      console.error("Can't relist food listing:", error);
      setFormError(
        error?.message || "This listing could not be relisted. Please try again.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (relistId) {
      await handleRelistSubmit();
      return;
    }

    setFormError("");
    setFormStatus("");

    const newErrors = { ...validate(form), ...validateFoodSafety(safety) };
    setErrors(newErrors);
    if (Object.keys(newErrors).length > 0) {
      setFormError("Please fix the highlighted fields before saving.");
      window.requestAnimationFrame(() => focusFirstInvalidControl(newErrors));
      return;
    }

    setIsSaving(true);
    setActionError("");
    setStatusMessage("");

    try {
      // US31: safety information saved with every listing
      const safetyFields = {
        allergens: safety.allergens,
        noAllergens: safety.noAllergens,
        preparedDate: safety.preparedDate,
        handlingNotes: safety.handlingNotes.trim(),
      };
      const pickupSnapshot = listingPickupSnapshot(
        businessLocation,
        profile?.businessName,
      );

      if (editingId === null) {
        await addDoc(collection(db, "foodListings"), {
          foodName: form.foodName,
          quantity: Number(form.quantity),
          description: form.description,
          pickupStartTime: form.pickupStartTime,
          pickupEndTime: form.pickupEndTime,
          ...safetyFields,
          image: imageData,
          status: "available",
          businessId: auth.currentUser.uid,
          createdAt: serverTimestamp(),
          ...pickupSnapshot,
        });
        setStatusMessage("Food listing added.");
      } else {
        const payload = {
          foodName: form.foodName,
          quantity: Number(form.quantity),
          description: form.description,
          pickupStartTime: form.pickupStartTime,
          pickupEndTime: form.pickupEndTime,
          ...safetyFields,
          updatedAt: serverTimestamp(),
          ...pickupSnapshot,
        };

        if (imageData !== (editingOriginal?.image ?? "")) {
          payload.image = imageData;
        }

        await updateDoc(doc(db, "foodListings", editingId), payload);
        setFormStatus("Food listing updated.");
        setStatusMessage("Food listing updated.");
      }

      resetListingForm();
      setIsModalOpen(false);
    } catch (error) {
      console.error("Can't save food listing:", error);
      setFormError("Your listing could not be saved. Please try again.");
      setActionError("Your listing could not be saved. Please try again.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleRemove(listing) {
    if (!window.confirm("Are you sure you want to remove this listing?")) {
      return;
    }

    setDeletingId(listing.id);
    setActionError("");
    setStatusMessage("");

    try {
      await deleteDoc(doc(db, "foodListings", listing.id));
      setStatusMessage("Food listing deleted.");
    } catch (error) {
      console.error("Error deleting listing: ", error);
      setActionError("That listing could not be deleted. Please try again.");
    } finally {
      setDeletingId("");
    }
  }

  function startLocationEdit() {
    setBackfillNotice("");
    setAddressForm(locationToForm(normalizedLocation));
    setLocationCoordinates(coordinatesOf(displayLocation));
    setAddressQuery("");
    setSuggestions([]);
    setSearchError("");
    setIsSearching(false);
    setLocationErrors({});
    setLocationStatus("");
    setLocationPinNote("");
    setLocationError("");
    setIsEditingLocation(true);
  }

  function cancelLocationEdit() {
    setAddressForm(locationToForm(normalizedLocation));
    setLocationCoordinates(coordinatesOf(displayLocation));
    setAddressQuery("");
    setSuggestions([]);
    setSearchError("");
    setIsSearching(false);
    setLocationErrors({});
    setLocationError("");
    setIsEditingLocation(false);
  }

  function handleAddressFieldChange(event) {
    const { name, value } = event.target;
    setAddressForm((current) => ({ ...current, [name]: value }));
    setLocationCoordinates(null);
    setLocationErrors((current) => ({ ...current, [name]: "" }));
  }

  function handleSearchChange(event) {
    const { value } = event.target;
    setAddressQuery(value);
    setSearchError("");
    if (value.trim().length < 3) {
      setSuggestions([]);
      setIsSearching(false);
    }
  }

  function handleSelectSuggestion(suggestion) {
    setAddressForm(locationToForm(suggestion.location));
    setLocationCoordinates(coordinatesOf(suggestion.location));
    setAddressQuery("");
    setSuggestions([]);
    setSearchError("");
    setLocationErrors({});
  }

  async function handleSaveLocation(event) {
    event.preventDefault();

    const newErrors = validateAddressForm(addressForm);
    setLocationErrors(newErrors);
    if (Object.keys(newErrors).length > 0) return;

    setIsSavingLocation(true);
    setLocationStatus("");
    setLocationPinNote("");
    setLocationError("");

    try {
      let coordinates = locationCoordinates;
      if (!coordinates) {
        const composed = composeAddressLine(addressForm);
        const matches = await searchAddresses(composed, { limit: 1 });
        const firstMatch = matches[0];
        if (firstMatch && hasCoordinates(firstMatch.location)) {
          coordinates = {
            latitude: firstMatch.location.latitude,
            longitude: firstMatch.location.longitude,
          };
        }
      }

      const location = {
        ...addressForm,
        latitude: coordinates ? coordinates.latitude : null,
        longitude: coordinates ? coordinates.longitude : null,
      };

      await saveBusinessLocation(userId, location);

      let updatedCount = 0;
      let listingsSyncFailed = false;
      if (syncListings && listings.length > 0) {
        try {
          updatedCount = await updateListingsPickupSnapshot(
            userId,
            listings.map((listing) => listing.id),
            location,
            profile?.businessName,
          );
        } catch (syncError) {
          console.error("Error updating listing pickup details:", syncError);
          listingsSyncFailed = true;
        }
      }

      setLocationCoordinates(coordinates);
      setLocationStatus(
        updatedCount > 0
          ? `Business location saved and ${updatedCount} listing(s) updated.`
          : "Business location saved.",
      );
      if (listingsSyncFailed) {
        setLocationError(
          "Business location saved, but your listings could not be updated. Try again from the location section.",
        );
      }
      setLocationPinNote(
        coordinates
          ? ""
          : "Address saved without a map pin. Coordinates are needed for the volunteer map.",
      );
      setBackfillNotice("");
      setIsEditingLocation(false);
    } catch (error) {
      console.error("Error saving business location:", error);
      setLocationError(
        error.message || "Your business location could not be saved.",
      );
    } finally {
      setIsSavingLocation(false);
    }
  }

  // Nothing on this page works without a session, so signed-out visitors get a
  // way back in instead of an empty dashboard shell.
  if (!user) {
    return (
      <main className="business-dashboard">
        <section className="business-signed-out">
          <h1>Sign in to manage your listings</h1>
          <p>
            Log in with a business account to publish surplus food and manage
            your listings.
          </p>
          <button
            type="button"
            className="business-primary"
            onClick={() => onNavigate("login")}
          >
            Sign in
          </button>
        </section>
      </main>
    );
  }

  if (roleBlocked) {
    return (
      <main className="business-dashboard">
        <section className="business-notice">
          <h1>Business dashboard</h1>
          <p role="alert">
            This dashboard is for business accounts. Sign in with a business
            account to manage your food listings.
          </p>
        </section>
      </main>
    );
  }

  function errorFor(field) {
    if (!errors[field]) return null;
    return (
      <p id={`${field}-error`} className="business-error" role="alert">
        {errors[field]}
      </p>
    );
  }

  function locationErrorFor(field) {
    if (!locationErrors[field]) return null;
    return (
      <p
        id={`business-location-${field}-error`}
        className="business-error"
        role="alert"
      >
        {locationErrors[field]}
      </p>
    );
  }

  return (
    <main className="business-dashboard">
      <header className="business-topbar">
        <div className="business-brand">
          <RePlateLogo className="replate-logo--header" />
          <span className="business-brand-pill">Business</span>
        </div>

        <div className="business-account">
          <button
            type="button"
            className="business-identity-button"
            aria-haspopup="dialog"
            aria-expanded={isAccountMenuOpen}
            onClick={openAccountMenu}
          >
            <span className="business-identity-avatar" aria-hidden="true">
              <i className="bi bi-person-circle"></i>
            </span>
            <span className="business-identity-text">
              <strong>{businessName || "Your business"}</strong>
              {userEmail && <small>{userEmail}</small>}
            </span>
          </button>
        </div>
      </header>

      <section className="business-hero">
        <div className="business-hero-main">
          <p className="business-hero-eyebrow">Business dashboard</p>
          <h1>
            {businessName ? `Welcome back, ${businessName}` : "Welcome back"}
          </h1>
          <p className="business-hero-sub">
            <span className="business-hero-type">{businessTypeLabel}</span>
            <span className="business-hero-address">
              {heroAddress || "No address saved yet"}
            </span>
          </p>
        </div>

        <div className="business-hero-actions">
          <button
            type="button"
            className="business-primary"
            onClick={openAddForm}
          >
            + Add food listing
          </button>
          <a className="business-secondary" href="#business-location">
            Update location
          </a>
        </div>
      </section>

      <div className="business-messages">
        <p className="business-status" role="status" aria-live="polite" key={statusMessage}>
          {statusMessage}
        </p>
        {actionError && (
          <p className="business-alert" role="alert">
            {actionError}
          </p>
        )}
      </div>

      <section className="business-stats" aria-label="Listing summary">
        <article className="business-stat">
          <span className="business-stat-icon" aria-hidden="true">
            <i className="bi bi-basket2-fill"></i>
          </span>
          <p className="business-stat-value">{activeListings}</p>
          <h2 className="business-stat-label">Active listings</h2>
          <p className="business-stat-hint">Pickup window not ended</p>
        </article>

        <article className="business-stat">
          <span className="business-stat-icon" aria-hidden="true">
            <i className="bi bi-bag-check"></i>
          </span>
          <p className="business-stat-value">{servingsAvailable}</p>
          <h2 className="business-stat-label">Servings available</h2>
          <p className="business-stat-hint">Across active listings</p>
        </article>

        <article className="business-stat">
          <span className="business-stat-icon" aria-hidden="true">
            <i className="bi bi-geo-alt-fill"></i>
          </span>
          <p className="business-stat-value">
            {pinSaved ? "Set" : "Not set"}
          </p>
          <h2 className="business-stat-label">Pickup location</h2>
          <p className="business-stat-hint">
            <a className="business-stat-link" href="#business-location">
              Manage location
            </a>
          </p>
        </article>

        <article className="business-stat">
          <span className="business-stat-icon" aria-hidden="true">
            <i className="bi bi-image"></i>
          </span>
          <p className="business-stat-value">{withPhotos}</p>
          <h2 className="business-stat-label">With photos</h2>
          <p className="business-stat-hint">Listings with a photo</p>
        </article>
      </section>

      {mode === "orders" && (
        <>
          <NewOrderAlert
            requests={requestsLoaded ? requests : undefined}
            onViewOrders={handleViewOrders}
          />

          <div className="business-orders-layout">
              <section
                id="business-orders"
                className="business-requests"
                aria-labelledby="business-requests-title"
                ref={requestsSectionRef}
              >
                <div className="business-section-head">
                  <h2 id="business-requests-title">Incoming requests</h2>
                  <span
                    className="business-count-pill"
                    aria-label={`${activeRequestCount} active requests`}
                  >
                    {activeRequestCount}
                  </span>
                </div>
                <p className="business-section-sub">
                  Requests from recipients appear here. Accept or decline them, then mark
                  the food ready.
                </p>

                <div
                  className="business-order-filters"
                  role="group"
                  aria-label="Filter orders"
                >
                  {ORDER_FILTERS.map((filter) => (
                    <button
                      key={filter.id}
                      type="button"
                      id={`${FILTER_CHIP_ID}${filter.id}`}
                      className="business-order-filter"
                      aria-pressed={orderFilter === filter.id}
                      onClick={() => setOrderFilterChoice(filter.id)}
                    >
                      {filter.label}{" "}
                      <span className="business-order-filter-count">
                        {orderCounts[filter.id]}
                      </span>
                    </button>
                  ))}
                </div>

                {requestMessage && (
                  <p className="business-status" role="status">
                    {requestMessage}
                  </p>
                )}
                {requestError && (
                  <p className="business-alert" role="alert">
                    {requestError}
                  </p>
                )}
                {requestsError && (
                  <p className="business-alert" role="alert">
                    {requestsError}
                  </p>
                )}

                {!requestsLoaded ? (
                  <p className="business-loading">Loading incoming requests...</p>
                ) : requests.length === 0 ? (
                  <div className="business-empty">
                    <span className="business-empty-icon" aria-hidden="true">
                      <i className="bi bi-inbox"></i>
                    </span>
                    <h3>No requests yet</h3>
                    <p>When a recipient requests your food it shows up here.</p>
                  </div>
                ) : visibleRequests.length === 0 ? (
                  <p className="business-order-filter-empty">
                    No {orderFilterLabel.toLowerCase()} orders right now.
                  </p>
                ) : (
                  <div className="business-request-list">
                    {visibleRequests.map((request) => {
                      const isDelivery = isDeliveryMethod(request.method);
                      const isBusy = requestBusyId === request.id;
                      const hasVolunteer = Boolean(
                        request.volunteerName || request.volunteerId,
                      );
                      const missingDeliveryLocation =
                        isDelivery && !request.deliveryArea && !request.deliveryLocation;
                      const isExpanded = expandedRequestId === request.id;
                      const detailsId = `request-details-${request.id}`;

                      return (
                        <article
                          className="business-request-card"
                          key={request.id}
                          data-collapsed={isExpanded ? "false" : "true"}
                          aria-labelledby={`request-title-${request.id}`}
                        >
                          <div className="business-request-main">
                            <h3 id={`request-title-${request.id}`}>
                              {request.foodName || "Food request"}
                            </h3>
                            <p className="business-request-meta">
                              {request.quantity}{" "}
                              {request.quantity === 1 ? "serving" : "servings"} ·{" "}
                              {request.recipientName || "Recipient"}
                            </p>
                            <p className="business-request-meta">
                              <i className="bi bi-calendar-event" aria-hidden="true"></i>
                              Requested {formatRequestDate(request.createdAt)}
                            </p>
                          </div>

                          <div className="business-request-flags">
                            <span className="business-request-method">
                              <i
                                className={`bi ${isDelivery ? "bi-truck" : "bi-bag"}`}
                                aria-hidden="true"
                              ></i>
                              {isDelivery ? "Free delivery" : "Pickup"}
                            </span>
                            <span
                              className={`business-request-status business-request-status--${requestStatusVariant(request.status)}`}
                            >
                              {requestStatusLabel(request.status)}
                            </span>
                          </div>

                          <div className="business-request-row-actions">
                            <footer className="business-request-actions">
                              {request.status === REQUEST_STATUS.PENDING && (
                                <>
                                  <button
                                    type="button"
                                    className="business-primary business-request-action"
                                    onClick={() => handleAcceptRequest(request)}
                                    disabled={isBusy}
                                  >
                                    {isBusy ? "Working..." : "Accept"}
                                  </button>
                                  <button
                                    type="button"
                                    className="business-button business-button--danger"
                                    onClick={() => handleDeclineRequest(request)}
                                    disabled={isBusy}
                                  >
                                    Decline
                                  </button>
                                </>
                              )}

                              {request.status === REQUEST_STATUS.ACCEPTED && (
                                <>
                                  <button
                                    type="button"
                                    className="business-primary business-request-action"
                                    onClick={() => handlePreparingRequest(request)}
                                    disabled={isBusy}
                                  >
                                    {isBusy ? "Working..." : "Mark preparing"}
                                  </button>
                                  <button
                                    type="button"
                                    className="business-button business-button--danger"
                                    onClick={() => handleDeclineRequest(request)}
                                    disabled={isBusy}
                                  >
                                    Decline
                                  </button>
                                </>
                              )}

                              {request.status === REQUEST_STATUS.PREPARING && (
                                <button
                                  type="button"
                                  className="business-primary business-request-action"
                                  onClick={() => handleReadyRequest(request)}
                                  disabled={isBusy}
                                >
                                  {isBusy ? "Working..." : "Mark ready"}
                                </button>
                              )}

                              {request.status === REQUEST_STATUS.READY && !isDelivery && (
                                <button
                                  type="button"
                                  className="business-primary business-request-action"
                                  onClick={() => handleCompleteRequest(request)}
                                  disabled={isBusy}
                                >
                                  {isBusy ? "Working..." : "Mark completed"}
                                </button>
                              )}
                            </footer>

                            <button
                              type="button"
                              className="business-request-toggle"
                              aria-expanded={isExpanded}
                              aria-controls={detailsId}
                              onClick={() => toggleRequestDetails(request.id)}
                            >
                              {isExpanded ? "Hide details" : "Details"}
                              <i
                                className={`bi ${isExpanded ? "bi-chevron-up" : "bi-chevron-down"}`}
                                aria-hidden="true"
                              ></i>
                            </button>
                          </div>

                          <div className="business-request-details" id={detailsId}>
                            <p className="business-request-meta">
                              <i className="bi bi-clock" aria-hidden="true"></i>
                              {formatPickupWindow(request)}
                            </p>
                            <p className="business-request-meta">
                              <i className="bi bi-geo-alt" aria-hidden="true"></i>
                              {request.pickupAddress ||
                                request.pickupArea ||
                                "Pickup address not set"}
                            </p>
                            {isDelivery && (
                              <p className="business-request-meta">
                                <i className="bi bi-truck" aria-hidden="true"></i>
                                {request.deliveryAddress || "Delivery address not set"}
                              </p>
                            )}
                            {isDelivery && hasVolunteer && (
                              <p className="business-request-meta business-request-volunteer">
                                <i className="bi bi-bicycle" aria-hidden="true"></i>
                                {request.volunteerName
                                  ? `Volunteer: ${request.volunteerName}`
                                  : "Volunteer assigned"}
                              </p>
                            )}
                            {isDelivery &&
                              request.status === REQUEST_STATUS.AWAITING_VOLUNTEER && (
                                <p className="business-request-waiting">
                                  Waiting for a volunteer
                                </p>
                              )}
                            {missingDeliveryLocation && (
                              <p className="business-request-hint" role="status">
                                <i
                                  className="bi bi-exclamation-triangle"
                                  aria-hidden="true"
                                ></i>
                                Location incomplete: volunteers may not see this delivery
                              </p>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}

                    <CourierTracking
                      businessId={userId}
                      requestById={requestById}
                      now={now}
                    />
                </section>
              <aside className="business-sidebar">
                <section
                  id="business-location"
                  className="business-location"
                  aria-labelledby="business-location-title"
                >
                  <div
                    className={
                      pinSaved
                        ? "business-location-head"
                        : "business-location-head business-location-head--no-pin"
                    }
                  >
                    <h2 id="business-location-title">Pickup location</h2>
                    <span
                      key={locationStatus || String(pinSaved)}
                      className={
                        pinSaved
                          ? "business-location-chip"
                          : "business-location-chip business-location-chip--muted"
                      }
                    >
                      {pinSaved ? "Map pin saved" : "No map pin yet"}
                    </span>
                  </div>

                  {!isEditingLocation ? (
                    <>
                      <div className="business-location-lines">
                        {locationLines.line1 ? (
                          <p className="business-location-line1">
                            {locationLines.line1}
                          </p>
                        ) : (
                          <p className="business-location-empty">
                            No address saved yet
                          </p>
                        )}
                        {locationLines.line2 && (
                          <p className="business-location-line2">
                            {locationLines.line2}
                          </p>
                        )}
                      </div>

                      {isLegacyOnly && (
                        <p className="business-location-note">
                          Saved at registration, no map pin yet.{" "}
                          <button
                            type="button"
                            className="business-link-button"
                            onClick={startLocationEdit}
                          >
                            Add a map location
                          </button>
                        </p>
                      )}

                      {!pinSaved && !isLegacyOnly && (
                        <div className="business-location-map-empty">
                          <i className="bi bi-geo-alt" aria-hidden="true"></i>
                          <p>
                            No map location yet. Add your street address so volunteers
                            get an accurate pickup pin.
                          </p>
                          <button
                            type="button"
                            className="business-secondary"
                            onClick={startLocationEdit}
                          >
                            Add a map location
                          </button>
                        </div>
                      )}

                      {pinSaved && savedCoordinates && (
                        <div className="business-location-map">
                          <MapPanel>
                            <MapSurface
                              pickup={savedCoordinates}
                              dropoff={null}
                              zoom={17}
                              variant="minimal"
                              interactive={false}
                              title="Business pickup location"
                              pickupLabel={mapMarkerLabel}
                            />
                          </MapPanel>
                          <button
                            ref={mapTriggerRef}
                            type="button"
                            className="business-map-trigger"
                            aria-label={`Open large map of ${heroAddress || "saved pickup location"}`}
                            aria-haspopup="dialog"
                            onClick={openExpandedMap}
                          />
                        </div>
                      )}

                      {isMapExpanded && pinSaved && savedCoordinates && (
                        <div
                          className="business-map-fullscreen"
                          onClick={(event) => {
                            // Backdrop clicks close; clicks inside the dialog do not.
                            if (event.target === event.currentTarget) {
                              setIsMapExpanded(false);
                            }
                          }}
                        >
                          <div
                            ref={mapDialogRef}
                            className="business-map-dialog"
                            role="dialog"
                            aria-modal="true"
                            aria-labelledby="business-map-dialog-title"
                            tabIndex={-1}
                          >
                            <div className="business-map-fullscreen-head">
                              <div>
                                <h2
                                  id="business-map-dialog-title"
                                  className="business-map-fullscreen-title"
                                >
                                  {businessName || "Pickup location"}
                                </h2>
                                <p className="business-map-fullscreen-address">
                                  {heroAddress || "Saved pickup location"}
                                </p>
                              </div>
                              <button
                                ref={closeExpandedMapRef}
                                type="button"
                                className="business-map-fullscreen-close"
                                aria-label="Close map"
                                onClick={() => setIsMapExpanded(false)}
                              >
                                <i className="bi bi-x-lg" aria-hidden="true"></i>
                              </button>
                            </div>
                            <div className="business-map-fullscreen-body">
                              <div className="business-map-fullscreen-map">
                                <MapPanel>
                                  <MapSurface
                                    pickup={savedCoordinates}
                                    dropoff={null}
                                    zoom={17}
                                    interactive
                                    scrollWheelZoom
                                    title={`Pickup location for ${mapMarkerLabel}`}
                                    pickupLabel={mapMarkerLabel}
                                  />
                                </MapPanel>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="business-location-actions">
                        <button
                          type="button"
                          className="business-secondary"
                          onClick={startLocationEdit}
                        >
                          Update location
                        </button>
                      </div>
                    </>
                  ) : (
                    <form
                      className="business-location-form"
                      onSubmit={handleSaveLocation}
                      noValidate
                    >
                      <div className="business-field business-field--wide">
                        <label htmlFor="business-address-search">
                          Search for your address
                        </label>
                        <input
                          id="business-address-search"
                          type="search"
                          value={addressQuery}
                          onChange={handleSearchChange}
                          placeholder="Start typing a street address"
                          autoComplete="off"
                        />
                        {isSearching && (
                          <p className="business-search-status" role="status">
                            Searching addresses...
                          </p>
                        )}
                        {searchError && (
                          <p className="business-error" role="alert">
                            {searchError}
                          </p>
                        )}
                        {suggestions.length > 0 && (
                          <ul
                            className="business-suggestion-list"
                            aria-label="Address suggestions"
                          >
                            {suggestions.map((suggestion) => (
                              <li key={suggestion.id}>
                                <button
                                  type="button"
                                  className="business-suggestion"
                                  onClick={() => handleSelectSuggestion(suggestion)}
                                >
                                  {suggestion.label}
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="business-location-preview">
                        {locationCoordinates ? (
                          <>
                            <MapPanel>
                              <MapSurface
                                pickup={locationCoordinates}
                                dropoff={null}
                                zoom={16}
                                variant="minimal"
                                title="Selected business location"
                                pickupLabel="Selected location"
                              />
                            </MapPanel>
                            <p className="business-location-preview-note">
                              Preview of the selected address. Save the location to
                              keep this pin.
                            </p>
                          </>
                        ) : (
                          <p className="business-location-preview-note business-location-preview-note--empty">
                            Search for or choose an address above to preview it on the
                            map.
                          </p>
                        )}
                      </div>

                      <div className="business-form-grid">
                        <div className="business-field business-field--wide">
                          <label htmlFor="business-location-street">
                            Street address
                          </label>
                          <input
                            id="business-location-street"
                            name="street"
                            type="text"
                            value={addressForm.street}
                            onChange={handleAddressFieldChange}
                            aria-invalid={Boolean(locationErrors.street)}
                            aria-describedby="business-location-street-error"
                          />
                          {locationErrorFor("street")}
                        </div>

                        <div className="business-field">
                          <label htmlFor="business-location-unit">
                            Suite / Unit / Floor (optional)
                          </label>
                          <input
                            id="business-location-unit"
                            name="unit"
                            type="text"
                            value={addressForm.unit}
                            onChange={handleAddressFieldChange}
                          />
                        </div>

                        <div className="business-field">
                          <label htmlFor="business-location-city">City</label>
                          <input
                            id="business-location-city"
                            name="city"
                            type="text"
                            value={addressForm.city}
                            onChange={handleAddressFieldChange}
                            aria-invalid={Boolean(locationErrors.city)}
                            aria-describedby="business-location-city-error"
                          />
                          {locationErrorFor("city")}
                        </div>

                        <div className="business-field">
                          <label htmlFor="business-location-state">State</label>
                          <input
                            id="business-location-state"
                            name="state"
                            type="text"
                            value={addressForm.state}
                            onChange={handleAddressFieldChange}
                            aria-invalid={Boolean(locationErrors.state)}
                            aria-describedby="business-location-state-error"
                          />
                          {locationErrorFor("state")}
                        </div>

                        <div className="business-field">
                          <label htmlFor="business-location-zip">ZIP code</label>
                          <input
                            id="business-location-zip"
                            name="zip"
                            type="text"
                            inputMode="numeric"
                            value={addressForm.zip}
                            onChange={handleAddressFieldChange}
                            aria-invalid={Boolean(locationErrors.zip)}
                            aria-describedby="business-location-zip-error"
                          />
                          {locationErrorFor("zip")}
                        </div>
                      </div>

                      {listings.length > 0 && (
                        <label className="business-checkbox" htmlFor="business-location-sync">
                          <input
                            id="business-location-sync"
                            type="checkbox"
                            checked={syncListings}
                            onChange={(event) => setSyncListings(event.target.checked)}
                          />
                          Also update pickup details on my {listings.length} listing(s)
                        </label>
                      )}

                      <div className="business-location-actions">
                        <button
                          type="button"
                          className="business-secondary"
                          onClick={cancelLocationEdit}
                          disabled={isSavingLocation}
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="business-primary"
                          disabled={isSavingLocation}
                        >
                          {isSavingLocation ? "Saving..." : "Save location"}
                        </button>
                      </div>
                    </form>
                  )}

                  {locationStatus && (
                    <p className="business-status" role="status" aria-live="polite">
                      {locationStatus}
                    </p>
                  )}
                  {locationPinNote && (
                    <p className="business-location-note" role="status">
                      {locationPinNote}
                    </p>
                  )}
                  {backfillNotice && (
                    <p className="business-location-note" role="status">
                      {backfillNotice}
                    </p>
                  )}
                  {locationError && (
                    <p className="business-alert" role="alert">
                      {locationError}
                    </p>
                  )}
                </section>

                <section className="business-info" aria-labelledby="business-info-title">
                  <h2 id="business-info-title">How this reaches volunteers</h2>
                  <ul className="business-info-list">
                    <li>
                      <i className="bi bi-geo-alt" aria-hidden="true"></i>
                      <span>
                        Your pickup address, area and map pin are copied onto every
                        listing you add or edit.
                      </span>
                    </li>
                    <li>
                      <i className="bi bi-bicycle" aria-hidden="true"></i>
                      <span>
                        Volunteers see the pickup and drop-off stops for each delivery
                        they accept.
                      </span>
                    </li>
                    <li>
                      <i className="bi bi-people" aria-hidden="true"></i>
                      <span>
                        Recipients see the food details, allergens and pickup window
                        you publish.
                      </span>
                    </li>
                  </ul>
                  {!pinSaved && (
                    <p className="business-info-note">
                      Add a map location so volunteers get exact directions.
                    </p>
                  )}
                </section>
            </aside>
          </div>
        </>
      )}

      {/* US17 (from main): confirmations once a donation is picked up or
          delivered. It sits with the orders view, where those requests live. */}
      <DonationConfirmations requests={requests} />

      {mode === "listings" && (
        <div className="business-body">
          <section
            id="business-listings"
            className="business-listings"
            aria-labelledby="business-listings-title"
          >
            <div className="business-section-head">
              <h2 id="business-listings-title">Your food listings</h2>
              <span className="business-count-pill">{visibleEntries.length}</span>
              <button
                type="button"
                className="business-primary business-section-action"
                onClick={openAddForm}
              >
                Add listing
              </button>
            </div>

            <div
              className="business-tabs"
              role="tablist"
              aria-label="Food listings by status"
              onKeyDown={handleListingTabKeyDown}
            >
              {LISTING_TABS.map((tab) => {
                const count =
                  tab.id === "expired"
                    ? expiredTabEntries.length
                    : activeTabEntries.length;
                const isSelected = listingTab === tab.id;

                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`${TAB_ID_PREFIX}${tab.id}`}
                    ref={(node) => {
                      listingTabRefs.current[tab.id] = node;
                    }}
                    className="business-tab"
                    aria-selected={isSelected}
                    aria-controls={TAB_PANEL_ID}
                    tabIndex={isSelected ? 0 : -1}
                    onClick={() => setListingTab(tab.id)}
                  >
                    {tab.label}
                    <span className="business-tab-count">{count}</span>
                  </button>
                );
              })}
            </div>

            <div
              id={TAB_PANEL_ID}
              className="business-tabpanel"
              role="tabpanel"
              aria-labelledby={`${TAB_ID_PREFIX}${listingTab}`}
            >
              {listingsLoading && (
                <p className="business-loading" role="status">
                  Loading your listings...
                </p>
              )}

              {!listingsLoading && visibleEntries.length === 0 && (
                <div
                  className={
                    listingTab === "expired"
                      ? "business-empty business-empty--expired"
                      : "business-empty"
                  }
                >
                  {listingTab === "expired" ? (
                    <>
                      <span className="business-empty-icon" aria-hidden="true">
                        <i className="bi bi-clock-history"></i>
                      </span>
                      <h3>No expired listings</h3>
                      <p>
                        Food listings appear here once their pickup window has
                        ended.
                      </p>
                    </>
                  ) : (
                    <>
                      <span className="business-empty-icon" aria-hidden="true">
                        <i className="bi bi-basket"></i>
                      </span>
                      <h3>No food listings yet</h3>
                      <p>
                        Publish surplus food so recipients can request it and
                        volunteers can deliver it.
                      </p>
                      <button
                        type="button"
                        className="business-primary"
                        onClick={openAddForm}
                      >
                        + Add your first listing
                      </button>
                    </>
                  )}
                </div>
              )}

              {!listingsLoading && visibleEntries.length > 0 && (
                <div className="business-listing-grid">
                  {visibleEntries.map(({ listing, phase }) => (
                    <article
                      className={
                        phase === PHASES.EXPIRED
                          ? "business-listing-card business-listing-card--expired"
                          : "business-listing-card"
                      }
                      key={listing.id}
                      aria-labelledby={`listing-title-${listing.id}`}
                    >
                      <div className="business-listing-media">
                        {listing.image ? (
                          <img
                            className="business-listing-image"
                            src={listing.image}
                            alt={listing.foodName}
                            loading="lazy"
                            decoding="async"
                          />
                        ) : (
                          <div className="business-listing-placeholder">
                            <i className="bi bi-image" aria-hidden="true"></i>
                            <span>No photo</span>
                          </div>
                        )}
                      </div>

                      <div className="business-listing-body">
                        <h3
                          className="business-listing-title"
                          id={`listing-title-${listing.id}`}
                        >
                          {listing.foodName}
                        </h3>

                        <p
                          className="business-listing-description"
                          title={listing.description || undefined}
                        >
                          {listing.description}
                        </p>

                        <p className="business-listing-safety">
                          <i className="bi bi-shield-check" aria-hidden="true"></i>
                          {describeAllergens(listing)}
                        </p>

                        {(listing.preparedDate || listing.handlingNotes) && (
                          <div className="business-chip-row">
                            {listing.preparedDate && (
                              <span className="business-chip">
                                Prepared {listing.preparedDate}
                              </span>
                            )}
                            {listing.handlingNotes && (
                              <span className="business-chip">
                                {listing.handlingNotes}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="business-listing-side">
                        <span
                          className={
                            phase === PHASES.EXPIRED
                              ? "business-listing-status business-listing-status--expired"
                              : "business-listing-status"
                          }
                        >
                          {phase === PHASES.EXPIRED
                            ? "Expired"
                            : listingStatusLabel(listing.status)}
                        </span>

                        <p className="business-listing-meta">
                          <span>
                            <i className="bi bi-box-seam" aria-hidden="true"></i>
                            <strong>{listing.quantity}</strong>
                            {listing.quantity != null ? " servings" : null}
                          </span>
                          <span>
                            <i className="bi bi-clock" aria-hidden="true"></i>
                            {formatPickupWindow(listing)}
                          </span>
                          <CountdownBadge listing={listing} now={now} compact />
                        </p>

                        <footer className="business-listing-actions">
                          {phase === PHASES.EXPIRED && (
                            <button
                              type="button"
                              className="business-button business-button--relist"
                              onClick={() => openRelistForm(listing)}
                            >
                              <i
                                className="bi bi-arrow-clockwise"
                                aria-hidden="true"
                              ></i>
                              Relist
                            </button>
                          )}
                          <button
                            type="button"
                            className="business-button business-button--ghost"
                            onClick={() => handleEdit(listing)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="business-button business-button--danger"
                            onClick={() => handleRemove(listing)}
                            disabled={deletingId === listing.id}
                          >
                            {deletingId === listing.id ? "Deleting..." : "Delete"}
                          </button>
                        </footer>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {isModalOpen && (
        <div className="business-modal-backdrop" onClick={closeModal}>
          <div
            className="business-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="listing-dialog-title"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="business-modal-header">
              <h2 id="listing-dialog-title">
                {relistId
                  ? "Relist listing"
                  : editingId === null
                    ? "Add food listing"
                    : "Edit food listing"}
              </h2>
              <button
                type="button"
                className="business-modal-close"
                onClick={closeModal}
                aria-label="Close dialog"
              >
                <i className="bi bi-x-lg" aria-hidden="true"></i>
              </button>
            </header>

            {relistId && (
              <p className="business-modal-note">
                Choose a new pickup window; the previous one has ended.
              </p>
            )}

            <form className="business-modal-form" onSubmit={handleSubmit} noValidate>
              <div className="business-form-grid">
                <div className="business-field business-field--wide">
                  <label htmlFor="foodName">Food name</label>
                  <input
                    ref={nameInputRef}
                    id="foodName"
                    name="foodName"
                    type="text"
                    value={form.foodName}
                    onChange={handleChange}
                    aria-invalid={Boolean(errors.foodName)}
                    aria-describedby="foodName-error"
                  />
                  {errorFor("foodName")}
                </div>

                <div className="business-field">
                  <label htmlFor="quantity">Quantity</label>
                  <input
                    id="quantity"
                    name="quantity"
                    type="number"
                    value={form.quantity}
                    onChange={handleChange}
                    aria-invalid={Boolean(errors.quantity)}
                    aria-describedby="quantity-error"
                  />
                  {errorFor("quantity")}
                </div>

                <div className="business-field business-field--wide">
                  <label htmlFor="description">Description</label>
                  <textarea
                    id="description"
                    name="description"
                    value={form.description}
                    onChange={handleChange}
                    aria-invalid={Boolean(errors.description)}
                    aria-describedby="description-error"
                  />
                  {errorFor("description")}
                </div>

                <div className="business-field">
                  <label htmlFor="pickupStartTime">Pickup start time</label>
                  <input
                    id="pickupStartTime"
                    name="pickupStartTime"
                    type="datetime-local"
                    value={form.pickupStartTime}
                    required
                    onChange={handleChange}
                    aria-invalid={Boolean(errors.pickupStartTime)}
                    aria-describedby="pickupStartTime-error"
                  />
                  {errorFor("pickupStartTime")}
                </div>

                <div className="business-field">
                  <label htmlFor="pickupEndTime">Pickup end time</label>
                  <input
                    id="pickupEndTime"
                    name="pickupEndTime"
                    type="datetime-local"
                    value={form.pickupEndTime}
                    required
                    onChange={handleChange}
                    aria-invalid={Boolean(errors.pickupEndTime)}
                    aria-describedby="pickupEndTime-error"
                  />
                  {errorFor("pickupEndTime")}
                </div>

                <div className="business-field business-field--wide">
                  <label htmlFor="foodImage">Photo</label>
                  <div className="business-image-field">
                    <label htmlFor="foodImage" className="business-image-label">
                      {imagePreview ? (
                        <img
                          src={imagePreview}
                          alt="Food preview"
                          className="business-image-preview"
                        />
                      ) : (
                        <>
                          <i
                            className="bi bi-image business-image-icon"
                            aria-hidden="true"
                          ></i>
                          <span>Add photo</span>
                          <small>Click to upload PNG or JPG</small>
                        </>
                      )}
                    </label>
                    <input
                      id="foodImage"
                      name="foodImage"
                      type="file"
                      accept="image/png, image/jpeg"
                      onChange={handleImageChange}
                      aria-describedby="foodImage-error"
                      className="business-image-input"
                    />
                  </div>
                  {errors.image ? (
                    <p id="foodImage-error" className="business-error" role="alert">
                      {errors.image}
                    </p>
                  ) : (
                    <p id="foodImage-error" className="business-hint">
                      PNG or JPG, kept under the size limit.
                    </p>
                  )}
                </div>

                <fieldset
                  className="business-allergen-fieldset business-field--wide"
                  aria-describedby="allergens-error"
                >
                  <legend>Allergens</legend>

                  <label className="business-checkbox" htmlFor="noAllergens">
                    <input
                      id="noAllergens"
                      type="checkbox"
                      checked={safety.noAllergens}
                      onChange={toggleNoAllergens}
                    />
                    No major allergens
                  </label>

                  <div className="business-allergen-grid">
                    {ALLERGENS.map((allergen) => (
                      <label key={allergen} className="business-checkbox">
                        <input
                          type="checkbox"
                          checked={safety.allergens.includes(allergen)}
                          onChange={() => toggleAllergen(allergen)}
                          disabled={safety.noAllergens}
                        />
                        {allergen}
                      </label>
                    ))}
                  </div>
                  {errorFor("allergens")}
                </fieldset>

                <div className="business-field">
                  <label htmlFor="preparedDate">Prepared date (optional)</label>
                  <input
                    id="preparedDate"
                    name="preparedDate"
                    type="date"
                    value={safety.preparedDate}
                    onChange={handleSafetyChange}
                    max={new Date().toISOString().slice(0, 10)}
                    aria-invalid={Boolean(errors.preparedDate)}
                    aria-describedby="preparedDate-error"
                  />
                  {errorFor("preparedDate")}
                </div>

                <div className="business-field business-field--wide">
                  <label htmlFor="handlingNotes">
                    Handling notes (optional)
                  </label>
                  <textarea
                    id="handlingNotes"
                    name="handlingNotes"
                    placeholder="e.g. Keep refrigerated"
                    value={safety.handlingNotes}
                    onChange={handleSafetyChange}
                    maxLength={200}
                    aria-invalid={Boolean(errors.handlingNotes)}
                    aria-describedby="handlingNotes-error"
                  />
                  {errorFor("handlingNotes")}
                </div>
              </div>

              {formError && (
                <p
                  className="business-form-message business-form-message--error"
                  role="alert"
                >
                  {formError}
                </p>
              )}
              {formStatus && (
                <p
                  className="business-form-message business-form-message--success"
                  role="status"
                  key={formStatus}
                >
                  {formStatus}
                </p>
              )}

              <footer className="business-modal-footer">
                <button
                  type="button"
                  className="business-secondary"
                  onClick={closeModal}
                  disabled={isSaving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="business-primary"
                  disabled={isSaving}
                >
                  {isSaving
                    ? "Saving..."
                    : relistId
                      ? "Relist listing"
                      : editingId === null
                        ? "Add listing"
                        : "Save changes"}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {isAccountMenuOpen && (
        <AccountMenu
          user={user}
          profile={profile}
          role="business"
          onClose={closeAccountMenu}
          onNavigate={onNavigate}
        />
      )}
    </main>
  );
}
