import {
  collection,
  doc,
  getDocs,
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

const DELIVERY_REQUESTS_COLLECTION = "deliveryRequests";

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

export async function acceptDeliveryRequest(deliveryId, volunteerId) {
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
    if (delivery.status !== DELIVERY_STATUS.AVAILABLE) {
      throw new Error("This delivery has already been accepted.");
    }

    transaction.update(deliveryReference, {
      status: DELIVERY_STATUS.ACCEPTED,
      volunteerId,
      acceptedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      id: deliverySnapshot.id,
      ...delivery,
      status: DELIVERY_STATUS.ACCEPTED,
      volunteerId,
    };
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

    transaction.update(deliveryReference, {
      status: nextStatus,
      [statusTimestampField]: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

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
