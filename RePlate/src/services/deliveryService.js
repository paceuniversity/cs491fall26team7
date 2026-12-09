import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from "firebase/firestore";
import { db } from "../firebase";
import {
  DELIVERY_STATUS,
  getNextDeliveryStatus,
  isDeliveryNearVolunteer,
  sortByPickupTime,
} from "../domain/delivery";
import { VOLUNTEER_SYNC } from "../domain/requests";

const DELIVERY_REQUESTS_COLLECTION = "deliveryRequests";
const FOOD_REQUESTS_COLLECTION = "foodRequests";

export async function getAvailableDeliveryOpportunities(volunteerArea = "") {
  const availableQuery = query(
    collection(db, DELIVERY_REQUESTS_COLLECTION),
    where("status", "==", DELIVERY_STATUS.AVAILABLE),
  );
  const snapshot = await getDocs(availableQuery);

  const deliveries = snapshot.docs.map((deliveryDocument) => ({
    id: deliveryDocument.id,
    ...deliveryDocument.data(),
  }));

  return sortByPickupTime(
    deliveries.filter((delivery) =>
      isDeliveryNearVolunteer(delivery, volunteerArea),
    ),
  );
}

export async function acceptDeliveryRequest(deliveryId, volunteerId, options = {}) {
  if (!deliveryId || !volunteerId) {
    throw new Error("A delivery and volunteer are required.");
  }

  // Accepts either a plain name or { volunteerName }, so existing callers keep
  // working while the display name can travel with the assignment.
  const volunteerName =
    typeof options === "string"
      ? options.trim()
      : typeof options?.volunteerName === "string"
        ? options.volunteerName.trim()
        : "";

  const deliveryReference = doc(db, DELIVERY_REQUESTS_COLLECTION, deliveryId);

  return runTransaction(db, async (transaction) => {
    const deliverySnapshot = await transaction.get(deliveryReference);
    if (!deliverySnapshot.exists()) {
      throw new Error("This delivery request no longer exists.");
    }

    const delivery = deliverySnapshot.data();
    if (delivery.status !== DELIVERY_STATUS.AVAILABLE) {
      throw new Error("This delivery has already been accepted.");
    }

    // The parent food request, when there is one, follows the delivery status.
    // It also names this delivery document so a rule can verify the volunteer
    // was assigned the delivery that moved the request forward.
    const requestReference = delivery.requestId
      ? doc(db, FOOD_REQUESTS_COLLECTION, delivery.requestId)
      : null;
    const requestSnapshot = requestReference
      ? await transaction.get(requestReference)
      : null;

    transaction.update(deliveryReference, {
      status: DELIVERY_STATUS.ACCEPTED,
      volunteerId,
      volunteerName,
      acceptedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (requestReference && requestSnapshot?.exists()) {
      transaction.update(requestReference, {
        status: VOLUNTEER_SYNC[DELIVERY_STATUS.ACCEPTED],
        volunteerId,
        volunteerName,
        deliveryRequestId: deliveryId,
        updatedAt: serverTimestamp(),
      });
    }

    return {
      id: deliverySnapshot.id,
      ...delivery,
      status: DELIVERY_STATUS.ACCEPTED,
      volunteerId,
      volunteerName,
    };
  });
}

const SHAREABLE_STATUSES = Object.freeze([
  DELIVERY_STATUS.ACCEPTED,
  DELIVERY_STATUS.PICKED_UP,
]);

// Shares the volunteer's real device position while a delivery is in progress.
// Never called before the volunteer opts in, and never with invented values.
export async function shareVolunteerLocation(
  deliveryId,
  volunteerId,
  { latitude, longitude } = {},
) {
  if (!deliveryId || !volunteerId) {
    throw new Error("A delivery and volunteer are required.");
  }
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw new Error("A valid location is required.");
  }

  const deliveryReference = doc(db, DELIVERY_REQUESTS_COLLECTION, deliveryId);

  return runTransaction(db, async (transaction) => {
    const deliverySnapshot = await transaction.get(deliveryReference);
    if (!deliverySnapshot.exists()) {
      throw new Error("This delivery request no longer exists.");
    }

    const delivery = deliverySnapshot.data();
    if (delivery.volunteerId !== volunteerId) {
      throw new Error("Only the assigned volunteer can share this location.");
    }
    if (!SHAREABLE_STATUSES.includes(delivery.status)) {
      throw new Error("This delivery is not in progress.");
    }

    const volunteerLocation = { latitude, longitude, updatedAt: serverTimestamp() };

    transaction.update(deliveryReference, {
      volunteerLocation,
      updatedAt: serverTimestamp(),
    });

    const requestReference = delivery.requestId
      ? doc(db, FOOD_REQUESTS_COLLECTION, delivery.requestId)
      : null;
    const requestSnapshot = requestReference
      ? await transaction.get(requestReference)
      : null;

    if (requestReference && requestSnapshot?.exists()) {
      transaction.update(requestReference, {
        volunteerLocation,
        updatedAt: serverTimestamp(),
      });
    }

    return { id: deliverySnapshot.id, ...delivery, volunteerLocation };
  });
}

export async function getAssignedDeliveries(volunteerId) {
  if (!volunteerId) return [];

  const assignedQuery = query(
    collection(db, DELIVERY_REQUESTS_COLLECTION),
    where("volunteerId", "==", volunteerId),
  );
  const snapshot = await getDocs(assignedQuery);

  return sortByPickupTime(
    snapshot.docs
      .map((deliveryDocument) => ({
        id: deliveryDocument.id,
        ...deliveryDocument.data(),
      }))
      .filter((delivery) =>
        [DELIVERY_STATUS.ACCEPTED, DELIVERY_STATUS.PICKED_UP].includes(
          delivery.status,
        ),
      ),
  );
}

export async function updateDeliveryStatus(
  deliveryId,
  volunteerId,
  nextStatus,
) {
  if (!deliveryId || !volunteerId) {
    throw new Error("A delivery and volunteer are required.");
  }

  const deliveryReference = doc(db, DELIVERY_REQUESTS_COLLECTION, deliveryId);

  return runTransaction(db, async (transaction) => {
    const deliverySnapshot = await transaction.get(deliveryReference);
    if (!deliverySnapshot.exists()) {
      throw new Error("This delivery request no longer exists.");
    }

    const delivery = deliverySnapshot.data();
    if (delivery.volunteerId !== volunteerId) {
      throw new Error("Only the assigned volunteer can update this delivery.");
    }

    const expectedStatus = getNextDeliveryStatus(delivery.status);
    if (!expectedStatus || expectedStatus !== nextStatus) {
      throw new Error("This delivery status cannot be updated in that order.");
    }

    const statusTimestampField =
      nextStatus === DELIVERY_STATUS.PICKED_UP ? "pickedUpAt" : "deliveredAt";

    const requestReference = delivery.requestId
      ? doc(db, FOOD_REQUESTS_COLLECTION, delivery.requestId)
      : null;
    const requestSnapshot = requestReference
      ? await transaction.get(requestReference)
      : null;

    transaction.update(deliveryReference, {
      status: nextStatus,
      [statusTimestampField]: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (requestReference && requestSnapshot?.exists()) {
      // Same pairing as acceptance: the request names the delivery document so
      // rules can prove which assignment produced this status change.
      transaction.update(requestReference, {
        status: VOLUNTEER_SYNC[nextStatus],
        volunteerId,
        deliveryRequestId: deliveryId,
        updatedAt: serverTimestamp(),
      });
    }

    return {
      id: deliverySnapshot.id,
      ...delivery,
      status: nextStatus,
    };
  });
}

// Firestore Timestamps, Dates, ISO strings, numbers and nulls all show up in
// delivery docs, so reduce them to milliseconds and treat anything unknown as 0.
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

function compareNewestFirst(first, second) {
  const firstTimes = [
    toSortableTime(first.deliveredAt),
    toSortableTime(first.updatedAt),
    toSortableTime(first.pickupWindowStart),
  ];
  const secondTimes = [
    toSortableTime(second.deliveredAt),
    toSortableTime(second.updatedAt),
    toSortableTime(second.pickupWindowStart),
  ];

  for (let index = 0; index < firstTimes.length; index += 1) {
    if (firstTimes[index] !== secondTimes[index]) {
      return secondTimes[index] - firstTimes[index];
    }
  }

  return 0;
}

// The business dashboard only cares about the latest change, so this reuses
// toSortableTime and leaves rows without a readable updatedAt at the end.
function compareUpdatedAtNewestFirst(first, second) {
  return toSortableTime(second.updatedAt) - toSortableTime(first.updatedAt);
}

export async function getCompletedDeliveries(volunteerId) {
  if (!volunteerId) return [];

  const completedQuery = query(
    collection(db, DELIVERY_REQUESTS_COLLECTION),
    where("volunteerId", "==", volunteerId),
  );
  const snapshot = await getDocs(completedQuery);

  return snapshot.docs
    .map((deliveryDocument) => ({
      id: deliveryDocument.id,
      ...deliveryDocument.data(),
    }))
    .filter((delivery) => delivery.status === DELIVERY_STATUS.DELIVERED)
    .sort(compareNewestFirst);
}

// A business watches its own deliveries with one equality filter, so Firestore
// needs no composite index. Ordering happens client side on updatedAt.
export function subscribeBusinessDeliveries(businessId, onNext, onError) {
  if (!businessId) return () => {};

  return onSnapshot(
    query(
      collection(db, DELIVERY_REQUESTS_COLLECTION),
      where("businessId", "==", businessId),
    ),
    (snapshot) =>
      onNext(
        // Sort a copy so the snapshot's own array is never reordered.
        snapshot.docs
          .map((deliveryDocument) => ({
            id: deliveryDocument.id,
            ...deliveryDocument.data(),
          }))
          .sort(compareUpdatedAtNewestFirst),
      ),
    onError,
  );
}
