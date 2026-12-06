import {useState, useEffect, useRef} from "react";
import { auth, db } from "../firebase";
import {collection,query,where,onSnapshot,doc,getDoc,updateDoc,deleteField,serverTimestamp} from "firebase/firestore";
import {onAuthStateChanged } from "firebase/auth";
import { describeAllergens } from "../services/foodSafety";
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
 

export default function RecipientBrowsePage({profile}) {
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
        }, (error) => {
            console.error("Error loading listings:", error);
        });
    });

    return () => { unsubscribeAuth();
        if (unsubscribeListings) unsubscribeListings();
    };
}, []);

useEffect(() => {
    if (newLocation.trim().length < 3) {
        setAddressSuggestions([]);
        return;
    }

    const controller = new AbortController();

    const timer = setTimeout(async () => {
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



{/* Nav Bar and Logo */}
    return (
        <main className="recipient-browse-page">
            <nav className="recipient-navbar">
                <div className="replate-logo"> <span>Re</span><span>Plate</span> </div>

{/* Delivery/Pickup toggle */}
                <div className = "delivery-toggle">
                    <button
                        type="button"
                        className = {deliveryMode === "delivery" ? "activated" : " "}
                        onClick={() => setDeliveryMode("delivery")}> Delivery
                    </button>

                    <button
                        type="button"
                        className = {deliveryMode === "pickup" ? "activated" : " "}
                        onClick = {() => setDeliveryMode("pickup")}> Pickup
                    </button>
                </div>


{/* Set Location button */}
                <div className = "location-container">
                    <button
                    type = "button"
                    className = {location ? "location-button location-set" : "location-button"}
                    onClick = {() => setShowLocationInput(!showLocationInput)}>
                        <i className = "bi bi-geo-alt"></i>
                        {location ? (  <> 
                            <span className = "location-text">
                                <strong>{locationPrimary}</strong>
                                <small>{locationSecondary}</small>
                            </span> 
                            <i className = "bi bi-chevron-down location-arrow"></i>
                            </>
                            
                        ) : (
                                "Set Location"
                        )}
                    </button>

                    {showLocationInput && (
                        <div className = "location-popup-overlay" onClick ={() =>
                            setShowLocationInput(false)}>
                                <div className = "location-popup" onClick = {(e) => e.stopPropagation()}>
                        
                            <h3>Set Your Location</h3>
                            <p>Enter your address to find food donations near you</p>

                            <div className = "address-search">
                                <i className = "bi bi-search"></i> 

                                <input
                                type = "text"
                                placeholder = "Search for an address"
                                value = {newLocation}
                                onChange={(e) => {setNewLocation(e.target.value);
                                    setSelectedPlace(null);
                                }}
                                />
                            </div>

                            <div className = "apartment-input">
                                <input
                                type = "text"
                                placeholder = "Apartment or Suite (optional)"
                                value = {apartment}
                                onChange = {(e) => setApartment(e.target.value)}/>
                            </div>
                            
                            
                            <div className = "address-suggestions">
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
                                            type = "button"
                                            key = {index}
                                            className = "address-suggestion"
                                            onClick = {() => {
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
                                <div className = "selected-address">
                                    <i className = "bi bi-geo-alt-fill"></i>
                                    <span>{selectedPlace.formattedAddress}
                                        {apartment.trim() && `, ${apartment.trim()}`}
                                    </span>
                                </div>
                            )}

                            {location && (
                                <button
                                type = "button"
                                className = "clear-location-button"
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
                            type = "button"
                            className = "confirm-location-button"
                            disabled = {!selectedPlace}
                            onClick = {handleConfirmLocation}>{location ? "Update Location" : "Confirm Location"}
                            </button>
                            </div>
                        </div>
                     )}
                </div>
{/* Search Bar */}
                <form className = "search-bar" onSubmit = {(e) => {
                    e.preventDefault();
                    console.log("Searching for:", searchText);
                }}>
                    <i className= "bi bi-search"></i>
                    <input type ="text" placeholder = "Search RePlate" value = {searchText} onChange = {(e) => setSearchText(e.target.value)}/>
                </form>  
            </nav>
{/*Displayed Food Listings*/}
            <section className = "recipient-food-section">
                <h2 className = "food-section-title">Available Food Donations</h2>

                <div className = "recipient-food-grid">
                    {listings .filter((listing) => 
                    listing.foodName.toLowerCase().includes(searchText.toLowerCase())
                    || listing.description.toLowerCase().includes(searchText.toLowerCase()))
                    .map((listing) => (
                        <div className = "recipient-food-card" key={listing.id}>
                            {listing.image && (
                                <img 
                                src = {listing.image}
                                alt = {listing.foodName}
                                className = "recipient-food-image" /> )}

                            <div className = "recipient-food-details">
                                <h3>{listing.foodName}</h3>
                                <p>Quantity: {listing.quantity}</p>
                                <p>{listing.description}</p>
                                <p>Pickup Start: {formatPickupTime(listing.pickupStartTime)}</p>
                                <p>Pickup End: {formatPickupTime(listing.pickupEndTime)}</p>
                                {/* US31: allergen info on every card */}
                                <p className = "food-allergens">
                                    <i className = "bi bi-exclamation-triangle" aria-hidden="true"></i>{" "}
                                    {describeAllergens(listing)}
                                </p>
                                <button
                                type = "button"
                                className = "request-food-button"
                                onClick = {() => {
                                    setSelectedListing(listing);
                                    setRequestMethod("pickup");
                                }}>Request Food
                                </button>
                            </div>
                        </div>
                    ))}
                </div>

                        {listings.length === 0 && (
                            <p>Currently no available food.</p>
                        )}
            </section>
{/*Request Food Window */}

            {selectedListing && (
                <div
                className = "request-window-overlay"
                onClick = {() => setSelectedListing(null)}>
{/*Request heading and close button*/}
                    <div
                    className = "request-window"
                    onClick = {(e) => e.stopPropagation()}>
                        <button
                        type = "button"
                        className = "close-request-window"
                        onClick = {() => setSelectedListing(null)}> &times;
                        </button>

                        <h2>Request Food</h2>
                        <p className = "request-subtitle">Review your food request</p>

                        {selectedListing.image && (
                            <img
                            src = {selectedListing.image} alt = {selectedListing.foodName} className = "request-window-image"/> 
                        )}
{/*Sected food information and pickup/delivery options */}

                        <div className = "request-food-summary">
                            <h3>{selectedListing.foodName}</h3>
                            <p>{selectedListing.description}</p>
                            <p>Available Quantity: {selectedListing.quantity}</p>
                            <p>Pickup Start: {formatPickupTime(selectedListing.pickupStartTime)}</p>
                            <p>Pickup End: {formatPickupTime(selectedListing.pickupEndTime)}</p>
                        </div>

{/* US31: Food safety information */}
                        <div className = "food-safety-info" aria-labelledby = "food-safety-title">
                            <h4 id = "food-safety-title">Food Safety</h4>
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
                            type = "button"
                            className = {requestMethod === "pickup" ? "selected" : ""}
                            onClick={() => setRequestMethod("pickup")}>Pickup
                            </button>

                            <button
                            type = "button"
                            disabled
                            title = "Delivery eligibility needs to be verified">Free Delivery
                            </button> 
                        </div>

                        <p className = "delivery-note">Free delivery is available to eligible verified recipients.</p> 
{/*Confirm food request and cancellation note */}
                        <div className = "request-total">
                            <span>Total</span>
                            <strong>FREE</strong>
                        </div>

                        <button
                        type = "button"
                        className = "confirm-request-button"
                        disabled>Confirm Food Request  
                        </button>

                        <p className = "request-cancel-note">You can cancel an eligible request later.</p>
                    </div>
                </div>
            )}
        </main>
    );
}