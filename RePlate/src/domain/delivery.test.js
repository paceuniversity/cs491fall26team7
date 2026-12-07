import { describe, expect, it } from "vitest";
import {
  DELIVERY_STATUS,
  deliveryStatusLabel,
  getNextDeliveryStatus,
  hasKnownArea,
  hasKnownLocation,
  isApprovedVolunteer,
  isDeliveryNearVolunteer,
  sortByPickupTime,
} from "./delivery";

describe("delivery domain — US19", () => {
  it("requires an approved volunteer profile", () => {
    expect(
      isApprovedVolunteer({ role: "volunteer", status: "approved" }),
    ).toBe(true);
    expect(
      isApprovedVolunteer({ role: "volunteer", status: "pending" }),
    ).toBe(false);
    expect(isApprovedVolunteer({ role: "recipient", status: "approved" })).toBe(
      false,
    );
  });

  it("matches delivery opportunities to the volunteer area", () => {
    expect(
      isDeliveryNearVolunteer(
        { pickupArea: "Manhattan 10010", deliveryArea: "10011" },
        "10010",
      ),
    ).toBe(true);
    expect(
      isDeliveryNearVolunteer(
        { pickupArea: "Brooklyn 11201", deliveryArea: "11215" },
        "10010",
      ),
    ).toBe(false);
  });

  it("keeps deliveries without any area data visible", () => {
    const area = "10010";

    expect(isDeliveryNearVolunteer({}, area)).toBe(true);
    expect(
      isDeliveryNearVolunteer({ pickupArea: "", deliveryArea: "  " }, area),
    ).toBe(true);
    expect(isDeliveryNearVolunteer({}, "10010")).toBe(true);
  });

  it("keeps a delivery visible when only one side has an area", () => {
    expect(
      isDeliveryNearVolunteer({ pickupArea: "Manhattan 10010" }, "10010"),
    ).toBe(true);
    expect(
      isDeliveryNearVolunteer({ deliveryArea: "Manhattan 10010" }, "10010"),
    ).toBe(true);
    expect(
      isDeliveryNearVolunteer(
        { pickupArea: "Brooklyn 11201", deliveryArea: "" },
        "10010",
      ),
    ).toBe(false);
  });

  it("treats everything as nearby when the volunteer has no area", () => {
    expect(isDeliveryNearVolunteer({ pickupArea: "Brooklyn 11201" }, "")).toBe(
      true,
    );
    expect(isDeliveryNearVolunteer({}, undefined)).toBe(true);
  });

  it("reports whether a delivery carries usable area data", () => {
    expect(hasKnownArea({ pickupArea: "10010" })).toBe(true);
    expect(hasKnownArea({ deliveryArea: " 11215 " })).toBe(true);
    expect(hasKnownArea({ pickupArea: "", deliveryArea: "   " })).toBe(false);
    expect(hasKnownArea({})).toBe(false);
    expect(hasKnownArea(undefined)).toBe(false);
  });

  it("treats coordinates as a known location", () => {
    expect(
      hasKnownLocation({
        pickupLocation: { latitude: 40.7411, longitude: -73.9897 },
      }),
    ).toBe(true);
    expect(
      hasKnownLocation({
        deliveryLocation: { latitude: 40.71, longitude: -73.95 },
      }),
    ).toBe(true);
    expect(
      hasKnownLocation({ pickupLatitude: 40.7411, pickupLongitude: -73.9897 }),
    ).toBe(true);
    expect(hasKnownLocation({ pickupArea: "10010" })).toBe(false);
    expect(hasKnownLocation({ pickupLocation: { latitude: 999 } })).toBe(false);
    expect(hasKnownLocation({})).toBe(false);
    expect(hasKnownLocation(undefined)).toBe(false);
  });

  it("keeps a pinned delivery visible even when its area text is missing", () => {
    expect(
      isDeliveryNearVolunteer(
        { pickupLocation: { latitude: 40.7411, longitude: -73.9897 } },
        "90210",
      ),
    ).toBe(true);
    expect(
      isDeliveryNearVolunteer(
        {
          pickupArea: "Brooklyn 11201",
          pickupLocation: { latitude: 40.7411, longitude: -73.9897 },
        },
        "10010",
      ),
    ).toBe(true);
    expect(
      isDeliveryNearVolunteer({ pickupArea: "Brooklyn 11201" }, "10010"),
    ).toBe(false);
  });

  it("sorts opportunities by pickup time", () => {
    const deliveries = sortByPickupTime([
      { id: "later", pickupWindowStart: "2026-11-10T19:00:00.000Z" },
      { id: "earlier", pickupWindowStart: "2026-11-10T17:00:00.000Z" },
    ]);

    expect(deliveries.map((delivery) => delivery.id)).toEqual([
      "earlier",
      "later",
    ]);
  });

  it("only allows pickup and delivery status updates in order", () => {
    expect(getNextDeliveryStatus(DELIVERY_STATUS.ACCEPTED)).toBe(
      DELIVERY_STATUS.PICKED_UP,
    );
    expect(getNextDeliveryStatus(DELIVERY_STATUS.PICKED_UP)).toBe(
      DELIVERY_STATUS.DELIVERED,
    );
    expect(getNextDeliveryStatus(DELIVERY_STATUS.DELIVERED)).toBeNull();
    expect(deliveryStatusLabel(DELIVERY_STATUS.PICKED_UP)).toBe("Picked up");
  });
});
