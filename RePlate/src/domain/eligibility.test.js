import { describe, expect, it } from "vitest";
import { mockEligibilityRecords } from "../data/mockEligibilityRecords";
import {
  checkEligibility,
  validateEligibilityInput,
} from "./eligibility";

describe("US03 eligibility verification", () => {
  it("contains exactly two unique synthetic records", () => {
    const codes = mockEligibilityRecords.map(
      (record) => record.verificationCode,
    );

    expect(mockEligibilityRecords).toHaveLength(2);
    expect(new Set(codes).size).toBe(2);
  });

  it("requires all verification fields", () => {
    expect(
      validateEligibilityInput({
        verificationCode: "",
        lastName: "",
        dateOfBirth: "",
      }),
    ).toEqual({
      verificationCode: "Enter your verification code.",
      lastName: "Enter your last name.",
      dateOfBirth: "Enter your date of birth.",
    });
  });

  it("automatically verifies a matching low-income and disability record", () => {
    const result = checkEligibility({
      verificationCode: "rpl-1001",
      lastName: " rivera ",
      dateOfBirth: "1988-04-12",
    });

    expect(result.status).toBe("verified");
    expect(result.eligibilityTypes).toEqual(["low-income", "disability"]);
  });

  it("sends an inconclusive match to manual review", () => {
    const result = checkEligibility({
      verificationCode: "RPL-9999",
      lastName: "Unknown",
      dateOfBirth: "1980-01-01",
    });

    expect(result.status).toBe("pending-review");
    expect(result.eligibilityTypes).toEqual([]);
  });

  it("reports a matching ineligible record without granting benefits", () => {
    const result = checkEligibility({
      verificationCode: "RPL-1015",
      lastName: "Walker",
      dateOfBirth: "1980-06-23",
    });

    expect(result.status).toBe("not-eligible");
    expect(result.eligibilityTypes).toEqual([]);
  });
});
