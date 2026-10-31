import { mockEligibilityRecords } from "../data/mockEligibilityRecords";

const ELIGIBILITY_LABELS = {
  "low-income": "Low-income assistance",
  disability: "Disability assistance",
};

export function validateEligibilityInput(input) {
  const errors = {};

  if (!input.verificationCode.trim()) {
    errors.verificationCode = "Enter your verification code.";
  }
  if (!input.lastName.trim()) {
    errors.lastName = "Enter your last name.";
  }
  if (!input.dateOfBirth) {
    errors.dateOfBirth = "Enter your date of birth.";
  }

  return errors;
}

export function checkEligibility(input, records = mockEligibilityRecords) {
  const normalizedCode = input.verificationCode.trim().toUpperCase();
  const normalizedLastName = input.lastName.trim().toLocaleLowerCase();

  const record = records.find(
    (candidate) =>
      candidate.verificationCode.toUpperCase() === normalizedCode &&
      candidate.lastName.toLocaleLowerCase() === normalizedLastName &&
      candidate.dateOfBirth === input.dateOfBirth,
  );

  if (!record || record.status === "pending-review") {
    return {
      status: "pending-review",
      eligibilityTypes: [],
      message:
        "We could not confirm your eligibility automatically. Your application has been sent for manual review.",
    };
  }

  if (record.status === "not-eligible") {
    return {
      status: "not-eligible",
      eligibilityTypes: [],
      message:
        "The synthetic record does not currently qualify for assistance. You may request a manual review if this information is incorrect.",
    };
  }

  const labels = record.eligibilityTypes.map((type) => ELIGIBILITY_LABELS[type]);
  return {
    status: "verified",
    eligibilityTypes: [...record.eligibilityTypes],
    message: `Eligibility verified for: ${labels.join(" and ")}.`,
  };
}
