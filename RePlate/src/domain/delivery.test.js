import { describe, expect, it } from "vitest";
import {
  DELIVERY_STATUS,
  deliveryStatusLabel,
  getNextDeliveryStatus,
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
