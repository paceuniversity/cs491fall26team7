import { collection, addDoc, serverTimestamp } from "firebase/firestore";
import { db } from "../services/firebase";

export async function createNotification(recipientId, requestId, status) {
  const messages = {
    accepted: "Your food request has been accepted!",
    pickup: "Your food is ready for pickup!",
    delivered: "Your food has been delivered!",
  };

  if (!messages[status]) {
    throw new Error("Invalid notification status.");
  }

  await addDoc(collection(db, "notifications"), {
    recipientId,
    requestId,
    message: messages[status],
    type: status,
    read: false,
    createdAt: serverTimestamp(),
  });
}
