import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CARTO_ATTRIBUTION,
  MAP_ATTRIBUTION,
  TILE_PROVIDERS,
  getTileProviders,
  nextTileProvider,
  positronTileProvider,
  readCartoApiKey,
} from "./mapTiles";

const POSITRON_BASE =
  "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png";

// The list the volunteer navigation map shipped with before Positron existed.
const OSM_FALLBACK_LIST = [
  {
    id: "osm-de",
    label: "OpenStreetMap Germany",
    url: "https://tile.openstreetmap.de/{z}/{x}/{y}.png",
    subdomains: "abc",
    maxZoom: 19,
  },
  {
    id: "osm-fr-hot",
    label: "OSM France HOT",
    url: "https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png",
    subdomains: "abc",
    maxZoom: 19,
  },
];

describe("mapTiles", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("builds the CARTO Positron template with the key as a `key` query parameter", () => {
    const provider = positronTileProvider("test-key-123");

    expect(provider.id).toBe("carto-positron");
    expect(provider.url).toBe(`${POSITRON_BASE}?key=test-key-123`);
    expect(provider.url).not.toContain("api_key");
    expect(provider.subdomains).toBe("abcd");
    expect(provider.maxZoom).toBe(20);
    expect(provider.usesCartoKey).toBe(true);
    expect(provider.hasKey).toBe(true);
  });

  it("trims the key and treats a blank key as absent", () => {
    expect(positronTileProvider("  padded-key  ").url).toBe(
      `${POSITRON_BASE}?key=padded-key`,
    );

    const blank = positronTileProvider("   ");
    expect(blank.url).toBe(POSITRON_BASE);
    expect(blank.url).not.toContain("key=");
    expect(blank.usesCartoKey).toBe(false);
    expect(positronTileProvider(null).usesCartoKey).toBe(false);
  });

  it("encodes keys that contain URL-sensitive characters", () => {
    expect(positronTileProvider("a b&c").url).toBe(
      `${POSITRON_BASE}?key=a%20b%26c`,
    );
  });

  it("uses the CARTO-required attribution for Positron", () => {
    expect(CARTO_ATTRIBUTION).toBe(
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, &copy; <a href="https://carto.com/attribution/">CARTO</a>',
    );
    expect(positronTileProvider("test-key").attribution).toBe(
      CARTO_ATTRIBUTION,
    );
  });

  it("keeps the volunteer navigation list byte-identical to the old OSM fallbacks", () => {
    for (const apiKey of [undefined, "", "   ", null, "a-real-looking-key"]) {
      const providers = getTileProviders({ carto: false, apiKey });

      // No attribution/key metadata fields were added to the fallbacks, so
      // DeliveryRouteMap keeps rendering `${MAP_ATTRIBUTION} | ${label}`.
      expect(providers).toEqual(OSM_FALLBACK_LIST);

      for (const provider of providers) {
        expect(provider).not.toHaveProperty("attribution");
        expect(provider).not.toHaveProperty("usesCartoKey");
        expect(provider.url).not.toContain("cartocdn");
        expect(provider.url).not.toContain("key");
      }
    }
  });

  it("falls back to the OSM providers when the key is missing or empty in business mode", () => {
    for (const apiKey of ["", "   ", null]) {
      const providers = getTileProviders({ apiKey });
      expect(providers).toEqual(OSM_FALLBACK_LIST);

      for (const provider of providers) {
        expect(provider.url.startsWith("https://")).toBe(true);
        expect(provider.url).not.toContain("tile.openstreetmap.org");
      }
    }
  });

  it("never leaks the key into the OSM fallback URLs", () => {
    const providers = getTileProviders({ apiKey: "secret-key-value" });

    expect(providers[0].id).toBe("carto-positron");
    expect(providers).toHaveLength(3);

    for (const provider of providers.slice(1)) {
      expect(provider.url).not.toContain("key");
      expect(provider.url).not.toContain("secret-key-value");
      expect(provider.url).not.toContain("cartocdn");
    }
  });

  it("puts Positron first for business maps when a key is configured", () => {
    const providers = getTileProviders({ apiKey: "key-1" });
    expect(providers[0].url).toBe(`${POSITRON_BASE}?key=key-1`);
    expect(providers.map((provider) => provider.id)).toEqual([
      "carto-positron",
      "osm-de",
      "osm-fr-hot",
    ]);

    expect(
      getTileProviders({ carto: true, apiKey: "key-1" }).map(
        (provider) => provider.id,
      ),
    ).toEqual(["carto-positron", "osm-de", "osm-fr-hot"]);
  });

  it("defaults to carto mode and only opts out when carto is false", () => {
    const keyed = getTileProviders({ apiKey: "k" });
    const navigation = getTileProviders({ carto: false, apiKey: "k" });

    expect(keyed[0].id).toBe("carto-positron");
    expect(navigation.map((provider) => provider.id)).toEqual([
      "osm-de",
      "osm-fr-hot",
    ]);
  });

  it("keeps unique provider ids", () => {
    for (const providers of [
      getTileProviders({ apiKey: "" }),
      getTileProviders({ apiKey: "k" }),
      getTileProviders({ carto: false, apiKey: "k" }),
    ]) {
      const ids = providers.map((provider) => provider.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("reads VITE_CARTO_API_KEY from the environment at call time", () => {
    vi.stubEnv("VITE_CARTO_API_KEY", "  env-key  ");
    expect(readCartoApiKey()).toBe("env-key");

    vi.stubEnv("VITE_CARTO_API_KEY", "");
    expect(readCartoApiKey()).toBe("");
  });

  it("derives the shared provider list from the same helper", () => {
    expect(TILE_PROVIDERS.map((provider) => provider.id)).toEqual(
      getTileProviders().map((provider) => provider.id),
    );
  });

  it("keeps the linked OpenStreetMap licence attribution", () => {
    expect(MAP_ATTRIBUTION).toContain("openstreetmap.org/copyright");
    expect(MAP_ATTRIBUTION).toContain("OpenStreetMap");
  });

  it("moves to the next provider once and then stops", () => {
    for (let index = 0; index < TILE_PROVIDERS.length - 1; index += 1) {
      expect(nextTileProvider(TILE_PROVIDERS[index].id)).toEqual(
        TILE_PROVIDERS[index + 1],
      );
    }

    expect(nextTileProvider(TILE_PROVIDERS.at(-1).id)).toBeNull();
    expect(nextTileProvider("unknown-provider")).toBeNull();
  });

  it("walks the provider list a consumer supplied", () => {
    const navigation = getTileProviders({ carto: false, apiKey: "k" });
    expect(nextTileProvider(navigation[0].id, navigation)).toEqual(
      navigation[1],
    );
    expect(nextTileProvider(navigation[1].id, navigation)).toBeNull();

    const business = getTileProviders({ apiKey: "k" });
    expect(nextTileProvider("carto-positron", business).id).toBe("osm-de");
    expect(nextTileProvider("osm-fr-hot", business)).toBeNull();
  });
});
