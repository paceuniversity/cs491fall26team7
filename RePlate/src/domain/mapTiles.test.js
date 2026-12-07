import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAP_ATTRIBUTION, TILE_PROVIDERS, nextTileProvider } from "./mapTiles";

// Split needles so this test file itself never contains the banned tokens.
const BANNED_HOST = ["car", "tocdn"].join("");
const BANNED_ENV = ["VITE", "CAR" + "TO", "API", "KEY"].join("_");
const BANNED_QUERY = ["?", "key", "="].join("");

const OSM_GERMANY = {
  id: "osm-de",
  label: "OpenStreetMap Germany",
  url: "https://tile.openstreetmap.de/{z}/{x}/{y}.png",
  subdomains: "abc",
  maxZoom: 19,
};

const OSM_FRANCE_HOT = {
  id: "osm-fr-hot",
  label: "OSM France HOT",
  url: "https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png",
  subdomains: "abc",
  maxZoom: 19,
};

describe("mapTiles", () => {
  it("exposes only the OSM-derived pair, in the historical order", () => {
    expect(TILE_PROVIDERS.map((provider) => provider.id)).toEqual([
      "osm-de",
      "osm-fr-hot",
    ]);
    expect(TILE_PROVIDERS).toHaveLength(2);
  });

  it("uses OpenStreetMap Germany as the primary tile source", () => {
    expect(TILE_PROVIDERS[0]).toEqual(OSM_GERMANY);
    expect(TILE_PROVIDERS[0].url).toContain("{z}/{x}/{y}");
    expect(TILE_PROVIDERS[0].maxZoom).toBe(19);
  });

  it("falls back to OSM France HOT", () => {
    expect(TILE_PROVIDERS[1]).toEqual(OSM_FRANCE_HOT);
    expect(TILE_PROVIDERS[1].url).toContain("{s}");
  });

  it("moves to the next provider once and then stops", () => {
    expect(nextTileProvider("osm-de")).toEqual(OSM_FRANCE_HOT);
    expect(nextTileProvider("osm-fr-hot")).toBeNull();
    expect(nextTileProvider("unknown-provider")).toBeNull();
  });

  it("keeps the linked OpenStreetMap licence attribution", () => {
    expect(MAP_ATTRIBUTION).toContain("openstreetmap.org/copyright");
    expect(MAP_ATTRIBUTION).toContain("OpenStreetMap");
  });

  it("keeps provider entries free of third-party tile hosts and key parameters", () => {
    const moduleSource = readFileSync(
      new URL("./mapTiles.js", import.meta.url),
      "utf8",
    );
    const testSource = readFileSync(new URL(import.meta.url), "utf8");
    const allProviderUrls = TILE_PROVIDERS.map((provider) => provider.url).join(
      " ",
    );

    for (const text of [moduleSource, testSource, allProviderUrls]) {
      expect(text.toLowerCase()).not.toContain(BANNED_HOST);
      expect(text).not.toContain(BANNED_ENV);
      expect(text).not.toContain(BANNED_QUERY);
    }
  });
});
