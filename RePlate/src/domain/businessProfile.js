// Business profile fields a business can edit from the account menu. These are
// the only keys a profile save may touch on users/{uid}.

export const BUSINESS_TYPES = Object.freeze([
  { value: "restaurant", label: "Restaurant" },
  { value: "grocery", label: "Grocery store" },
]);

export const MAX_BUSINESS_NAME_LENGTH = 80;
export const MAX_ADDRESS_LENGTH = 160;

const ALLOWED_TYPES = new Set(BUSINESS_TYPES.map((type) => type.value));
const PROFILE_FIELDS = ["businessName", "businessType", "phone", "address"];

function asText(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function normalizeBusinessProfile(values = {}) {
  const source = values ?? {};

  return {
    businessName: asText(source.businessName),
    businessType: asText(source.businessType),
    phone: asText(source.phone),
    address: asText(source.address),
  };
}

// Validates only the fields the caller actually provided, so a partial save
// (for example phone only) does not demand the untouched fields again.
export function validateBusinessProfile(values = {}) {
  const source = values ?? {};
  const normalized = normalizeBusinessProfile(source);
  const errors = {};

  if (Object.prototype.hasOwnProperty.call(source, "businessName")) {
    if (!normalized.businessName) {
      errors.businessName = "Enter your business name.";
    } else if (normalized.businessName.length > MAX_BUSINESS_NAME_LENGTH) {
      errors.businessName = `Keep the business name under ${MAX_BUSINESS_NAME_LENGTH} characters.`;
    }
  }

  if (Object.prototype.hasOwnProperty.call(source, "businessType")) {
    if (!ALLOWED_TYPES.has(normalized.businessType)) {
      errors.businessType = "Choose Restaurant or Grocery store.";
    }
  }

  if (Object.prototype.hasOwnProperty.call(source, "phone")) {
    const digits = normalized.phone.replace(/\D/g, "");
    if (normalized.phone && digits.length < 10) {
      errors.phone = "Enter a phone number with at least 10 digits.";
    }
  }

  if (Object.prototype.hasOwnProperty.call(source, "address")) {
    if (normalized.address.length > MAX_ADDRESS_LENGTH) {
      errors.address = `Keep the address under ${MAX_ADDRESS_LENGTH} characters.`;
    }
  }

  const message =
    errors.businessName ||
    errors.businessType ||
    errors.phone ||
    errors.address ||
    "";

  return { valid: Object.keys(errors).length === 0, errors, message };
}

// Builds the Firestore patch for a business profile save: only the allow-listed
// fields that were supplied, with blank optional fields omitted rather than
// written as empty strings.
export function buildBusinessProfilePatch(values = {}) {
  const source = values ?? {};
  const normalized = normalizeBusinessProfile(source);
  const patch = {};

  PROFILE_FIELDS.forEach((field) => {
    if (!Object.prototype.hasOwnProperty.call(source, field)) return;

    const value = normalized[field];
    if (field === "phone" || field === "address") {
      if (value) patch[field] = value;
      return;
    }

    patch[field] = value;
  });

  return patch;
}
