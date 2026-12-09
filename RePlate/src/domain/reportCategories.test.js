import { describe, expect, it } from "vitest";
import { reportCategoriesFor } from "./reportCategories";

const RECIPIENT_IDS = [
  "theft",
  "misuse",
  "food_safety",
  "delivery",
  "inaccurate_listing",
  "other",
];

function labels(list) {
  return list.map((option) => option.label);
}

describe("reportCategoriesFor", () => {
  it("keeps the recipient list exactly as the form shipped it", () => {
    const list = reportCategoriesFor("recipient");

    expect(list.map((option) => option.id)).toEqual(RECIPIENT_IDS);
    expect(labels(list)).toEqual([
      "Theft or Missing Food",
      "Misuse or Misconduct",
      "Food Safety Concern",
      "Delivery Concern",
      "Inaccurate Listing",
      "Other",
    ]);
  });

  it("gives businesses the donor-side options", () => {
    const list = reportCategoriesFor("business");

    expect(list.map((option) => option.id)).toEqual([
      "volunteer_conduct",
      "recipient_conduct",
      "order_sync",
      "pickup_schedule",
      "account_profile",
      "app_problem",
      "other",
    ]);
    expect(labels(list)).toContain("Volunteer Conduct or No-Show");
    expect(labels(list)).toContain("Orders or Requests Not Updating");

    // A business publishes listings, so it is never asked to report listing
    // details or food information back to itself.
    const removed = [
      "listing_details",
      "food_information",
      "order_problem",
      "conduct",
      "analytics_mismatch",
    ];
    for (const id of removed) {
      expect(list.map((option) => option.id)).not.toContain(id);
    }
    expect(labels(list)).not.toContain("Wrong or Missing Listing Details");
    expect(labels(list)).not.toContain(
      "Expired or Incorrect Food Information",
    );
    // And it does not get the recipient-only theft option.
    expect(list.map((option) => option.id)).not.toContain("theft");
  });

  it("gives volunteers their own options", () => {
    const list = reportCategoriesFor("volunteer");

    expect(labels(list)).toContain("Recipient Unreachable");
    expect(labels(list)).toContain("App or Map/Navigation Problem");
    expect(list.map((option) => option.id)).not.toContain("theft");
    expect(list.map((option) => option.id)).not.toContain("volunteer_conduct");
  });

  it("keeps each role's list distinct", () => {
    const idsFor = (role) => reportCategoriesFor(role).map((option) => option.id);
    const recipient = new Set(idsFor("recipient"));
    const business = new Set(idsFor("business"));
    const volunteer = new Set(idsFor("volunteer"));

    // The only shared option is the generic catch-all.
    const shared = [...business].filter(
      (id) => recipient.has(id) || volunteer.has(id),
    );
    expect(shared).toEqual(["other"]);
    expect([...volunteer].filter((id) => recipient.has(id))).toEqual(["other"]);

    // Each list has a distinctive option the others do not.
    expect([...recipient].some((id) => !business.has(id) && !volunteer.has(id))).toBe(true);
    expect([...business].some((id) => !recipient.has(id) && !volunteer.has(id))).toBe(true);
    expect([...volunteer].some((id) => !recipient.has(id) && !business.has(id))).toBe(true);
  });

  it("falls back to the recipient list for admin and unknown roles", () => {
    expect(reportCategoriesFor("admin").map((option) => option.id)).toEqual(
      RECIPIENT_IDS,
    );
    expect(reportCategoriesFor("unknown").map((option) => option.id)).toEqual(
      RECIPIENT_IDS,
    );
    expect(reportCategoriesFor(undefined).map((option) => option.id)).toEqual(
      RECIPIENT_IDS,
    );
  });

  it("gives every option an id, a label and a description", () => {
    for (const role of ["recipient", "business", "volunteer"]) {
      const list = reportCategoriesFor(role);
      const ids = list.map((option) => option.id);

      expect(new Set(ids).size).toBe(ids.length);
      for (const option of list) {
        expect(option.id).toMatch(/^[a-z_]+$/);
        expect(option.label.trim()).not.toBe("");
        expect(option.description.trim()).not.toBe("");
      }
    }
  });
});
