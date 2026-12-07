import {
  BUSINESS_TYPES,
  MAX_ADDRESS_LENGTH,
  MAX_BUSINESS_NAME_LENGTH,
  buildBusinessProfilePatch,
  normalizeBusinessProfile,
  validateBusinessProfile,
} from "./businessProfile";

// Editable profile fields per role. Anything outside these lists (role, status,
// training flags, verification codes, eligibility, date of birth, location,
// accessibility preferences) is never read or written by the account menu.

export const MAX_NAME_LENGTH = 80;
export const MAX_AREA_LENGTH = 80;

function textField(name, label, extra = {}) {
  return Object.freeze({ name, label, type: "text", ...extra });
}

export const ACCOUNT_PROFILE_FIELDS = Object.freeze({
  business: Object.freeze([
    textField("businessName", "Business name", {
      required: true,
      maxLength: MAX_BUSINESS_NAME_LENGTH,
    }),
    Object.freeze({
      name: "businessType",
      label: "Business type",
      type: "select",
      required: true,
      options: BUSINESS_TYPES,
    }),
    textField("phone", "Phone (optional)", { type: "tel" }),
    textField("address", "Street address (optional)", {
      maxLength: MAX_ADDRESS_LENGTH,
    }),
  ]),
  volunteer: Object.freeze([
    textField("name", "Full name", {
      required: true,
      maxLength: MAX_NAME_LENGTH,
    }),
    textField("phone", "Phone (optional)", { type: "tel" }),
    textField("area", "Delivery area (optional)", {
      maxLength: MAX_AREA_LENGTH,
    }),
  ]),
  recipient: Object.freeze([
    textField("name", "Full name", {
      required: true,
      maxLength: MAX_NAME_LENGTH,
    }),
  ]),
});

const ALLOWED_TYPES = new Set(BUSINESS_TYPES.map((type) => type.value));

function asText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function fieldsFor(role) {
  return ACCOUNT_PROFILE_FIELDS[role] ?? [];
}

export function normalizeAccountProfile(role, values = {}) {
  const source = values ?? {};

  if (role === "business") return normalizeBusinessProfile(source);

  return fieldsFor(role).reduce((profile, field) => {
    profile[field.name] = asText(source[field.name]);
    return profile;
  }, {});
}

export function validateAccountProfile(role, values = {}) {
  if (role === "business") return validateBusinessProfile(values);

  const source = values ?? {};
  const normalized = normalizeAccountProfile(role, source);
  const errors = {};

  if (Object.prototype.hasOwnProperty.call(source, "name")) {
    if (!normalized.name) {
      errors.name = "Enter your full name.";
    } else if (normalized.name.length > MAX_NAME_LENGTH) {
      errors.name = `Keep your name under ${MAX_NAME_LENGTH} characters.`;
    }
  }

  if (Object.prototype.hasOwnProperty.call(source, "phone")) {
    const digits = normalized.phone.replace(/\D/g, "");
    if (normalized.phone && digits.length < 10) {
      errors.phone = "Enter a phone number with at least 10 digits.";
    }
  }

  if (Object.prototype.hasOwnProperty.call(source, "area")) {
    if (normalized.area.length > MAX_AREA_LENGTH) {
      errors.area = `Keep the delivery area under ${MAX_AREA_LENGTH} characters.`;
    }
  }

  const message = errors.name || errors.phone || errors.area || "";

  return { valid: Object.keys(errors).length === 0, errors, message };
}

export function buildAccountProfilePatch(role, values = {}) {
  if (role === "business") return buildBusinessProfilePatch(values);

  const source = values ?? {};
  const normalized = normalizeAccountProfile(role, source);
  const patch = {};

  fieldsFor(role).forEach((field) => {
    if (!Object.prototype.hasOwnProperty.call(source, field.name)) return;

    const value = normalized[field.name];
    if (field.name === "phone" || field.name === "area" || field.name === "address") {
      if (value) patch[field.name] = value;
      return;
    }

    patch[field.name] = value;
  });

  return patch;
}

export function accountDisplayName(role, profile) {
  if (role === "business") {
    const businessName = asText(profile?.businessName);
    return businessName || "Your account";
  }

  const name = asText(profile?.name);
  return name || "Your account";
}

export function accountRoleLabel(role) {
  if (role === "business") return "Business";
  if (role === "volunteer") return "Volunteer";
  if (role === "recipient") return "Recipient";
  return "Account";
}

export function isAllowedBusinessType(value) {
  return ALLOWED_TYPES.has(value);
}
