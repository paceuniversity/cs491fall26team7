// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import DeliveryRouteMap from "./DeliveryRouteMap";
import {
  MAPBOX_ACCESS_KEY,
  REPLATE_MAP_STYLE,
} from "../domain/mapboxConfig";
import { distanceKm } from "../domain/geo";
import { fetchRoute } from "../services/routeService";

vi.mock("../services/routeService", () => ({
  fetchRoute: vi.fn(),
}));

const OSM_CREDIT = "OpenStreetMap";

const PICKUP = { latitude: 40.7411, longitude: -73.9897 };
const DROPOFF = { latitude: 40.71, longitude: -73.95 };
const ROUTE = {
  distanceMeters: 5230.4,
  durationSeconds: 742.8,
  points: [
    [40.7411, -73.9897],
    [40.73, -73.97],
    [40.71, -73.95],
  ],
};

const VECTOR_TILE = "https://tiles.openfreemap.org/planet/14/4825/6158.pbf";
const STYLE_URL =
  "https://api.mapbox.com/styles/v1/mapbox/standard?access_token=pk.test";

const PLANNED_STOPS = [
  {
    location: { latitude: 40.7, longitude: -74 },
    kind: "pickup",
    label: "Pick up at 1 Market St",
  },
  {
    location: { latitude: 40.72, longitude: -73.99 },
    kind: "pickup",
    label: "Pick up at 10 Market St",
  },
  {
    location: { latitude: 40.8, longitude: -73.98 },
    kind: "delivery",
    label: "Deliver to 9 Elm St",
  },
];

const PLANNED_GEOMETRY = [
  [40.68, -74.01],
  [40.7, -74],
  [40.8, -73.98],
];

const {
  mapInstances,
  markerInstances,
  attributionMock,
  navigationMock,
  mapboxMock,
  supportedMock,
  failNextConstruct,
  canvasState,
  resizeObservers,
  FakeResizeObserver,
  frameQueue,
  cancelledFrames,
  motionState,
  requestFrame,
} = vi.hoisted(() => {
  const mapInstances = [];
  const markerInstances = [];
  const failNextConstruct = { error: null };
  // Flip to false to model a canvas whose getContext() hands back nothing.
  const canvasState = { gl: true };

  function requestFrame(callback) {
    nextFrame += 1;
    frameQueue.push({ id: nextFrame, callback });
    return nextFrame;
  }

  class FakeMap {
    constructor(options) {
      if (failNextConstruct.error) {
        const { error } = failNextConstruct;
        failNextConstruct.error = null;
        throw error;
      }

      this.options = options;
      this.styles = [options.style];
      this.handlers = {};
      this.sources = [];
      this.layers = [];
      this.controls = [];
      this.fitted = [];
      this.paintProperties = [];
      this.removed = false;
      this.center = options.center;
      this.resize = vi.fn();
      this.remove = vi.fn(() => {
        this.removed = true;
      });
      mapInstances.push(this);
    }

    on(event, handler) {
      (this.handlers[event] ||= []).push(handler);
      return this;
    }

    once(event, handler) {
      this.on(event, handler);
      return this;
    }

    emit(event, payload) {
      (this.handlers[event] || []).forEach((handler) => handler(payload));
    }

    addSource(id, source) {
      const record = {
        id,
        source: {
          ...source,
          setData: vi.fn((data) => {
            record.source.data = data;
          }),
        },
      };
      this.sources.push(record);
    }

    addLayer(layer, beforeId) {
      const index = beforeId
        ? this.layers.findIndex((candidate) => candidate.id === beforeId)
        : -1;
      if (index === -1) this.layers.push(layer);
      else this.layers.splice(index, 0, layer);
    }

    removeLayer(id) {
      this.layers = this.layers.filter((layer) => layer.id !== id);
    }

    removeSource(id) {
      this.sources = this.sources.filter((source) => source.id !== id);
    }

    getSource(id) {
      return this.sources.find((source) => source.id === id)?.source;
    }

    getLayer(id) {
      return this.layers.find((layer) => layer.id === id);
    }

    addControl(control, position) {
      this.controls.push({ control, position });
    }


    getStyle() {
      return this.styles[this.styles.length - 1];
    }

    getCanvas() {
      return {
        getContext: () => (canvasState.gl ? { canvas: true } : null),
      };
    }

    // A full style swap (`diff: false`) throws every source and layer away with
    // the old style, exactly like Mapbox does.
    setStyle(style, options) {
      if (failNextConstruct.setStyleError) {
        const { setStyleError } = failNextConstruct;
        failNextConstruct.setStyleError = null;
        throw setStyleError;
      }
      this.styleOptions = options;
      this.styles.push(style);
      if (options?.diff === false) {
        this.sources = [];
        this.layers = [];
      }
      return this;
    }

    fitBounds(bounds, options) {
      this.fitted.push({ bounds, options });
    }

    setCenter(center) {
      this.center = center;
    }

    setPaintProperty(layerId, property, value) {
      this.paintProperties.push({ layerId, property, value });

      const layer = this.layers.find((candidate) => candidate.id === layerId);
      if (layer) layer.paint = { ...layer.paint, [property]: value };
    }
  }

  class FakeMarker {
    constructor(options) {
      this.options = options;
      this.lngLat = null;
      this.removed = false;
      markerInstances.push(this);
    }

    setLngLat(lngLat) {
      this.lngLat = lngLat;
      return this;
    }

    setPopup(popup) {
      this.popup = popup;
      return this;
    }

    getElement() {
      return this.options.element;
    }

    addTo(map) {
      this.map = map;
      // Marker elements are appended to the map container in the browser, and
      // `isConnected` is what tells the component whether it still is.
      map?.options?.container?.appendChild?.(this.options.element);
      return this;
    }

    remove() {
      this.removed = true;
      this.options.element?.remove?.();
    }
  }

  class FakePopup {
    constructor(options) {
      this.options = options;
      this.text = "";
    }

    setText(text) {
      this.text = text;
      return this;
    }
  }

  class FakeAttributionControl {
    constructor(options) {
      this.options = options;
    }
  }

  class FakeNavigationControl {
    constructor(options) {
      this.options = options;
    }
  }

  class FakeLngLatBounds {
    constructor(southWest, northEast) {
      this.southWest = southWest;
      this.northEast = northEast;
    }

    extend() {
      return this;
    }
  }

  const supportedMock = vi.fn(() => true);

  const resizeObservers = [];
  const frameQueue = [];
  const cancelledFrames = new Set();
  const motionState = { reduced: false };
  let nextFrame = 0;

  class FakeResizeObserver {
    constructor(callback) {
      this.callback = callback;
      this.disconnected = false;
      resizeObservers.push(this);
    }

    observe(element) {
      this.element = element;
    }

    unobserve() {}

    disconnect() {
      this.disconnected = true;
    }

    trigger(entries) {
      this.callback(entries, this);
    }
  }

  return {
    mapInstances,
    markerInstances,
    attributionMock: FakeAttributionControl,
    navigationMock: FakeNavigationControl,
    supportedMock,
    mapboxMock: {
      Map: FakeMap,
      Marker: FakeMarker,
      Popup: FakePopup,
      AttributionControl: FakeAttributionControl,
      NavigationControl: FakeNavigationControl,
      LngLatBounds: FakeLngLatBounds,
      supported: supportedMock,
      accessToken: "",
    },
    failNextConstruct,
    canvasState,
    resizeObservers,
    FakeResizeObserver,
    frameQueue,
    cancelledFrames,
    motionState,
    requestFrame,
  };
});

vi.mock("mapbox-gl", () => ({ default: mapboxMock, ...mapboxMock }));

beforeEach(() => {
  mapInstances.length = 0;
  markerInstances.length = 0;
  failNextConstruct.error = null;
  failNextConstruct.setStyleError = null;
  canvasState.gl = true;
  resizeObservers.length = 0;
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  frameQueue.length = 0;
  cancelledFrames.clear();
  motionState.reduced = false;
  vi.stubGlobal("requestAnimationFrame", requestFrame);
  vi.stubGlobal("cancelAnimationFrame", (id) => {
    cancelledFrames.add(id);
  });
  vi.stubGlobal("matchMedia", (query) => ({
    matches: motionState.reduced,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  supportedMock.mockReturnValue(true);
  fetchRoute.mockResolvedValue(null);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

// The map is built after the style fetch resolves, so assertions wait for the
// instance count instead of reading it synchronously.
async function mapsBuilt(count = 1) {
  await waitFor(() => expect(mapInstances.length).toBe(count));
  return mapInstances[mapInstances.length - 1];
}

function lastMap() {
  return mapInstances[mapInstances.length - 1];
}

function renderMap(props = {}) {
  return render(<DeliveryRouteMap pickup={PICKUP} dropoff={DROPOFF} {...props} />);
}

// Run every animation frame queued for this instant, as the browser would.
function driveFrames(timestamp) {
  const pending = frameQueue.splice(0, frameQueue.length);

  for (const frame of pending) {
    if (!cancelledFrames.has(frame.id)) frame.callback(timestamp);
  }
}

function emitError(map, { status, url, message }) {
  map.emit("error", {
    error: Object.assign(new Error(message ?? String(status)), { status, url }),
  });
}

describe("DeliveryRouteMap attribution", () => {
  it("uses a compact control of our own with only the OSM credit", async () => {
    renderMap();

    const map = await mapsBuilt();
    expect(map.options.attributionControl).toBe(false);

    const attributions = map.controls.filter(
      ({ control }) => control instanceof attributionMock,
    );
    expect(attributions).toHaveLength(1);
    expect(attributions[0].position).toBe("bottom-right");

    const { control } = attributions[0];
    expect(control.options.compact).toBe(true);
    expect(control.options.customAttribution).toContain(OSM_CREDIT);
    expect(control.options.customAttribution).not.toMatch(
      /MapLibre|OpenFreeMap|OpenMapTiles/,
    );
  });

  it("gives an interactive map its own zoom controls", async () => {
    renderMap();

    const map = await mapsBuilt();
    const navigation = map.controls.find(
      ({ control }) => control instanceof navigationMock,
    );

    expect(navigation).toBeDefined();
    expect(navigation.position).toBe("top-right");
    expect(navigation.control.options.showZoom).toBe(true);
    expect(navigation.control.options.showCompass).toBe(false);
  });

  it("keeps the wheel off until a surface asks for it", async () => {
    renderMap();

    const map = await mapsBuilt();
    expect(map.options.scrollZoom).toBe(false);
    // The other gestures follow `interactive`, not the wheel.
    expect(map.options.doubleClickZoom).toBe(true);
    expect(map.options.touchZoomRotate).toBe(true);
  });

  it("enables wheel zoom when the caller asks for it", async () => {
    renderMap({ scrollWheelZoom: true });

    const map = await mapsBuilt();
    expect(map.options.scrollZoom).toBe(true);
  });

  it("turns every gesture off on a static map", async () => {
    render(<DeliveryRouteMap pickup={PICKUP} interactive={false} />);

    const map = await mapsBuilt();
    expect(map.options.dragPan).toBe(false);
    expect(map.options.boxZoom).toBe(false);
    expect(map.options.doubleClickZoom).toBe(false);
    expect(map.options.touchZoomRotate).toBe(false);
    expect(map.options.keyboard).toBe(false);
  });

  it("keeps zoom controls off a static map", async () => {
    render(<DeliveryRouteMap pickup={PICKUP} interactive={false} />);

    const map = await mapsBuilt();

    expect(
      map.controls.some(({ control }) => control instanceof navigationMock),
    ).toBe(false);
  });

  it("hands Mapbox the owner's Standard style and the public key", async () => {
    renderMap();

    const map = await mapsBuilt();
    const style = map.options.style;

    expect(style).toEqual(REPLATE_MAP_STYLE);
    expect(style.imports[0]).toMatchObject({
      id: "basemap",
      url: "mapbox://styles/mapbox/standard",
    });
    expect(style.imports[0].config.colorRoads).toBe("#ffffff");
    expect(style.imports[0].config.showPointOfInterestLabels).toBe(false);

    // The token is set once at module load; the key itself is never printed.
    expect(mapboxMock.accessToken).toHaveLength(MAPBOX_ACCESS_KEY.length);
    expect(mapboxMock.accessToken.startsWith("pk.")).toBe(true);
  });

  it("replaces every source credit with the single OSM one", async () => {
    renderMap();

    const map = await mapsBuilt();
    const sources = Object.values(map.options.style.sources);

    expect(sources.every((source) => source.attribution?.includes(OSM_CREDIT))).toBe(
      true,
    );
    expect(JSON.stringify(map.options.style.sources)).not.toMatch(
      /MapLibre|OpenFreeMap|OpenMapTiles|Natural Earth/,
    );
  });


});

describe("DeliveryRouteMap with Mapbox GL", () => {
  it("renders nothing without any point", () => {
    const { container } = render(<DeliveryRouteMap />);

    expect(container.querySelector(".delivery-map")).toBeNull();
    expect(mapInstances).toHaveLength(0);
  });

  it("centres on the pickup, then the drop-off, then the courier", async () => {
    renderMap({ zoom: 16 });
    const map = await mapsBuilt();
    expect(map.options.zoom).toBe(16);
    expect(map.options.center).toEqual([-73.9897, 40.7411]);
    expect(
      document.querySelector('[role="img"][aria-label="Delivery route map"]'),
    ).not.toBeNull();

    cleanup();
    render(<DeliveryRouteMap dropoff={DROPOFF} />);
    expect((await mapsBuilt(2)).options.center).toEqual([-73.95, 40.71]);

    cleanup();
    render(<DeliveryRouteMap live={{ latitude: 40.73, longitude: -73.97 }} />);
    expect((await mapsBuilt(3)).options.center).toEqual([-73.97, 40.73]);
  });

  it("adds pickup, drop-off and courier markers", async () => {
    render(
      <DeliveryRouteMap
        pickup={PICKUP}
        dropoff={DROPOFF}
        live={{ latitude: 40.73, longitude: -73.97 }}
        pickupLabel="Pickup at the cafe"
      />,
    );
    await mapsBuilt();

    expect(markerInstances).toHaveLength(3);
    expect(markerInstances.map((marker) => marker.lngLat)).toEqual([
      [-73.9897, 40.7411],
      [-73.95, 40.71],
      [-73.97, 40.73],
    ]);
    expect(markerInstances[0].popup.text).toBe("Pickup at the cafe");
    expect(markerInstances[1].popup.text).toBe("Drop-off");
    expect(markerInstances[2].popup.text).toBe("Volunteer");
    expect(
      markerInstances[0].options.element.querySelector(".delivery-map-pin-dot")
        .style.backgroundColor,
    ).toBe("rgb(15, 118, 110)");
    expect(markerInstances[2].options.element.className).toBe("delivery-map-live");
  });

  it("draws the route layers and reports the parsed values", async () => {
    fetchRoute.mockResolvedValue(ROUTE);
    const onRoute = vi.fn();

    renderMap({ onRoute });
    const map = await mapsBuilt();
    map.emit("load");

    await waitFor(() => expect(map.layers).toHaveLength(3));
    expect(map.getSource("route").data.geometry.type).toBe("LineString");
    expect(map.layers.map((layer) => layer.id)).toEqual([
      "pin-ring-fill",
      "route-casing",
      "route-line",
    ]);
    expect(map.getLayer("route-line").paint["line-color"]).toBe("#376f5b");
    expect(onRoute).toHaveBeenCalledWith({
      distanceMeters: 5230.4,
      durationSeconds: 742.8,
    });
  });

  it("reports null and falls back to a dashed direct line", async () => {
    fetchRoute.mockResolvedValue(null);
    const onRoute = vi.fn();

    renderMap({ onRoute });
    const map = await mapsBuilt();
    map.emit("load");

    await waitFor(() => expect(onRoute).toHaveBeenCalledWith(null));
    await waitFor(() => expect(map.getLayer("direct-line")).toBeDefined());
    expect(map.layers.map((layer) => layer.id)).toEqual([
      "pin-ring-fill",
      "direct-line",
    ]);
    expect(map.getLayer("direct-line").paint["line-dasharray"]).toEqual([2, 2]);
  });

  it("draws a solid crescent on arcFallback and no dashed line", async () => {
    fetchRoute.mockResolvedValue(null);
    const onRoute = vi.fn();

    renderMap({ arcFallback: true, onRoute });
    const map = await mapsBuilt();
    map.emit("load");

    await waitFor(() => expect(onRoute).toHaveBeenCalledWith(null));
    await waitFor(() => expect(map.getLayer("arc-fallback-line")).toBeDefined());

    const layer = map.getLayer("arc-fallback-line");
    const coordinates = map.getSource("arc-fallback").data.geometry.coordinates;

    expect(layer.paint["line-dasharray"]).toBeUndefined();
    expect(layer.paint["line-opacity"]).toBe(0.55);
    expect(map.getSource("arc-fallback").data.geometry.type).toBe("LineString");
    expect(coordinates).toHaveLength(25);
    expect(coordinates[0]).toEqual([PICKUP.longitude, PICKUP.latitude]);
    expect(coordinates[24]).toEqual([DROPOFF.longitude, DROPOFF.latitude]);
    // Not the dashed straight fallback.
    expect(map.getLayer("direct-line")).toBeUndefined();
    expect(map.getSource("direct")).toBeUndefined();
  });

  it("dashes the crescent for a preview, without asking for a route", async () => {
    const view = renderMap({
      variant: "minimal",
      compact: true,
      arcFallback: true,
      arcStyle: "dashed",
    });
    const map = await mapsBuilt();
    map.emit("load");

    await waitFor(() => expect(map.getLayer("arc-fallback-line")).toBeDefined());

    const layer = map.getLayer("arc-fallback-line");

    expect(layer.paint["line-dasharray"]).toEqual([2, 1.6]);
    expect(layer.paint["line-opacity"]).toBe(0.7);
    expect(view.container.querySelector(".delivery-map--compact")).not.toBeNull();
    expect(fetchRoute).not.toHaveBeenCalled();
  });

  it("fades the covered part and clears the remaining line on arrival", async () => {
    const view = render(
      <DeliveryRouteMap
        pickup={PICKUP}
        dropoff={DROPOFF}
        routeGeometry={PLANNED_GEOMETRY}
        coveredGeometry={PLANNED_GEOMETRY.slice(0, 2)}
      />,
    );

    const map = await mapsBuilt();
    map.emit("load");

    await waitFor(() => expect(map.getSource("route-covered")).toBeDefined());
    const coveredPaint = map.getLayer("route-covered-line").paint;
    expect(coveredPaint["line-color"]).toBe("#376f5b");
    expect(coveredPaint["line-width"]).toBe(3);
    expect(coveredPaint["line-opacity"]).toBe(0.25);
    const layerIds = map.layers.map((layer) => layer.id);
    expect(layerIds.indexOf("route-covered-line")).toBeLessThan(
      layerIds.indexOf("route-line"),
    );
    // Under the proximity ring too, so the halo is never painted over.
    expect(layerIds.indexOf("route-covered-line")).toBeLessThan(
      layerIds.indexOf("pin-ring-fill"),
    );
    expect(map.getSource("route-covered").data.geometry.coordinates).toHaveLength(2);
    expect(map.getSource("route").data.geometry.coordinates).toHaveLength(3);

    // Arrival: no remaining line, the whole route drawn faded.
    view.rerender(
      <DeliveryRouteMap pickup={PICKUP} dropoff={DROPOFF} coveredGeometry={PLANNED_GEOMETRY} />,
    );

    await waitFor(() =>
      expect(map.getSource("route").data.features).toEqual([]),
    );
    expect(map.getSource("route-covered").data.geometry.coordinates).toHaveLength(3);
    expect(map.getSource("route-covered").setData).toHaveBeenCalled();
    expect(map.layers.map((layer) => layer.id)).toContain("route-covered-line");
  });

  it("dims the remaining line as the volunteer closes in", async () => {
    const view = render(
      <DeliveryRouteMap
        pickup={PICKUP}
        dropoff={DROPOFF}
        routeGeometry={PLANNED_GEOMETRY}
      />,
    );

    const map = await mapsBuilt();
    map.emit("load");
    await waitFor(() => expect(map.getLayer("route-line")).toBeDefined());
    expect(map.getLayer("route-line").paint["line-opacity"]).toBe(1);

    view.rerender(
      <DeliveryRouteMap
        pickup={PICKUP}
        dropoff={DROPOFF}
        routeGeometry={PLANNED_GEOMETRY}
        remainingOpacity={0.725}
      />,
    );
    await waitFor(() =>
      expect(map.getLayer("route-line").paint["line-opacity"]).toBe(0.725),
    );

    view.rerender(
      <DeliveryRouteMap
        pickup={PICKUP}
        dropoff={DROPOFF}
        routeGeometry={PLANNED_GEOMETRY}
        remainingOpacity={0.495}
      />,
    );
    await waitFor(() =>
      expect(map.getLayer("route-line").paint["line-opacity"]).toBe(0.495),
    );

    const values = map.paintProperties
      .filter((entry) => entry.layerId === "route-line")
      .map((entry) => entry.value);

    expect(values).toEqual([...values].sort((first, second) => second - first));
    // One map, one layer: the fade never rebuilds either.
    expect(mapInstances).toHaveLength(1);
    expect(map.layers.filter((layer) => layer.id === "route-line")).toHaveLength(1);
  });

  it("draws no covered layer when there is nothing behind the volunteer", async () => {
    render(
      <DeliveryRouteMap
        pickup={PICKUP}
        dropoff={DROPOFF}
        routeGeometry={PLANNED_GEOMETRY}
      />,
    );

    const map = await mapsBuilt();
    map.emit("load");

    await waitFor(() => expect(map.getSource("route")).toBeDefined());
    expect(map.getSource("route-covered")).toBeUndefined();
    expect(map.getLayer("route-covered-line")).toBeUndefined();
  });

  it("never fetches a route for the minimal variant", async () => {
    renderMap({ variant: "minimal" });
    await mapsBuilt();

    expect(fetchRoute).not.toHaveBeenCalled();
    expect(document.querySelector(".delivery-map")).toHaveClass(
      "delivery-map--minimal",
    );
  });

  it("shows the summary chip for a resolved route", async () => {
    fetchRoute.mockResolvedValue(ROUTE);

    const { container } = renderMap({});
    (await mapsBuilt()).emit("load");

    await waitFor(() =>
      expect(
        container.querySelector(".delivery-route-summary"),
      ).toHaveTextContent("5.2 km · 12 min drive"),
    );
  });

  it("shows the muted fallback copy when the route cannot be had", async () => {
    fetchRoute.mockResolvedValue(null);

    const { container } = renderMap({});
    (await mapsBuilt()).emit("load");

    await waitFor(() =>
      expect(
        container.querySelector(".delivery-route-summary"),
      ).toHaveTextContent("Route unavailable, showing a direct line."),
    );
  });

  it("falls back to the hosted frame on the first tile error", async () => {
    const { container } = renderMap();
    const map = await mapsBuilt();

    await act(async () => {
      map.emit("load");
      emitError(map, { status: 403, url: VECTOR_TILE });
    });

    await waitFor(() =>
      expect(container.querySelector(".delivery-map-fallback")).not.toBeNull(),
    );
    expect(screen.getByText(/Showing the shared RePlate map/)).toBeInTheDocument();
    expect(
      container.querySelector('iframe[title="Shared RePlate map"]'),
    ).not.toBeNull();
    expect(container.querySelector(".delivery-map")).toHaveAttribute(
      "data-provider",
      "hosted",
    );
    expect(container.querySelector(".delivery-map")).toHaveAttribute(
      "data-fallback-reason",
      "token-rejected",
    );
    expect(
      container.querySelector(".delivery-map-fallback-detail"),
    ).toHaveTextContent(
      `Map key rejected for ${window.location.origin} (403). Add that origin to the token's URL restrictions.`,
    );
  });

  it("keeps a working style when a single tile fails after it painted", async () => {
    const { container } = renderMap();
    const map = await mapsBuilt();

    await act(async () => {
      map.emit("load");
      map.emit("idle");
      emitError(map, { status: 404, url: VECTOR_TILE });
    });

    expect(map.styles).toHaveLength(1);
    expect(container.querySelector(".delivery-map")).not.toHaveClass(
      "delivery-map--raster",
    );
    expect(container.querySelector(".delivery-map-error")).toBeNull();
    expect(map.removed).toBe(false);
  });


  it("keeps a loaded style that never goes idle", async () => {
    const { container } = renderMap();
    const map = await mapsBuilt();

    vi.useFakeTimers();
    await act(async () => {
      // Slow Standard style imports and zero-height containers never idle;
      // neither is a reason to hand over to the hosted frame any more.
      map.emit("load");
      vi.advanceTimersByTime(45000);
    });
    vi.useRealTimers();

    expect(container.querySelector(".delivery-map-fallback")).toBeNull();
    expect(container.querySelector(".delivery-map")).toHaveAttribute(
      "data-provider",
      "mapbox",
    );
    expect(map.removed).toBe(false);
  });

  it("keeps our map when it paints and goes idle", async () => {
    const { container } = renderMap();
    const map = await mapsBuilt();

    await act(async () => {
      map.emit("load");
      map.emit("idle");
    });

    expect(container.querySelector(".delivery-map-fallback")).toBeNull();
    expect(container.querySelector(".delivery-map")).toHaveAttribute(
      "data-provider",
      "mapbox",
    );
  });

  it("offers the hosted map and a retry when the key is rejected", async () => {
    const { container } = renderMap();
    const map = await mapsBuilt();

    await act(async () => {
      map.emit("load");
      emitError(map, { status: 403, url: VECTOR_TILE });
    });

    await waitFor(() =>
      expect(container.querySelector(".delivery-map-fallback")).not.toBeNull(),
    );
    expect(
      screen.getByRole("button", { name: "Try the detailed map again" }),
    ).toBeInTheDocument();
  });


  it("treats source metadata as progress and stays quiet", async () => {
    const { container } = renderMap();
    const map = await mapsBuilt();

    vi.useFakeTimers();
    await act(async () => {
      map.emit("load");
      emitError(map, { status: 404, url: VECTOR_TILE });
      map.emit("sourcedata", { sourceDataType: "metadata" });
      vi.advanceTimersByTime(45000);
    });
    vi.useRealTimers();

    expect(container.querySelector(".delivery-map-fallback")).toBeNull();
    expect(container.querySelector(".delivery-map")).toHaveAttribute(
      "data-provider",
      "mapbox",
    );
  });

  it("tries our map again when the fallback retry is pressed", async () => {
    const { container } = renderMap();
    const map = await mapsBuilt();

    await act(async () => {
      map.emit("load");
      emitError(map, { status: 403, url: VECTOR_TILE });
    });

    const retry = await screen.findByRole("button", {
      name: "Try the detailed map again",
    });
    await act(async () => {
      retry.click();
    });

    await mapsBuilt(2);
    expect(
      screen.queryByRole("button", { name: "Try the detailed map again" }),
    ).toBeNull();
    expect(container.querySelector(".delivery-map")).not.toHaveAttribute(
      "data-fallback-reason",
    );
    expect(
      container.querySelector(".delivery-map-fallback-detail"),
    ).toBeNull();
  });

  it("renders a placeholder, and no map, for unusable coordinates", () => {
    const { container } = render(
      <DeliveryRouteMap pickup={{ latitude: Number.NaN, longitude: -73.9 }} />,
    );

    expect(mapInstances).toHaveLength(0);
    expect(
      container.querySelector(".delivery-map-placeholder"),
    ).toHaveTextContent("Map appears once your address has coordinates.");
    expect(container.querySelector(".delivery-map-canvas")).toBeNull();
  });

  it("keeps the canvas mounted and unhidden whenever a point exists", async () => {
    const { container } = renderMap();
    await mapsBuilt();

    const canvas = container.querySelector(".delivery-map-canvas");
    expect(canvas).not.toBeNull();
    expect(canvas).toHaveAttribute("role", "img");
    expect(container.querySelector(".delivery-map")).toHaveAttribute(
      "data-has-point",
      "true",
    );
    expect(container.querySelector(".delivery-map-placeholder")).toBeNull();
  });

  it("accepts {lat, lng} coordinates like {latitude, longitude}", async () => {
    render(<DeliveryRouteMap pickup={{ lat: 40.7411, lng: -73.9897 }} />);

    expect((await mapsBuilt()).options.center).toEqual([-73.9897, 40.7411]);
  });

  it("initialises once for identical coordinates in a new object", async () => {
    const { rerender } = render(
      <DeliveryRouteMap pickup={{ latitude: 40.7411, longitude: -73.9897 }} />,
    );
    await mapsBuilt();

    rerender(
      <DeliveryRouteMap pickup={{ latitude: 40.7411, longitude: -73.9897 }} />,
    );
    expect(mapInstances).toHaveLength(1);

    rerender(
      <DeliveryRouteMap pickup={{ latitude: 40.75, longitude: -73.98 }} />,
    );

    // A moved pickup moves the one pin: the map is the same instance.
    expect(mapInstances).toHaveLength(1);
    expect(markerInstances).toHaveLength(1);
    expect(markerInstances[0].lngLat).toEqual([-73.98, 40.75]);
  });

  it("falls back when the map constructor throws", async () => {
    failNextConstruct.error = new Error("WebGL2 is not available");
    const { container } = renderMap();

    await waitFor(() =>
      expect(container.querySelector(".delivery-map-fallback")).not.toBeNull(),
    );
    expect(screen.getByText(/Showing the shared RePlate map/)).toBeInTheDocument();
    expect(
      container.querySelector(".delivery-map-fallback-detail"),
    ).toHaveTextContent("Map error: WebGL2 is not available");
    expect(container.querySelector(".delivery-map")).toHaveAttribute(
      "data-fallback-reason",
      "init",
    );
  });

  it("tells the caller once when the map itself fails", async () => {
    failNextConstruct.error = new Error("WebGL2 is not available");
    const onMapError = vi.fn();

    renderMap({ onMapError });

    await waitFor(() =>
      expect(onMapError).toHaveBeenCalledWith({ reason: "init" }),
    );
    expect(onMapError).toHaveBeenCalledTimes(1);
  });

  it("tells the caller when the tiles never paint", async () => {
    const onMapError = vi.fn();
    renderMap({ onMapError });
    const map = await mapsBuilt();

    await act(async () => {
      map.emit("load");
      emitError(map, { status: 403, url: VECTOR_TILE });
    });

    await waitFor(() =>
      expect(onMapError).toHaveBeenCalledWith({ reason: "token-rejected" }),
    );
    expect(onMapError).toHaveBeenCalledTimes(1);
  });

  it("stays quiet for a map that loads", async () => {
    const onMapError = vi.fn();
    renderMap({ onMapError });
    const map = await mapsBuilt();

    await act(async () => {
      map.emit("load");
      map.emit("idle");
    });

    expect(onMapError).not.toHaveBeenCalled();
  });

  it("falls back when this browser has no WebGL", async () => {
    supportedMock.mockReturnValue(false);

    const { container } = renderMap();

    expect(mapInstances).toHaveLength(0);
    await waitFor(() =>
      expect(container.querySelector(".delivery-map-fallback")).not.toBeNull(),
    );
    expect(container.querySelector(".delivery-map-canvas")).not.toBeNull();
    const detail = container.querySelector(".delivery-map-fallback-detail");
    expect(detail).toHaveTextContent("This browser cannot render WebGL maps.");
    expect(detail.textContent).not.toMatch(/\d{3}/);
    expect(container.querySelector(".delivery-map")).toHaveAttribute(
      "data-fallback-reason",
      "unsupported",
    );
  });

  it("falls back when the map never reaches load", async () => {
    vi.useFakeTimers();
    const { container } = renderMap();
    expect(mapInstances).toHaveLength(1);

    await act(async () => {
      vi.advanceTimersByTime(20000);
    });
    vi.useRealTimers();

    await waitFor(() =>
      expect(container.querySelector(".delivery-map-fallback")).not.toBeNull(),
    );
    expect(console.warn).toHaveBeenCalledWith(
      "Map unavailable:",
      "The map did not finish loading in 20 s.",
    );
    expect(container.querySelector(".delivery-map")).toHaveAttribute(
      "data-fallback-reason",
      "timeout",
    );
  });

  it("names the key at once when a 403 arrives before the style loads", async () => {
    const { container } = renderMap();
    const map = await mapsBuilt();

    await act(async () => {
      emitError(map, { status: 403, url: STYLE_URL });
    });

    await waitFor(() =>
      expect(container.querySelector(".delivery-map-fallback")).not.toBeNull(),
    );
    expect(
      container.querySelector(".delivery-map-fallback-detail"),
    ).toHaveTextContent(/Map key rejected.*URL restrictions/);
    expect(container.querySelector(".delivery-map")).toHaveAttribute(
      "data-fallback-reason",
      "token-rejected",
    );
    expect(map.styles).toHaveLength(1);
  });

  it("keeps our map when a sprite or tile error is not an auth failure", async () => {
    const { container } = renderMap();
    const map = await mapsBuilt();

    await act(async () => {
      map.emit("load");
      emitError(map, {
        status: 404,
        url: "https://api.mapbox.com/styles/v1/mapbox/standard/sprite@2x.png",
        message: "Not Found",
      });
      emitError(map, { status: 500, url: VECTOR_TILE, message: "Server Error" });
    });

    expect(container.querySelector(".delivery-map-fallback")).toBeNull();
    expect(container.querySelector(".delivery-map")).toHaveAttribute(
      "data-provider",
      "mapbox",
    );
    expect(container.querySelector(".delivery-map")).not.toHaveAttribute(
      "data-fallback-reason",
    );
    expect(map.removed).toBe(false);
    // Logged once with the message and status, then left alone.
    expect(console.warn).toHaveBeenCalledTimes(1);
    expect(console.warn).toHaveBeenCalledWith(
      "[map] non-fatal map error",
      404,
      "Not Found",
    );
  });

  it("accepts software-rendered WebGL instead of refusing it", async () => {
    renderMap();
    await mapsBuilt();

    expect(supportedMock).toHaveBeenCalledWith({
      failIfMajorPerformanceCaveat: false,
    });
  });

  it("falls back when the map's canvas has no GL context", async () => {
    canvasState.gl = false;
    const { container } = renderMap();

    const map = await mapsBuilt();
    await waitFor(() =>
      expect(container.querySelector(".delivery-map-fallback")).not.toBeNull(),
    );
    expect(container.querySelector(".delivery-map")).toHaveAttribute(
      "data-fallback-reason",
      "unsupported",
    );
    expect(container.querySelector(".delivery-map-fallback-detail")).toHaveTextContent(
      "This browser cannot render WebGL maps.",
    );
    expect(map.removed).toBe(true);
  });

  it("retries once with the plain style before giving up on the Standard style", async () => {
    const { container } = renderMap();
    const map = await mapsBuilt();

    await act(async () => {
      emitError(map, {
        status: null,
        url: STYLE_URL,
        message: "Failed to load style",
      });
    });

    expect(map.styles).toHaveLength(2);
    expect(map.getStyle()).toBe("mapbox://styles/mapbox/light-v11");
    expect(console.info).toHaveBeenCalledTimes(1);
    expect(console.warn).not.toHaveBeenCalled();
    expect(container.querySelector(".delivery-map-fallback")).toBeNull();

    // A second style failure does not start another retry.
    await act(async () => {
      emitError(map, {
        status: null,
        url: STYLE_URL,
        message: "Failed to load style",
      });
    });
    expect(map.styles).toHaveLength(2);

    // The plain style comes up and the map stays.
    await act(async () => {
      map.emit("load");
    });

    expect(container.querySelector(".delivery-map-fallback")).toBeNull();
    expect(container.querySelector(".delivery-map")).toHaveAttribute(
      "data-provider",
      "mapbox",
    );
  });

  it("reports a style the fallback style could not replace", async () => {
    const { container } = renderMap();
    const map = await mapsBuilt();
    failNextConstruct.setStyleError = new Error("setStyle refused");

    await act(async () => {
      emitError(map, {
        status: null,
        url: STYLE_URL,
        message: "Failed to load style",
      });
    });

    await waitFor(() =>
      expect(container.querySelector(".delivery-map-fallback")).not.toBeNull(),
    );
    expect(container.querySelector(".delivery-map")).toHaveAttribute(
      "data-fallback-reason",
      "style-failed",
    );
    expect(
      container.querySelector(".delivery-map-fallback-detail"),
    ).toHaveTextContent("Map error: setStyle refused");
  });

  it("falls back when the WebGL context is lost", async () => {
    const { container } = renderMap();
    const map = await mapsBuilt();

    await act(async () => {
      map.emit("webglcontextlost");
    });

    await waitFor(() =>
      expect(container.querySelector(".delivery-map-fallback")).not.toBeNull(),
    );
    expect(container.querySelector(".delivery-map")).toHaveAttribute(
      "data-fallback-reason",
      "context-lost",
    );
    expect(container.querySelector(".delivery-map-fallback-detail")).toHaveTextContent(
      "The map lost its WebGL context. Reload the page.",
    );
  });

  it("resizes the canvas after the style loads", async () => {
    const { container } = renderMap();
    const map = await mapsBuilt();

    map.resize.mockClear();
    await act(async () => {
      map.emit("load");
    });

    expect(map.resize).toHaveBeenCalled();
    expect(container.querySelector(".delivery-map-canvas")).not.toBeNull();
  });

  it("resizes when the observed box changes, and only then", async () => {
    const { container } = renderMap();
    const map = await mapsBuilt();
    const observer = resizeObservers[resizeObservers.length - 1];

    expect(observer).toBeDefined();
    expect(observer.element).toBe(
      container.querySelector(".delivery-map-canvas"),
    );

    map.resize.mockClear();
    await act(async () => {
      observer.trigger([{ contentRect: { width: 640, height: 480 } }]);
    });
    expect(map.resize).toHaveBeenCalledTimes(1);

    // The same box again is not a reason to measure the canvas.
    await act(async () => {
      observer.trigger([{ contentRect: { width: 640, height: 480 } }]);
    });
    expect(map.resize).toHaveBeenCalledTimes(1);

    await act(async () => {
      observer.trigger([{ contentRect: { width: 320, height: 300 } }]);
    });
    expect(map.resize).toHaveBeenCalledTimes(2);
  });

  it("draws one expanding ring per centre below the route", async () => {
    render(
      <DeliveryRouteMap
        stops={PLANNED_STOPS}
        routeGeometry={PLANNED_GEOMETRY}
        variant="minimal"
      />,
    );

    const map = await mapsBuilt();
    map.emit("load");

    await waitFor(() => expect(map.getLayer("route-line")).toBeDefined());

    expect(map.layers.map((layer) => layer.id)).toEqual([
      "pin-ring-fill",
      "route-casing",
      "route-line",
    ]);
    // The dashed outline is gone: only the filled ring remains.
    expect(map.getLayer("pin-ring-line")).toBeUndefined();

    const source = map.getSource("pin-rings");
    expect(source.type).toBe("geojson");
    // One ring per centre, no staggered copies.
    expect(source.data.features).toHaveLength(PLANNED_STOPS.length);

    const feature = source.data.features[0];
    expect(feature.geometry.type).toBe("Polygon");
    expect(feature.geometry.coordinates[0]).toHaveLength(49);
    expect(feature.properties.color).toBe("#17c59c");
    expect(feature.properties.opacity).toBeCloseTo(0.22, 5);

    // The cycle starts at 12 m and at full strength.
    const [lng, lat] = feature.geometry.coordinates[0][0];
    const metres =
      distanceKm(PLANNED_STOPS[0].location, {
        latitude: lat,
        longitude: lng,
      }) * 1000;
    expect(metres).toBeGreaterThan(11.5);
    expect(metres).toBeLessThan(12.5);

    const fill = map.getLayer("pin-ring-fill");
    expect(fill.type).toBe("fill");
    expect(fill.paint).toEqual({
      "fill-color": ["get", "color"],
      // The fade travels in the feature, not in the paint.
      "fill-opacity": ["number", ["get", "opacity"], 0],
    });
  });

  it("draws no proximity ring on a static map", async () => {
    render(<DeliveryRouteMap pickup={PICKUP} interactive={false} />);

    const map = await mapsBuilt();
    map.emit("load");

    expect(map.getSource("pin-rings")).toBeUndefined();
    expect(map.getLayer("pin-ring-fill")).toBeUndefined();
    expect(map.layers).toHaveLength(0);
  });

  it("draws no ring when a caller turns the ring off", async () => {
    render(<DeliveryRouteMap pickup={PICKUP} showProximityRing={false} />);

    const map = await mapsBuilt();
    map.emit("load");

    expect(map.getSource("pin-rings")).toBeUndefined();
    expect(map.getLayer("pin-ring-fill")).toBeUndefined();
  });

  it("expands the one ring, then rests at the edge before repeating", async () => {
    render(<DeliveryRouteMap pickup={PICKUP} />);

    const map = await mapsBuilt();
    map.emit("load");

    const source = map.getSource("pin-rings");
    expect(source).toBeDefined();
    expect(source.data.features).toHaveLength(1);

    const radiusNow = () => {
      const [lng, lat] = source.data.features[0].geometry.coordinates[0][0];
      return distanceKm(PICKUP, { latitude: lat, longitude: lng }) * 1000;
    };
    const opacityNow = () => source.data.features[0].properties.opacity;

    // The first frame starts the clock at 12 m, full strength.
    driveFrames(1000);
    expect(radiusNow()).toBeCloseTo(12, 0);
    expect(opacityNow()).toBeCloseTo(0.22, 5);

    // Two 60 fps ticks later it is further out and fainter.
    const startingRadius = radiusNow();
    const startingOpacity = opacityNow();
    driveFrames(1016);
    driveFrames(1032);
    expect(radiusNow()).toBeGreaterThan(startingRadius);
    expect(opacityNow()).toBeLessThan(startingOpacity);

    // The visible 85% of the 3.6 s cycle ends at 3060 ms; after that the
    // wave rests at 60 m with no opacity at all.
    driveFrames(1000 + 3100);
    expect(radiusNow()).toBeCloseTo(60, 0);
    expect(opacityNow()).toBe(0);

    // A full cycle starts the sweep again from 12 m.
    driveFrames(1000 + 3600);
    expect(radiusNow()).toBeCloseTo(12, 0);
    expect(opacityNow()).toBeCloseTo(0.22, 5);
  });

  it("draws one still ring under reduced motion, and never sweeps", async () => {
    motionState.reduced = true;

    render(<DeliveryRouteMap pickup={PICKUP} />);

    const map = await mapsBuilt();
    map.emit("load");
    const source = map.getSource("pin-rings");
    expect(source).toBeDefined();

    const features = source.data.features;
    expect(features).toHaveLength(1);
    expect(features[0].properties.opacity).toBeCloseTo(0.12, 5);

    const [lng, lat] = features[0].geometry.coordinates[0][0];
    const metres =
      distanceKm(PICKUP, { latitude: lat, longitude: lng }) * 1000;
    expect(metres).toBeGreaterThan(59.5);
    expect(metres).toBeLessThan(60.5);

    while (frameQueue.length > 0) driveFrames(1000);

    expect(source.setData).not.toHaveBeenCalled();
  });

  it("cancels the pulse when the map unmounts", async () => {
    const { unmount } = render(<DeliveryRouteMap pickup={PICKUP} />);

    const map = await mapsBuilt();
    map.emit("load");

    driveFrames(1000);
    const pending = frameQueue.at(-1);
    expect(pending).toBeDefined();

    unmount();

    expect(cancelledFrames.has(pending.id)).toBe(true);
  });

  it("rings a lone pickup pin in its own hue", async () => {
    render(<DeliveryRouteMap pickup={PICKUP} />);

    const map = await mapsBuilt();
    map.emit("load");

    await waitFor(() => expect(map.getSource("pin-rings")).toBeDefined());

    const features = map.getSource("pin-rings").data.features;
    expect(features).toHaveLength(1);
    expect(features[0].properties.color).toBe("#0f766e");
  });

  it("re-adds the rings and the route after a style swap", async () => {
    render(
      <DeliveryRouteMap
        stops={PLANNED_STOPS}
        routeGeometry={PLANNED_GEOMETRY}
        variant="minimal"
      />,
    );

    const map = await mapsBuilt();
    map.emit("load");
    await waitFor(() => expect(map.getLayer("route-line")).toBeDefined());

    // A real style swap throws away every source and layer we added.
    map.sources = [];
    map.layers = [];

    await act(async () => {
      map.emit("style.load");
    });

    expect(map.getSource("pin-rings")).toBeDefined();
    expect(map.layers.map((layer) => layer.id)).toEqual([
      "pin-ring-fill",
      "route-casing",
      "route-line",
    ]);
  });

  it("re-attaches markers a style.load dropped", async () => {
    const { container } = renderMap();
    const map = await mapsBuilt();
    const marker = markerInstances[0];
    const element = marker.getElement();

    expect(element.isConnected).toBe(true);
    element.remove();
    expect(element.isConnected).toBe(false);

    const addTo = vi.spyOn(marker, "addTo");
    await act(async () => {
      map.emit("style.load");
    });

    expect(addTo).toHaveBeenCalledWith(map);
    expect(element.isConnected).toBe(true);
    expect(container.contains(element)).toBe(true);
  });

  it("re-attaches markers a styledata dropped", async () => {
    renderMap();
    const map = await mapsBuilt();
    const marker = markerInstances[0];
    const element = marker.getElement();

    await act(async () => {
      map.emit("load");
    });
    element.remove();

    const addTo = vi.spyOn(marker, "addTo");
    await act(async () => {
      map.emit("styledata");
    });

    expect(addTo).toHaveBeenCalledWith(map);
    expect(element.isConnected).toBe(true);
  });

  it("never removes a marker when the user zooms", async () => {
    renderMap();
    const map = await mapsBuilt();
    const marker = markerInstances[0];

    await act(async () => {
      map.emit("load");
      map.emit("zoomstart");
      map.emit("zoom");
      map.emit("zoomend");
    });

    expect(marker.removed).toBe(false);
    expect(marker.getElement().isConnected).toBe(true);
    expect(map.removed).toBe(false);
  });

  it("frames the map once and ignores later style repairs", async () => {
    fetchRoute.mockResolvedValue(ROUTE);

    renderMap();
    const map = await mapsBuilt();
    expect(map.fitted).toHaveLength(0);

    await act(async () => {
      map.emit("load");
    });
    expect(map.fitted).toHaveLength(1);

    await act(async () => {
      map.emit("style.load");
      map.emit("styledata");
      map.emit("moveend");
      map.emit("zoomend");
    });

    // The detour route would have refit the map; the camera only moves once.
    expect(map.fitted).toHaveLength(1);
  });

  it.each(["mousedown", "wheel", "touchstart", "dragstart", "zoomstart"])(
    "never frames the map after a %s interaction",
    async (event) => {
      renderMap();
      const map = await mapsBuilt();

      await act(async () => {
        map.emit(event);
      });

      await act(async () => {
        map.emit("load");
        map.emit("style.load");
        map.emit("styledata");
      });

      expect(map.fitted).toHaveLength(0);
    },
  );

  it("draws a numbered marker per planned stop and frames them all", async () => {
    render(<DeliveryRouteMap stops={PLANNED_STOPS} variant="minimal" />);

    const map = await mapsBuilt();

    expect(markerInstances).toHaveLength(3);
    expect(markerInstances.map((marker) => marker.lngLat)).toEqual([
      [-74, 40.7],
      [-73.99, 40.72],
      [-73.98, 40.8],
    ]);
    expect(markerInstances[0].options.element.className).toBe(
      "delivery-map-stop delivery-map-stop--pickup",
    );
    expect(markerInstances[0].options.element.textContent).toBe("1");
    expect(markerInstances[1].options.element.textContent).toBe("2");
    expect(markerInstances[2].options.element.className).toBe(
      "delivery-map-stop delivery-map-stop--delivery",
    );
    expect(markerInstances[2].options.element.textContent).toBe("3");
    expect(markerInstances[0].popup.text).toBe("Pick up at 1 Market St");
    // The first stop is the centre until the style loads and bounds take over.
    expect(map.options.center).toEqual([-74, 40.7]);

    map.emit("load");
    expect(map.fitted).toHaveLength(1);
    expect(map.fitted[0].bounds).toEqual([
      [-74, 40.7],
      [-73.98, 40.8],
    ]);
    expect(map.fitted[0].options).toEqual({ padding: 40, maxZoom: 17 });
  });

  it("draws the planned geometry without asking for a route", async () => {
    render(
      <DeliveryRouteMap
        stops={PLANNED_STOPS}
        routeGeometry={PLANNED_GEOMETRY}
        variant="minimal"
      />,
    );

    const map = await mapsBuilt();
    map.emit("load");

    await waitFor(() =>
      expect(map.layers.map((layer) => layer.id)).toEqual([
        "pin-ring-fill",
        "route-casing",
        "route-line",
      ]),
    );
    expect(fetchRoute).not.toHaveBeenCalled();
    expect(map.getSource("route").data.geometry.coordinates[0]).toEqual([
      -74.01, 40.68,
    ]);
    expect(map.getSource("route").data.geometry.coordinates).toHaveLength(3);
  });

  // Fidelity guard: whatever a provider parsed must reach the GeoJSON source
  // whole. No thinning, no simplification, no bridging of the shape.
  it.each(["mapbox", "osrm"])(
    "keeps all 300 %s points in the drawn line",
    async (provider) => {
      const geometry = Array.from({ length: 300 }, (_, index) => [
        40.7 + index / 20_000,
        -74 + index / 10_000,
      ]);

      const view = render(
        <DeliveryRouteMap
          pickup={PICKUP}
          routeGeometry={geometry}
          variant="minimal"
        />,
      );

      const map = await mapsBuilt();
      map.emit("load");

      await waitFor(() => expect(map.getSource("route")).toBeDefined());

      const coordinates = map.getSource("route").data.geometry.coordinates;

      expect(coordinates, provider).toHaveLength(300);
      expect(coordinates[0]).toEqual([-74, 40.7]);
      expect(coordinates[299]).toEqual([
        -74 + 299 / 10_000,
        40.7 + 299 / 20_000,
      ]);

      view.unmount();
    },
  );

  it("includes the live position in the one initial fit", async () => {
    const live = { latitude: 40.8, longitude: -74.0 };

    render(<DeliveryRouteMap pickup={PICKUP} dropoff={DROPOFF} live={live} />);

    const map = await mapsBuilt();
    map.emit("load");

    expect(map.fitted).toHaveLength(1);
    // South-west and north-east corners of all three points: the live fix is
    // further north and west than either pin, so the frame has to include it.
    expect(map.fitted[0].bounds).toEqual([
      [-74.0, 40.71],
      [-73.95, 40.8],
    ]);
  });

  it("fits a lone pin with the live position", async () => {
    const live = { latitude: 40.8, longitude: -74.0 };

    render(<DeliveryRouteMap pickup={PICKUP} live={live} />);

    const map = await mapsBuilt();
    map.emit("load");

    expect(map.fitted).toHaveLength(1);
    expect(map.fitted[0].bounds).toEqual([
      [-74.0, 40.7411],
      [-73.9897, 40.8],
    ]);
  });

  it("keeps the pickup and drop-off pins for a single stop", async () => {
    render(
      <DeliveryRouteMap
        pickup={PICKUP}
        dropoff={DROPOFF}
        stops={[PLANNED_STOPS[0]]}
      />,
    );

    const map = await mapsBuilt();

    expect(markerInstances).toHaveLength(2);
    expect(markerInstances[0].options.element.className).toBe("delivery-map-pin");
    expect(markerInstances[1].popup.text).toBe("Drop-off");

    map.emit("load");
    expect(map.fitted).toHaveLength(1);
    expect(map.fitted[0].options).toEqual({ padding: 36, maxZoom: 17 });
  });

  it("labels both pins permanently as well as in the popup", async () => {
    renderMap({ pickupLabel: "Green Leaf Cafe", dropoffLabel: "Recipient" });

    await mapsBuilt();

    const [pickupMarker, dropoffMarker] = markerInstances;
    const pickupPill = pickupMarker.options.element.querySelector(
      ".delivery-map-pin-label",
    );
    const dropoffPill = dropoffMarker.options.element.querySelector(
      ".delivery-map-pin-label",
    );

    expect(pickupPill.textContent).toBe("Green Leaf Cafe");
    expect(dropoffPill.textContent).toBe("Recipient");
    // The click popup is still there, with the same text.
    expect(pickupMarker.popup.text).toBe("Green Leaf Cafe");
    expect(dropoffMarker.popup.text).toBe("Recipient");
  });

  it("leaves the origin pin out when the live marker is that origin", async () => {
    fetchRoute.mockResolvedValue(ROUTE);
    render(
      <DeliveryRouteMap
        pickup={PICKUP}
        dropoff={DROPOFF}
        live={PICKUP}
        showPickupPin={false}
        liveLabel="You"
        dropoffLabel="Pickup"
      />,
    );
    await mapsBuilt();

    // Drop-off pin and the live fix only: no pin doubled on the origin.
    expect(markerInstances).toHaveLength(2);
    expect(markerInstances[0].popup.text).toBe("Pickup");
    expect(markerInstances[1].options.element.className).toBe("delivery-map-live");
    expect(markerInstances[1].popup.text).toBe("You");
    // Hiding the origin pin does not hide the route: still one lookup.
    await waitFor(() => expect(fetchRoute).toHaveBeenCalledTimes(1));
  });

  it("keeps its own route chip out of the way when the caller prints the numbers", async () => {
    fetchRoute.mockResolvedValue(ROUTE);
    const { container } = renderMap({ showRouteSummary: false });

    const map = await mapsBuilt();
    map.emit("load");

    await waitFor(() =>
      expect(map.getSource("route")).toBeDefined(),
    );
    expect(container.querySelector(".delivery-route-summary")).toBeNull();
  });

  it("puts each pin on its own coordinate in Mapbox's [lng, lat] order", async () => {
    // Distinguishable corners of Brooklyn/Manhattan, easy to spot if swapped.
    const pickup = { latitude: 40.7128, longitude: -74.006 }; // Manhattan
    const dropoff = { latitude: 40.6892, longitude: -73.9442 }; // Brooklyn

    render(
      <DeliveryRouteMap
        pickup={pickup}
        dropoff={dropoff}
        pickupLabel="Pickup"
        dropoffLabel="Drop-off"
        routeGeometry={[
          [40.7128, -74.006],
          [40.7, -73.98],
          [40.6892, -73.9442],
        ]}
      />,
    );

    const map = await mapsBuilt();
    map.emit("load");
    await waitFor(() => expect(map.getSource("route")).toBeDefined());

    const pickupMarker = markerInstances.find(
      (marker) => marker.options.element?.className === "delivery-map-pin",
    );
    const [first, second] = markerInstances;

    // Mapbox order is [lng, lat], not the app's [lat, lng].
    expect(first.lngLat).toEqual([-74.006, 40.7128]);
    expect(second.lngLat).toEqual([-73.9442, 40.6892]);
    expect(first.options.element.querySelector(".delivery-map-pin-label").textContent)
      .toBe("Pickup");
    expect(second.options.element.querySelector(".delivery-map-pin-label").textContent)
      .toBe("Drop-off");
    expect(pickupMarker).toBe(first);

    // The route source is GeoJSON, so its first point is [lng, lat] too.
    expect(map.getSource("route").data.geometry.coordinates[0]).toEqual([
      -74.006, 40.7128,
    ]);
  });

  it("leaves marker positioning to Mapbox", () => {
    const css = readFileSync("src/components/DeliveryRouteMap.css", "utf8");
    const pinRules = css.match(/\.delivery-map-pin\s*\{[^}]*\}/g) ?? [];

    expect(pinRules.join("\n")).not.toMatch(/position\s*:\s*(relative|static|fixed)/);
  });

  it("never routes on its own when the caller supplies geometry", async () => {
    render(
      <DeliveryRouteMap
        pickup={PICKUP}
        dropoff={DROPOFF}
        routeGeometry={PLANNED_GEOMETRY}
      />,
    );

    const map = await mapsBuilt();
    map.emit("load");

    await waitFor(() => expect(map.getLayer("route-line")).toBeDefined());
    expect(fetchRoute).not.toHaveBeenCalled();
    expect(map.getLayer("direct-line")).toBeUndefined();
    expect(map.getSource("direct")).toBeUndefined();
  });

  it("cancels its own lookup when geometry arrives mid-flight", async () => {
    let resolveLookup;
    fetchRoute.mockReturnValue(
      new Promise((resolve) => {
        resolveLookup = resolve;
      }),
    );

    const { rerender } = render(
      <DeliveryRouteMap pickup={PICKUP} dropoff={DROPOFF} />,
    );

    const map = await mapsBuilt();
    await act(async () => {
      map.emit("load");
    });
    expect(fetchRoute).toHaveBeenCalledTimes(1);
    const { signal } = fetchRoute.mock.calls[0][2];

    rerender(
      <DeliveryRouteMap
        pickup={PICKUP}
        dropoff={DROPOFF}
        routeGeometry={PLANNED_GEOMETRY}
      />,
    );

    // The caller's line wins: the lookup is aborted and its answer ignored.
    expect(signal.aborted).toBe(true);
    expect(map.getSource("route").data.geometry.coordinates).toEqual(
      PLANNED_GEOMETRY.map(([lat, lng]) => [lng, lat]),
    );

    await act(async () => {
      resolveLookup({ distanceMeters: 1, durationSeconds: 1, points: [[40.1, -74.1], [40.2, -74.2]] });
    });

    expect(map.getSource("route").data.geometry.coordinates).toHaveLength(
      PLANNED_GEOMETRY.length,
    );
    expect(map.getLayer("direct-line")).toBeUndefined();
  });

  it("draws a gapped route as separate pieces, never a bridge", async () => {
    const first = [
      [40.7, -73.99],
      [40.71, -73.99],
    ];
    const second = [
      [40.72, -73.98],
      [40.73, -73.98],
    ];

    render(
      <DeliveryRouteMap
        pickup={PICKUP}
        routeGeometry={[first, second]}
        variant="minimal"
      />,
    );

    const map = await mapsBuilt();
    map.emit("load");
    await waitFor(() => expect(map.getLayer("route-line")).toBeDefined());

    const geometry = map.getSource("route").data.geometry;
    expect(geometry.type).toBe("MultiLineString");
    expect(geometry.coordinates).toEqual([
      first.map(([lat, lng]) => [lng, lat]),
      second.map(([lat, lng]) => [lng, lat]),
    ]);
  });

  it("clears the line when the caller withdraws its geometry", async () => {
    const { rerender } = render(
      <DeliveryRouteMap pickup={PICKUP} routeGeometry={PLANNED_GEOMETRY} />,
    );

    const map = await mapsBuilt();
    map.emit("load");
    await waitFor(() => expect(map.getLayer("route-line")).toBeDefined());

    rerender(<DeliveryRouteMap pickup={PICKUP} />);

    // The volunteer arrived: nothing left to draw, and no lookup starts.
    expect(map.getSource("route").data).toEqual({
      type: "FeatureCollection",
      features: [],
    });
    expect(fetchRoute).not.toHaveBeenCalled();
    expect(mapInstances).toHaveLength(1);
  });

  it("hands the source [lng, lat] coordinates matching the route", async () => {
    render(
      <DeliveryRouteMap
        pickup={PICKUP}
        routeGeometry={PLANNED_GEOMETRY}
        variant="minimal"
      />,
    );

    const map = await mapsBuilt();
    map.emit("load");

    await waitFor(() => expect(map.getLayer("route-line")).toBeDefined());

    // GeoJSON is lng,lat, the app's points are lat,lng: the swap must be exact
    // and no point may be dropped.
    expect(map.getSource("route").data.geometry.coordinates).toEqual(
      PLANNED_GEOMETRY.map(([lat, lng]) => [lng, lat]),
    );
    expect(map.getSource("route").data.geometry.coordinates).toHaveLength(
      PLANNED_GEOMETRY.length,
    );
  });

  it("never keeps the direct line once a route exists", async () => {
    fetchRoute.mockResolvedValue(null);

    const { rerender } = render(<DeliveryRouteMap pickup={PICKUP} dropoff={DROPOFF} />);

    const map = await mapsBuilt();
    await act(async () => {
      map.emit("load");
    });

    // The lookup failed, so the fallback line is the only thing drawn.
    await waitFor(() => expect(map.getLayer("direct-line")).toBeDefined());
    expect(map.getLayer("route-line")).toBeUndefined();

    // A real route arrives: the straight line has to go.
    rerender(
      <DeliveryRouteMap
        pickup={PICKUP}
        dropoff={DROPOFF}
        routeGeometry={PLANNED_GEOMETRY}
      />,
    );

    expect(map.getLayer("direct-line")).toBeUndefined();
    expect(map.getSource("direct")).toBeUndefined();
    expect(map.getLayer("route-line")).toBeDefined();
  });

  it("does not add the direct line when a route is drawn", async () => {
    fetchRoute.mockResolvedValue(ROUTE);

    render(<DeliveryRouteMap pickup={PICKUP} dropoff={DROPOFF} routeGeometry={PLANNED_GEOMETRY} />);

    const map = await mapsBuilt();
    map.emit("load");

    await waitFor(() => expect(map.getLayer("route-line")).toBeDefined());
    expect(map.getLayer("direct-line")).toBeUndefined();
    expect(fetchRoute).not.toHaveBeenCalled();
  });

  it("rewrites the route source when the geometry changes", async () => {
    const { rerender } = render(
      <DeliveryRouteMap
        stops={PLANNED_STOPS}
        routeGeometry={PLANNED_GEOMETRY}
        variant="minimal"
      />,
    );

    const map = await mapsBuilt();
    map.emit("load");
    await waitFor(() => expect(map.getLayer("route-line")).toBeDefined());

    const source = map.getSource("route");
    source.setData.mockClear();

    rerender(
      <DeliveryRouteMap
        stops={PLANNED_STOPS}
        routeGeometry={[...PLANNED_GEOMETRY, [40.9, -73.9]]}
        variant="minimal"
      />,
    );

    // One map, the same source, new data, the layers untouched.
    expect(mapInstances).toHaveLength(1);
    expect(source.setData).toHaveBeenCalledTimes(1);
    expect(source.setData.mock.calls[0][0].geometry.coordinates).toHaveLength(
      PLANNED_GEOMETRY.length + 1,
    );
    expect(map.getLayer("route-casing")).toBeDefined();
    expect(map.getLayer("route-line")).toBeDefined();
  });

  it("moves the courier marker instead of rebuilding the map", async () => {
    const { rerender } = render(
      <DeliveryRouteMap live={{ latitude: 40.73, longitude: -73.97 }} />,
    );

    await mapsBuilt();
    const marker = markerInstances[0];

    rerender(
      <DeliveryRouteMap live={{ latitude: 40.74, longitude: -73.96 }} />,
    );

    expect(mapInstances).toHaveLength(1);
    expect(markerInstances).toHaveLength(1);
    expect(marker.lngLat).toEqual([-73.96, 40.74]);
  });

  it("constructs the map exactly once across a geometry re-render", async () => {
    const { rerender } = render(
      <DeliveryRouteMap pickup={PICKUP} routeGeometry={PLANNED_GEOMETRY} />,
    );

    const map = await mapsBuilt();
    map.emit("load");

    rerender(
      <DeliveryRouteMap pickup={PICKUP} routeGeometry={PLANNED_GEOMETRY} />,
    );
    rerender(
      <DeliveryRouteMap pickup={PICKUP} routeGeometry={[...PLANNED_GEOMETRY]} />,
    );

    expect(mapInstances).toHaveLength(1);
  });

  it("frames the stops in a new array without rebuilding the map", async () => {
    const { rerender } = render(
      <DeliveryRouteMap stops={PLANNED_STOPS} variant="minimal" />,
    );
    await mapsBuilt();

    rerender(
      <DeliveryRouteMap
        stops={PLANNED_STOPS.map((stop) => ({ ...stop }))}
        variant="minimal"
      />,
    );

    expect(mapInstances).toHaveLength(1);
  });

  it("moves the courier pin instead of rebuilding the map", async () => {
    const { rerender } = render(
      <DeliveryRouteMap
        pickup={PICKUP}
        dropoff={DROPOFF}
        live={{ latitude: 40.73, longitude: -73.97 }}
      />,
    );
    const map = await mapsBuilt();
    const courierMarker = markerInstances[2];
    expect(courierMarker.lngLat).toEqual([-73.97, 40.73]);

    rerender(
      <DeliveryRouteMap
        pickup={PICKUP}
        dropoff={DROPOFF}
        live={{ latitude: 40.735, longitude: -73.975 }}
      />,
    );
    await waitFor(() =>
      expect(markerInstances[2].lngLat).toEqual([-73.975, 40.735]),
    );

    expect(mapInstances).toHaveLength(1);
    expect(lastMap()).toBe(map);
  });

  it("removes the map on unmount", async () => {
    const { unmount } = renderMap();
    const map = await mapsBuilt();

    unmount();

    expect(map.remove).toHaveBeenCalled();
    expect(map.removed).toBe(true);
  });

  it("runs on mapbox-gl with the hosted frame as its fallback", () => {
    const source = readFileSync("src/components/DeliveryRouteMap.jsx", "utf8");

    expect(source).toContain('import mapboxgl from "mapbox-gl"');
    expect(source).toContain("mapboxgl.accessToken = MAPBOX_ACCESS_KEY");
    expect(source).toContain("style: REPLATE_MAP_STYLE");
    expect(source).toContain("EmbeddedMapFrame");
    expect(source).not.toContain("leaflet");
    expect(source).not.toContain("cartocdn");
    expect(source).not.toContain("googleapis.com/maps");
    expect(source).not.toContain("tiles.openfreemap.org");
  });

  it("passes the first-paint options to the map constructor", async () => {
    renderMap();

    const map = await mapsBuilt();

    expect(map.options.fadeDuration).toBe(0);
    expect(map.options.collectResourceTiming).toBe(false);
    expect(map.options.refreshExpiredTiles).toBe(false);
    expect(map.options.attributionControl).toBe(false);
    expect(map.options.maxTileCacheSize).toBeUndefined();
  });
});

describe("DeliveryRouteMap viewer dot", () => {
  const VIEWER = { latitude: 40.755, longitude: -73.955 };
  const VIEWER_MOVED = { latitude: 40.7601, longitude: -73.9501 };

  it("draws the teal volunteer dot and the blue You dot at once", async () => {
    render(
      <DeliveryRouteMap
        pickup={PICKUP}
        dropoff={DROPOFF}
        live={{ latitude: 40.73, longitude: -73.97 }}
        viewer={VIEWER}
      />,
    );
    await mapsBuilt();

    const live = markerInstances.find(
      (marker) => marker.options.element?.className === "delivery-map-live",
    );
    const viewer = markerInstances.find(
      (marker) => marker.options.element?.className === "delivery-map-viewer",
    );

    expect(live).toBeDefined();
    expect(viewer).toBeDefined();
    expect(live.lngLat).toEqual([-73.97, 40.73]);
    expect(viewer.lngLat).toEqual([-73.955, 40.755]);
    expect(live.popup.text).toBe("Volunteer");
    expect(viewer.popup.text).toBe("You");
    // The two dots are different colours, so the CSS classes stay distinct.
    expect(live.options.element.className).not.toBe(
      viewer.options.element.className,
    );
  });

  it("moves both dots in place when either point changes", async () => {
    const { rerender } = render(
      <DeliveryRouteMap
        pickup={PICKUP}
        dropoff={DROPOFF}
        live={{ latitude: 40.73, longitude: -73.97 }}
        viewer={VIEWER}
      />,
    );
    await mapsBuilt();

    const viewer = markerInstances.find(
      (marker) => marker.options.element?.className === "delivery-map-viewer",
    );

    rerender(
      <DeliveryRouteMap
        pickup={PICKUP}
        dropoff={DROPOFF}
        live={{ latitude: 40.731, longitude: -73.971 }}
        viewer={VIEWER_MOVED}
      />,
    );

    // One map, one viewer marker: both moved with setLngLat, none rebuilt.
    expect(mapInstances).toHaveLength(1);
    expect(
      markerInstances.filter(
        (marker) => marker.options.element?.className === "delivery-map-viewer",
      ),
    ).toHaveLength(1);
    expect(viewer.lngLat).toEqual([-73.9501, 40.7601]);
  });

  it("fits the viewer into the first frame and removes the dot when it goes", async () => {
    const { rerender } = render(
      <DeliveryRouteMap pickup={PICKUP} viewer={VIEWER} />,
    );
    const map = await mapsBuilt();

    map.emit("load");
    expect(map.fitted).toHaveLength(1);

    const viewer = markerInstances.find(
      (marker) => marker.options.element?.className === "delivery-map-viewer",
    );
    expect(viewer).toBeDefined();

    rerender(<DeliveryRouteMap pickup={PICKUP} viewer={undefined} />);
    expect(viewer.removed).toBe(true);
  });
});
