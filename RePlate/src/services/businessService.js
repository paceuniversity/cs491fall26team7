import {
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { db } from "../firebase";
import {
  composeAddressLine,
  hasCoordinates,
  listingPickupSnapshot,
  normalizeStoredLocation,
} from "../domain/businessLocation";
import { buildRelistPayload, validateRelistWindow } from "../domain/relisting";

export async function saveBusinessLocation(uid, location, { businessName } = {}) {
  // Accepted so callers can reuse one options object for this call and for
  // updateListingsPickupSnapshot; the profile already stores businessName, so
  // this write intentionally leaves it untouched.
  void businessName;

  if (!uid) {
    throw new Error("A signed-in business is required.");
  }

  const normalized = normalizeStoredLocation(location);
  if (!normalized) {
    throw new Error("A business address is required.");
  }

  const coordinates = hasCoordinates(normalized);
  const formattedAddress =
    normalized.formattedAddress || composeAddressLine(normalized);

  const storedLocation = {
    formattedAddress,
    street: normalized.street,
    unit: normalized.unit,
    city: normalized.city,
    state: normalized.state,
    zip: normalized.zip,
    latitude: coordinates ? normalized.latitude : null,
    longitude: coordinates ? normalized.longitude : null,
    source: coordinates ? "geocoded" : "manual",
  };

  // merge keeps the existing profile document (role, businessName, phone...)
  // so older accounts without location fields are upgraded in place.
  await setDoc(
    doc(db, "users", uid),
    {
      location: storedLocation,
      address: formattedAddress,
      locationUpdatedAt: serverTimestamp(),
    },
    { merge: true },
  );

  return storedLocation;
}

export async function updateListingsPickupSnapshot(
  uid,
  listingIds,
  location,
  businessName,
) {
  if (!uid || !Array.isArray(listingIds) || listingIds.length === 0) return 0;

  // Callers pass only their own listing ids (already filtered by businessId),
  // so a business can never update another business's listings.
  const snapshot = listingPickupSnapshot(location, businessName);
  if (Object.keys(snapshot).length === 0) return 0;

  const batch = writeBatch(db);
  listingIds.forEach((listingId) => {
    batch.update(doc(db, "foodListings", listingId), {
      ...snapshot,
      updatedAt: serverTimestamp(),
    });
  });

  await batch.commit();
  return listingIds.length;
}

export async function relistListing(
  listingId,
  { pickupStartTime, pickupEndTime, ...editable } = {},
  { now = new Date(), listing = null } = {},
) {
  if (!listingId) {
    throw new Error("A listing id is required to relist.");
  }

  const pickupWindow = { pickupStartTime, pickupEndTime };
  const validation = validateRelistWindow(pickupWindow, now);
  if (!validation.valid) {
    const error = new Error(validation.message);
    error.details = validation;
    throw error;
  }

  // With the original listing supplied, only genuine edits reach the write.
  // Without it there is nothing to compare against, so undefined values are
  // still dropped and everything else the caller passed is written.
  const payload = buildRelistPayload(listing, pickupWindow, editable);

  // Same document, new window: updateDoc never creates a duplicate listing.
  await updateDoc(doc(db, "foodListings", listingId), {
    ...payload,
    updatedAt: serverTimestamp(),
  });

  return { id: listingId, ...payload };
}
