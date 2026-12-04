//User story 15: As a business, I want to publish available surplus food listinfs so that eligible recipients can request food before it goes to waste.
//User story 16: As a business, I want to update or remove my food listings so that recipients only see food that is available.
//User story 31: As a business, I want to provide food safety information so that recipients understand allergens and handling details.
import { useEffect, useState } from "react";
import { auth, db } from "../firebase";
import {collection,addDoc,onSnapshot, query, where, updateDoc, deleteDoc, doc, serverTimestamp} from "firebase/firestore";
import {
  ALLERGENS,
  EMPTY_FOOD_SAFETY,
  validateFoodSafety,
  describeAllergens,
} from "../services/foodSafety";
import "./BusinessDashboard.css";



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
//Prepare food image 



//Adding a new food listing form with validation and displaying the current listings.
export default function BusinessDashboard() {
  const [form, setForm] = useState({
    foodName: "",
    quantity: "",
    description: "",
    pickupStartTime: "",
    pickupEndTime: "",
  });

  // US31: food safety fields (allergens, prepared date, handling notes)
  const [safety, setSafety] = useState({ ...EMPTY_FOOD_SAFETY });

  const [errors, setErrors] = useState({});
  const [image, setImage] = useState(null); 
  const [imagePreview, setImagePreview] = useState("");
  const [imageData, setImageData] = useState("");
  const [listings, setListings] = useState([]);
  const [editIndex, setEditIndex] = useState(null);
  const [showForm, setShowForm] = useState(false);
  
  
  useEffect(() => { const user = auth.currentUser;
    if (!user) return;

    const q = query (collection(db, "foodListings"), where("businessId", "==", user.uid));

    return onSnapshot(q, (snapshot) => {const foodListings = snapshot.docs.map((doc) => ({id: doc.id, ...doc.data()
    }));

    setListings(foodListings);
  });
}, []);

  function handleChange(e) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  // US31: food safety field handlers
  function handleSafetyChange(e) {
    setSafety({ ...safety, [e.target.name]: e.target.value });
  }

  function toggleAllergen(allergen) {
    const allergens = safety.allergens.includes(allergen)
      ? safety.allergens.filter((a) => a !== allergen)
      : [...safety.allergens, allergen];
    setSafety({ ...safety, allergens });
  }

  function toggleNoAllergens(e) {
    // "No major allergens" clears any selected allergens
    setSafety({ ...safety, noAllergens: e.target.checked, allergens: [] });
  }

  function handleImageChange(e) {
    const file = e.target.files[0];

    if(file) {
      setImage(file);
      setImagePreview(URL.createObjectURL(file));

      const reader = new FileReader();

      reader.onloadend = () => {
        if (reader.result.length > 900000) {
          alert("This photo is too large. Please choose a smaller image.");
          setImage(null);
          setImagePreview("");
          setImageData("");
          return;
        }
        setImageData(reader.result);
      };
      reader.readAsDataURL(file);
    }
  }
  // Allows the user to add a new food listing or update an existing one, with validation.
  async function handleSubmit(e) {
    e.preventDefault();
    const newErrors = { ...validate(form), ...validateFoodSafety(safety) };
    setErrors(newErrors);

    // US31: safety information saved with every listing
    const safetyFields = {
      allergens: safety.allergens,
      noAllergens: safety.noAllergens,
      preparedDate: safety.preparedDate,
      handlingNotes: safety.handlingNotes.trim(),
    };

    if (Object.keys(newErrors).length === 0) {
      try {
        if (editIndex === null) {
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
            createdAt: serverTimestamp()
          });
    } else {
      const listing = listings[editIndex];
      await updateDoc(doc(db, "foodListings", listing.id), {
        foodName: form.foodName,
        quantity: Number(form.quantity),
        description: form.description,
        pickupStartTime: form.pickupStartTime,
        pickupEndTime: form.pickupEndTime,
        ...safetyFields,
        image: imageData,
        updatedAt: serverTimestamp()
      });
    }
        setForm({
          foodName: "", quantity: "", description: "", pickupStartTime: "", pickupEndTime: "",
        });
        setSafety({ ...EMPTY_FOOD_SAFETY });

        setImage(null);
        setImagePreview("");
        setImageData("");
        setEditIndex(null);
        setShowForm(false);

      } catch (error) {
        console.error("Can't add food listing:", error);
      }
    }
  }

  // Allows the user to edit an existing food listing.
  function handleEdit(listing, index) {
    setForm({
      foodName: listing.foodName,
      quantity: listing.quantity,
      description: listing.description,
      pickupStartTime: listing.pickupStartTime,
      pickupEndTime: listing.pickupEndTime,
    });

    // US31: load existing safety info (older listings may not have it)
    setSafety({
      allergens: listing.allergens || [],
      noAllergens: listing.noAllergens || false,
      preparedDate: listing.preparedDate || "",
      handlingNotes: listing.handlingNotes || "",
    });

    setImagePreview(listing.image || "");
    setImageData(listing.image || "");
    setEditIndex(index);
    setErrors({});
    setShowForm(true);
  }

  // Allows the user to remove an existing food listing.
  async function handleRemove(index) {
    const listing = listings[index];

    if (window.confirm("Are you sure you want to remove this listing?")) {
      try {
        await deleteDoc(doc(db, "foodListings", listing.id));
        console.log("Food listing was successfully removed.");
      } catch (error) {
        console.error("Error deleting listing: ", error);
      }
    }
  }

  // Displays error messages.
  function errorFor(field) {
    if (!errors[field]) return null;
    return (
      <p id={`${field}-error`} className="error" role="alert">
        {errors[field]}
      </p>
    );
  }

  
  return (
    <main className = "FoodListingForm">
      {/*Dashboard heading and Add button */}
      <div className = "dashboard-header">
        <h1>Food Listing</h1>

        <button
          type = "button"
          onClick = {() => {
            setForm({foodName: "", quantity: "", description: "", pickupStartTime: "", pickupEndTime: "", });
            setSafety({ ...EMPTY_FOOD_SAFETY });
            
            setImagePreview("");
            setImageData("");
            setEditIndex(null);
            setErrors({});
            setShowForm(true);
          }} > + Add Food Listing
        </button>
      </div>

      {showForm && (
        <div className = "listing-popup">
          <div className = "popup-content">

            <div className = "popup-header">
              <h2>
                {editIndex === null ? "Add Food Listing" : "Edit Food Listing"}
              </h2>

              <button
                type = "button"
                onClick={() => setShowForm(false)} > Close
              </button>
            </div>

            <form onSubmit={handleSubmit}>

            <div className = "image-upload">
              <label htmlFor = "foodImage"> 
                {imagePreview && <img src = {imagePreview} alt = "Food preview" />}
                {! imagePreview && (
                  <>
                    <i className = "bi bi-image upload-icon"></i>
                    <p>Add Photo</p>
                    <small>Click to upload PNG or JPG</small>
                  </>
                )}
              </label>

              <input
                type = "file"
                id = "foodImage"
                accept = "image/png, image/jpeg"
                onChange = {handleImageChange}
                hidden
              />
            </div>

            <div>
              <label htmlFor = "foodName">Food Name:</label>
              <input
                type = "text"
                id = "foodName"
                name= "foodName"
                value = {form.foodName}
                onChange = {handleChange}
                aria-invalid = {!!errors.foodName}
                aria-describedby = "foodName-error"
              />
              {errorFor("foodName")}
            </div>

            <div>
              <label htmlFor="quantity">Quantity:</label>
              <input
                type="number"
                id="quantity"
                name="quantity"
                value={form.quantity}
                onChange={handleChange}
                aria-invalid={!!errors.quantity}
                aria-describedby="quantity-error"
              />
              {errorFor("quantity")}
            </div>
            <div>
              <label htmlFor="description">Description:</label>
              <textarea
                id="description"
                name="description"
                value={form.description}
                onChange={handleChange}
                aria-invalid={!!errors.description}
                aria-describedby="description-error"
              />
              {errorFor("description")}
            </div>
            <div>
              <label htmlFor="pickupStartTime">Pickup Start Time:</label>
              <input
                type="datetime-local"
                id="pickupStartTime"
                name="pickupStartTime"
                value={form.pickupStartTime}
                onChange={handleChange}
                aria-invalid={!!errors.pickupStartTime}
                aria-describedby="pickupStartTime-error"
              />
              {errorFor("pickupStartTime")}
            </div>
            <div>
              <label htmlFor="pickupEndTime">Pickup End Time:</label>
              <input
                type="datetime-local"
                id="pickupEndTime"
                name="pickupEndTime"
                value={form.pickupEndTime}
                onChange={handleChange}
                aria-invalid={!!errors.pickupEndTime}
                aria-describedby="pickupEndTime-error"
              />
              {errorFor("pickupEndTime")}
            </div>

            {/* US31: Food safety information */}
            <fieldset
              aria-describedby="allergens-error"
              style={{ border: "1px solid #dce7d9", borderRadius: "11px", padding: "12px 16px" }}
            >
              <legend>Allergens:</legend>

              <label style={{ display: "block", fontWeight: 600, marginBottom: "8px" }}>
                <input
                  type="checkbox"
                  checked={safety.noAllergens}
                  onChange={toggleNoAllergens}
                  style={{ width: "auto", marginRight: "8px" }}
                />
                No major allergens
              </label>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "6px" }}>
                {ALLERGENS.map((allergen) => (
                  <label key={allergen} style={{ fontWeight: 400 }}>
                    <input
                      type="checkbox"
                      checked={safety.allergens.includes(allergen)}
                      onChange={() => toggleAllergen(allergen)}
                      disabled={safety.noAllergens}
                      style={{ width: "auto", marginRight: "6px" }}
                    />
                    {allergen}
                  </label>
                ))}
              </div>
              {errorFor("allergens")}
            </fieldset>

            <div>
              <label htmlFor="preparedDate">Prepared Date (optional):</label>
              <input
                type="date"
                id="preparedDate"
                name="preparedDate"
                value={safety.preparedDate}
                onChange={handleSafetyChange}
                max={new Date().toISOString().slice(0, 10)}
                aria-invalid={!!errors.preparedDate}
                aria-describedby="preparedDate-error"
              />
              {errorFor("preparedDate")}
            </div>

            <div>
              <label htmlFor="handlingNotes">Handling Notes (optional):</label>
              <textarea
                id="handlingNotes"
                name="handlingNotes"
                placeholder="e.g. Keep refrigerated"
                value={safety.handlingNotes}
                onChange={handleSafetyChange}
                maxLength={200}
                aria-invalid={!!errors.handlingNotes}
                aria-describedby="handlingNotes-error"
              />
              {errorFor("handlingNotes")}
            </div>

            <button type="submit">
              {editIndex === null ? "Add Listing" : "Save Changes"}
            </button>
          </form>
        </div>
      </div>
    )}

      <div className = "current-listings-left">
        <h2>Current Listings</h2>

        <div className = "food-listing-card-left">
     
        {listings.map((foodListing, listingIndex) => (
        <div className = "food-listing-card" key={foodListing.id}>
          {foodListing.image && (
            <img
              src = {foodListing.image}
              className = "food-listing-image"
              alt = {foodListing.foodName} 
            />
          )}

          <div className = "food-listing-details">

            <h3 className = "food-listing-details">{foodListing.foodName}</h3>

            <p>Quantity: {foodListing.quantity}</p>

            <p>description: {foodListing.description}</p>

            <p>Pickup Start: {foodListing.pickupStartTime}</p>

            <p>Pickup End: {foodListing.pickupEndTime}</p>

            {/* US31: food safety info */}
            <p>{describeAllergens(foodListing)}</p>

            {foodListing.preparedDate && (
              <p>Prepared: {foodListing.preparedDate}</p>
            )}

            {foodListing.handlingNotes && (
              <p>Handling: {foodListing.handlingNotes}</p>
            )}

            <div className = "food-listing-buttons">
              <button 
                type = "button"
                onClick = {() => handleEdit(foodListing, listingIndex)}> Edit Listing
              </button>

              <button
                type = "button"
                onClick = {() => handleRemove(listingIndex)}> Delete Listing
                </button>
              </div>
            </div>
          </div>
          ))}
        </div>
      </div>
    </main>
  );
}