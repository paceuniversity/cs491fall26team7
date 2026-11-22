import {useState, useEffect, useRef} from "react";
import { auth, db } from "../firebase";
import {collection, query, where, onSnapshot } from "firebase/firestore";
import {onAuthStateChanged } from "firebase/auth";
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
 

export default function RecipientBrowsePage() {
    const [deliveryMode, setDeliveryMode] = useState("pickup");
    const [location, setLocation] = useState("");
    const [showLocationInput, setShowLocationInput] = useState(false);
    const [newLocation, setNewLocation] = useState("");
    const [searchText, setSearchText] = useState("");
    const [listings, setListings] = useState ([]);
    const [selectedListing, setSelectedListing] = useState(null);
    const [requestMethod, setRequestMethod] = useState("pickup");
    const [selectedPlace, setSelectedPlace] = useState(null);
    const autocompleteContainerRef = useRef(null);
    const [addressSuggestions, setAddressSuggestions] = useState([]);

    const handleConfirmLocation = () => {
        if (!selectedPlace) return;

        setLocation(selectedPlace.formattedAddress);
        setShowLocationInput(false);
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
                    className = "location-button"
                    onClick = {() => setShowLocationInput(!showLocationInput)}>
                        <i className = "bi bi-geo-alt-fill"></i>
                        {location || "Set Location"}
                    </button>

                    {location && (
                        <button
                        type = "button"
                        className = "update-location-button"
                        onClick = {() => setShowLocationInput(true)}>Update Location
                        </button>
                    )}

                    {showLocationInput && (
                        <div className = "location-popup">
                            <h3>Set Your Location</h3>
                            <p>Enter your address to find food donations near you</p>
                            
                            <div className = "address-search">
                                <i className = "bi bi-search"></i> 

                                <input
                                type = "text"
                                placeholder = "Search for an address"
                                value = {newLocation}
                                onChange={(e) => setNewLocation(e.target.value)}
                                />
                            </div>
                            
                            <div className = "address-suggestions">
                                {addressSuggestions.map((place, index) => {
                                    const properties = place.properties;

                                    const streetAddress = [properties.housenumber, 
                                        properties.street].filter(Boolean).join(" ") || properties.name;

                                    const fullAddress = [streetAddress,
                                        properties.district || properties.suburb || properties.city, 
                                        properties.state,
                                        properties.postcode,
                                        properties.country].filter(Boolean).join(", ");
                                    return (
                                        <button
                                            type = "button"
                                            key = {index}
                                            className = "address-suggestion"
                                            onClick = {() => {
                                                const apartment = newLocation.match(/\b(?:apt|apartment|unit|#)\s*[\w-]+/i);

                                                setSelectedPlace ({
                                                    formattedAddress: apartment? `${fullAddress}, ${apartment[0]}` : fullAddress,
                                                    latitude: place.geometry.coordinates[1],
                                                    longitude:place.geometry.coordinates[0]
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
                                    <span>{selectedPlace.formattedAddress}</span>
                                </div>
                            )}

                            <button
                            type = "button"
                            className = "confirm-location-button"
                            disabled = {!selectedPlace}
                            onClick = {handleConfirmLocation}>Confirm Location 
                            </button>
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


