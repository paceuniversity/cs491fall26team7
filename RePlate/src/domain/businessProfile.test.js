import { describe, expect, it } from "vitest";
import {
  BUSINESS_TYPES,
  MAX_ADDRESS_LENGTH,
  MAX_BUSINESS_NAME_LENGTH,
  buildBusinessProfilePatch,
  normalizeBusinessProfile,
  validateBusinessProfile,
} from "./businessProfile";

const VALID = {
  businessName: "Green Leaf Cafe",
  businessType: "restaurant",
  phone: "(555) 123-4567",
  address: "12 Main St, New York, NY 10010",
};

describe("validateBusinessProfile", () => {
  it("accepts a complete, well formed profile", () => {
    expect(validateBusinessProfile(VALID)).toEqual({
      valid: true,
      errors: {},
      message: "",
    });
  });

  it("requires a business name", () => {
    const result = validateBusinessProfile({ ...VALID, businessName: "" });

    expect(result.valid).toBe(false);
    expect(result.errors.businessName).toBe("Enter your business name.");
    expect(result.message).toBe("Enter your business name.");
  });

  it("treats a whitespace-only business name as missing", () => {
    const result = validateBusinessProfile({ ...VALID, businessName: "   " });

    expect(result.valid).toBe(false);
    expect(result.errors.businessName).toBe("Enter your business name.");
  });

  it("caps the business name length", () => {
    const result = validateBusinessProfile({
      ...VALID,
      businessName: "x".repeat(MAX_BUSINESS_NAME_LENGTH + 1),
    });

    expect(result.valid).toBe(false);
    expect(result.errors.businessName).toMatch(/under 80 characters/);
  });

  it("only allows the two known business types", () => {
    const allowed = BUSINESS_TYPES.map((type) => type.value);

    expect(allowed).toEqual(["restaurant", "grocery"]);
    expect(
      validateBusinessProfile({ ...VALID, businessType: "grocery" }).valid,
    ).toBe(true);

    const wrong = validateBusinessProfile({ ...VALID, businessType: "bakery" });
    expect(wrong.valid).toBe(false);
    expect(wrong.errors.businessType).toBe(
      "Choose Restaurant or Grocery store.",
    );
  });

  it("requires at least ten digits when a phone is given", () => {
    const result = validateBusinessProfile({ ...VALID, phone: "555-1234" });

    expect(result.valid).toBe(false);
    expect(result.errors.phone).toBe(
      "Enter a phone number with at least 10 digits.",
    );
  });

  it("ignores formatting characters in the phone number", () => {
    expect(
      validateBusinessProfile({ ...VALID, phone: "+1 (555) 123-4567" }).valid,
    ).toBe(true);
    expect(validateBusinessProfile({ ...VALID, phone: "" }).valid).toBe(true);
  });

  it("allows a blank address but caps its length", () => {
    expect(validateBusinessProfile({ ...VALID, address: "" }).valid).toBe(true);

    const tooLong = validateBusinessProfile({
      ...VALID,
      address: "x".repeat(MAX_ADDRESS_LENGTH + 1),
    });
    expect(tooLong.valid).toBe(false);
    expect(tooLong.errors.address).toBeDefined();
  });

  it("validates only the fields that were provided", () => {
    expect(validateBusinessProfile({ phone: "" }).valid).toBe(true);
    expect(validateBusinessProfile({}).valid).toBe(true);
    expect(validateBusinessProfile({ phone: "12" }).errors).toEqual({
      phone: "Enter a phone number with at least 10 digits.",
    });
  });

  it("does not mutate the values it is given", () => {
    const values = { ...VALID, businessName: "  Green Leaf Cafe  " };
    const snapshot = { ...values };

    validateBusinessProfile(values);

    expect(values).toEqual(snapshot);
  });
});

describe("normalizeBusinessProfile", () => {
  it("trims every text field and defaults missing values", () => {
    expect(
      normalizeBusinessProfile({
        businessName: "  Green Leaf Cafe ",
        businessType: " grocery ",
        phone: "  5551234567 ",
        address: " 12 Main St ",
      }),
    ).toEqual({
      businessName: "Green Leaf Cafe",
      businessType: "grocery",
      phone: "5551234567",
      address: "12 Main St",
    });

    expect(normalizeBusinessProfile()).toEqual({
      businessName: "",
      businessType: "",
      phone: "",
      address: "",
    });
  });
});

describe("buildBusinessProfilePatch", () => {
  it("keeps only the four editable fields", () => {
    expect(
      buildBusinessProfilePatch({
        businessName: " Green Leaf Cafe ",
        businessType: "grocery",
        phone: "555-123-4567",
        address: "12 Main St",
        role: "admin",
        location: { latitude: 1 },
        eligibility: { status: "verified" },
      }),
    ).toEqual({
      businessName: "Green Leaf Cafe",
      businessType: "grocery",
      phone: "555-123-4567",
      address: "12 Main St",
    });
  });

  it("omits blank optional values instead of writing empty strings", () => {
    expect(
      buildBusinessProfilePatch({
        businessName: "Green Leaf Cafe",
        businessType: "restaurant",
        phone: "",
        address: "   ",
      }),
    ).toEqual({ businessName: "Green Leaf Cafe", businessType: "restaurant" });
  });

  it("does not mutate its input", () => {
    const values = { businessName: " Green Leaf Cafe ", phone: " " };
    const snapshot = { ...values };

    buildBusinessProfilePatch(values);

    expect(values).toEqual(snapshot);
  });
});
