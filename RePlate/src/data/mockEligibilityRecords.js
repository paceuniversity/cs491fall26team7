// Synthetic records for the US03 course-project MVP. These people and identifiers
// are fictional and must never be replaced with real eligibility or identity data.
export const mockEligibilityRecords = Object.freeze([
  {
    verificationCode: "RPL-1001",
    firstName: "Maya",
    lastName: "Rivera",
    dateOfBirth: "1988-04-12",
    status: "verified",
    eligibilityTypes: ["low-income", "disability"],
  },

  {
    verificationCode: "RPL-1015",
    firstName: "Iris",
    lastName: "Walker",
    dateOfBirth: "1980-06-23",
    status: "not-eligible",
    eligibilityTypes: [],
  },
]);
