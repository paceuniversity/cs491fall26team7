import { useState, useEffect } from "react";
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
                    <button
                        type = "button"
                        className = "location-button"
                        onClick = {() => setShowLocationInput(!showLocationInput)}>
                        
                        <i className="bi bi-geo-alt-fill"></i> Set Location
                    </button>

{/* Search Bar */}
                <form className = "search-bar" onSubmit = {(e) => {
                    e.preventDefault();
                    console.log("Searching for:", searchText);
                }}>
                    <i className= "bi bi-search"></i>
                    <input type ="text" placeholder = "Search RePlate" value = {searchText} onChange = {(e) => setSearchText(e.target.value)}/>
                </form>  
            </nav>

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
                                    setSelctedLisiting(listing);
                                    setRequestedMethofd("pickup");
                                }} > Request Food
                                </button>
                            </div>
                        </div>
                    ))}
                </div>

                        {listings.length === 0 && (
                            <p>Currently no available food.</p>
                        )}
            </section>

        
        </main>
    );
}


