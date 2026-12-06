import { describe, expect, it } from "vitest";
import {
  EMPTY_BUSINESS_LOCATION,
  buildLocationFromPhotonFeature,
  composeAddressLine,
  describeLocation,
  hasCoordinates,
  listingPickupSnapshot,
  locationToForm,
  normalizeStoredLocation,
} from "./businessLocation";

const PHOTON_FEATURE = {
  properties: {
    name: "Green Leaf Cafe",
    housenumber: "12",
    street: "Main St",
    city: "New York",
    state: "New York",
    postcode: "10010",
  },
  geometry: { coordinates: [-73.98, 40.74] },
};

describe("normalizeStoredLocation", () => {
  it("keeps a legacy address string as formattedAddress with no coordinates", () => {
    expect(normalizeStoredLocation("  12 Main St, New York, NY  ")).toEqual({
      ...EMPTY_BUSINESS_LOCATION,
      formattedAddress: "12 Main St, New York, NY",
    });
  });

  it("accepts numeric strings for coordinates", () => {
    const normalized = normalizeStoredLocation({
      formattedAddress: "12 Main St",
      latitude: "40.74",
      longitude: "-73.98",
    });

    expect(normalized.latitude).toBeCloseTo(40.74);
    expect(normalized.longitude).toBeCloseTo(-73.98);
  });

  it("drops invalid and out-of-range coordinates", () => {
    const outOfRange = normalizeStoredLocation({
      formattedAddress: "12 Main St",
      latitude: 120,
      longitude: -73.98,
    });
    expect(outOfRange.latitude).toBeNull();
    expect(outOfRange.longitude).toBeNull();

    const notNumbers = normalizeStoredLocation({
      formattedAddress: "12 Main St",
      latitude: "north",
      longitude: "west",
    });
    expect(notNumbers.latitude).toBeNull();
    expect(notNumbers.longitude).toBeNull();
  });

  it("returns null when there is nothing usable", () => {
    expect(normalizeStoredLocation(null)).toBeNull();
    expect(normalizeStoredLocation(undefined)).toBeNull();
    expect(normalizeStoredLocation({})).toBeNull();
    expect(normalizeStoredLocation("   ")).toBeNull();
  });

  it("reads unit from apartment and suite aliases", () => {
    expect(
      normalizeStoredLocation({ formattedAddress: "12 Main St", apartment: "4B" })
        .unit,
    ).toBe("4B");
    expect(
      normalizeStoredLocation({ formattedAddress: "12 Main St", suite: "200" })
        .unit,
    ).toBe("200");
  });
});

describe("hasCoordinates", () => {
  it("is true only for a valid coordinate pair", () => {
    expect(hasCoordinates({ latitude: 40.74, longitude: -73.98 })).toBe(true);
    expect(hasCoordinates({ latitude: null, longitude: null })).toBe(false);
    expect(hasCoordinates(null)).toBe(false);
  });
});

describe("composeAddressLine", () => {
  it("skips empty parts and keeps state and zip together", () => {
    expect(
      composeAddressLine({
        street: "12 Main St",
        city: "New York",
        state: "NY",
        zip: "10010",
      }),
    ).toBe("12 Main St, New York, NY 10010");
  });

  it("includes the unit when present", () => {
    expect(
      composeAddressLine({
        street: "12 Main St",
        unit: "Suite 4",
        city: "New York",
        state: "NY",
        zip: "10010",
      }),
    ).toBe("12 Main St, Suite 4, New York, NY 10010");
  });

  it("returns an empty string when every part is empty", () => {
    expect(composeAddressLine({})).toBe("");
    expect(composeAddressLine({ street: "  ", city: "" })).toBe("");
  });
});

describe("buildLocationFromPhotonFeature", () => {
  it("maps a Photon feature to a normalized location", () => {
    expect(buildLocationFromPhotonFeature(PHOTON_FEATURE)).toEqual({
      formattedAddress: "12 Main St, New York, New York 10010",
      street: "12 Main St",
      unit: "",
      city: "New York",
      state: "New York",
      zip: "10010",
      latitude: 40.74,
      longitude: -73.98,
    });
  });

  it("omits state and postcode segments when Photon has none", () => {
    const location = buildLocationFromPhotonFeature({
      properties: {
        name: "Corner Cafe",
        housenumber: "5",
        street: "Oak Ave",
        city: "Brooklyn",
      },
      geometry: { coordinates: [-73.95, 40.7] },
    });

    expect(location.formattedAddress).toBe("5 Oak Ave, Brooklyn");
    expect(location.city).toBe("Brooklyn");
    expect(location.state).toBe("");
    expect(location.zip).toBe("");
  });

  it("falls back to the POI name when there is no street", () => {
    const location = buildLocationFromPhotonFeature({
      properties: { name: "Green Leaf Cafe", city: "New York" },
      geometry: { coordinates: [-73.98, 40.74] },
    });

    expect(location.street).toBe("Green Leaf Cafe");
    expect(location.formattedAddress).toBe("Green Leaf Cafe, New York");
  });

  it("returns null without valid coordinates", () => {
    expect(buildLocationFromPhotonFeature({ properties: { name: "Nowhere" } })).toBeNull();
    expect(
      buildLocationFromPhotonFeature({
        properties: { street: "Main St" },
        geometry: { coordinates: [] },
      }),
    ).toBeNull();
    expect(buildLocationFromPhotonFeature(null)).toBeNull();
  });
});

describe("locationToForm", () => {
  it("uses the formatted address as the street line for legacy locations", () => {
    expect(locationToForm("12 Main St, New York")).toEqual({
      street: "12 Main St, New York",
      unit: "",
      city: "",
      state: "",
      zip: "",
    });
  });

  it("returns structured parts when they exist", () => {
    expect(locationToForm(buildLocationFromPhotonFeature(PHOTON_FEATURE))).toEqual({
      street: "12 Main St",
      unit: "",
      city: "New York",
      state: "New York",
      zip: "10010",
    });
  });

  it("returns a blank form when there is no location", () => {
    expect(locationToForm(null)).toEqual({
      street: "",
      unit: "",
      city: "",
      state: "",
      zip: "",
    });
  });
});

describe("describeLocation", () => {
  it("splits a structured location into two display lines", () => {
    expect(
      describeLocation({
        formattedAddress: "12 Main St, Suite 4, New York, NY 10010",
        street: "12 Main St",
        unit: "Suite 4",
        city: "New York",
        state: "NY",
        zip: "10010",
      }),
    ).toEqual({
      line1: "12 Main St",
      line2: "Suite 4, New York, NY 10010",
    });
  });

  it("uses the formatted address as line1 for legacy strings", () => {
    expect(describeLocation("12 Main St, New York")).toEqual({
      line1: "12 Main St, New York",
      line2: "",
    });
  });

  it("returns empty lines when there is no location", () => {
    expect(describeLocation(null)).toEqual({ line1: "", line2: "" });
  });
});

describe("listingPickupSnapshot", () => {
  it("includes coordinates and uses the zip as pickupArea", () => {
    const snapshot = listingPickupSnapshot(
      buildLocationFromPhotonFeature(PHOTON_FEATURE),
      "  Green Leaf Cafe  ",
    );

    expect(snapshot).toEqual({
      businessName: "Green Leaf Cafe",
      pickupAddress: "12 Main St, New York, New York 10010",
      pickupArea: "10010",
      pickupLocation: { latitude: 40.74, longitude: -73.98 },
    });
  });

  it("omits pickupLocation without coordinates and falls back to the city", () => {
    const snapshot = listingPickupSnapshot(
      normalizeStoredLocation({
        formattedAddress: "12 Main St",
        city: "New York",
      }),
      "",
    );

    expect(snapshot).toEqual({
      pickupAddress: "12 Main St",
      pickupArea: "New York",
    });
    expect(snapshot).not.toHaveProperty("pickupLocation");
    expect(snapshot).not.toHaveProperty("businessName");
  });

  it("returns an empty object for an unusable location", () => {
    expect(listingPickupSnapshot(null, "Green Leaf Cafe")).toEqual({});
    expect(listingPickupSnapshot({}, "Green Leaf Cafe")).toEqual({});
  });
});

describe("EMPTY_BUSINESS_LOCATION", () => {
  it("is frozen", () => {
    expect(Object.isFrozen(EMPTY_BUSINESS_LOCATION)).toBe(true);
  });
});
