// Password change rules. Firebase requires at least 6 characters, and nothing
// here is ever stored: the values only travel to updatePassword.

export const MIN_PASSWORD_LENGTH = 6;

export const PASSWORD_ERROR_MESSAGES = Object.freeze({
  "auth/wrong-password": "Current password is incorrect.",
  "auth/invalid-credential": "Current password is incorrect.",
  "auth/weak-password": "Use at least 6 characters.",
  "auth/requires-recent-login": "Please sign in again and retry.",
  "auth/too-many-requests": "Too many attempts. Try again later.",
});

export function validatePasswordChange({
  currentPassword = "",
  newPassword = "",
  confirmNewPassword = "",
} = {}) {
  const errors = {};

  if (!currentPassword) {
    errors.currentPassword = "Enter your current password.";
  }

  if (!newPassword) {
    errors.newPassword = "Enter a new password.";
  } else if (newPassword.length < MIN_PASSWORD_LENGTH) {
    errors.newPassword = `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  } else if (newPassword === currentPassword) {
    errors.newPassword = "Choose a different password from your current one.";
  }

  if (!confirmNewPassword) {
    errors.confirmNewPassword = "Re-enter your new password.";
  } else if (newPassword !== confirmNewPassword) {
    errors.confirmNewPassword = "Passwords do not match.";
  }

  const message =
    errors.currentPassword || errors.newPassword || errors.confirmNewPassword || "";

  return { valid: Object.keys(errors).length === 0, errors, message };
}

export function passwordErrorMessage(error) {
  const code = typeof error?.code === "string" ? error.code : "";

  if (PASSWORD_ERROR_MESSAGES[code]) return PASSWORD_ERROR_MESSAGES[code];
  if (typeof error?.message === "string" && error.message) return error.message;

  return "Your password could not be changed. Please try again.";
}
