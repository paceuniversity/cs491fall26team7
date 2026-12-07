// US42: one password rule for every sign-up page.
// Passwords are never stored by RePlate: Firebase Authentication
// stores them hashed, and we never save them to Firestore.

export const PASSWORD_HINT = "Use at least 8 characters, with at least one letter and one number.";

// Returns an error message, or "" if the password is OK.
export function validatePassword(password = "", email = "") {
  if (password.length < 8) {
    return "Password must be at least 8 characters.";
  }
  if (password.length > 128) {
    return "Password must be 128 characters or fewer.";
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return "Password must include at least one letter and one number.";
  }

  // Don't allow the email name inside the password (e.g. "maya" in "maya1234")
  const emailName = email.split("@")[0].toLowerCase();
  if (emailName.length >= 3 && password.toLowerCase().includes(emailName)) {
    return "Password shouldn't contain your email name.";
  }

  return "";
}