import {
    collection,
    doc,
    runTransaction,
    serverTimestamp,
  } from "firebase/firestore";
  import { normalizeRequestMethod, planFoodClaim } from "../domain/foodRequest";
  import { db } from "../firebase";
  
  export async function claimFoodListing({
    listingId,
    recipientId,
    method = "pickup",
  }) {
    const requestMethod = normalizeRequestMethod(method);
    if (!listingId) throw new Error("Choose a food listing first.");
  
    const listingReference = doc(db, "foodListings", listingId);
    const requestReference = doc(collection(db, "foodRequests"));
  
    return runTransaction(db, async (transaction) => {
      const listingSnapshot = await transaction.get(listingReference);
      if (!listingSnapshot.exists()) {
        throw new Error("This food is no longer available.");
      }
  
      const listing = listingSnapshot.data();
      const claim = planFoodClaim(listing, recipientId);
  
      transaction.update(listingReference, {
        ...claim,
        updatedAt: serverTimestamp(),
      });
      transaction.set(requestReference, {
        listingId,
        recipientId,
        businessId: listing.businessId ?? "",
        foodName: listing.foodName ?? "",
        quantity: 1,
        method: requestMethod,
        status: "requested",
        createdAt: serverTimestamp(),
      });
  
      return {
        requestId: requestReference.id,
        foodName: listing.foodName ?? "This food",
        quantityRemaining: claim.quantity,
        status: claim.status,
      };
    });
  }