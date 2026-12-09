// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { signOut } from "firebase/auth";
import AccountMenu from "./AccountMenu";
import { updateAccountProfile } from "../services/accountService";
import { changePassword } from "../services/authService";

vi.mock("../firebase", () => ({ auth: { currentUser: { uid: "user-1" } } }));

vi.mock("firebase/auth", () => ({
  signOut: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../services/accountService", () => ({
  updateAccountProfile: vi.fn(),
}));

vi.mock("../services/authService", () => ({
  changePassword: vi.fn(),
}));

const BUSINESS_PROFILE = {
  uid: "business-1",
  role: "business",
  businessName: "Green Leaf Cafe",
  businessType: "restaurant",
  phone: "",
  address: "12 Main St, New York, NY 10010",
};

const VOLUNTEER_PROFILE = {
  uid: "volunteer-1",
  role: "volunteer",
  name: "Maya Chen",
  phone: "5559876543",
  area: "Brooklyn",
};

const RECIPIENT_PROFILE = {
  uid: "recipient-1",
  role: "recipient",
  name: "Iris Park",
  eligibility: { status: "verified" },
};

const USER = { email: "owner@greenleaf.test" };

async function openPasswordView(user, settingsName = "Business Settings") {
  await user.click(
    screen.getByRole("button", { name: /business settings|^settings/i }),
  );
  const settings = screen.getByRole("dialog", { name: settingsName });
  await user.click(
    within(settings).getByRole("button", { name: /change password/i }),
  );
  return screen.getByRole("dialog", { name: "Change Password" });
}

function renderMenu(props = {}) {
  const onClose = vi.fn();
  const onNavigate = vi.fn();

  render(
    <AccountMenu
      user={USER}
      profile={BUSINESS_PROFILE}
      onClose={onClose}
      onNavigate={onNavigate}
      {...props}
    />,
  );

  return { onClose, onNavigate };
}

beforeEach(() => {
  vi.clearAllMocks();
  updateAccountProfile.mockResolvedValue({});
  changePassword.mockResolvedValue({ updated: true });
  signOut.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  document.body.style.overflow = "";
});

describe("AccountMenu rows", () => {
  it("keeps settings and logout on the menu and password inside settings", async () => {
    const user = userEvent.setup();
    renderMenu();

    const dialog = screen.getByRole("dialog", { name: "Green Leaf Cafe" });

    expect(within(dialog).getByText("owner@greenleaf.test")).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: /business settings/i }),
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByRole("button", { name: /change password/i }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "Log Out" }),
    ).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole("button", { name: /business settings/i }),
    );

    const settings = screen.getByRole("dialog", { name: "Business Settings" });
    expect(within(settings).getByText("Security")).toBeInTheDocument();
    expect(
      within(settings).getByRole("button", { name: /change password/i }),
    ).toBeInTheDocument();
  });

  it("uses the generic Settings label and profile name for other roles", () => {
    renderMenu({ profile: VOLUNTEER_PROFILE, role: "volunteer" });

    const dialog = screen.getByRole("dialog", { name: "Maya Chen" });

    expect(
      within(dialog).getByRole("button", { name: /^settings/i }),
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByRole("button", { name: /business settings/i }),
    ).not.toBeInTheDocument();
    expect(within(dialog).getByText("Volunteer account")).toBeInTheDocument();
  });
});

describe("AccountMenu orders row", () => {
  it("shows My orders for a recipient and navigates to the orders page", async () => {
    const user = userEvent.setup();
    const { onNavigate, onClose } = renderMenu({
      profile: RECIPIENT_PROFILE,
      role: "recipient",
    });

    const dialog = screen.getByRole("dialog", { name: "Iris Park" });
    const orders = within(dialog).getByRole("button", { name: /my orders/i });

    await user.click(orders);

    expect(onNavigate).toHaveBeenCalledWith("my-requests");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("keeps logout last on the menu for a recipient", () => {
    renderMenu({ profile: RECIPIENT_PROFILE, role: "recipient" });

    const dialog = screen.getByRole("dialog", { name: "Iris Park" });
    const rows = Array.from(dialog.querySelectorAll(".account-menu-row"));
    const labels = rows.map((row) => row.textContent);
    const buttons = within(dialog).getAllByRole("button");

    expect(labels[0]).toContain("My orders");
    expect(labels[1]).toContain("Settings");
    expect(buttons[buttons.length - 1]).toHaveTextContent("Log Out");
  });

  it("hides My orders for business and volunteer accounts", () => {
    renderMenu();
    expect(
      screen.queryByRole("button", { name: /my orders/i }),
    ).not.toBeInTheDocument();

    cleanup();
    renderMenu({ profile: VOLUNTEER_PROFILE, role: "volunteer" });
    expect(
      screen.queryByRole("button", { name: /my orders/i }),
    ).not.toBeInTheDocument();
  });
});

describe("AccountMenu settings", () => {
  it("prefills the business form and saves only changed fields", async () => {
    const user = userEvent.setup();
    renderMenu();

    await user.click(
      screen.getByRole("button", { name: /business settings/i }),
    );

    const dialog = screen.getByRole("dialog", { name: "Business Settings" });
    const name = within(dialog).getByLabelText("Business name");

    expect(name).toHaveValue("Green Leaf Cafe");
    expect(within(dialog).getByLabelText("Business type")).toHaveValue(
      "restaurant",
    );
    expect(within(dialog).getByLabelText("Phone (optional)")).toHaveValue("");
    expect(
      within(dialog).getByLabelText("Street address (optional)"),
    ).toHaveValue("12 Main St, New York, NY 10010");
    expect(
      within(dialog).getByRole("button", { name: "Save changes" }),
    ).toBeDisabled();

    await user.clear(name);
    await user.type(name, "Green Leaf Kitchen");
    await user.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );

    await waitFor(() =>
      expect(updateAccountProfile).toHaveBeenCalledTimes(1),
    );
    expect(updateAccountProfile).toHaveBeenCalledWith(
      "business-1",
      "business",
      { businessName: "Green Leaf Kitchen" },
    );

    const menu = screen.getByRole("dialog", { name: "Green Leaf Cafe" });
    expect(within(menu).getByRole("status")).toHaveTextContent(
      "Business profile updated.",
    );
  });

  it("shows recipient read-only rows and saves the name", async () => {
    const user = userEvent.setup();
    renderMenu({ profile: RECIPIENT_PROFILE, role: "recipient" });

    await user.click(screen.getByRole("button", { name: /^settings/i }));

    const dialog = screen.getByRole("dialog", { name: "Account Settings" });

    expect(within(dialog).getByText("Email")).toBeInTheDocument();
    expect(within(dialog).getByText("owner@greenleaf.test")).toBeInTheDocument();
    expect(within(dialog).getByText("Eligibility status")).toBeInTheDocument();
    expect(within(dialog).getByText("Verified")).toBeInTheDocument();
    expect(
      within(dialog).queryByLabelText("Phone (optional)"),
    ).not.toBeInTheDocument();

    const name = within(dialog).getByLabelText("Full name");
    await user.clear(name);
    await user.type(name, "Iris P");
    await user.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );

    await waitFor(() =>
      expect(updateAccountProfile).toHaveBeenCalledWith(
        "recipient-1",
        "recipient",
        { name: "Iris P" },
      ),
    );
    expect(
      within(screen.getByRole("dialog", { name: "Iris Park" })).getByRole(
        "status",
      ),
    ).toHaveTextContent("Profile updated.");
  });

  it("validates volunteer fields before saving", async () => {
    const user = userEvent.setup();
    renderMenu({ profile: VOLUNTEER_PROFILE, role: "volunteer" });

    await user.click(screen.getByRole("button", { name: /^settings/i }));

    const dialog = screen.getByRole("dialog", { name: "Account Settings" });
    const area = within(dialog).getByLabelText("Delivery area (optional)");
    await user.clear(area);
    await user.type(area, "Queens");
    const phone = within(dialog).getByLabelText("Phone (optional)");
    await user.clear(phone);
    await user.type(phone, "123");
    await user.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );

    expect(
      within(dialog).getAllByText(
        "Enter a phone number with at least 10 digits.",
      ).length,
    ).toBeGreaterThan(0);
    expect(updateAccountProfile).not.toHaveBeenCalled();

    await user.clear(phone);
    await user.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );

    await waitFor(() =>
      expect(updateAccountProfile).toHaveBeenCalledWith(
        "volunteer-1",
        "volunteer",
        { area: "Queens" },
      ),
    );
  });

  it("shows the save error and keeps the form values", async () => {
    const user = userEvent.setup();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    updateAccountProfile.mockRejectedValueOnce(new Error("Save failed."));
    renderMenu();

    await user.click(
      screen.getByRole("button", { name: /business settings/i }),
    );

    const dialog = screen.getByRole("dialog", { name: "Business Settings" });
    const name = within(dialog).getByLabelText("Business name");
    await user.clear(name);
    await user.type(name, "Green Leaf Kitchen");
    await user.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );

    await waitFor(() =>
      expect(within(dialog).getByText("Save failed.")).toBeInTheDocument(),
    );
    expect(name).toHaveValue("Green Leaf Kitchen");
    expect(errorSpy).toHaveBeenCalled();

    errorSpy.mockRestore();
  });
});

describe("AccountMenu password", () => {
  it("validates the form before calling Firebase", async () => {
    const user = userEvent.setup();
    renderMenu();

    const dialog = await openPasswordView(user);
    await user.click(
      within(dialog).getByRole("button", { name: "Update password" }),
    );

    expect(
      within(dialog).getAllByText("Enter your current password.").length,
    ).toBeGreaterThan(0);
    expect(
      within(dialog).getAllByText("Enter a new password.").length,
    ).toBeGreaterThan(0);
    expect(changePassword).not.toHaveBeenCalled();

    await user.type(within(dialog).getByLabelText("Current password"), "old-secret");
    await user.type(within(dialog).getByLabelText("New password"), "new-secret");
    await user.type(
      within(dialog).getByLabelText("Confirm new password"),
      "other-secret",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Update password" }),
    );

    expect(
      within(dialog).getAllByText("Passwords do not match.").length,
    ).toBeGreaterThan(0);
    expect(changePassword).not.toHaveBeenCalled();
  });

  it("updates the password and shows the success message", async () => {
    const user = userEvent.setup();
    renderMenu();

    const dialog = await openPasswordView(user);
    await user.type(within(dialog).getByLabelText("Current password"), "old-secret");
    await user.type(within(dialog).getByLabelText("New password"), "new-secret");
    await user.type(
      within(dialog).getByLabelText("Confirm new password"),
      "new-secret",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Update password" }),
    );

    await waitFor(() => expect(changePassword).toHaveBeenCalledTimes(1));
    expect(changePassword).toHaveBeenCalledWith({
      currentPassword: "old-secret",
      newPassword: "new-secret",
    });
    expect(within(dialog).getByRole("status")).toHaveTextContent(
      "Password updated.",
    );
    expect(within(dialog).getByLabelText("New password")).toHaveValue("");
  });

  it("returns to settings from the password view", async () => {
    const user = userEvent.setup();
    renderMenu();

    const dialog = await openPasswordView(user);
    await user.click(
      within(dialog).getByRole("button", { name: "Back to settings" }),
    );

    expect(
      screen.getByRole("dialog", { name: "Business Settings" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("dialog", { name: "Change Password" }),
    ).not.toBeInTheDocument();
  });

  it("shows a wrong current password error", async () => {
    const user = userEvent.setup();
    changePassword.mockRejectedValueOnce(
      new Error("Current password is incorrect."),
    );
    renderMenu();

    const dialog = await openPasswordView(user);
    await user.type(within(dialog).getByLabelText("Current password"), "wrong-one");
    await user.type(within(dialog).getByLabelText("New password"), "new-secret");
    await user.type(
      within(dialog).getByLabelText("Confirm new password"),
      "new-secret",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Update password" }),
    );

    await waitFor(() =>
      expect(
        within(dialog).getByText("Current password is incorrect."),
      ).toBeInTheDocument(),
    );
    expect(within(dialog).queryByRole("status")).not.toBeInTheDocument();
  });
});

describe("AccountMenu logout confirmation", () => {
  it("asks for confirmation before signing out", async () => {
    const user = userEvent.setup();
    renderMenu();

    await user.click(screen.getByRole("button", { name: "Log Out" }));

    const confirm = screen.getByRole("dialog", {
      name: "Log out of RePlate?",
    });

    expect(
      within(confirm).getByText("Are you sure you want to log out?"),
    ).toBeInTheDocument();
    expect(signOut).not.toHaveBeenCalled();

    await user.click(within(confirm).getByRole("button", { name: "Cancel" }));

    expect(screen.getByRole("dialog", { name: "Green Leaf Cafe" })).toBeInTheDocument();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("signs out only from the confirmation and then navigates home", async () => {
    const user = userEvent.setup();
    let resolveSignOut;
    signOut.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSignOut = resolve;
        }),
    );
    const { onNavigate } = renderMenu();

    await user.click(screen.getByRole("button", { name: "Log Out" }));
    const confirm = screen.getByRole("dialog", { name: "Log out of RePlate?" });
    await user.click(
      within(confirm).getByRole("button", { name: "Confirm Log Out" }),
    );

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(onNavigate).not.toHaveBeenCalled();
    expect(
      within(confirm).getByRole("button", { name: /signing out/i }),
    ).toBeDisabled();

    resolveSignOut();
    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith("home"));
  });

  it("closes the card on Escape without signing out", async () => {
    const user = userEvent.setup();
    const { onClose } = renderMenu();

    await user.click(screen.getByRole("button", { name: "Log Out" }));
    await user.keyboard("{Escape}");

    expect(onClose).toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });
});
