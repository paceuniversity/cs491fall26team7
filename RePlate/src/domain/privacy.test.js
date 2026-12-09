import { describe, expect, it } from "vitest";
import { redactSensitive, toVolunteerDeliveryView } from "./privacy";

describe("personal data protection — US41", () => {
  it("redacts eligibility, contact, and address fields", () => {
    expect(
      redactSensitive({
        role: "recipient",
        verificationCode: "RPL-1001",
        dateOfBirth: "1988-04-12",
        email: "recipient@example.com",
        location: { formattedAddress: "1 Main St" },
        eligibility: { status: "verified" },
      }),
    ).toEqual({
      role: "recipient",
      verificationCode: "[redacted]",
      dateOfBirth: "[redacted]",
      email: "[redacted]",
      location: "[redacted]",
      eligibility: "[redacted]",
    });
  });

  it("gives a volunteer only the delivery fields needed for the route", () => {
    expect(
      toVolunteerDeliveryView({
        id: "delivery-1",
        foodSummary: "Soup",
        pickupArea: "10010",
        deliveryArea: "10011",
        status: "accepted",
        volunteerId: "volunteer-1",
        verificationCode: "RPL-1001",
        phone: "555-0100",
      }),
    ).toEqual({
      id: "delivery-1",
      foodSummary: "Soup",
      pickupArea: "10010",
      deliveryArea: "10011",
      status: "accepted",
      volunteerId: "volunteer-1",
    });
  });
});