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
