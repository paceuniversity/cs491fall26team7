// Tile-source policy: the map deliberately uses OSM-derived community tiles
// (OpenStreetMap Germany primary, OSM France HOT fallback) instead of
// tile.openstreetmap.org. The hosting context strips the Referer header, and
// the OSM Foundation tile service answers referer-less requests with a policy
// block tile. These providers need no API key, so the maps carry no CARTO or
// other paid tile dependency.
export const MAP_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

// OSM-derived community tile services. They are used because this app cannot
// control the Referer header of its tile requests in its hosting context, and
// the OSM Foundation tile service answers referer-less requests with its policy
// block tile. Both providers require the attribution below and fair use (no
// prefetching, no bulk downloads, no header spoofing).
const PROVIDERS = [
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

export const TILE_PROVIDERS = Object.freeze(
  PROVIDERS.map((provider) => Object.freeze(provider)),
);

export function nextTileProvider(currentId) {
  const index = TILE_PROVIDERS.findIndex(
    (provider) => provider.id === currentId,
  );

  if (index === -1) return null;

  return TILE_PROVIDERS[index + 1] ?? null;
}
