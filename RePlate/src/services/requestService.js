import {
  collection,
  doc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from "firebase/firestore";
import { db } from "../firebase";
import { DELIVERY_STATUS } from "../domain/delivery";
import { getListingPhase, PHASES } from "../domain/listingLifecycle";
import {
  REQUEST_METHOD,
  REQUEST_STATUS,
  buildRequestSnapshot,
  canBusinessAdvance,
  canRequestFood,
  canRequestFreeDelivery,
  recipientCanCancel,
  recipientEligibilityStatus,
  requestUnavailableReason,
  validateRequestQuantity,
} from "../domain/requests";
import { createNotification } from "../domain/notificationService";

const FOOD_REQUESTS_COLLECTION = "foodRequests";
const FOOD_LISTINGS_COLLECTION = "foodListings";
const DELIVERY_REQUESTS_COLLECTION = "deliveryRequests";

// Timestamps, strings, numbers and Dates all appear on request docs, so reduce
// them to milliseconds for sorting and treat anything unknown as oldest.
function toSortableTime(value) {
  if (value == null) return 0;
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (value instanceof Date) {
    const time = value.getTime();
    return Number.isFinite(time) ? time : 0;
  }
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof value.toMillis === "function") {
    const millis = value.toMillis();
    return Number.isFinite(millis) ? millis : 0;
  }
  if (typeof value.seconds === "number") {
    return Number.isFinite(value.seconds) ? value.seconds * 1000 : 0;
  }
  return 0;
}

function sortNewestFirst(requests) {
  return [...requests].sort(
    (first, second) =>
      toSortableTime(second.createdAt) - toSortableTime(first.createdAt),
  );
}

function errorWith(message, details) {
  const error = new Error(message);
  if (details !== undefined) error.details = details;
  return error;
}

async function notifyQuietly(recipientId, requestId, status, options) {
  try {
    await (options
      ? createNotification(recipientId, requestId, status, options)
      : createNotification(recipientId, requestId, status));
  } catch {
    // A missing notification must never fail the request transition itself.
  }
}

// Exported so the canonical delivery shape can be asserted directly: the
// fallbacks below are not reachable through the transaction that writes it.
export function deliveryDocumentFor(requestId, request) {
  const document = {
    status: DELIVERY_STATUS.AVAILABLE,
    volunteerId: null,
    requestId,
    recipientId: request.recipientId ?? "",
    recipientName: request.recipientName ?? "",
    foodSummary: request.foodName ?? "",
    quantity: Number(request.quantity) || 0,
    businessName: request.businessName ?? "",
    // The business link keeps its own deliveries a single equality filter away.
    businessId: request.businessId ?? "",
    pickupAddress: request.pickupAddress ?? "",
    pickupArea: request.pickupArea ?? "",
    deliveryAddress: request.deliveryAddress ?? "",
    deliveryArea: request.deliveryArea ?? "",
    pickupWindowStart: request.pickupStartTime ?? "",
    pickupWindowEnd: request.pickupEndTime ?? "",
    description: request.description ?? "",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (request.pickupLocation && typeof request.pickupLocation === "object") {
    document.pickupLocation = { ...request.pickupLocation };
  }
  if (request.deliveryLocation && typeof request.deliveryLocation === "object") {
    document.deliveryLocation = { ...request.deliveryLocation };
  }

  // Volunteers see the same photo the recipient does; requests created before
  // the image field existed simply carry none.
  const image = typeof request.image === "string" ? request.image.trim() : "";
  if (image) document.image = image;

  return document;
}

// Creates one request document and reserves the servings in a single
// transaction. The client keys its submit button off an in-flight flag, and the
// re-read below is the authoritative guard against double submissions and
// concurrent overselling.
export async function createFoodRequest(
  { profile, listing, quantity, method, deliveryAddress } = {},
  { now = new Date() } = {},
) {
  if (!profile?.uid) {
    throw errorWith("You must be signed in to request food.");
  }
  if (!listing?.id) {
    throw errorWith("Choose a listing to request.");
  }

  const requestMethod = method ?? REQUEST_METHOD.PICKUP;
  if (!Object.values(REQUEST_METHOD).includes(requestMethod)) {
    throw errorWith("Choose pickup or free delivery.");
  }
  // Requesting food is a verified-recipient privilege for every method, so this
  // runs before the transaction and before any delivery-specific check.
  if (!canRequestFood(profile)) {
    throw errorWith(requestUnavailableReason(profile), {
      eligibilityStatus: recipientEligibilityStatus(profile),
    });
  }
  if (requestMethod === REQUEST_METHOD.DELIVERY) {
    if (!canRequestFreeDelivery(profile)) {
      throw errorWith("Free delivery is only available to verified recipients.", {
        eligibilityStatus: recipientEligibilityStatus(profile),
      });
    }
    // A delivery must have somewhere to go, and the client stores the address on
    // the request snapshot, so refuse before the transaction when it is missing.
    const typedAddress =
      typeof deliveryAddress === "string" ? deliveryAddress.trim() : "";
    const savedAddress =
      typeof profile?.location?.formattedAddress === "string"
        ? profile.location.formattedAddress.trim()
        : "";
    if (!typedAddress && !savedAddress) {
      throw errorWith("Add a delivery address before requesting free delivery.", {
        code: "address-missing",
      });
    }
  }

  const beforeCheck = validateRequestQuantity(quantity, listing.quantity);
  if (!beforeCheck.valid) {
    throw errorWith(beforeCheck.message, beforeCheck);
  }
  const requested = Number(quantity);

  const listingRef = doc(db, FOOD_LISTINGS_COLLECTION, listing.id);
  const requestRef = doc(collection(db, FOOD_REQUESTS_COLLECTION));

  return runTransaction(db, async (transaction) => {
    const listingSnapshot = await transaction.get(listingRef);
    if (!listingSnapshot.exists()) {
      throw errorWith("This listing is no longer available.");
    }

    const data = listingSnapshot.data();
    if (data.status !== "available") {
      throw errorWith("This listing is no longer available.");
    }

    const listingWithId = { id: listingSnapshot.id, ...data };
    if (getListingPhase(listingWithId, now) === PHASES.EXPIRED) {
      throw errorWith("The pickup window for this listing has ended.");
    }

    const freshCheck = validateRequestQuantity(
      requested,
      Number(data.quantity) || 0,
    );
    if (!freshCheck.valid) {
      throw errorWith(freshCheck.message, freshCheck);
    }

    const remaining = (Number(data.quantity) || 0) - requested;

    // Security rules cannot see the listing and the request in one document, so
    // the listing names the request that justified this decrement in
    // lastReservationId. Cancellation names it in lastRestorationId the same
    // way. Both links are required so rules can prove a quantity change belongs
    // to that exact request, and no client can inflate stock without a
    // cancellable request of the same quantity.
    transaction.update(listingRef, {
      quantity: remaining,
      updatedAt: serverTimestamp(),
      lastReservationId: requestRef.id,
    });

    const snapshot = buildRequestSnapshot(listingWithId, {
      quantity: requested,
      method: requestMethod,
      profile,
      deliveryAddress,
      now,
    });

    transaction.set(requestRef, {
      ...snapshot,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return { id: requestRef.id, ...snapshot };
  });
}

function subscribeToRequests(field, value, onNext, onError) {
  if (!value) return () => {};

  const requestsQuery = query(
    collection(db, FOOD_REQUESTS_COLLECTION),
    where(field, "==", value),
  );

  return onSnapshot(
    requestsQuery,
    (snapshot) =>
      onNext(
        sortNewestFirst(
          snapshot.docs.map((requestDocument) => ({
            id: requestDocument.id,
            ...requestDocument.data(),
          })),
        ),
      ),
    onError,
  );
}

export function subscribeRecipientRequests(recipientId, onNext, onError) {
  return subscribeToRequests("recipientId", recipientId, onNext, onError);
}

export function subscribeBusinessRequests(businessId, onNext, onError) {
  return subscribeToRequests("businessId", businessId, onNext, onError);
}

function requireDecision(decision) {
  if (
    decision !== REQUEST_STATUS.ACCEPTED &&
    decision !== REQUEST_STATUS.DECLINED
  ) {
    throw errorWith("Choose accept or decline.");
  }
}

async function withRequestTransaction(requestId, businessId, mutate) {
  if (!requestId || !businessId) {
    throw errorWith("A request and business are required.");
  }

  const requestRef = doc(db, FOOD_REQUESTS_COLLECTION, requestId);

  return runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(requestRef);
    if (!snapshot.exists()) {
      throw errorWith("This request no longer exists.");
    }

    const request = { id: snapshot.id, ...snapshot.data() };
    if (request.businessId !== businessId) {
      throw errorWith("This request belongs to another business.");
    }

    return mutate(transaction, requestRef, request);
  });
}

export async function respondToRequest(requestId, businessId, decision) {
  requireDecision(decision);

  const updated = await withRequestTransaction(
    requestId,
    businessId,
    (transaction, requestRef, request) => {
      if (request.status !== REQUEST_STATUS.PENDING) {
        throw errorWith("This request has already been handled.");
      }

      transaction.update(requestRef, {
        status: decision,
        respondedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return { ...request, status: decision };
    },
  );

  await notifyQuietly(updated.recipientId, requestId, decision);

  return updated;
}

export async function advanceBusinessStatus(requestId, businessId, nextStatus) {
  let deliveryId = "";
  const updated = await withRequestTransaction(
    requestId,
    businessId,
    (transaction, requestRef, request) => {
      if (!canBusinessAdvance(request.status, nextStatus)) {
        throw errorWith("This request cannot move to that status.");
      }

      const isDelivery = request.method === REQUEST_METHOD.DELIVERY;
      const nextRequestStatus =
        nextStatus === REQUEST_STATUS.READY && isDelivery
          ? REQUEST_STATUS.AWAITING_VOLUNTEER
          : nextStatus;

      const update = {
        status: nextRequestStatus,
        updatedAt: serverTimestamp(),
      };
      if (nextStatus === REQUEST_STATUS.PREPARING) {
        update.preparingAt = serverTimestamp();
      }
      if (nextStatus === REQUEST_STATUS.READY) {
        update.readyAt = serverTimestamp();
      }

      transaction.update(requestRef, update);

      if (nextStatus === REQUEST_STATUS.READY && isDelivery) {
        const deliveryRef = doc(collection(db, DELIVERY_REQUESTS_COLLECTION));
        transaction.set(deliveryRef, deliveryDocumentFor(requestId, request));
        deliveryId = deliveryRef.id;
      }

      return { ...request, status: nextRequestStatus };
    },
  );

  // Awaiting a volunteer is the one status a business can land on twice, so it
  // carries a fixed document id that makes the write idempotent.
  const notifyOptions =
    updated.status === REQUEST_STATUS.AWAITING_VOLUNTEER
      ? { dedupeKey: `${requestId}_awaiting_volunteer` }
      : undefined;
  await notifyQuietly(
    updated.recipientId,
    requestId,
    updated.status,
    notifyOptions,
  );

  return deliveryId ? { ...updated, deliveryId } : updated;
}

export async function completePickupRequest(requestId, businessId) {
  const updated = await withRequestTransaction(
    requestId,
    businessId,
    (transaction, requestRef, request) => {
      if (
        request.status !== REQUEST_STATUS.READY ||
        request.method !== REQUEST_METHOD.PICKUP
      ) {
        throw errorWith("Only a ready pickup request can be completed.");
      }

      transaction.update(requestRef, {
        status: REQUEST_STATUS.COMPLETED,
        completedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return { ...request, status: REQUEST_STATUS.COMPLETED };
    },
  );

  await notifyQuietly(updated.recipientId, requestId, updated.status);

  return updated;
}

export async function cancelRequest(requestId, recipientId) {
  if (!requestId || !recipientId) {
    throw errorWith("A request and recipient are required.");
  }

  const requestRef = doc(db, FOOD_REQUESTS_COLLECTION, requestId);

  const updated = await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(requestRef);
    if (!snapshot.exists()) {
      throw errorWith("This request no longer exists.");
    }

    const request = { id: snapshot.id, ...snapshot.data() };
    if (request.recipientId !== recipientId) {
      throw errorWith("This request belongs to another recipient.");
    }
    if (!recipientCanCancel(request.status)) {
      throw errorWith("This request can no longer be cancelled.");
    }

    // Reserved stock goes back to the listing, and the listing names this
    // request in lastRestorationId. Rules pair that with the cancellation in
    // the same commit, so a restore is only accepted when an identical
    // cancellable request of the same quantity exists; no client can inflate
    // stock on its own. The pairing is mandatory, so a listing that no longer
    // exists makes the cancellation impossible rather than silently skipping.
    if (request.listingId) {
      const listingRef = doc(db, FOOD_LISTINGS_COLLECTION, request.listingId);
      const listingSnapshot = await transaction.get(listingRef);
      if (!listingSnapshot.exists()) {
        throw errorWith(
          "This listing is no longer available, so this request can't be cancelled.",
          { code: "listing-missing" },
        );
      }

      transaction.update(listingRef, {
        quantity:
          (Number(listingSnapshot.data().quantity) || 0) +
          Number(request.quantity),
        updatedAt: serverTimestamp(),
        lastRestorationId: requestId,
      });
    }

    transaction.update(requestRef, {
      status: REQUEST_STATUS.CANCELLED,
      cancelledAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return { ...request, id: requestId, status: REQUEST_STATUS.CANCELLED };
  });

  await notifyQuietly(updated.recipientId, requestId, REQUEST_STATUS.CANCELLED);

  return updated;
}
