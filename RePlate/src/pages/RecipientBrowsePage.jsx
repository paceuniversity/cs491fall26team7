import {useState, useEffect, useMemo, useRef} from "react";
import { auth, db } from "../firebase";
import {collection,query,where,onSnapshot,doc,getDoc,updateDoc,deleteField,serverTimestamp} from "firebase/firestore";
import {onAuthStateChanged } from "firebase/auth";
import { describeAllergens } from "../services/foodSafety";
import {
    AVAILABILITY_OPTIONS,
    DEFAULT_FILTERS,
    PICKUP_DATE_OPTIONS,
    filterListings,
} from "../domain/listingFilters";
import { PHASES, getListingPhase } from "../domain/listingLifecycle";
import CountdownBadge from "../components/CountdownBadge";
import RePlateLogo from "../components/RePlateLogo";
import AccountMenu from "../components/AccountMenu";
import "./RecipientBrowsePage.css"; 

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
        return "Free delivery will open for verified recipients like you once it launches.";
    }
    if (status === "pending-review") {
        return "Your eligibility is still under review, so delivery cannot be enabled yet.";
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

export default function RecipientBrowsePage({profile, onNavigate = () => {}}) {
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
    const [pickupDate, setPickupDate] = useState(DEFAULT_FILTERS.pickupDate);
    const [availability, setAvailability] = useState(DEFAULT_FILTERS.availability);

    const resultsRef = useRef(null);
    const filterRowRef = useRef(null);
    const requestDialogRef = useRef(null);
    const requestTriggerRef = useRef(null);
    const locationAreaRef = useRef(null);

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

    useEffect(() => {
        const loadLocation = async () => {
            if (!profile?.uid) return;

            try {
                const userDoc = await getDoc(doc(db, "users", profile.uid));
    

            if (userDoc.exists() && userDoc.data().location) {
                const savedLocation = userDoc.data().location;

                setLocation(savedLocation.formattedAddress);
                const parts = savedLocation.formattedAddress.split(",").map(part => part.trim());

                setLocationPrimary(parts[0] || "");
                setLocationSecondary(parts.slice(1, 3).join(", "));
                setNewLocation(savedLocation.formattedAddress);
                setApartment(savedLocation.apartment || "");

                setSelectedPlace({
                    formattedAddress: savedLocation.formattedAddress,
                    latitude: savedLocation.latitude,
                    longitude: savedLocation.longitude 
                });
            }
        } catch (error) {
            console.error("Error loading saved location:", error);
        }
    };

    loadLocation();
}, [profile?.uid]);
    
const handleConfirmLocation = async () => {
    if (!selectedPlace || !profile?.uid) return;

    const fullAddress = apartment.trim()
        ? `${selectedPlace.formattedAddress}, ${apartment.trim()}`
        : selectedPlace.formattedAddress;

    try {
        await updateDoc(doc(db, "users", profile.uid), {
            location: {
                formattedAddress: selectedPlace.formattedAddress,
                apartment: apartment.trim(),
                latitude: selectedPlace.latitude,
                longitude: selectedPlace.longitude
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
                        <div className="location-popup" onClick={(e) => e.stopPropagation()}>
                            <h3>{deliveryMode === "delivery" ? "Set Your Delivery Address" : "Set Your Pickup Location"}</h3>
                            <p>
                                {deliveryMode === "delivery"
                                    ? "This single saved address is used for delivery when free delivery becomes available."
                                    : "Enter your address to find food donations near you"}
                            </p>

                            <div className="address-search">
                                <i className="bi bi-search" aria-hidden="true"></i>
                                <input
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

                                                const area = properties.district || properties.suburb || properties.city || properties.county || "";

                                                setLocationPrimary(street || area);

                                                setLocationSecondary(
                                                    street ? [area, properties.state].filter(Boolean).join(", ") :
                                                    [properties.state, properties.country].filter(Boolean).join(", ")
                                                );
                                                
                                                setSelectedPlace ({
                                                    formattedAddress: fullAddress,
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
                        Free delivery isn't live yet, so requests are pickup-only for now.{" "}
                        {deliveryEligibilityNote(eligibilityStatusOf(profile))}
                    </p>
                </div>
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
                                    <span className="recipient-count-pill" aria-label={`${filteredListings.length} listings`}>
                                        {filteredListings.length}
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
                                            onClick={(event) => {
                                                requestTriggerRef.current = event.currentTarget;
                                                setSelectedListing(listing);
                                                setRequestMethod("pickup");
                                            }}>Request Food
                                        </button>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
                    </section>
                </div>
            </div>

            {/*Request Food Window */}
            {isAccountMenuOpen && (
                <AccountMenu
                    user={auth.currentUser}
                    profile={profile}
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
                        <div className="food-safety-info" aria-labelledby="food-safety-title">
                            <h4 id="food-safety-title">Food Safety</h4>
                            <p><strong>Allergens:</strong> {describeAllergens(selectedListing)}</p>
                            {selectedListing.preparedDate && (
                                <p><strong>Prepared:</strong> {formatPreparedDate(selectedListing.preparedDate)}</p>
                            )}
                            {selectedListing.handlingNotes && (
                                <p><strong>Handling:</strong> {selectedListing.handlingNotes}</p>
                            )}
                        </div>

                        <div className="request-method-options">
                            <button
                                type="button"
                                className={requestMethod === "pickup" ? "selected" : ""}
                                aria-pressed={requestMethod === "pickup"}
                                onClick={() => setRequestMethod("pickup")}>Pickup
                            </button>

                            <button
                                type="button"
                                disabled
                                title="Delivery eligibility needs to be verified">Free Delivery
                            </button>
                        </div>

                        <p className="delivery-note">Free delivery is available to eligible verified recipients.</p>

                        <div className="request-window-footer">
                            <div className="request-total">
                                <span>Total</span>
                                <strong>FREE</strong>
                            </div>

                            <button
                                type="button"
                                className="confirm-request-button"
                                disabled>Confirm Food Request
                            </button>

                            <p className="request-cancel-note">You can cancel an eligible request later.</p>
                        </div>
                    </div>
                </div>
            )}
        </main>
    );

}
