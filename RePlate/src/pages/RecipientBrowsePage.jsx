import { useState } from "react";
import "./RecipientBrowsePage.css"; 

// Sample food litings

const listings = [
    {
        foodName: "Fresh Vegetables",
        quantity: 20,
        description: "Fresh assorted vegetables",
        pickupStartTime: "2026-11-09T12:00",
        pickupEndTime: "2026-11-09T15:00",
    },
    {
        foodName: "Bread",
        quantity: 10,
        description: "Freshly baked bread",
        pickupStartTime: "2026-11-09T12:00",
        pickupEndTime: "2026-11-09T15:00",
    },
];

// Display the available food listings for recipients to browse and pick up.

export default function RecipientBrowsePage() {
    const [location, setLocation] = useState("");
    const [showLocationInput, setShowLocationInput] = useState(false);
    const [newLocation, setNewLocation] = useState("");

    // Top section
    return (
        <main className="recipient-browse-page">
            <nav className="recipient-navbar">
                <div className="replate-logo"> <span>Re</span><span>Plate</span> </div>
            </nav>
        </main>
    );
}
        