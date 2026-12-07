// US31: food safety information for food listings.

// The 9 major food allergens (FDA list)
export const ALLERGENS = [
    "Milk",
    "Eggs",
    "Fish",
    "Shellfish",
    "Tree nuts",
    "Peanuts",
    "Wheat",
    "Soy",
    "Sesame",
  ];
  
  // Empty safety fields for a new listing form
  export const EMPTY_FOOD_SAFETY = {
    allergens: [],
    noAllergens: false,
    preparedDate: "",
    handlingNotes: "",
  };
  
  // Checks the safety fields before a listing is saved.
  // Returns an object of error messages (empty if everything is OK).
  export function validateFoodSafety(safety) {
    const errors = {};
  
    if (!safety.noAllergens && safety.allergens.length === 0) {
      errors.allergens =
        "Select the allergens this food contains, or check 'No major allergens'.";
    }
  
    if (safety.preparedDate) {
      const today = new Date().toISOString().slice(0, 10);
      if (safety.preparedDate > today) {
        errors.preparedDate = "The prepared date can't be in the future.";
      }
    }
  
    if (safety.handlingNotes.length > 200) {
      errors.handlingNotes = "Please keep handling notes under 200 characters.";
    }
  
    return errors;
  }
  
  // Text shown to recipients, e.g. "Contains: Milk, Wheat"
  export function describeAllergens(listing) {
    if (listing?.noAllergens) return "No major allergens";
    if (listing?.allergens?.length) return `Contains: ${listing.allergens.join(", ")}`;
    return "Allergen information not provided";
  }