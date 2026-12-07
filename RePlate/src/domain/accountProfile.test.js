import { describe, expect, it } from "vitest";
import {
  ACCOUNT_PROFILE_FIELDS,
  MAX_NAME_LENGTH,
  accountDisplayName,
  accountRoleLabel,
  buildAccountProfilePatch,
  normalizeAccountProfile,
  validateAccountProfile,
} from "./accountProfile";

const BUSINESS = {
  businessName: "Green Leaf Cafe",
  businessType: "restaurant",
  phone: "(555) 123-4567",
  address: "12 Main St",
};

const VOLUNTEER = {
  name: "Maya Chen",
  phone: "(555) 987-6543",
  area: "Brooklyn",
};

const RECIPIENT = { name: "Iris Park" };

describe("ACCOUNT_PROFILE_FIELDS", () => {
  it("lists only the editable fields per role", () => {
    expect(ACCOUNT_PROFILE_FIELDS.business.map((f) => f.name)).toEqual([
      "businessName",
      "businessType",
      "phone",
      "address",
    ]);
    expect(ACCOUNT_PROFILE_FIELDS.volunteer.map((f) => f.name)).toEqual([
      "name",
      "phone",
      "area",
    ]);
    expect(ACCOUNT_PROFILE_FIELDS.recipient.map((f) => f.name)).toEqual(["name"]);
  });

  it("never exposes protected profile data", () => {
    const names = Object.values(ACCOUNT_PROFILE_FIELDS)
      .flat()
      .map((field) => field.name);

    for (const key of [
      "role",
      "status",
      "trainingCompleted",
      "verificationCode",
      "eligibility",
      "dateOfBirth",
      "location",
      "accessibilityPreferences",
    ]) {
      expect(names).not.toContain(key);
    }
  });
});

describe("normalizeAccountProfile", () => {
  it("trims business and volunteer fields", () => {
    expect(
      normalizeAccountProfile("business", {
        businessName: "  Green Leaf Cafe ",
        businessType: " grocery ",
        phone: " 5551234567 ",
        address: " 12 Main St ",
      }),
    ).toEqual({
      businessName: "Green Leaf Cafe",
      businessType: "grocery",
      phone: "5551234567",
      address: "12 Main St",
    });

    expect(
      normalizeAccountProfile("volunteer", {
        name: " Maya ",
        phone: " 5559876543 ",
        area: " Brooklyn ",
      }),
    ).toEqual({ name: "Maya", phone: "5559876543", area: "Brooklyn" });
  });

  it("keeps only the role's fields", () => {
    expect(
      normalizeAccountProfile("recipient", { name: " Iris ", phone: "123" }),
    ).toEqual({ name: "Iris" });
    expect(normalizeAccountProfile("unknown", { name: "Iris" })).toEqual({});
  });
});

describe("validateAccountProfile", () => {
  it("accepts a complete profile for every role", () => {
    expect(validateAccountProfile("business", BUSINESS).valid).toBe(true);
    expect(validateAccountProfile("volunteer", VOLUNTEER).valid).toBe(true);
    expect(validateAccountProfile("recipient", RECIPIENT).valid).toBe(true);
  });

  it("requires the role's display name", () => {
    expect(validateAccountProfile("business", { ...BUSINESS, businessName: "" }).errors).toEqual({
      businessName: "Enter your business name.",
    });
    expect(validateAccountProfile("volunteer", { name: "  " }).errors).toEqual({
      name: "Enter your full name.",
    });
    expect(validateAccountProfile("recipient", { name: "" }).message).toBe(
      "Enter your full name.",
    );
  });

  it("caps the display name length", () => {
    const result = validateAccountProfile("recipient", {
      name: "x".repeat(MAX_NAME_LENGTH + 1),
    });

    expect(result.valid).toBe(false);
    expect(result.errors.name).toMatch(/under 80 characters/);
  });

  it("whitelists the business type", () => {
    expect(
      validateAccountProfile("business", { ...BUSINESS, businessType: "bakery" })
        .errors,
    ).toEqual({ businessType: "Choose Restaurant or Grocery store." });
  });

  it("needs ten phone digits when a phone is given", () => {
    expect(validateAccountProfile("volunteer", { ...VOLUNTEER, phone: "555" }).errors).toEqual({
      phone: "Enter a phone number with at least 10 digits.",
    });
    expect(
      validateAccountProfile("volunteer", { ...VOLUNTEER, phone: "+1 (555) 987-6543" })
        .valid,
    ).toBe(true);
    expect(validateAccountProfile("volunteer", { ...VOLUNTEER, phone: "" }).valid).toBe(true);
  });

  it("caps the delivery area length", () => {
    const result = validateAccountProfile("volunteer", {
      name: "Maya",
      area: "x".repeat(81),
    });

    expect(result.valid).toBe(false);
    expect(result.errors.area).toBeDefined();
  });

  it("validates only supplied fields and does not mutate input", () => {
    const values = { ...VOLUNTEER };
    const snapshot = { ...values };

    expect(validateAccountProfile("volunteer", { area: "" }).valid).toBe(true);
    validateAccountProfile("volunteer", values);

    expect(values).toEqual(snapshot);
  });
});

describe("buildAccountProfilePatch", () => {
  it("builds the per-role allow-listed patch", () => {
    expect(buildAccountProfilePatch("business", BUSINESS)).toEqual(BUSINESS);
    expect(buildAccountProfilePatch("volunteer", VOLUNTEER)).toEqual(VOLUNTEER);
    expect(buildAccountProfilePatch("recipient", RECIPIENT)).toEqual(RECIPIENT);
  });

  it("drops hostile extra keys", () => {
    const hostile = {
      ...VOLUNTEER,
      role: "admin",
      status: "approved",
      trainingCompleted: true,
      eligibility: { status: "verified" },
      dateOfBirth: "1990-01-01",
      location: { latitude: 1 },
      accessibilityPreferences: { textSize: 3 },
    };

    expect(buildAccountProfilePatch("volunteer", hostile)).toEqual(VOLUNTEER);
    expect(buildAccountProfilePatch("recipient", hostile)).toEqual({
      name: "Maya Chen",
    });
  });

  it("omits blank optional values", () => {
    expect(
      buildAccountProfilePatch("volunteer", { name: "Maya", phone: " ", area: "" }),
    ).toEqual({ name: "Maya" });
    expect(
      buildAccountProfilePatch("business", {
        businessName: "Green Leaf Cafe",
        businessType: "restaurant",
        phone: "",
        address: "",
      }),
    ).toEqual({ businessName: "Green Leaf Cafe", businessType: "restaurant" });
  });
});

describe("account display helpers", () => {
  it("picks the role's display name with a fallback", () => {
    expect(accountDisplayName("business", { businessName: "Green Leaf Cafe" })).toBe(
      "Green Leaf Cafe",
    );
    expect(accountDisplayName("volunteer", { name: "Maya" })).toBe("Maya");
    expect(accountDisplayName("recipient", {})).toBe("Your account");
    expect(accountDisplayName("business", null)).toBe("Your account");
  });

  it("labels each role", () => {
    expect(accountRoleLabel("business")).toBe("Business");
    expect(accountRoleLabel("volunteer")).toBe("Volunteer");
    expect(accountRoleLabel("recipient")).toBe("Recipient");
    expect(accountRoleLabel("")).toBe("Account");
  });
});
