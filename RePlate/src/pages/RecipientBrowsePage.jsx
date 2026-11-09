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

    return (
        <main className="recipient-browse">
            <h1>Available Food</h1>

            <div className="browse-search-container">

                <button 
                className="set-location"
                onClick={() => setShowLocationInput(true)} >

                <i className="bi bi-geo-alt"></i> 
                
                Set Location
            </button>

            <div className="browse-search">

                <i className="bi bi-search"></i>
                <input
                    type="text"
                    placeholder="Search available food, resturants, or categories..."
                />
                </div>
            </div>

            

            {showLocationInput && (
                <div>
                    <input
                        type="text"
                        placeholder="Enter your location..."
                        value={newLocation}
                        onChange={(e) => setNewLocation(e.target.value)}
                    />
                </div>
            )}
            
            
        
            <div className="browse-layout">

                <aside className="filter-sidebar">
                    <h2>
                        <i className="bi bi-funnel"></i> Filter
                    </h2>

                    <h3>Food Category</h3>
                    <label><input type="checkbox" value="prepared-meals" /> Prepared Meals</label>
                    <label><input type="checkbox" value="fresh-produce" /> Fresh Produce</label>
                    <label><input type="checkbox" value="baked-items" /> Baked Items</label>
                    <label><input type="checkbox" value="dairy-products" /> Dairy Products</label>
                    <label><input type="checkbox" value="beverages" /> Beverages</label>
                    <label><input type="checkbox" value="packaged-foods" /> Packaged Foods</label>
                    <label><input type="checkbox" value="frozen-foods" /> Frozen Foods</label>

                    <h3>Dietary Requirements</h3>
                    <label><input type="checkbox" value="vegetarian" /> Vegetarian</label>
                    <label><input type="checkbox" value="vegan" /> Vegan</label>
                    <label><input type="checkbox" value="gluten-free" /> Gluten-Free</label>
                    <label><input type="checkbox" value="dairy-free" /> Dairy-Free</label>
                    <label><input type="checkbox" value="nut-free" /> Nut-Free</label>
                    <label><input type="checkbox" value="halal" /> Halal</label>
                    <label><input type="checkbox" value="kosher" /> Kosher</label>

                    <h3>Delivery Options</h3>
                    <label><input type="checkbox" value="delivery" /> Delivery available only</label>
                </aside>

            <section className="food-listings">
                

                {listings.map((listing, index) => (
                    <div className="food-card" key={index}>
                        <h2>{listing.foodName}</h2>
                        <p>Quantity: {listing.quantity}</p>
                        <p>Description: {listing.description}</p>
                        <p>
                            Pickup Time: {listing.pickupStartTime} -{" "}
                            {listing.pickupEndTime}
                        </p>
                    </div>
                ))}
            </section>

        </div>

        </main>
    );
}


            