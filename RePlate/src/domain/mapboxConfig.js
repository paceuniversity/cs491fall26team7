// Mapbox GL configuration. The key is a public pk. token and the style is the
// owner's "Uber Eats-style" Mapbox Standard theme, taken verbatim from their
// hosted map so our renderer and that page look the same.

// A VITE_MAPBOX_MAP_KEY in the environment wins; otherwise the owner-supplied
// public key below is used, so the app needs no local setup.
const BUILT_IN_MAP_KEY =
  "pk.eyJ1Ijoia2FybDA1IiwiYSI6ImNteGZrYXV5MTA3a3oyeW9tY3d1ejcyOWgifQ.O-TTH_TlT598Rg6WX3Lj1w";

export const MAPBOX_ACCESS_KEY =
  (typeof import.meta !== "undefined" &&
    import.meta.env &&
    import.meta.env.VITE_MAPBOX_MAP_KEY) ||
  BUILT_IN_MAP_KEY;

// Byte-faithful copy of the owner's style: one Mapbox Standard import carrying
// the palette config, and no root sources or layers of our own.
export const REPLATE_MAP_STYLE = {
  "version": 8,
  "imports": [
    {
      "id": "basemap",
      "url": "mapbox://styles/mapbox/standard",
      "config": {
        "theme": "default",
        "lightPreset": "day",
        "show3dObjects": false,
        "colorTrunks": "hsl(235, 20%, 80%)",
        "colorRoads": "#ffffff",
        "colorMotorways": "hsl(214, 23%, 80%)",
        "colorWater": "#A0D9F7",
        "colorRoadLabels": "hsl(0, 0%, 40%)",
        "colorPlaceLabels": "hsl(0, 0%, 20%)",
        "colorPointOfInterestLabels": "#848e94",
        "colorModePointOfInterestLabels": "single",
        "backgroundPointOfInterestLabels": "none",
        "showPointOfInterestLabels": false,
        "densityPointOfInterestLabels": 1,
        "showRoadLabels": true,
        "showTransitLabels": false,
        "showPedestrianRoads": true,
        "show3dBuildings": true,
        "colorGreenspace": "#C5E8A8",
        "colorBuildings": "#e8e8e8"
      }
    }
  ],
  "sources": {},
  "layers": []
};

// Where the owner's page centres its map.
export const REPLATE_MAP_CAMERA = {
  "center": [
    -73.95863389422558,
    40.66300007012282
  ],
  "zoom": 15.84762338037985,
  "pitch": 0,
  "bearing": 0
};

export const DEFAULT_ZOOM = 15;

// Mapbox requires its own credit as well as OpenStreetMap's.
export const MAP_ATTRIBUTION =
  '© <a href="https://www.mapbox.com/about/maps/" target="_blank" rel="noopener">Mapbox</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
