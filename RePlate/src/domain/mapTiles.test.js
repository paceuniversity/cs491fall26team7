import { describe, expect, it } from "vitest";
import { MAP_ATTRIBUTION, TILE_PROVIDERS, nextTileProvider } from "./mapTiles";

describe("mapTiles", () => {
  it("describes two key-less HTTPS providers with full tile templates", () => {
    expect(TILE_PROVIDERS).toHaveLength(2);

    for (const provider of TILE_PROVIDERS) {
      expect(provider.url.startsWith("https://")).toBe(true);
      expect(provider.url).toContain("{z}");
      expect(provider.url).toContain("{x}");
      expect(provider.url).toContain("{y}");
      expect(provider.maxZoom).toBeGreaterThanOrEqual(18);
      expect(provider.url).not.toContain("tile.openstreetmap.org");
    }
  });

  it("uses unique provider ids", () => {
    const ids = TILE_PROVIDERS.map((provider) => provider.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("keeps the linked OpenStreetMap licence attribution", () => {
    expect(MAP_ATTRIBUTION).toContain("openstreetmap.org/copyright");
    expect(MAP_ATTRIBUTION).toContain("OpenStreetMap");
  });

  it("moves to the next provider once and then stops", () => {
    expect(nextTileProvider(TILE_PROVIDERS[0].id)).toEqual(TILE_PROVIDERS[1]);
    expect(nextTileProvider(TILE_PROVIDERS[1].id)).toBeNull();
    expect(nextTileProvider("unknown-provider")).toBeNull();
  });
});
