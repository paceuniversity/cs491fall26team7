import { deleteField, doc, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "../firebase";

const ALLOWED_STATUSES = new Set(["verified", "pending-review", "not-eligible"]);
const ALLOWED_TYPES = new Set(["low-income", "disability"]);
const REVIEW_MESSAGE = "Your eligibility check was submitted for review.";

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

  // Clients can no longer self-verify: the deployed rules only let a recipient
  // write "pending-review" or "not-eligible", so a locally verified result is
  // submitted for review and the admin makes the final decision.
  const status = result.status === "verified" ? "pending-review" : result.status;

  // Deliberately do not persist the verification code, name, or date of birth.
  // Dot-separated paths keep the stored map at exactly
  // { status, eligibilityTypes, checkedAt } and drop any admin-only reviewedAt
  // left behind by an earlier decision, which the rules reject otherwise.
  // updateDoc, not setDoc: setDoc treats a dotted key as a literal field name.
  await updateDoc(doc(db, "users", userId), {
    "eligibility.status": status,
    "eligibility.eligibilityTypes": eligibilityTypes,
    "eligibility.checkedAt": serverTimestamp(),
    "eligibility.reviewedAt": deleteField(),
  });

  return {
    status,
    eligibilityTypes,
    message: status === result.status ? result.message : REVIEW_MESSAGE,
  };
}
