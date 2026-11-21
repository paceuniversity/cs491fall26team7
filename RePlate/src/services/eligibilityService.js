import { doc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "./firebase";

const ALLOWED_STATUSES = new Set([
  "verified",
  "pending-review",
  "not-eligible",
]);
const ALLOWED_TYPES = new Set(["low-income", "disability"]);

export async function saveEligibilityResult(userId, result) {
  if (!userId) {
    throw new Error("You must be signed in to save an eligibility result.");
  }
  if (!ALLOWED_STATUSES.has(result.status)) {
    throw new Error("Invalid eligibility status.");
  }

  const eligibilityTypes = result.eligibilityTypes.filter((type) =>
    ALLOWED_TYPES.has(type),
  );

  // Deliberately do not persist the verification code, name, or date of birth.
  await setDoc(
    doc(db, "users", userId),
    {
      eligibility: {
        status: result.status,
        eligibilityTypes,
        checkedAt: serverTimestamp(),
      },
    },
    { merge: true },
  );
}
