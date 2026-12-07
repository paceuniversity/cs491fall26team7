import { createUserWithEmailAndPassword } from "firebase/auth";
import { doc, setDoc, serverTimestamp, updateDoc } from "firebase/firestore";
import { auth, db } from "../firebase";
import {
  buildBusinessProfilePatch,
  validateBusinessProfile,
} from "../domain/businessProfile";
import {
  buildAccountProfilePatch,
  validateAccountProfile,
} from "../domain/accountProfile";

// Creates the login in Firebase Auth (Firebase stores the password securely)
// and saves the profile in the shared "users" collection, like Register.jsx.
export async function registerAccount({ email, password, role, ...profile }) {
  const userCredential = await createUserWithEmailAndPassword(auth, email, password);
  const user = userCredential.user;

  const account = {
    ...profile,
    email: user.email,
    role,
    createdAt: serverTimestamp(),
  };

  await setDoc(doc(db, "users", user.uid), account);
  return { uid: user.uid, ...account };
}

// Turns Firebase error codes into messages users can understand (US48).
export function friendlyAuthError(error) {
  switch (error.code) {
    case "auth/email-already-in-use":
      return "An account with this email already exists.";
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/weak-password":
      return "Password must be at least 8 characters.";
    case "auth/network-request-failed":
      return "Network error. Please check your connection and try again.";
    default:
      return "Something went wrong. Please try again.";
  }
}

// Updates only the editable profile fields allowed for a role on users/{uid}.
// The patch is allow-listed, so role, location, eligibility, status, training
// flags and anything else on the document are never touched.
export async function updateAccountProfile(uid, role, values = {}) {
  if (!uid) {
    throw new Error("A signed-in user is required.");
  }

  const validation = validateAccountProfile(role, values);
  if (!validation.valid) {
    const error = new Error(validation.message);
    error.details = validation;
    throw error;
  }

  const patch = buildAccountProfilePatch(role, values);
  if (Object.keys(patch).length === 0) {
    throw new Error("Nothing to update.");
  }

  await updateDoc(doc(db, "users", uid), patch);
  return patch;
}

// Business profile saves keep their original entry point; the allow-list is the
// business branch of the shared role-aware update.
export async function updateBusinessProfile(uid, values = {}) {
  if (!uid) {
    throw new Error("A signed-in business is required.");
  }

  const validation = validateBusinessProfile(values);
  if (!validation.valid) {
    const error = new Error(validation.message);
    error.details = validation;
    throw error;
  }

  const patch = buildBusinessProfilePatch(values);
  if (Object.keys(patch).length === 0) {
    throw new Error("Nothing to update.");
  }

  await updateDoc(doc(db, "users", uid), patch);
  return patch;
}
