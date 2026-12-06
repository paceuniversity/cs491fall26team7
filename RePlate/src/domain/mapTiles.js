export const MAP_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

// CARTO's terms ask for the OpenStreetMap copyright and a CARTO credit on
// every Positron map, so the attribution string below is not optional.
export const CARTO_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, &copy; <a href="https://carto.com/attribution/">CARTO</a>';

// CARTO Positron raster tiles. The `{r}` placeholder is Leaflet's retina
// suffix; CARTO only serves these at zoom levels up to 20.
const CARTO_POSITRON_URL =
  "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png";

// OSM-derived community tile services used when no CARTO key is configured
// (and as a safety net if CARTO stops answering). They are used because this
// app cannot control the Referer header of its tile requests in its hosting
// context, and the OSM Foundation tile service answers referer-less requests
// with its policy block tile. Both providers require the attribution below and
// fair use (no prefetching, no bulk downloads, no header spoofing).
const FALLBACK_PROVIDERS = [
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

// The key is read at runtime only. It is never logged and never written to a
// committed file; `.env.example` documents the variable with a blank value.
export function readCartoApiKey(env = import.meta.env) {
  const raw = env?.VITE_CARTO_API_KEY;
  if (typeof raw !== "string") return "";
  return raw.trim();
}

// CARTO requires the key as the `key` query parameter on every basemaps tile
// URL (not `api_key`). With no key the URL stays clean so the fallback list can
// be used without accidentally shipping an empty credential.
export function positronTileProvider(apiKey = readCartoApiKey()) {
  const key = typeof apiKey === "string" ? apiKey.trim() : "";
  const hasKey = key.length > 0;

  return Object.freeze({
    id: "carto-positron",
    label: "CARTO Positron",
    url: hasKey
      ? `${CARTO_POSITRON_URL}?key=${encodeURIComponent(key)}`
      : CARTO_POSITRON_URL,
    subdomains: "abcd",
    maxZoom: 20,
    attribution: CARTO_ATTRIBUTION,
    usesCartoKey: hasKey,
    hasKey,
  });
}

// Positron first when a key exists; otherwise the app keeps rendering with the
// OSM-derived providers, because CARTO answers keyless tiles with an
// "API KEY REQUIRED" placeholder image instead of map data.
//
// `carto: false` opts a consumer out entirely (the volunteer navigation map
// must keep its existing OSM tiles even when a key is configured), in which
// case the result is exactly the historical OSM fallback list.
export function getTileProviders({
  carto = true,
  apiKey = readCartoApiKey(),
} = {}) {
  const key = typeof apiKey === "string" ? apiKey.trim() : "";
  const providers =
    carto && key.length > 0
      ? [positronTileProvider(key), ...FALLBACK_PROVIDERS]
      : [...FALLBACK_PROVIDERS];

  return Object.freeze(providers.map((provider) => Object.freeze({ ...provider })));
}

export const TILE_PROVIDERS = getTileProviders();

export function nextTileProvider(currentId, providers = TILE_PROVIDERS) {
  const index = providers.findIndex(
    (provider) => provider.id === currentId,
  );

  if (index === -1) return null;

  return providers[index + 1] ?? null;
}
