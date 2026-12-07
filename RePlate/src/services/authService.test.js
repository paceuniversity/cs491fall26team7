import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
} from "firebase/auth";
import { changePassword } from "./authService";

vi.mock("../firebase", () => ({
  auth: { currentUser: { email: "owner@greenleaf.test" } },
}));

vi.mock("firebase/auth", () => ({
  EmailAuthProvider: {
    credential: vi.fn((email, password) => ({ __credential: email, password })),
  },
  reauthenticateWithCredential: vi.fn(),
  updatePassword: vi.fn(),
}));

vi.mock("firebase/firestore", () => {
  throw new Error("authService must not touch Firestore");
});

beforeEach(() => {
  vi.clearAllMocks();
  reauthenticateWithCredential.mockResolvedValue({});
  updatePassword.mockResolvedValue(undefined);
});

describe("changePassword", () => {
  it("re-authenticates with the email credential, then updates the password", async () => {
    const result = await changePassword({
      currentPassword: "old-secret",
      newPassword: "new-secret",
    });

    expect(EmailAuthProvider.credential).toHaveBeenCalledWith(
      "owner@greenleaf.test",
      "old-secret",
    );
    expect(reauthenticateWithCredential).toHaveBeenCalledTimes(1);
    expect(reauthenticateWithCredential.mock.calls[0][1]).toMatchObject({
      __credential: "owner@greenleaf.test",
      password: "old-secret",
    });
    expect(updatePassword).toHaveBeenCalledTimes(1);
    expect(updatePassword.mock.calls[0][1]).toBe("new-secret");
    expect(result).toEqual({ updated: true });
    expect(reauthenticateWithCredential.mock.invocationCallOrder[0]).toBeLessThan(
      updatePassword.mock.invocationCallOrder[0],
    );
  });

  it("maps a wrong current password", async () => {
    const error = new Error("bad password");
    error.code = "auth/wrong-password";
    reauthenticateWithCredential.mockRejectedValueOnce(error);

    await expect(
      changePassword({ currentPassword: "nope", newPassword: "new-secret" }),
    ).rejects.toThrow("Current password is incorrect.");
    expect(updatePassword).not.toHaveBeenCalled();
  });

  it("maps a weak password without leaving the old one behind", async () => {
    const error = new Error("weak");
    error.code = "auth/weak-password";
    updatePassword.mockRejectedValueOnce(error);

    await expect(
      changePassword({ currentPassword: "old-secret", newPassword: "123" }),
    ).rejects.toThrow("Use at least 6 characters.");
  });

  it("maps a stale session", async () => {
    const error = new Error("recent login");
    error.code = "auth/requires-recent-login";
    reauthenticateWithCredential.mockRejectedValueOnce(error);

    await expect(
      changePassword({ currentPassword: "old-secret", newPassword: "new-secret" }),
    ).rejects.toThrow("Please sign in again and retry.");
  });

  it("maps rate limiting", async () => {
    const error = new Error("throttled");
    error.code = "auth/too-many-requests";
    reauthenticateWithCredential.mockRejectedValueOnce(error);

    await expect(
      changePassword({ currentPassword: "old-secret", newPassword: "new-secret" }),
    ).rejects.toThrow("Too many attempts. Try again later.");
  });
});
