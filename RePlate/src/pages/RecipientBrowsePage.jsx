import {useState, useEffect, useMemo, useRef, lazy, Suspense} from "react";
import { auth, db } from "../firebase";
import {collection,query,where,onSnapshot,doc,updateDoc,deleteField,serverTimestamp} from "firebase/firestore";
import {onAuthStateChanged } from "firebase/auth";
import { describeAllergens } from "../services/foodSafety";
import {
    AVAILABILITY_OPTIONS,
    DEFAULT_FILTERS,
    PICKUP_DATE_OPTIONS,
    filterListings,
} from "../domain/listingFilters";
import { PHASES, getListingPhase } from "../domain/listingLifecycle";
import {
    REQUEST_METHOD,
    REQUEST_STATUS,
    canRequestFood,
    canRequestFreeDelivery,
    deliveryUnavailableReason,
    recipientCanCancel,
    requestStatusLabel,
    validateRequestQuantity,
} from "../domain/requests";
import {
    cancelRequest,
    createFoodRequest,
    subscribeRecipientRequests,
} from "../services/requestService";
import CountdownBadge from "../components/CountdownBadge";
import RePlateLogo from "../components/RePlateLogo";
import AccountMenu from "../components/AccountMenu";
import "./RecipientBrowsePage.css"; 

// Leaflet only loads when a tracked delivery actually has both pins, so the map
// bundle never reaches users whose requests are pickup-only or unpinned.
const DeliveryRouteMap = lazy(() =>
    import("../components/DeliveryRouteMap.jsx"),
);

function hasRouteCoordinates(request) {
    const pickup = request?.pickupLocation;
    const dropoff = request?.deliveryLocation;

    return Boolean(
        pickup &&
            Number.isFinite(pickup.latitude) &&
            Number.isFinite(pickup.longitude) &&
            dropoff &&
            Number.isFinite(dropoff.latitude) &&
            Number.isFinite(dropoff.longitude),
    );
}

function formatPickupTime(dataTime) {
    if(!dataTime) return "Not specified";

    return new Date(dataTime).toLocaleString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit"
    });
}

// US31: format the prepared date, e.g. "December 5, 2026"
function formatPreparedDate(dateString) {
    if (!dateString) return "";
    // Add a time so the date isn't shifted by time zones
    return new Date(`${dateString}T12:00:00`).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric"
    });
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
    if (status === REQUEST_STATUS.PICKED_UP) return "ok";
    if (
        status === REQUEST_STATUS.DELIVERED ||
        status === REQUEST_STATUS.COMPLETED
    ) {
        return "done";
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
    });
}

const PERMISSION_ERROR_COPY =
    "We couldn't send your request because the app isn't allowed to save it yet. Please try again later or contact support.";

const REQUEST_GATE_NOTE =
    "Eligibility must be verified to request food. Check your eligibility.";

function isPermissionError(error) {
    if (!error) return false;
    if (error.code === "permission-denied") return true;
    const message = typeof error.message === "string" ? error.message : "";
    return message.toLowerCase().includes("insufficient permissions");
}

function prefersReducedMotion() {
    return (
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
}

function EmptyCard({ icon, title, children }) {
    return (
        <div className="recipient-empty" role="status">
            <i className={`bi ${icon}`} aria-hidden="true"></i>
            <h3>{title}</h3>
            {children}
        </div>
    );
}

function eligibilityStatusOf(profile) {
    const rawStatus = profile?.eligibility?.status ?? profile?.eligibilityStatus;

    if (rawStatus === "verified" || rawStatus === "not-eligible") return rawStatus;
    if (rawStatus === "pending" || rawStatus === "pending-review") {
        return "pending-review";
    }
    return "missing";
}

function deliveryEligibilityNote(status) {
    if (status === "verified") {
        return "Your eligibility is verified, so you can choose free delivery in the request dialog.";
    }
    if (status === "pending-review") {
        return "Your eligibility is still under review, so free delivery is unavailable for now.";
    }
    return "Check your eligibility to see whether free delivery becomes available.";
}

function useNow(intervalMs = 30000) {
    const [now, setNow] = useState(() => new Date());

    useEffect(() => {
        const update = () => setNow(new Date());
        const timer = setInterval(update, intervalMs);
        const handleVisibility = () => {
            if (document.visibilityState !== "hidden") update();
        };

        document.addEventListener("visibilitychange", handleVisibility);
        window.addEventListener("focus", update);

        return () => {
            clearInterval(timer);
            document.removeEventListener("visibilitychange", handleVisibility);
            window.removeEventListener("focus", update);
        };
    }, [intervalMs]);

    return now;
}

export default function RecipientBrowsePage({profile, onNavigate}) {
    const [deliveryMode, setDeliveryMode] = useState("pickup");
    const [location, setLocation] = useState("");
    const [locationPrimary, setLocationPrimary] = useState("");
    const [locationSecondary, setLocationSecondary] = useState("");
    const [showLocationInput, setShowLocationInput] = useState(false);
    const [newLocation, setNewLocation] = useState("");
    const [searchText, setSearchText] = useState("");
    const [listings, setListings] = useState ([]);
    const [selectedListing, setSelectedListing] = useState(null);
    const [requestMethod, setRequestMethod] = useState("pickup");
    const [selectedPlace, setSelectedPlace] = useState(null);
    const [addressSuggestions, setAddressSuggestions] = useState([]);
    const [apartment, setApartment] = useState("");
    const [hasLoaded, setHasLoaded] = useState(false);
    const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
    const [requestQuantity, setRequestQuantity] = useState(1);
    const [requestError, setRequestError] = useState("");
    const [isSubmittingRequest, setIsSubmittingRequest] = useState(false);
    const [flash, setFlash] = useState("");
    const [requests, setRequests] = useState([]);
    const [requestsLoaded, setRequestsLoaded] = useState(false);
    const [requestsError, setRequestsError] = useState("");
    const [cancellingId, setCancellingId] = useState("");
    const [cancelError, setCancelError] = useState("");
    const [pickupDate, setPickupDate] = useState(DEFAULT_FILTERS.pickupDate);
    const [availability, setAvailability] = useState(DEFAULT_FILTERS.availability);
    const [accountDocument, setAccountDocument] = useState(null);

    const resultsRef = useRef(null);
    const filterRowRef = useRef(null);
    const requestDialogRef = useRef(null);
    const requestTriggerRef = useRef(null);
    const locationAreaRef = useRef(null);
    const locationSearchRef = useRef(null);

    const now = useNow();

    // Defensive: a stale "ended" value can only ever behave like "any".
    if (availability === "ended") {
        setAvailability(DEFAULT_FILTERS.availability);
    }

    const visibleSelectedListing =
        selectedListing &&
        getListingPhase(selectedListing, now) !== PHASES.EXPIRED
            ? selectedListing
            : null;

    // The account document is live: an admin approving eligibility (or a new
    // saved address) updates this page without a re-login.
    useEffect(() => {
        if (!profile?.uid) return undefined;

        return onSnapshot(
            doc(db, "users", profile.uid),
            (userDoc) => {
                if (!userDoc.exists()) {
                    setAccountDocument(null);
                    return;
                }

                const account = userDoc.data() ?? {};
                setAccountDocument(account);

                const savedLocation = account.location;
                if (
                    !savedLocation ||
                    typeof savedLocation.formattedAddress !== "string"
                ) {
                    return;
                }

                setLocation(savedLocation.formattedAddress);
                const parts = savedLocation.formattedAddress
                    .split(",")
                    .map((part) => part.trim());

                setLocationPrimary(parts[0] || "");
                setLocationSecondary(parts.slice(1, 3).join(", "));
                setNewLocation(savedLocation.formattedAddress);
                setApartment(savedLocation.apartment || "");

                setSelectedPlace({
                    formattedAddress: savedLocation.formattedAddress,
                    street: savedLocation.street || "",
                    city: savedLocation.city || "",
                    state: savedLocation.state || "",
                    zip: savedLocation.zip || "",
                    area: savedLocation.area || "",
                    latitude: savedLocation.latitude,
                    longitude: savedLocation.longitude,
                });
            },
            (error) => {
                console.error("Error loading saved account:", error);
            },
        );
    }, [profile?.uid]);

    // Live account data wins over the profile prop so eligibility and saved
    // addresses track Firestore, with the prop as the fallback.
    const accountSource = accountDocument
        ? {...profile, ...accountDocument}
        : profile;
    const canRequestFoodNow = canRequestFood(accountSource);

const handleConfirmLocation = async () => {
    if (!selectedPlace || !profile?.uid) return;

    const fullAddress = apartment.trim()
        ? `${selectedPlace.formattedAddress}, ${apartment.trim()}`
        : selectedPlace.formattedAddress;

    try {
        const savedArea =
            typeof selectedPlace.zip === "string" && selectedPlace.zip.trim()
                ? selectedPlace.zip.trim()
                : typeof selectedPlace.city === "string" && selectedPlace.city.trim()
                    ? selectedPlace.city.trim()
                    : "";

        await updateDoc(doc(db, "users", profile.uid), {
            location: {
                formattedAddress: selectedPlace.formattedAddress,
                apartment: apartment.trim(),
                latitude: selectedPlace.latitude,
                longitude: selectedPlace.longitude,
                street: selectedPlace.street || "",
                city: selectedPlace.city || "",
                state: selectedPlace.state || "",
                zip: selectedPlace.zip || "",
                area: savedArea
            },
            locationUpdatedAt: serverTimestamp()
        });

        setLocation(fullAddress);
        setShowLocationInput(false);

    } catch (error) {
        console.error("Error saving location:", error);
    }
};

    

        

// Connect to firebase to display food listings 

useEffect(() => {
    let unsubscribeListings;

    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
        if (!user) {
            setListings([]);
            setHasLoaded(true);
            return;
        }

        const q = query(
            collection(db, "foodListings"), where("status","==", "available"));
        
        unsubscribeListings = onSnapshot(q, (snapshot) => {
            setListings(
                snapshot.docs.map((doc) => ({
                    id: doc.id, ...doc.data()
                }))
            );
            setHasLoaded(true);
        }, (error) => {
            console.error("Error loading listings:", error);
            setHasLoaded(true);
        });
    });

    return () => { unsubscribeAuth();
        if (unsubscribeListings) unsubscribeListings();
    };
}, []);

useEffect(() => {
    const controller = new AbortController();

    const timer = setTimeout(async () => {
        if (newLocation.trim().length < 3) {
            setAddressSuggestions([]);
            return;
        }

        try {
            const response = await fetch(
                `https://photon.komoot.io/api/?q=${encodeURIComponent(newLocation)}&limit=5&lang=en&countrycode=US`,
                { signal: controller.signal }
            );

            const data = await response.json();
            setAddressSuggestions(data.features || []);

        } catch (error) {
            if (error.name !== "AbortError") {
                console.error("Address search error:", error);
            }
        }
    }, 400);

    return () => {
        clearTimeout(timer);
        controller.abort();
    };
}, [newLocation]);

// Location popup: clicking anywhere outside the chip + popup, or pressing
// Escape, closes it. The trigger and popup share one ref so a toggle or a click
// on a suggestion never counts as an outside click.
useEffect(() => {
    if (!showLocationInput) return undefined;

    const handlePointerDown = (event) => {
        if (locationAreaRef.current?.contains(event.target)) return;
        setShowLocationInput(false);
    };
    const handleKeyDown = (event) => {
        if (event.key === "Escape") setShowLocationInput(false);
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
        document.removeEventListener("mousedown", handlePointerDown);
        document.removeEventListener("touchstart", handlePointerDown);
        document.removeEventListener("keydown", handleKeyDown);
    };
}, [showLocationInput]);

// My requests: live tracker for the signed-in recipient. Everything is set from
// the subscription callback, never synchronously in the effect body.
useEffect(() => {
    if (!profile?.uid) return undefined;

    const unsubscribe = subscribeRecipientRequests(
        profile.uid,
        (nextRequests) => {
            setRequests(nextRequests);
            setRequestsLoaded(true);
            setRequestsError("");
        },
        (error) => {
            console.error("Error loading requests:", error);
            setRequestsError("Your requests could not be loaded right now.");
            setRequestsLoaded(true);
        },
    );

    return () => {
        if (typeof unsubscribe === "function") unsubscribe();
    };
}, [profile?.uid]);

// Request window: Escape closes it and the page scroll is locked while open.
useEffect(() => {
    if (!visibleSelectedListing) return undefined;

    const handleKeyDown = (event) => {
        if (event.key === "Escape") {
            setSelectedListing(null);
            return;
        }
        if (event.key !== "Tab") return;

        const dialog = requestDialogRef.current;
        if (!dialog) return;

        const focusable = Array.from(
            dialog.querySelectorAll(
                'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
            )
        );

        if (focusable.length === 0) {
            event.preventDefault();
            dialog.focus();
            return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (!dialog.contains(document.activeElement)) {
            event.preventDefault();
            first.focus();
        } else if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    };

    const trigger = requestTriggerRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    const focusTimer = window.setTimeout(() => {
        requestDialogRef.current?.focus();
    }, 0);

    return () => {
        window.clearTimeout(focusTimer);
        window.removeEventListener("keydown", handleKeyDown);
        document.body.style.overflow = previousOverflow;
        trigger?.focus({ preventScroll: true });
    };
}, [visibleSelectedListing]);

// Request dialog + tracker derived values.
const availableQuantity = Math.max(0, Number(selectedListing?.quantity) || 0);
const requestQuantityCheck = validateRequestQuantity(
    requestQuantity,
    availableQuantity,
);
const savedDeliveryAddress =
    typeof accountSource?.location?.formattedAddress === "string"
        ? accountSource.location.formattedAddress.trim()
        : "";
const savedDeliveryApartment =
    typeof accountSource?.location?.apartment === "string"
        ? accountSource.location.apartment.trim()
        : "";
const deliveryAllowed =
    canRequestFreeDelivery(accountSource) && Boolean(savedDeliveryAddress);
const savedDeliveryArea =
    typeof accountSource?.location?.area === "string"
        ? accountSource.location.area.trim()
        : "";
const savedDeliveryCoordinates =
    Number.isFinite(accountSource?.location?.latitude) &&
    Number.isFinite(accountSource?.location?.longitude)
        ? {
              latitude: accountSource.location.latitude,
              longitude: accountSource.location.longitude,
          }
        : null;
const deliveryMatchNote =
    deliveryAllowed && !savedDeliveryCoordinates
        ? "Add an exact address so we can match a volunteer."
        : "";
const deliveryNote = deliveryAllowed
    ? "Free delivery is available to verified eligible recipients."
    : !canRequestFreeDelivery(accountSource)
        ? deliveryUnavailableReason(accountSource)
        : "Add an address to use free delivery.";
const requestMethodAllowed =
    requestMethod !== REQUEST_METHOD.DELIVERY || deliveryAllowed;
const canConfirmRequest =
    Boolean(selectedListing) &&
    canRequestFoodNow &&
    requestQuantityCheck.valid &&
    requestMethodAllowed &&
    !isSubmittingRequest;
const requestsReady = requestsLoaded || !profile?.uid;

function clampRequestQuantity(value) {
    const numeric = Number(value);
    const safe = Number.isFinite(numeric) ? Math.round(numeric) : 1;
    return Math.min(Math.max(safe, 1), Math.max(availableQuantity, 1));
}

function stepRequestQuantity(delta) {
    setRequestQuantity((current) => clampRequestQuantity(Number(current) + delta));
}

function handleQuantityChange(event) {
    const { value } = event.target;
    setRequestQuantity(value === "" ? "" : value);
}

function handleUpdateDeliveryAddress() {
    setSelectedListing(null);
    setShowLocationInput(true);
    window.setTimeout(() => locationSearchRef.current?.focus(), 0);
}

async function handleConfirmRequest() {
    if (!canConfirmRequest) return;

    // Structured address on delivery so the request carries the area and the
    // pin; the plain string stays the fallback for older saved addresses.
    const deliveryAddressForRequest =
        requestMethod === REQUEST_METHOD.DELIVERY
            ? {
                  formattedAddress: savedDeliveryAddress,
                  apartment: savedDeliveryApartment,
                  area: savedDeliveryArea,
                  ...(savedDeliveryCoordinates
                      ? { location: savedDeliveryCoordinates }
                      : {}),
              }
            : savedDeliveryAddress;

    setIsSubmittingRequest(true);
    setRequestError("");

    try {
        await createFoodRequest(
            {
                profile,
                listing: selectedListing,
                quantity: Number(requestQuantity),
                method: requestMethod,
                deliveryAddress: deliveryAddressForRequest,
            },
            { now },
        );
        setFlash(
            `Request sent to ${selectedListing.businessName || "the business"}. Track it under My requests.`,
        );
        setSelectedListing(null);
        setRequestQuantity(1);
        setRequestMethod(REQUEST_METHOD.PICKUP);
        setRequestError("");
    } catch (error) {
        setRequestError(
            isPermissionError(error)
                ? PERMISSION_ERROR_COPY
                : error?.message ||
                      "Your request could not be sent. Please try again.",
        );
    } finally {
        setIsSubmittingRequest(false);
    }
}

async function handleCancelRequest(request) {
    if (!request?.id || !profile?.uid || cancellingId) return;

    setCancellingId(request.id);
    setCancelError("");

    try {
        await cancelRequest(request.id, profile.uid);
    } catch (error) {
        setCancelError(
            error?.message || "That request could not be cancelled.",
        );
    } finally {
        setCancellingId("");
    }
}

const filteredListings = useMemo(
    () =>
        filterListings(
            listings,
            { searchText, pickupDate, availability },
            now,
        ),
    [listings, searchText, pickupDate, availability, now]
);

const hasActiveFilters =
    pickupDate !== DEFAULT_FILTERS.pickupDate ||
    availability !== DEFAULT_FILTERS.availability;
const activeFilterLabels = [
    pickupDate !== DEFAULT_FILTERS.pickupDate
        ? PICKUP_DATE_OPTIONS.find((option) => option.value === pickupDate)?.label
        : null,
    availability !== DEFAULT_FILTERS.availability
        ? AVAILABILITY_OPTIONS.find((option) => option.value === availability)?.label
        : null,
].filter(Boolean);

function clearSearch() {
    setSearchText("");
}

function clearFilters() {
    setPickupDate(DEFAULT_FILTERS.pickupDate);
    setAvailability(DEFAULT_FILTERS.availability);
    filterRowRef.current?.focus({ preventScroll: true });
}

const firstName = typeof profile?.firstName === "string"
    ? profile.firstName.trim()
    : "";

function scrollToResults() {
    const node = resultsRef.current;
    if (!node) return;

    if (typeof node.scrollIntoView === "function") {
        node.scrollIntoView({
            behavior: prefersReducedMotion() ? "auto" : "smooth",
            block: "start"
        });
    }
    if (typeof node.focus === "function") {
        node.focus({ preventScroll: true });
    }
}

function handleSearchSubmit(event) {
    event.preventDefault();
    scrollToResults();
}

{/* Page shell */}
    return (
        <main className="recipient-browse-page">
            <header className="recipient-header">
                <RePlateLogo className="replate-logo--header" />

                <div className="delivery-toggle" role="group" aria-label="Fulfilment mode">
                    <button
                        type="button"
                        className={deliveryMode === "delivery" ? "activated" : ""}
                        aria-pressed={deliveryMode === "delivery"}
                        onClick={() => setDeliveryMode("delivery")}>Delivery
                    </button>

                    <button
                        type="button"
                        className={deliveryMode === "pickup" ? "activated" : ""}
                        aria-pressed={deliveryMode === "pickup"}
                        onClick={() => setDeliveryMode("pickup")}>Pickup
                    </button>
                </div>

                <form className="recipient-search" role="search" onSubmit={handleSearchSubmit}>
                    <i className="bi bi-search" aria-hidden="true"></i>
                    <input
                        type="text"
                        placeholder="Search RePlate"
                        aria-label="Search available food"
                        value={searchText}
                        onChange={(e) => setSearchText(e.target.value)}
                    />
                    {searchText && (
                        <button
                            type="button"
                            className="recipient-search-clear"
                            aria-label="Clear search"
                            onClick={() => setSearchText("")}>
                            <i className="bi bi-x-lg" aria-hidden="true"></i>
                        </button>
                    )}
                </form>

                <div className="recipient-location" ref={locationAreaRef}>
                    <button
                        type="button"
                        className={location ? "location-button location-set" : "location-button"}
                        aria-expanded={showLocationInput}
                        aria-haspopup="dialog"
                        onClick={() => setShowLocationInput(!showLocationInput)}>
                        <i className="bi bi-geo-alt" aria-hidden="true"></i>
                        {deliveryMode === "delivery" && (
                            <span className="recipient-location-prefix">Delivery address</span>
                        )}
                        {location ? (
                            <span className="location-text">
                                <strong>{locationPrimary}</strong>
                                <small>{locationSecondary}</small>
                            </span>
                        ) : (
                            deliveryMode === "delivery" ? "Set delivery address" : "Set location"
                        )}
                        <i className="bi bi-chevron-down" aria-hidden="true"></i>
                    </button>

                    {showLocationInput && (
                        <div
                            className="location-popup"
                            role="dialog"
                            aria-labelledby="location-popup-title"
                            onClick={(e) => e.stopPropagation()}>
                            <h3 id="location-popup-title">{deliveryMode === "delivery" ? "Set Your Delivery Address" : "Set Your Pickup Location"}</h3>
                            <p>
                                {deliveryMode === "delivery"
                                    ? "This single saved address is used for free delivery requests."
                                    : "Enter your address to find food donations near you"}
                            </p>

                            <div className="address-search">
                                <i className="bi bi-search" aria-hidden="true"></i>
                                <input
                                    ref={locationSearchRef}
                                    type="text"
                                    placeholder="Search for an address"
                                    aria-label="Search for your address"
                                    value={newLocation}
                                    onChange={(e) => {
                                        setNewLocation(e.target.value);
                                        setSelectedPlace(null);
                                    }}
                                />
                            </div>

                            <div className="apartment-input">
                                <input
                                    type="text"
                                    placeholder="Apartment or Suite (optional)"
                                    aria-label="Apartment or suite (optional)"
                                    value={apartment}
                                    onChange={(e) => setApartment(e.target.value)}
                                />
                            </div>

                            <div className="address-suggestions">
                                {addressSuggestions.map((place, index) => {
                                    const properties = place.properties;

                                    const fullAddress = [
                                        properties.housenumber && properties.street
                                            ? `${properties.housenumber} ${properties.street}`
                                            : properties.name || properties.housenumber || properties.street,
                                        properties.district || properties.suburb || properties.city || properties.county,
                                        properties.state,
                                        properties.postcode,
                                        properties.country
                                    ].filter(Boolean).join(", ");

                                    return (
                                        <button
                                            type="button"
                                            key={index}
                                            className="address-suggestion"
                                            onClick={() => {
                                                setNewLocation(fullAddress);

                                                const street = properties.housenumber && properties.street ?
                                                `${properties.housenumber} ${properties.street}` :
                                                properties.name || properties.housenumber || properties.street || "";

                                                const city = properties.city || properties.district || properties.suburb || properties.county || "";
                                                const area = properties.district || properties.suburb || properties.city || properties.county || "";
                                                const zip = properties.postcode || "";

                                                setLocationPrimary(street || area);

                                                setLocationSecondary(
                                                    street ? [area, properties.state].filter(Boolean).join(", ") :
                                                    [properties.state, properties.country].filter(Boolean).join(", ")
                                                );
                                                
                                                setSelectedPlace ({
                                                    formattedAddress: fullAddress,
                                                    street,
                                                    city,
                                                    state: properties.state || "",
                                                    zip,
                                                    area: zip || city || "",
                                                    latitude: place.geometry.coordinates[1],
                                                    longitude: place.geometry.coordinates[0]
                                                });

                                                setAddressSuggestions([]);
                                            }}>{fullAddress}
                                        </button>
                                    );
                                })}
                            </div>

                            {selectedPlace && (
                                <div className="selected-address">
                                    <i className="bi bi-geo-alt-fill" aria-hidden="true"></i>
                                    <span>{selectedPlace.formattedAddress}
                                        {apartment.trim() && `, ${apartment.trim()}`}
                                    </span>
                                </div>
                            )}

                            {location && (
                                <button
                                    type="button"
                                    className="clear-location-button"
                                    onClick={async () => {
                                        try {
                                            if (profile?.uid) {
                                                await updateDoc(doc(db, "users", profile.uid), {
                                                    location: deleteField(),
                                                    locationUpdatedAt: serverTimestamp()
                                                });
                                            }
                                    
                                            setLocation("");
                                            setLocationPrimary("");
                                            setLocationSecondary("");
                                            setNewLocation("");
                                            setApartment("");
                                            setSelectedPlace(null);
                                            setAddressSuggestions([]);
                                        } catch (error) {
                                            console.error("Error clearing location:", error);
                                        }
                                    }}>Clear
                                </button>
                            )}

                            <button
                                type="button"
                                className="confirm-location-button"
                                disabled={!selectedPlace}
                                onClick={handleConfirmLocation}>{location ? "Update Location" : "Confirm Location"}
                            </button>
                        </div>
                    )}
                </div>

                {profile && (
                    <button
                        type="button"
                        className="recipient-account-button"
                        aria-label="Account menu"
                        aria-haspopup="dialog"
                        aria-expanded={isAccountMenuOpen}
                        onClick={() => setIsAccountMenuOpen(true)}>
                        <i className="bi bi-person-circle" aria-hidden="true"></i>
                    </button>
                )}
            </header>

            <div
                className="recipient-filter-bar"
                ref={filterRowRef}
                tabIndex={-1}>
                <div className="recipient-filter-group" role="group" aria-label="Filter by pickup day">
                    <span className="recipient-filter-label" aria-hidden="true">Pickup day</span>
                    {PICKUP_DATE_OPTIONS.map((option) => (
                        <button
                            key={option.value}
                            type="button"
                            className="recipient-filter-chip"
                            aria-pressed={pickupDate === option.value}
                            onClick={() => setPickupDate(option.value)}>
                            {pickupDate === option.value && (
                                <span className="recipient-chip-check" aria-hidden="true">✓ </span>
                            )}
                            {option.label}
                        </button>
                    ))}
                </div>

                <span className="recipient-filter-divider" aria-hidden="true"></span>

                <div className="recipient-filter-group" role="group" aria-label="Filter by availability">
                    <span className="recipient-filter-label" aria-hidden="true">Availability</span>
                    {AVAILABILITY_OPTIONS.map((option) => (
                        <button
                            key={option.value}
                            type="button"
                            className="recipient-filter-chip"
                            aria-pressed={availability === option.value}
                            onClick={() => setAvailability(option.value)}>
                            {availability === option.value && (
                                <span className="recipient-chip-check" aria-hidden="true">✓ </span>
                            )}
                            {option.label}
                        </button>
                    ))}
                </div>

                {hasActiveFilters && (
                    <button
                        type="button"
                        className="recipient-filter-clear"
                        onClick={clearFilters}>
                        Clear filters
                    </button>
                )}
            </div>

            {deliveryMode === "delivery" && (
                <div className="recipient-mode-note" role="status" aria-live="polite">
                    <i className="bi bi-truck" aria-hidden="true"></i>
                    <p>
                        Free delivery is available to verified recipients with a saved
                        address. Every request is reviewed by the business.{" "}
                        {deliveryEligibilityNote(eligibilityStatusOf(accountSource))}
                    </p>
                </div>
            )}

            {flash && (
                <p className="recipient-flash" role="status">
                    <i className="bi bi-check-circle" aria-hidden="true"></i>
                    {flash}
                </p>
            )}

            <section className="recipient-hero" aria-labelledby="recipient-hero-title">
                <div className="recipient-hero-copy">
                    <p className="recipient-hero-eyebrow">
                        {firstName ? `Welcome back, ${firstName}` : "Local food rescue"}
                    </p>
                    <h1 id="recipient-hero-title">Free surplus food from local businesses</h1>
                    <p className="recipient-hero-sub">
                        Good food from businesses nearby, ready to collect before it goes to waste.
                    </p>
                </div>
            </section>

            <div className="recipient-content">
                <div className="recipient-content-main">
                    <section className="recipient-discovery" aria-labelledby="recipient-discovery-title">
                        <div className="recipient-toolbar">
                            <div className="recipient-toolbar-copy">
                                <div className="recipient-section-head">
                                    <h2 id="recipient-discovery-title">Available food nearby</h2>
                                    <span className="recipient-count-pill">
                                        {filteredListings.length}
                                        <span className="sr-only"> listings</span>
                                    </span>
                                </div>
                                <p className="recipient-section-sub">
                                    Search listings from local businesses and request what you need.
                                </p>
                            </div>
                        </div>

                <div
                    className="recipient-results"
                    ref={resultsRef}
                    tabIndex={-1}>
                    {!canRequestFoodNow && (
                        <p className="recipient-request-gate" id="recipient-request-gate">
                            <i className="bi bi-shield-exclamation" aria-hidden="true"></i>
                            <span>{REQUEST_GATE_NOTE}</span>
                            {typeof onNavigate === "function" && (
                                <button
                                    type="button"
                                    className="recipient-request-gate-link"
                                    onClick={() => onNavigate("eligibility")}>
                                    Go to eligibility
                                </button>
                            )}
                        </p>
                    )}
                    {!hasLoaded ? (
                        <>
                            <p className="recipient-status" role="status" aria-live="polite">
                                Finding available food...
                            </p>
                            <ul className="recipient-food-grid" aria-hidden="true">
                                {[0, 1, 2].map((placeholder) => (
                                    <li className="recipient-food-card recipient-skeleton" key={placeholder}>
                                        <div className="recipient-card-media recipient-skeleton-block"></div>
                                        <div className="recipient-skeleton-body">
                                            <div className="recipient-skeleton-line"></div>
                                            <div className="recipient-skeleton-line recipient-skeleton-line--short"></div>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        </>
                    ) : listings.length === 0 ||
                      (filteredListings.length === 0 && !searchText && !hasActiveFilters) ? (
                        <EmptyCard icon="bi-basket" title="No food is available right now">
                            <p>Businesses have not published surplus food yet. Check back soon.</p>
                        </EmptyCard>
                    ) : filteredListings.length === 0 ? (
                        <EmptyCard icon="bi-search" title="No food matches your search and filters">
                            <p>
                                {searchText && hasActiveFilters
                                    ? `No listings match your search and ${activeFilterLabels.join(" and ").toLowerCase()}.`
                                    : searchText
                                        ? "No listings match your search. Try a different word."
                                        : `No listings match ${activeFilterLabels.join(" and ").toLowerCase()}.`}
                            </p>
                            <div className="recipient-empty-actions">
                                {searchText && (
                                    <button
                                        type="button"
                                        className="recipient-empty-action"
                                        onClick={clearSearch}>
                                        Clear search
                                    </button>
                                )}
                                {hasActiveFilters && (
                                    <button
                                        type="button"
                                        className="recipient-empty-action"
                                        onClick={clearFilters}>
                                        Clear filters
                                    </button>
                                )}
                            </div>
                        </EmptyCard>
                    ) : (
                        <ul className="recipient-food-grid">
                            {filteredListings.map((listing) => (
                                <li className="recipient-food-card" key={listing.id}>
                                    <div className="recipient-card-media">
                                        {listing.image ? (
                                            <img
                                                src={listing.image}
                                                alt={listing.foodName ? `${listing.foodName} from ${listing.businessName || "a local business"}` : "Food listing"}
                                                className="recipient-food-image"
                                            />
                                        ) : (
                                            <div className="recipient-food-image recipient-food-image--fallback" aria-hidden="true">
                                                <i className="bi bi-basket"></i>
                                            </div>
                                        )}
                                    </div>

                                    <div className="recipient-food-details">
                                        <h3>{listing.foodName}</h3>
                                        <span className="recipient-quantity-pill">
                                            Quantity {listing.quantity}
                                        </span>

                                        {(listing.businessName || listing.pickupArea) && (
                                            <p className="recipient-card-source">
                                                {listing.businessName && (
                                                    <span>
                                                        <i className="bi bi-shop" aria-hidden="true"></i>
                                                        {listing.businessName}
                                                    </span>
                                                )}
                                                {listing.businessName && listing.pickupArea && (
                                                    <span className="recipient-card-sep" aria-hidden="true">•</span>
                                                )}
                                                {listing.pickupArea && (
                                                    <span>
                                                        <i className="bi bi-geo-alt" aria-hidden="true"></i>
                                                        {listing.pickupArea}
                                                    </span>
                                                )}
                                            </p>
                                        )}

                                        <p className="recipient-card-description">{listing.description}</p>

                                        <p className="recipient-card-meta">
                                            <i className="bi bi-calendar-event" aria-hidden="true"></i>
                                            Pickup Start: {formatPickupTime(listing.pickupStartTime)}
                                        </p>
                                        <p className="recipient-card-meta">
                                            <i className="bi bi-calendar-event" aria-hidden="true"></i>
                                            Pickup End: {formatPickupTime(listing.pickupEndTime)}
                                            <CountdownBadge listing={listing} now={now} />
                                        </p>

                                        {/* US31: allergen info on every card */}
                                        <p className="food-allergens recipient-card-meta">
                                            <i className="bi bi-exclamation-triangle" aria-hidden="true"></i>{" "}
                                            {describeAllergens(listing)}
                                        </p>

                                        <button
                                            type="button"
                                            className="request-food-button"
                                            disabled={!canRequestFoodNow}
                                            title={canRequestFoodNow ? undefined : REQUEST_GATE_NOTE}
                                            aria-describedby={
                                                canRequestFoodNow ? undefined : "recipient-request-gate"
                                            }
                                            onClick={(event) => {
                                                requestTriggerRef.current = event.currentTarget;
                                                setSelectedListing(listing);
                                                setRequestMethod(REQUEST_METHOD.PICKUP);
                                                setRequestQuantity(1);
                                                setRequestError("");
                                            }}>Request Food
                                        </button>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
                    </section>

                    <section className="recipient-requests" aria-labelledby="recipient-requests-title">
                        <div className="recipient-section-head">
                            <h2 id="recipient-requests-title">My requests</h2>
                            <span className="recipient-count-pill">
                                {requests.length}
                                <span className="sr-only"> requests</span>
                            </span>
                        </div>

                        {requestsError && (
                            <p className="recipient-flash recipient-flash--error" role="alert">
                                {requestsError}
                            </p>
                        )}

                        {!requestsReady ? (
                            <p className="recipient-requests-status">
                                Loading your requests...
                            </p>
                        ) : requests.length === 0 ? (
                            <div className="recipient-empty">
                                <i className="bi bi-bag" aria-hidden="true"></i>
                                <h3>No requests yet</h3>
                                <p>Request food from a listing above.</p>
                            </div>
                        ) : (
                            <ul className="recipient-requests-grid">
                                {requests.map((request) => (
                                    <li className="recipient-request-card" key={request.id}>
                                        <div className="recipient-request-head">
                                            <h3>{request.foodName || "Food request"}</h3>
                                            <span
                                                className={`recipient-status-pill recipient-status-pill--${requestStatusVariant(request.status)}`}>
                                                {requestStatusLabel(request.status)}
                                            </span>
                                        </div>

                                        <p className="recipient-request-meta">
                                            {request.businessName || "Local business"} · {request.quantity}{" "}
                                            {request.quantity === 1 ? "serving" : "servings"} ·{" "}
                                            {request.method === REQUEST_METHOD.DELIVERY
                                                ? "Free delivery"
                                                : "Pickup"}
                                        </p>
                                        <p className="recipient-request-meta">
                                            Requested {formatRequestDate(request.createdAt)}
                                        </p>
                                        <p className="recipient-request-meta">
                                            Pickup {formatPickupTime(request.pickupStartTime)}
                                        </p>

                                        {request.method === REQUEST_METHOD.DELIVERY &&
                                            (request.volunteerName || request.volunteerId) && (
                                                <p className="recipient-request-meta recipient-request-volunteer">
                                                    <i className="bi bi-bicycle" aria-hidden="true"></i>
                                                    {request.volunteerName
                                                        ? `Volunteer: ${request.volunteerName}`
                                                        : "Volunteer assigned"}
                                                </p>
                                            )}

                                        {request.method === REQUEST_METHOD.DELIVERY &&
                                            (hasRouteCoordinates(request) ? (
                                                <div className="recipient-request-map">
                                                    <Suspense fallback={null}>
                                                        <DeliveryRouteMap
                                                            pickup={request.pickupLocation}
                                                            dropoff={request.deliveryLocation}
                                                            title={`Delivery route for ${request.foodName || "this request"}`}
                                                            variant="navigation"
                                                        />
                                                    </Suspense>
                                                </div>
                                            ) : (
                                                <p className="recipient-request-meta recipient-request-map-hint">
                                                    <i className="bi bi-map" aria-hidden="true"></i>
                                                    Route available once a volunteer accepts
                                                </p>
                                            ))}

                                        {recipientCanCancel(request.status) && (
                                            <button
                                                type="button"
                                                className="recipient-request-cancel"
                                                onClick={() => handleCancelRequest(request)}
                                                disabled={cancellingId === request.id}>
                                                {cancellingId === request.id
                                                    ? "Cancelling..."
                                                    : "Cancel request"}
                                            </button>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}

                        {cancelError && (
                            <p className="recipient-flash recipient-flash--error" role="alert">
                                {cancelError}
                            </p>
                        )}
                    </section>
                </div>
            </div>

            {/*Request Food Window */}
            {isAccountMenuOpen && (
                <AccountMenu
                    user={auth.currentUser}
                    profile={accountSource}
                    role="recipient"
                    onClose={() => setIsAccountMenuOpen(false)}
                    onNavigate={onNavigate}
                />
            )}

            {visibleSelectedListing && (
                <div className="request-window-overlay">
                    <button
                        type="button"
                        className="request-window-backdrop"
                        aria-label="Close request dialog"
                        tabIndex={-1}
                        onClick={() => setSelectedListing(null)}
                    />
                    <div
                        ref={requestDialogRef}
                        className="request-window"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="request-window-title"
                        tabIndex={-1}>
                        <button
                            type="button"
                            className="close-request-window"
                            aria-label="Close"
                            onClick={() => setSelectedListing(null)}> &times;
                        </button>

                        <h2 id="request-window-title">Request Food</h2>
                        <p className="request-subtitle">Review your food request</p>

                        {selectedListing.image && (
                            <img
                                src={selectedListing.image}
                                alt={selectedListing.foodName ? `${selectedListing.foodName} from ${selectedListing.businessName || "a local business"}` : "Food listing"}
                                className="request-window-image"/>
                        )}

                        <div className="request-food-summary">
                            <h3>{selectedListing.foodName}</h3>
                            <p>{selectedListing.description}</p>
                            <p>Available Quantity: {selectedListing.quantity}</p>
                            <p>Pickup Start: {formatPickupTime(selectedListing.pickupStartTime)}</p>
                            <p>Pickup End: {formatPickupTime(selectedListing.pickupEndTime)}</p>
                        </div>

                        {/* US31: Food safety information */}
                        <section className="food-safety-info" aria-labelledby="food-safety-title">
                            <h4 id="food-safety-title">Food Safety</h4>
                            <p><strong>Allergens:</strong> {describeAllergens(selectedListing)}</p>
                            {selectedListing.preparedDate && (
                                <p><strong>Prepared:</strong> {formatPreparedDate(selectedListing.preparedDate)}</p>
                            )}
                            {selectedListing.handlingNotes && (
                                <p><strong>Handling:</strong> {selectedListing.handlingNotes}</p>
                            )}
                        </section>

                        <div className="request-quantity">
                            <label htmlFor="request-quantity-input">Quantity</label>
                            <div className="request-quantity-controls">
                                <button
                                    type="button"
                                    className="request-quantity-step"
                                    aria-label="Decrease quantity"
                                    onClick={() => stepRequestQuantity(-1)}
                                    disabled={Number(requestQuantity) <= 1}>−
                                </button>
                                <input
                                    id="request-quantity-input"
                                    type="number"
                                    inputMode="numeric"
                                    min="1"
                                    max={Math.max(availableQuantity, 1)}
                                    step="1"
                                    value={requestQuantity}
                                    onChange={handleQuantityChange}
                                    aria-describedby="request-quantity-help"
                                    aria-invalid={!requestQuantityCheck.valid}/>
                                <button
                                    type="button"
                                    className="request-quantity-step"
                                    aria-label="Increase quantity"
                                    onClick={() => stepRequestQuantity(1)}
                                    disabled={Number(requestQuantity) >= availableQuantity}>+
                                </button>
                            </div>
                            <p id="request-quantity-help" className="request-quantity-available">
                                {availableQuantity} available
                            </p>
                            {!requestQuantityCheck.valid && (
                                <p className="request-quantity-error" role="alert">
                                    {requestQuantityCheck.message}
                                </p>
                            )}
                        </div>

                        <div className="request-method-options">
                            <button
                                type="button"
                                className={requestMethod === "pickup" ? "selected" : ""}
                                aria-pressed={requestMethod === "pickup"}
                                onClick={() => setRequestMethod(REQUEST_METHOD.PICKUP)}>Pickup
                            </button>

                            <button
                                type="button"
                                className={requestMethod === "delivery" ? "selected" : ""}
                                aria-pressed={requestMethod === "delivery"}
                                disabled={!deliveryAllowed}
                                title={deliveryAllowed ? undefined : deliveryNote}
                                onClick={() => setRequestMethod(REQUEST_METHOD.DELIVERY)}>Free Delivery
                            </button>
                        </div>

                        <p className="delivery-note">{deliveryNote}</p>

                        {requestMethod === REQUEST_METHOD.DELIVERY && deliveryMatchNote && (
                            <p className="delivery-match-note" role="status">
                                <i className="bi bi-exclamation-circle" aria-hidden="true"></i>
                                {deliveryMatchNote}
                            </p>
                        )}

                        {requestMethod === REQUEST_METHOD.DELIVERY && deliveryAllowed && (
                            <div className="request-delivery-address">
                                <p className="request-delivery-address-label">Deliver to</p>
                                <p className="request-delivery-address-value">
                                    {savedDeliveryAddress}
                                    {savedDeliveryApartment ? `, ${savedDeliveryApartment}` : ""}
                                </p>
                                <button
                                    type="button"
                                    className="request-delivery-address-edit"
                                    onClick={handleUpdateDeliveryAddress}>Update address
                                </button>
                            </div>
                        )}

                        <div className="request-window-footer">
                            <div className="request-price-row">
                                <span>Price</span>
                                <span>$0.00</span>
                            </div>
                            <div className="request-total">
                                <span>Total</span>
                                <strong>FREE</strong>
                            </div>

                            {requestError && (
                                <p className="request-error" role="alert">
                                    {requestError}
                                </p>
                            )}

                            <button
                                type="button"
                                className="confirm-request-button"
                                onClick={handleConfirmRequest}
                                disabled={!canConfirmRequest}
                                title={canRequestFoodNow ? undefined : REQUEST_GATE_NOTE}>
                                {isSubmittingRequest ? "Sending request…" : "Confirm Food Request"}
                            </button>

                            <p className="request-cancel-note">You can cancel an eligible request later.</p>
                        </div>
                    </div>
                </div>
            )}
        </main>
    );

}