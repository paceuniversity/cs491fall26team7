import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
} from "firebase/auth";
import { auth } from "../firebase";
import { passwordErrorMessage } from "../domain/password";

// Changes the signed-in user's password. Nothing is stored anywhere except in
// Firebase Auth: the current password is only used to re-authenticate.
export async function changePassword({ currentPassword, newPassword }) {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("You must be signed in to change your password.");
  }
  if (!user.email) {
    throw new Error("This account has no email address to verify.");
  }

  try {
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, newPassword);
  } catch (error) {
    throw new Error(passwordErrorMessage(error), { cause: error });
  }

  return { updated: true };
}
