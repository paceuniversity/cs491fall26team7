import { addDoc, collection, doc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../firebase";

export async function createNotification(
  recipientId,
  requestId,
  status,
  { dedupeKey } = {},
) {
  const messages = {
    accepted: "Your food request has been accepted!",
    awaiting_volunteer: "A volunteer will be matched to your delivery soon.",
    pickup: "Your food is ready for pickup!",
    delivered: "Your food has been delivered!",
    declined: "Your food request was declined.",
    preparing: "The business is preparing your food.",
    ready: "Your food is ready.",
    completed: "Your food request is complete.",
    cancelled: "Your food request was cancelled.",
  };

  if (!messages[status]) {
    throw new Error("Invalid notification status.");
  }

  const notification = {
    recipientId,
    requestId,
    message: messages[status],
    type: status,
    read: false,
    createdAt: serverTimestamp(),
  };

  // A dedupe key makes the write idempotent, so retried transitions cannot
  // leave the recipient with a pile of identical notifications.
  if (dedupeKey) {
    await setDoc(doc(db, "notifications", dedupeKey), notification, {
      merge: true,
    });
    return;
  }

  await addDoc(collection(db, "notifications"), notification);
}
