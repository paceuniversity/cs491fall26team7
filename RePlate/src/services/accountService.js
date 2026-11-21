import { createUserWithEmailAndPassword } from "firebase/auth";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "./firebase";

// Creates the login in Firebase Auth (Firebase stores the password securely)
// and saves the profile in the shared "users" collection, like Register.jsx.
export async function registerAccount({ email, password, role, ...profile }) {
  const userCredential = await createUserWithEmailAndPassword(
    auth,
    email,
    password,
  );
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
