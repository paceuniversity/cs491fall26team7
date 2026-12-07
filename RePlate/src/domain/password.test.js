import { describe, expect, it } from "vitest";
import {
  MIN_PASSWORD_LENGTH,
  PASSWORD_ERROR_MESSAGES,
  passwordErrorMessage,
  validatePasswordChange,
} from "./password";

const VALID = {
  currentPassword: "old-secret",
  newPassword: "new-secret",
  confirmNewPassword: "new-secret",
};

describe("validatePasswordChange", () => {
  it("accepts a matching, long enough change", () => {
    expect(validatePasswordChange(VALID)).toEqual({
      valid: true,
      errors: {},
      message: "",
    });
  });

  it("requires the current password", () => {
    expect(validatePasswordChange({ ...VALID, currentPassword: "" }).errors).toEqual({
      currentPassword: "Enter your current password.",
    });
  });

  it("requires a new password", () => {
    const result = validatePasswordChange({ ...VALID, newPassword: "" });

    expect(result.errors.newPassword).toBe("Enter a new password.");
    expect(result.valid).toBe(false);
  });

  it("requires at least 6 characters", () => {
    const result = validatePasswordChange({
      ...VALID,
      newPassword: "short",
      confirmNewPassword: "short",
    });

    expect(MIN_PASSWORD_LENGTH).toBe(6);
    expect(result.errors.newPassword).toBe("Use at least 6 characters.");
  });

  it("rejects reusing the current password", () => {
    const result = validatePasswordChange({
      currentPassword: "same-secret",
      newPassword: "same-secret",
      confirmNewPassword: "same-secret",
    });

    expect(result.errors.newPassword).toBe(
      "Choose a different password from your current one.",
    );
  });

  it("requires the confirmation field", () => {
    expect(
      validatePasswordChange({ ...VALID, confirmNewPassword: "" }).errors,
    ).toEqual({ confirmNewPassword: "Re-enter your new password." });
  });

  it("requires both new passwords to match", () => {
    const result = validatePasswordChange({
      ...VALID,
      confirmNewPassword: "different",
    });

    expect(result.errors).toEqual({
      confirmNewPassword: "Passwords do not match.",
    });
    expect(result.message).toBe("Passwords do not match.");
  });
});

describe("passwordErrorMessage", () => {
  it("maps Firebase auth codes to plain copy", () => {
    expect(passwordErrorMessage({ code: "auth/wrong-password" })).toBe(
      "Current password is incorrect.",
    );
    expect(passwordErrorMessage({ code: "auth/invalid-credential" })).toBe(
      "Current password is incorrect.",
    );
    expect(passwordErrorMessage({ code: "auth/weak-password" })).toBe(
      "Use at least 6 characters.",
    );
    expect(passwordErrorMessage({ code: "auth/requires-recent-login" })).toBe(
      "Please sign in again and retry.",
    );
    expect(passwordErrorMessage({ code: "auth/too-many-requests" })).toBe(
      "Too many attempts. Try again later.",
    );
    expect(Object.keys(PASSWORD_ERROR_MESSAGES)).toHaveLength(5);
  });

  it("falls back to the message and then to generic copy", () => {
    expect(passwordErrorMessage({ message: "Something odd" })).toBe(
      "Something odd",
    );
    expect(passwordErrorMessage(null)).toBe(
      "Your password could not be changed. Please try again.",
    );
  });
});
