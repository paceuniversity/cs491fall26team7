import { doc, updateDoc, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";

// US26: volunteers must complete training (and pass a short quiz)
// before they can accept deliveries.

export const PASSING_SCORE = 0.8; // 80% correct answers to pass

// Saves that the volunteer finished training, with their score and the date.
export async function markTrainingCompleted(uid, score) {
  await updateDoc(doc(db, "users", uid), {
    trainingCompleted: true,
    trainingScore: score,
    trainingCompletedAt: serverTimestamp(),
  });
}

// A volunteer can accept deliveries only if an admin approved them (US24)
// and they completed training (US26).
export function canAcceptDeliveries(profile) {
  return (
    profile?.role === "volunteer" &&
    profile?.status === "approved" &&
    profile?.trainingCompleted === true
  );
}