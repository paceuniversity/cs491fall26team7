import { collection, getDocs, query, where } from "firebase/firestore";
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
