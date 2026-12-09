import { useState } from "react";
import { signOut } from "firebase/auth";
import { auth } from "../firebase";
import AccountMenuCard from "./AccountMenuCard";
import {
  ACCOUNT_PROFILE_FIELDS,
  accountDisplayName,
  accountRoleLabel,
  normalizeAccountProfile,
  validateAccountProfile,
} from "../domain/accountProfile";
import { validatePasswordChange } from "../domain/password";
import { changePassword } from "../services/authService";
import { updateAccountProfile } from "../services/accountService";
import "./AccountMenu.css";

const EMPTY_PASSWORD_FORM = Object.freeze({
  currentPassword: "",
  newPassword: "",
  confirmNewPassword: "",
});

const SAVED_MESSAGE_BY_ROLE = {
  business: "Business profile updated.",
};

function formValuesFor(role, profile) {
  const fields = ACCOUNT_PROFILE_FIELDS[role] ?? [];
  const values = {};

  fields.forEach((field) => {
    values[field.name] =
      typeof profile?.[field.name] === "string" ? profile[field.name] : "";
  });

  if (role === "business" && !values.businessType) {
    values.businessType = "restaurant";
  }

  return values;
}

function eligibilityLabel(profile) {
  const rawStatus = profile?.eligibility?.status ?? profile?.eligibilityStatus;

  if (rawStatus === "verified") return "Verified";
  if (rawStatus === "pending-review" || rawStatus === "pending") {
    return "Under review";
  }
  if (rawStatus === "not-eligible") return "Not eligible";
  return "Not started";
}

export default function AccountMenu({
  user,
  profile,
  role: roleProp,
  onClose,
  onNavigate = () => {},
}) {
  const role = roleProp ?? profile?.role ?? "";
  const fields = ACCOUNT_PROFILE_FIELDS[role] ?? [];
  const displayName = accountDisplayName(role, profile);
  const email = user?.email ?? "";
  const isBusiness = role === "business";
  const settingsTitle = isBusiness ? "Business Settings" : "Account Settings";
  const settingsRowLabel = isBusiness ? "Business Settings" : "Settings";

  const initialValues = formValuesFor(role, profile);
  const normalizedInitial = normalizeAccountProfile(role, initialValues);

  const [view, setView] = useState("menu");
  const [form, setForm] = useState(initialValues);
  const [settingsErrors, setSettingsErrors] = useState({});
  const [settingsError, setSettingsError] = useState("");
  const [savedMessage, setSavedMessage] = useState("");
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const [passwordForm, setPasswordForm] = useState({ ...EMPTY_PASSWORD_FORM });
  const [passwordErrors, setPasswordErrors] = useState({});
  const [passwordMessage, setPasswordMessage] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [isSavingPassword, setIsSavingPassword] = useState(false);

  const [loggingOut, setLoggingOut] = useState(false);

  const normalizedForm = normalizeAccountProfile(role, form);
  const profileDirty = fields.some(
    (field) => normalizedForm[field.name] !== normalizedInitial[field.name],
  );

  function openMenu() {
    setSettingsErrors({});
    setSettingsError("");
    setSavedMessage("");
    setPasswordErrors({});
    setPasswordError("");
    setPasswordMessage("");
    setView("menu");
  }

  function handleSettingsChange(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  }

  async function handleSettingsSubmit(event) {
    event.preventDefault();
    setSettingsError("");
    setSavedMessage("");

    const validation = validateAccountProfile(role, form);
    setSettingsErrors(validation.errors);
    if (!validation.valid) {
      setSettingsError(validation.message);
      return;
    }

    const normalized = normalizeAccountProfile(role, form);
    const patch = {};
    fields.forEach((field) => {
      if (normalized[field.name] !== normalizedInitial[field.name]) {
        patch[field.name] = normalized[field.name];
      }
    });

    // Blank optional fields are cleared in the form but never written as "".
    Object.keys(patch).forEach((key) => {
      if (patch[key] === "") delete patch[key];
    });

    if (Object.keys(patch).length === 0) return;

    setIsSavingProfile(true);
    try {
      await updateAccountProfile(profile?.uid ?? user?.uid ?? "", role, patch);
      setForm(normalized);
      setSavedMessage(SAVED_MESSAGE_BY_ROLE[role] ?? "Profile updated.");
      setView("saved");
    } catch (error) {
      console.error("Account profile update failed:", error);
      setSettingsError(
        error?.message || "Your profile could not be saved. Please try again.",
      );
    } finally {
      setIsSavingProfile(false);
    }
  }

  function handlePasswordChange(event) {
    const { name, value } = event.target;
    setPasswordForm((current) => ({ ...current, [name]: value }));
  }

  async function handlePasswordSubmit(event) {
    event.preventDefault();
    setPasswordError("");
    setPasswordMessage("");

    const validation = validatePasswordChange(passwordForm);
    setPasswordErrors(validation.errors);
    if (!validation.valid) {
      setPasswordError(validation.message);
      return;
    }

    setIsSavingPassword(true);
    try {
      await changePassword({
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });
      setPasswordForm({ ...EMPTY_PASSWORD_FORM });
      setPasswordMessage("Password updated.");
    } catch (error) {
      setPasswordError(
        error?.message || "Your password could not be changed.",
      );
    } finally {
      setIsSavingPassword(false);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await signOut(auth);
      onNavigate("home");
    } catch (error) {
      console.error("Logout failed:", error);
    } finally {
      setLoggingOut(false);
    }
  }

  const logoutFooter = (
    <button
      type="button"
      className="account-menu-logout"
      onClick={() => setView("confirm-logout")}
    >
      <i className="bi bi-box-arrow-right" aria-hidden="true"></i>
      <span>Log Out</span>
    </button>
  );

  if (view === "settings") {
    return (
      <AccountMenuCard
        title={settingsTitle}
        subtitle={
          isBusiness
            ? "Update how your business appears to recipients."
            : "Update your contact details."
        }
        avatarIcon={isBusiness ? "bi-shop" : "bi-person"}
        onClose={onClose}
      >
        <form onSubmit={handleSettingsSubmit} noValidate>
          {fields.map((field) => (
            <div className="account-menu-field" key={field.name}>
              <label htmlFor={`accountProfile-${field.name}`}>{field.label}</label>

              {field.type === "select" ? (
                <select
                  id={`accountProfile-${field.name}`}
                  name={field.name}
                  value={form[field.name] ?? ""}
                  onChange={handleSettingsChange}
                >
                  {(field.options ?? []).map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id={`accountProfile-${field.name}`}
                  name={field.name}
                  type={field.type}
                  value={form[field.name] ?? ""}
                  onChange={handleSettingsChange}
                  aria-invalid={Boolean(settingsErrors[field.name])}
                />
              )}

              {settingsErrors[field.name] && (
                <p className="account-menu-error" role="alert">
                  {settingsErrors[field.name]}
                </p>
              )}
            </div>
          ))}

          {role === "recipient" && (
            <div className="account-menu-readonly">
              <p>
                <span>Email</span>
                <strong>{email || "Not provided"}</strong>
              </p>
              <p>
                <span>Eligibility status</span>
                <strong>{eligibilityLabel(profile)}</strong>
              </p>
            </div>
          )}

          {isBusiness && (
            <p className="account-menu-note">
              The pickup map pin is managed from the location section.
            </p>
          )}

          {settingsError && (
            <p className="account-menu-error-box" role="alert">
              {settingsError}
            </p>
          )}

          <div className="account-menu-section">
            <h3 className="account-menu-section-title">Security</h3>
            <button
              type="button"
              className="account-menu-row"
              onClick={() => setView("password")}
            >
              <span className="account-menu-row-icon" aria-hidden="true">
                <i className="bi bi-shield-lock"></i>
              </span>
              <span className="account-menu-row-text">
                <strong>Change Password</strong>
                <small>Update your sign-in password</small>
              </span>
              <i className="bi bi-chevron-right" aria-hidden="true"></i>
            </button>
          </div>

          <div className="account-menu-actions">
            <button
              type="button"
              className="account-menu-secondary"
              onClick={openMenu}
            >
              Back
            </button>
            <button
              type="submit"
              className="account-menu-primary"
              disabled={!profileDirty || isSavingProfile}
            >
              {isSavingProfile ? "Saving…" : "Save changes"}
            </button>
          </div>
        </form>
      </AccountMenuCard>
    );
  }

  if (view === "password") {
    return (
      <AccountMenuCard
        title="Change Password"
        subtitle="Enter your current password and choose a new one."
        avatarIcon="bi-key"
        onClose={onClose}
      >
        <form onSubmit={handlePasswordSubmit} noValidate>
          <div className="account-menu-field">
            <label htmlFor="accountPasswordCurrent">Current password</label>
            <input
              id="accountPasswordCurrent"
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              value={passwordForm.currentPassword}
              onChange={handlePasswordChange}
              aria-invalid={Boolean(passwordErrors.currentPassword)}
            />
            {passwordErrors.currentPassword && (
              <p className="account-menu-error" role="alert">
                {passwordErrors.currentPassword}
              </p>
            )}
          </div>

          <div className="account-menu-field">
            <label htmlFor="accountPasswordNew">New password</label>
            <input
              id="accountPasswordNew"
              name="newPassword"
              type="password"
              autoComplete="new-password"
              value={passwordForm.newPassword}
              onChange={handlePasswordChange}
              aria-invalid={Boolean(passwordErrors.newPassword)}
            />
            {passwordErrors.newPassword && (
              <p className="account-menu-error" role="alert">
                {passwordErrors.newPassword}
              </p>
            )}
          </div>

          <div className="account-menu-field">
            <label htmlFor="accountPasswordConfirm">Confirm new password</label>
            <input
              id="accountPasswordConfirm"
              name="confirmNewPassword"
              type="password"
              autoComplete="new-password"
              value={passwordForm.confirmNewPassword}
              onChange={handlePasswordChange}
              aria-invalid={Boolean(passwordErrors.confirmNewPassword)}
            />
            {passwordErrors.confirmNewPassword && (
              <p className="account-menu-error" role="alert">
                {passwordErrors.confirmNewPassword}
              </p>
            )}
          </div>

          {passwordMessage && (
            <p className="account-menu-message" role="status">
              {passwordMessage}
            </p>
          )}

          {passwordError && (
            <p className="account-menu-error-box" role="alert">
              {passwordError}
            </p>
          )}

          <div className="account-menu-actions">
            <button
              type="button"
              className="account-menu-secondary"
              onClick={() => setView("settings")}
            >
              Back to settings
            </button>
            <button
              type="submit"
              className="account-menu-primary"
              disabled={isSavingPassword}
            >
              {isSavingPassword ? "Updating…" : "Update password"}
            </button>
          </div>
        </form>
      </AccountMenuCard>
    );
  }

  if (view === "confirm-logout") {
    return (
      <AccountMenuCard title="Log out of RePlate?" onClose={onClose}>
        <div className="account-menu-confirm">
          <p className="account-menu-confirm-message">
            Are you sure you want to log out?
          </p>

          <div className="account-menu-confirm-actions">
            <button
              type="button"
              className="account-menu-confirm-cancel"
              onClick={openMenu}
            >
              Cancel
            </button>
            <button
              type="button"
              className="account-menu-confirm-logout"
              onClick={handleLogout}
              disabled={loggingOut}
            >
              {loggingOut ? "Signing out…" : "Confirm Log Out"}
            </button>
          </div>
        </div>
      </AccountMenuCard>
    );
  }

  return (
    <AccountMenuCard
      title={displayName}
      subtitle={email || "No email on file"}
      onClose={onClose}
      footer={logoutFooter}
    >
      {view === "saved" && savedMessage && (
        <p className="account-menu-message" role="status">
          {savedMessage}
        </p>
      )}

      <div className="account-menu-role">{accountRoleLabel(role)} account</div>

      {role === "recipient" && (
        <button
          type="button"
          className="account-menu-row"
          onClick={() => {
            onClose?.();
            onNavigate("my-requests");
          }}
        >
          <span className="account-menu-row-icon" aria-hidden="true">
            <i className="bi bi-receipt"></i>
          </span>
          <span className="account-menu-row-text">
            <strong>My orders</strong>
          </span>
          <i className="bi bi-chevron-right" aria-hidden="true"></i>
        </button>
      )}

      <button
        type="button"
        className="account-menu-row"
        onClick={() => setView("settings")}
      >
        <span className="account-menu-row-icon" aria-hidden="true">
          <i className={isBusiness ? "bi bi-shop" : "bi bi-gear"}></i>
        </span>
        <span className="account-menu-row-text">
          <strong>{settingsRowLabel}</strong>
          <small>Name and contact details</small>
        </span>
        <i className="bi bi-chevron-right" aria-hidden="true"></i>
      </button>

    </AccountMenuCard>
  );
}
