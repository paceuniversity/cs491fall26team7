import { useEffect, useRef, useState } from "react";
// mapbox-gl ships as one interop object, so the default import is what carries
// `accessToken`, `Map`, `Marker` and the `supported()` probe.
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { circlePolygon, curvedArc, toPoint } from "../domain/geo";
import {
  DEFAULT_ZOOM,
  MAPBOX_ACCESS_KEY,
  MAP_ATTRIBUTION,
  REPLATE_MAP_STYLE,
} from "../domain/mapboxConfig";
import { formatRouteSummary } from "../domain/route";
import { fetchRoute } from "../services/routeService";
import EmbeddedMapFrame from "./EmbeddedMapFrame";
import "./DeliveryRouteMap.css";

// Set once, before any map is constructed: Mapbox reads it per request.
mapboxgl.accessToken = MAPBOX_ACCESS_KEY;

// How long Mapbox gets to reach `load` before we retry the style, then give up.
const LOAD_TIMEOUT_MS = 20000;
// The plain style tried once when the Standard style never comes up.
const FALLBACK_STYLE_URL = "mapbox://styles/mapbox/light-v11";
// User-facing copy for the fallback, so every surface says the same thing.
const FALLBACK_NOTE =
  "Showing the shared RePlate map — the detailed map could not load.";
// The diagnostic line under the note is capped: a library message must never
// be able to make the fallback box taller than the note alone.
const MAX_DETAIL_CHARS = 120;
const MAX_LIBRARY_MESSAGE_CHARS = 160;

const PICKUP_COLOR = "#0f766e";
const DROPOFF_COLOR = "#376f5b";
const ROUTE_COLOR = "#376f5b";
// Accent used by the live volunteer marker and the dashed direct line.
const LIVE_COLOR = "#17c59c";

const ROUTE_SOURCE = "route";
const ROUTE_CASING_LAYER = "route-casing";
const ROUTE_LINE_LAYER = "route-line";
const DIRECT_SOURCE = "direct";
const DIRECT_LAYER = "direct-line";
// The crescent a preview draws when routing cannot answer, and the faded part
// of a live route the volunteer has already driven.
const ARC_SOURCE = "arc-fallback";
const ARC_LAYER = "arc-fallback-line";
const COVERED_SOURCE = "route-covered";
const COVERED_LAYER = "route-covered-line";
const RING_SOURCE = "pin-rings";
const RING_FILL_LAYER = "pin-ring-fill";
// Radar sweep: one wave leaves the pin, grows from 12 m to the 60 m edge and
// fades out on the way. The cycle is 3.6 s, split 85/15: 3.06 s of visible
// travel and a 0.54 s rest at the edge, so the next sweep starts from 12 m
// without a visible jump.
const RING_RADIUS_METERS = 60;
const RING_WAVE_START_METERS = 12;
const RING_PERIOD_MS = 3600;
const RING_VISIBLE_SHARE = 0.85;
const RING_WAVE_OPACITY = 0.22;
// The one ring drawn when motion is not wanted.
const RING_STATIC_OPACITY = 0.12;
// 48 vertices is smooth at this size and cheap to scale every frame.
const RING_VERTEX_STEPS = 48;
// Ring hues mirror the numbered stop chips in DeliveryRouteMap.css.
const STOP_PICKUP_COLOR = "#17c59c";
const STOP_DELIVERY_COLOR = "#1f4d3a";

// Our points are [lat, lng] pairs; Mapbox wants [lng, lat].
function toLngLat(point) {
  return [point[1], point[0]];
}

// Bounding box for a set of [lat, lng] points, as Mapbox's
// [[west, south], [east, north]].
function boundsOf(points) {
  const lngs = points.map((point) => point[1]);
  const lats = points.map((point) => point[0]);

  return [
    [Math.min(...lngs), Math.min(...lats)],
    [Math.max(...lngs), Math.max(...lats)],
  ];
}

// A teardrop pin with a permanent label pill under it. The label is a child of
// the marker element, absolutely positioned, so the pin's own anchor geometry
// never changes and the name reads without a click at preview sizes.
function pinElement(color, label = "") {
  const element = document.createElement("span");
  element.className = "delivery-map-pin";

  const dot = document.createElement("span");
  dot.className = "delivery-map-pin-dot";
  dot.style.background = color;
  element.appendChild(dot);

  const text = typeof label === "string" ? label.trim() : "";
  if (text) {
    const pill = document.createElement("span");
    pill.className = "delivery-map-pin-label";
    pill.textContent = text;
    element.appendChild(pill);
  }

  return element;
}

function liveElement() {
  const element = document.createElement("span");
  element.className = "delivery-map-live";

  return element;
}

// The person looking at the map, when they have shared their own position: blue,
// never the teal courier dot.
function viewerElement() {
  const element = document.createElement("span");
  element.className = "delivery-map-viewer";

  return element;
}

// Numbered stop pin for a planned run: teal for pickups, dark green for
// deliveries, with the number inside so the map and the stop list agree.
function stopElement(kind, number) {
  const element = document.createElement("span");
  element.className = `delivery-map-stop delivery-map-stop--${kind}`;

  // Mapbox writes the marker position into this element's `transform`, so the
  // rotation has to live on a child.
  const pin = document.createElement("span");
  pin.className = "delivery-map-stop-pin";

  const chip = document.createElement("span");
  chip.className = "delivery-map-stop-number";
  chip.textContent = String(number);

  pin.appendChild(chip);
  element.appendChild(pin);

  return element;
}

// One validation path for every point prop: domain/geo.toPoint accepts both
// { latitude, longitude } and { lat, lng }, and rejects NaN/out-of-range values.
function pointOf(value) {
  const point = toPoint(value);

  return point ? [point.latitude, point.longitude] : null;
}

// Live volunteer position as a [lat, lng] pair; an incomplete fix is ignored.
function livePointOf(live) {
  return pointOf(live);
}

// routeGeometry arrives as [lat, lng] pairs, which toPoint does not read.
function geometryPoint(value) {
  if (Array.isArray(value)) {
    const [latitude, longitude] = value;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
    if (latitude < -90 || latitude > 90) return null;
    if (longitude < -180 || longitude > 180) return null;

    return [latitude, longitude];
  }

  return pointOf(value);
}

// A planned run hands in whole stops rather than one pickup/drop-off pair.
function normalizeStops(stops) {
  return (Array.isArray(stops) ? stops : [])
    .map((stop) => {
      const point = pointOf(stop?.location);
      if (!point) return null;

      return {
        point,
        kind: stop?.kind === "delivery" ? "delivery" : "pickup",
        label: typeof stop?.label === "string" ? stop.label.trim() : "",
      };
    })
    .filter(Boolean);
}

function normalizeGeometry(routeGeometry) {
  return (Array.isArray(routeGeometry) ? routeGeometry : [])
    .map(geometryPoint)
    .filter(Boolean);
}

// `routeGeometry` is either one line of [lat, lng] points or a list of lines.
// The list form exists so a route with a missing leg can be drawn as separate
// pieces instead of being bridged with a straight segment.
function normalizeRouteGeometry(value) {
  const list = Array.isArray(value) ? value : [];
  const nested =
    list.length > 0 && Array.isArray(list[0]) && Array.isArray(list[0][0]);

  const lines = nested
    ? list
        .map((line) => normalizeGeometry(line))
        .filter((line) => line.length >= 2)
    : [normalizeGeometry(list)].filter((line) => line.length >= 2);

  return { lines, points: lines.flat() };
}

function stopsSignature(stopPoints) {
  return stopPoints
    .map((stop) => `${stop.kind}:${stop.point[0]},${stop.point[1]}:${stop.label}`)
    .join("|");
}

function geometrySignature(points) {
  return points.map((point) => `${point[0]},${point[1]}`).join("|");
}

// Mapbox assumes WebGL2. If the module exposes `supported()` and it says no,
// there is no point constructing a map at all.
function mapSupported() {
  if (typeof mapboxgl.supported !== "function") return true;

  try {
    // The default rejects software-rendered WebGL (SwiftShader and friends),
    // which a virtualised preview browser reports while still drawing fine.
    return Boolean(mapboxgl.supported({ failIfMajorPerformanceCaveat: false }));
  } catch {
    return false;
  }
}

// A constructed map with no GL context can only show an empty canvas. Anything
// we cannot inspect (no canvas, a canvas without getContext, a throw) counts as
// fine: this is a last-resort check, not a second gate.
function canvasHasGl(map) {
  const canvas = map?.getCanvas?.();
  if (!canvas || typeof canvas.getContext !== "function") return true;

  try {
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return true;
  }
}

// A style (or one of its imports) failing is worth a single retry with the
// plain style. Sprites, glyphs and individual tiles are not.
function isStyleFailure({ url, message }) {
  const text = `${url ?? ""} ${message ?? ""}`;
  return /styles?\/v1|style/i.test(text);
}

// The origin a token's URL restrictions are checked against. Guarded so the
// module also survives a render outside a browser.
function currentOrigin() {
  if (typeof window === "undefined" || !window.location) return "";
  return window.location.origin || "";
}

function clip(text, max) {
  const value = String(text ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1).trimEnd()}…`;
}

// The short line under the fallback note: what actually went wrong, phrased as
// the one step that fixes it. `detail` is `{ code, status?, message? }`.
function describeFallback(detail, origin) {
  if (!detail) return "";

  if (detail.code === "unsupported") {
    return "This browser cannot render WebGL maps.";
  }

  if (detail.code === "context-lost") {
    return "The map lost its WebGL context. Reload the page.";
  }

  if (detail.code === "timeout") {
    return `The map did not finish loading in ${Math.round(LOAD_TIMEOUT_MS / 1000)} s.`;
  }

  if (detail.code === "token-rejected") {
    const status = detail.status ?? "HTTP error";
    return `Map key rejected for ${origin || "this origin"} (${status}). Add that origin to the token's URL restrictions.`;
  }

  const reason =
    detail.status ??
    (clip(detail.message, MAX_LIBRARY_MESSAGE_CHARS) || "unknown");
  return clip(`Map error: ${reason}`, MAX_DETAIL_CHARS);
}

// Two resolved routes are worth reporting only when a number actually changed.
function sameRouteReport(previous, next) {
  if (previous === next) return true;
  if (!previous || !next) return false;

  return (
    previous.distanceMeters === next.distanceMeters &&
    previous.durationSeconds === next.durationSeconds
  );
}

// Straight-line length in metres, used only to decide whether a real route is
// worth zooming in on further than the two pins.
function straightLineMeters(pickup, dropoff) {
  const toRadians = (degrees) => (degrees * Math.PI) / 180;
  const earthRadius = 6371000;
  const latitudeDelta = toRadians(dropoff[0] - pickup[0]);
  const longitudeDelta = toRadians(dropoff[1] - pickup[1]);
  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(toRadians(pickup[0])) *
      Math.cos(toRadians(dropoff[0])) *
      Math.sin(longitudeDelta / 2) ** 2;

  return 2 * earthRadius * Math.asin(Math.min(1, Math.sqrt(a)));
}

export default function DeliveryRouteMap({
  pickup,
  dropoff,
  live,
  // The reader's own position, drawn as the blue "You" dot. Optional and
  // independent of `live`, so both can be on the map at once.
  viewer,
  title,
  zoom = DEFAULT_ZOOM,
  pickupLabel = "Pickup",
  dropoffLabel = "Drop-off",
  // A route drawn from a live fix shows that fix as the round live marker, so
  // a caller can leave the origin pin out and avoid two markers on one spot.
  showPickupPin = true,
  // Popup text for the live marker: "Volunteer" on the delivery maps, "You"
  // when the person looking at the map is the one moving.
  liveLabel = "Volunteer",
  // The route chip is the default surface for distance and drive time; a caller
  // that prints those numbers itself turns it off so they appear once.
  showRouteSummary = true,
  variant = "navigation",
  interactive = true,
  scrollWheelZoom = false,
  // The pulsing "roughly here" ring belongs to maps the user can explore;
  // static previews stay clean unless a caller asks for it.
  showProximityRing = interactive,
  onRoute,
  onRetry,
  onMapError,
  stops,
  routeGeometry,
  // Caller-owned geometry for the part already driven, drawn faded under the
  // remaining line.
  coveredGeometry,
  // Preview maps draw a crescent instead of a dashed straight line when the
  // road route cannot be measured.
  arcFallback = false,
  // "dashed" is the available-delivery preview style; "solid" is the honest
  // fallback on the live maps.
  arcStyle = "solid",
  // A short preview map (about 170 px) with the same pins and labels.
  compact = false,
  // Optional first centre, e.g. the business while the first GPS fix is
  // pending. No initial fit happens when it is given.
  center,
  // Opacity for the line still ahead (1 by default, dimmed near arrival). The
  // panel derives it from the distance; the map only applies it with
  // setPaintProperty, so the layer is never rebuilt for a fade.
  remainingOpacity = 1,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const liveMarkerRef = useRef(null);
  const viewerMarkerRef = useRef(null);
  // The live map's update surface, replaced whenever the map is rebuilt.
  const overlayRef = useRef(null);
  const [routeInfo, setRouteInfo] = useState(null);
  // null while our own map is on screen; a reason string once the hosted frame
  // has to stand in, so the box can never be left empty.
  const [fallbackReason, setFallbackReason] = useState(null);
  // Retry re-runs the whole init: a new map instance, not a patched one.
  const [attempt, setAttempt] = useState(0);
  const loggedFailureRef = useRef(false);
  const remainingOpacityRef = useRef(1);

  // Reporting goes through a ref so a caller that re-creates its handler on
  // every render cannot retrigger the map effect.
  const onRouteRef = useRef(onRoute);
  const reportedRouteRef = useRef(null);

  useEffect(() => {
    onRouteRef.current = onRoute;
  }, [onRoute]);

  // The live marker is created once and then only moved, so its popup text is
  // read from a ref: a new label applies without rebuilding the marker.
  const liveLabelRef = useRef(liveLabel);

  useEffect(() => {
    liveLabelRef.current = liveLabel;
    liveMarkerRef.current?.getPopup?.()?.setText?.(liveLabel);
  }, [liveLabel]);

  // Optional reporting hook: a caller can react to the fallback without having
  // to inspect the rendered output.
  const onMapErrorRef = useRef(onMapError);
  const reportedMapErrorRef = useRef(false);

  useEffect(() => {
    onMapErrorRef.current = onMapError;
  }, [onMapError]);

  useEffect(() => {
    if (!fallbackReason || reportedMapErrorRef.current) return;

    reportedMapErrorRef.current = true;
    onMapErrorRef.current?.({ reason: fallbackReason.code });
  }, [fallbackReason]);

  // Normalise once, through the shared validator: `{lat, lng}` and
  // `{latitude, longitude}` are both accepted, NaN/out-of-range is not.
  const normalizedPickup = pointOf(pickup);
  const normalizedDropoff = pointOf(dropoff);
  const pickupLatitude = normalizedPickup ? normalizedPickup[0] : null;
  const pickupLongitude = normalizedPickup ? normalizedPickup[1] : null;
  const dropoffLatitude = normalizedDropoff ? normalizedDropoff[0] : null;
  const dropoffLongitude = normalizedDropoff ? normalizedDropoff[1] : null;
  const normalizedLive = pointOf(live);
  const liveLatitude = normalizedLive ? normalizedLive[0] : null;
  const liveLongitude = normalizedLive ? normalizedLive[1] : null;
  const normalizedViewer = pointOf(viewer);
  const viewerLatitude = normalizedViewer ? normalizedViewer[0] : null;
  const viewerLongitude = normalizedViewer ? normalizedViewer[1] : null;

  // A planned run draws numbered stops and the line it was given, instead of a
  // single pickup/drop-off pair and a fetched route.
  const stopPoints = normalizeStops(stops);
  const usesStops = stopPoints.length >= 2;
  const stopsKey = usesStops ? stopsSignature(stopPoints) : "";
  const routeShape = normalizeRouteGeometry(routeGeometry);
  const routeLines = routeShape.lines;
  const hasGeometry = routeLines.length > 0;
  const geometryKey = hasGeometry
    ? routeLines.map(geometrySignature).join(";")
    : "";

  const coveredShape = normalizeRouteGeometry(coveredGeometry);
  const coveredLines = coveredShape.lines;
  const coveredKey = coveredLines.length
    ? coveredLines.map(geometrySignature).join(";")
    : "";

  // The summary belongs to these coordinates only, so a re-render with new
  // points shows nothing until the new route resolves.
  const routeKey = `${pickupLatitude},${pickupLongitude};${dropoffLatitude},${dropoffLongitude};${variant}`;
  const activeRoute = routeInfo?.key === routeKey ? routeInfo : null;

  // The creation effect only needs the courier fix to pick an initial centre. It
  // is read through a ref (set by the effect below, which runs first) so a new
  // position moves the marker instead of tearing the map down.
  const livePointRef = useRef(null);
  const viewerPointRef = useRef(null);

  useEffect(() => {
    livePointRef.current =
      liveLatitude !== null && liveLongitude !== null
        ? [liveLatitude, liveLongitude]
        : null;
  }, [liveLatitude, liveLongitude]);

  useEffect(() => {
    viewerPointRef.current =
      viewerLatitude !== null && viewerLongitude !== null
        ? [viewerLatitude, viewerLongitude]
        : null;
  }, [viewerLatitude, viewerLongitude]);

  // The map effect keys off the signatures above, so fresh arrays reach it
  // through refs: same stops in a new array must not rebuild the map.
  const stopsRef = useRef(stopPoints);
  const geometryRef = useRef(routeLines);
  const coveredRef = useRef(coveredLines);

  useEffect(() => {
    const value =
      typeof remainingOpacity === "number" && Number.isFinite(remainingOpacity)
        ? Math.min(1, Math.max(0, remainingOpacity))
        : 1;

    remainingOpacityRef.current = value;

    const map = mapRef.current;
    if (!map || typeof map.setPaintProperty !== "function") return;
    if (!map.getLayer?.(ROUTE_LINE_LAYER)) return;

    map.setPaintProperty(ROUTE_LINE_LAYER, "line-opacity", value);
  }, [remainingOpacity]);

  useEffect(() => {
    stopsRef.current = normalizeStops(stops);
    geometryRef.current = normalizeRouteGeometry(routeGeometry).lines;
  }, [stops, routeGeometry]);

  useEffect(() => {
    coveredRef.current = normalizeRouteGeometry(coveredGeometry).lines;
  }, [coveredGeometry]);

  // Data changes reach the map that is already on screen: no second instance,
  // no flash. The map itself is created once (see the effect below).
  useEffect(() => {
    overlayRef.current?.sync({
      pickup: pickupLatitude !== null && pickupLongitude !== null
        ? [pickupLatitude, pickupLongitude]
        : null,
      dropoff: dropoffLatitude !== null && dropoffLongitude !== null
        ? [dropoffLatitude, dropoffLongitude]
        : null,
      pickupLabel,
      dropoffLabel,
      showPickupPin,
      stops: stopsRef.current,
      drawsStops: usesStops,
      lines: geometryRef.current,
      covered: coveredRef.current,
    });
  }, [
    coveredKey,
    dropoffLabel,
    dropoffLatitude,
    dropoffLongitude,
    geometryKey,
    pickupLabel,
    pickupLatitude,
    pickupLongitude,
    showPickupPin,
    stopsKey,
    usesStops,
  ]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const pickupPoint =
      pickupLatitude !== null && pickupLongitude !== null
        ? [pickupLatitude, pickupLongitude]
        : null;
    const dropoffPoint =
      dropoffLatitude !== null && dropoffLongitude !== null
        ? [dropoffLatitude, dropoffLongitude]
        : null;
    const livePoint = livePointRef.current;
    const plannedStops = stopsRef.current;
    const plannedGeometry = geometryRef.current;
    const drawsStops = plannedStops.length >= 2;
    const centerOverride = pointOf(center);
    const centerPoint =
      centerOverride ||
      pickupPoint ||
      dropoffPoint ||
      livePoint ||
      (drawsStops ? plannedStops[0].point : null);
    // Nothing to show, or nothing that can be shown: the render below explains.
    if (!centerPoint) return undefined;

    let cancelled = false;
    let teardown = () => {};
    let mapController = null;

    // Failures are reported from callbacks, never synchronously in the effect
    // body, and never as a throw: the page's error boundary stays untouched.
    function reportFallback(detail) {
      if (!loggedFailureRef.current) {
        loggedFailureRef.current = true;
        console.warn("Map unavailable:", describeFallback(detail, currentOrigin()));
      }
      queueMicrotask(() => setFallbackReason(detail));
    }

    if (!mapSupported()) {
      reportFallback({ code: "unsupported" });
      return undefined;
    }

    (() => {
      let map;
      try {
        map = new mapboxgl.Map({
          container,
          style: REPLATE_MAP_STYLE,
          center: toLngLat(centerPoint),
          zoom,
          // First paint is what the dialog waits for: no symbol fade, no
          // resource timing, and no re-fetch of expired tiles.
          fadeDuration: 0,
          collectResourceTiming: false,
          refreshExpiredTiles: false,
          // Provider credits are replaced by one compact control carrying the
          // Mapbox and OpenStreetMap credits Mapbox requires.
          attributionControl: false,
          interactive,
          // The wheel is opt-in (a page scroll must not become a zoom), but
          // every other gesture follows `interactive`.
          scrollZoom: scrollWheelZoom,
          dragPan: interactive,
          boxZoom: interactive,
          doubleClickZoom: interactive,
          touchZoomRotate: interactive,
          keyboard: interactive,
        });
      } catch (error) {
        // A failed constructor is ours to report, not the page boundary's.
        reportFallback({ code: "init", message: error?.message });
        return;
      }

      if (!canvasHasGl(map)) {
        map.remove();
        reportFallback({ code: "unsupported" });
        return;
      }
      mapRef.current = map;

      try {
        map.addControl(
          new mapboxgl.AttributionControl({
            compact: true,
            customAttribution: MAP_ATTRIBUTION,
          }),
          "bottom-right",
        );
      } catch (error) {
        console.warn("[map] attribution control failed", error);
      }

      // An interactive map gets its own zoom buttons, so it can be zoomed
      // without a wheel or a trackpad gesture.
      if (interactive) {
        try {
          map.addControl(
            new mapboxgl.NavigationControl({
              showZoom: true,
              showCompass: false,
            }),
            "top-right",
          );
        } catch (error) {
          console.warn("[map] navigation control failed", error);
        }
      }

      // The canvas is measured from the container: nudge it until layout
      // settles (modal openings and lazily-sized cards both need this).
      const settleTimer = window.setTimeout(() => map.resize(), 0);
      const settleFrame = window.requestAnimationFrame(() => map.resize());

      // Markers live in a keyed registry so a later render can move one or
      // replace just that pin, instead of rebuilding the whole map.
      const markers = new Map();

      function markerSpecs(data) {
        const specs = [];

        if (data.drawsStops) {
          data.stops.forEach((stop, index) => {
            const number = index + 1;
            specs.push({
              key: `stop:${index}`,
              point: stop.point,
              label: stop.label || `Stop ${number}`,
              anchor: "bottom",
              signature: `stop:${stop.kind}:${number}`,
              create: () => stopElement(stop.kind, number),
            });
          });

          return specs;
        }

        if (data.pickup && data.showPickupPin !== false) {
          specs.push({
            key: "pickup",
            point: data.pickup,
            label: data.pickupLabel,
            anchor: "bottom",
            signature: `pickup:${data.pickupLabel || ""}`,
            create: () => pinElement(PICKUP_COLOR, data.pickupLabel),
          });
        }
        if (data.dropoff) {
          specs.push({
            key: "dropoff",
            point: data.dropoff,
            label: data.dropoffLabel,
            anchor: "bottom",
            signature: `dropoff:${data.dropoffLabel || ""}`,
            create: () => pinElement(DROPOFF_COLOR, data.dropoffLabel),
          });
        }

        return specs;
      }

      function syncMarkers(data) {
        const specs = markerSpecs(data);
        const wanted = new Set(specs.map((spec) => spec.key));

        for (const [key, record] of markers) {
          if (wanted.has(key)) continue;

          record.marker.remove?.();
          markers.delete(key);
        }

        for (const spec of specs) {
          const existing = markers.get(spec.key);

          // Same pin, new spot: move it. The element is kept, so no churn and
          // no flicker.
          if (existing && existing.signature === spec.signature) {
            existing.marker.setLngLat(toLngLat(spec.point));
            existing.marker.getPopup?.()?.setText?.(spec.label);

            const element = existing.marker.getElement?.();
            if (element && !element.isConnected) existing.marker.addTo(map);
            continue;
          }

          if (existing) {
            existing.marker.remove?.();
            markers.delete(spec.key);
          }

          const marker = new mapboxgl.Marker({
            element: spec.create(),
            anchor: spec.anchor,
          })
            .setLngLat(toLngLat(spec.point))
            .setPopup(
              new mapboxgl.Popup({ closeButton: false, offset: 14 }).setText(
                spec.label,
              ),
            )
            .addTo(map);

          markers.set(spec.key, { marker, signature: spec.signature });
        }
      }

      const mountData = {
        pickup: pickupPoint,
        dropoff: dropoffPoint,
        pickupLabel,
        dropoffLabel,
        showPickupPin,
        stops: plannedStops,
        drawsStops,
      };
      syncMarkers(mountData);

      // The map is built asynchronously (the style is fetched first), so the
      // courier marker may already have a position by now: place it here and let
      // the live effect move it from then on.
      if (livePoint) {
        liveMarkerRef.current = new mapboxgl.Marker({
          element: liveElement(),
          anchor: "center",
        })
          .setLngLat(toLngLat(livePoint))
          .setPopup(
            new mapboxgl.Popup({ closeButton: false, offset: 12 }).setText(
              liveLabelRef.current,
            ),
          )
          .addTo(map);
      }

      const viewerPoint = viewerPointRef.current;
      if (viewerPoint) {
        viewerMarkerRef.current = new mapboxgl.Marker({
          element: viewerElement(),
          anchor: "center",
        })
          .setLngLat(toLngLat(viewerPoint))
          .setPopup(
            new mapboxgl.Popup({ closeButton: false, offset: 12 }).setText(
              "You",
            ),
          )
          .addTo(map);
      }

      // The camera moves once, on the first data we have. A route resolving
      // later, a style repair or any other late work must never move it again,
      // and anything the user does (wheel, drag, pinch, keyboard zoom) wins
      // from that moment on.
      let didInitialFit = false;
      let userInteracted = false;

      function fitOnce(bounds, options) {
        if (didInitialFit || userInteracted) return;

        didInitialFit = true;
        map.fitBounds(bounds, options);
      }

      for (const event of [
        "mousedown",
        "wheel",
        "touchstart",
        "dragstart",
        "zoomstart",
      ]) {
        map.on(event, () => {
          userInteracted = true;
        });
      }

      // What the first frame should show, applied once the style is up (see
      // handleStyleLoad) so an early interaction can still win.
      const initialBounds = [
        pickupPoint,
        dropoffPoint,
        livePoint,
        viewerPoint,
      ].filter(Boolean);
      const initialFit = drawsStops
        ? {
            bounds: boundsOf(plannedStops.map((stop) => stop.point)),
            options: { padding: 40, maxZoom: 17 },
          }
        : initialBounds.length >= 2
          ? {
              // Any two of pickup, drop-off and the live fix: the volunteer's
              // own position belongs inside the first frame too.
              bounds: boundsOf(initialBounds),
              options: { padding: 36, maxZoom: 17 },
            }
          : null;

      // Line layers can only be added once the style is ready, so a route that
      // resolves first waits here; a style swap (the raster fallback) resets
      // both flags and re-adds from `drawnRoute`.
      let styleReady = false;
      let queuedRoute = null;
      let drawnRoute = null;
      let wantsDirectLine = false;
      let wantsArc = false;
      let arcAdded = false;
      let currentCovered = [];
      let coveredAdded = false;
      let routeLayersAdded = false;
      let directLineAdded = false;
      let ringsAdded = false;

      // The driven part of a live route is drawn from the start, not only on
      // the next prop change: the overlay sync effect runs before this effect
      // exists, so the first sync has to happen here.
      drawCovered(coveredRef.current ?? []);
      // Set while our own pickup->dropoff lookup is running, so caller-supplied
      // geometry can cancel it instead of racing it.
      let cancelLookup = null;
      // True when the line on screen came from the caller, not from our lookup.
      let drawnFromGeometry = false;

      function addSourceIfMissing(id, source) {
        if (!map.getSource(id)) map.addSource(id, source);
      }

      function addLayerIfMissing(layer, beforeId) {
        if (map.getLayer(layer.id)) return;
        map.addLayer(layer, beforeId);
      }

      function addDirectLine() {
        if (!styleReady || directLineAdded || !pickupPoint || !dropoffPoint) return;

        directLineAdded = true;
        addSourceIfMissing(DIRECT_SOURCE, {
          type: "geojson",
          data: {
            type: "Feature",
            properties: {},
            geometry: {
              type: "LineString",
              coordinates: [toLngLat(pickupPoint), toLngLat(dropoffPoint)],
            },
          },
        });
        addLayerIfMissing({
          id: DIRECT_LAYER,
          type: "line",
          source: DIRECT_SOURCE,
          paint: {
            "line-color": LIVE_COLOR,
            "line-width": 4,
            "line-opacity": 0.85,
            "line-dasharray": [2, 2],
          },
        });
      }

      // A straight line is a fallback, never an overlay: the moment a real
      // route exists it goes away, layer and source.
      function removeDirectLine() {
        wantsDirectLine = false;
        if (!directLineAdded) return;

        directLineAdded = false;
        try {
          if (map.getLayer(DIRECT_LAYER)) map.removeLayer(DIRECT_LAYER);
          if (map.getSource(DIRECT_SOURCE)) map.removeSource(DIRECT_SOURCE);
        } catch (error) {
          console.warn("[map] direct line cleanup failed", error);
        }
      }

      // The crescent preview: a real shape instead of a dashed guess, solid and
      // slightly translucent, with no dash array anywhere.
      function addArcFallback() {
        if (arcAdded || !styleReady || !pickupPoint || !dropoffPoint) return;

        const arc = curvedArc(
          { latitude: pickupPoint[0], longitude: pickupPoint[1] },
          { latitude: dropoffPoint[0], longitude: dropoffPoint[1] },
        );
        if (!arc) return;

        arcAdded = true;
        addSourceIfMissing(ARC_SOURCE, {
          type: "geojson",
          data: {
            type: "Feature",
            properties: {},
            geometry: {
              type: "LineString",
              coordinates: arc.map(toLngLat),
            },
          },
        });
        const paint =
          arcStyle === "dashed"
            ? {
                "line-color": ROUTE_COLOR,
                "line-width": 3,
                "line-opacity": 0.7,
                "line-dasharray": [2, 1.6],
              }
            : {
                "line-color": ROUTE_COLOR,
                "line-width": 4,
                "line-opacity": 0.55,
              };

        addLayerIfMissing({
          id: ARC_LAYER,
          type: "line",
          source: ARC_SOURCE,
          paint,
        });
      }

      function removeArcFallback() {
        if (!arcAdded) return;

        arcAdded = false;
        try {
          if (map.getLayer(ARC_LAYER)) map.removeLayer(ARC_LAYER);
          if (map.getSource(ARC_SOURCE)) map.removeSource(ARC_SOURCE);
        } catch (error) {
          console.warn("[map] fallback arc cleanup failed", error);
        }
      }

      function coveredFeature(lines) {
        if (lines.length === 1) {
          return {
            type: "Feature",
            properties: {},
            geometry: {
              type: "LineString",
              coordinates: lines[0].map(toLngLat),
            },
          };
        }

        return {
          type: "Feature",
          properties: {},
          geometry: {
            type: "MultiLineString",
            coordinates: lines.map((line) => line.map(toLngLat)),
          },
        };
      }

      // The driven part of the live route: same hue, faded, thinner, and added
      // below the casing so the road ahead always reads first.
      function drawCovered(lines) {
        currentCovered = lines;
        if (!styleReady) return;

        if (lines.length === 0) {
          if (coveredAdded) {
            map.getSource(COVERED_SOURCE)?.setData?.({
              type: "FeatureCollection",
              features: [],
            });
          }
          return;
        }

        const data = coveredFeature(lines);
        if (coveredAdded) {
          map.getSource(COVERED_SOURCE)?.setData?.(data);
          return;
        }

        coveredAdded = true;
        addSourceIfMissing(COVERED_SOURCE, { type: "geojson", data });
        addLayerIfMissing(
          {
            id: COVERED_LAYER,
            type: "line",
            source: COVERED_SOURCE,
            paint: {
              "line-color": ROUTE_COLOR,
              "line-width": 3,
              "line-opacity": 0.25,
            },
          },
          // Under the ring and the main line, never over either.
          map.getLayer(RING_FILL_LAYER)
            ? RING_FILL_LAYER
            : map.getLayer(ROUTE_CASING_LAYER)
              ? ROUTE_CASING_LAYER
              : undefined,
        );
      }

      function applyRemainingOpacity() {
        if (!map.getLayer?.(ROUTE_LINE_LAYER)) return;
        map.setPaintProperty?.(
          ROUTE_LINE_LAYER,
          "line-opacity",
          remainingOpacityRef.current,
        );
      }

      function routeFeature(route) {
        if (Array.isArray(route.lines) && route.lines.length === 1) {
          return {
            type: "Feature",
            properties: {},
            geometry: {
              type: "LineString",
              coordinates: route.lines[0].map(toLngLat),
            },
          };
        }

        if (Array.isArray(route.lines)) {
          return {
            type: "Feature",
            properties: {},
            geometry: {
              // Separate pieces, so a missing leg stays a gap instead of a
              // straight jump across blocks.
              type: "MultiLineString",
              coordinates: route.lines.map((line) => line.map(toLngLat)),
            },
          };
        }

        return {
          type: "Feature",
          properties: {},
          geometry: {
            type: "LineString",
            coordinates: route.points.map(toLngLat),
          },
        };
      }

      function drawRoute(route) {
        const previous = drawnRoute;
        drawnRoute = route;
        // A route is on screen now, so no fallback line may remain.
        removeDirectLine();
        removeArcFallback();

        // A new geometry on an existing map is a data update, never a rebuild:
        // the casing and line layers stay exactly where they are.
        if (routeLayersAdded) {
          map.getSource(ROUTE_SOURCE)?.setData?.(routeFeature(route));
          applyRemainingOpacity();
          return;
        }

        routeLayersAdded = true;
        addSourceIfMissing(ROUTE_SOURCE, {
          type: "geojson",
          data: routeFeature(route),
        });
        // White casing first so the coloured line stays visible on light grey.
        addLayerIfMissing({
          id: ROUTE_CASING_LAYER,
          type: "line",
          source: ROUTE_SOURCE,
          paint: { "line-color": "#ffffff", "line-width": 8, "line-opacity": 0.9 },
        });
        addLayerIfMissing({
          id: ROUTE_LINE_LAYER,
          type: "line",
          source: ROUTE_SOURCE,
          paint: {
            "line-color": ROUTE_COLOR,
            "line-width": 5,
            // Eased down near arrival; the paint starts at full strength.
            "line-opacity": 1,
          },
        });

        applyRemainingOpacity();

        // A route that detours is worth framing, but only if nothing has been
        // framed yet: fitOnce ignores this after the first fit or an
        // interaction. A geometry update never re-frames.
        const fitPoints = route.points ?? route.lines?.flat() ?? [];
        if (
          !previous &&
          fitPoints.length >= 2 &&
          Number.isFinite(route.distanceMeters) &&
          pickupPoint &&
          dropoffPoint &&
          route.distanceMeters > straightLineMeters(pickupPoint, dropoffPoint)
        ) {
          fitOnce(boundsOf(fitPoints), { padding: 36, maxZoom: 17 });
        }
      }

      const showRing = Boolean(showProximityRing);

      // "Roughly here" around the pickup pin, or around every planned stop.
      // Each centre carries a unit circle computed once at setup: every frame
      // then only scales it, so 60 fps costs multiplications, not trigonometry.
      function buildRingCentres(data) {
        const rings = data.drawsStops
          ? data.stops.map((stop) => ({
              point: stop.point,
              color:
                stop.kind === "delivery"
                  ? STOP_DELIVERY_COLOR
                  : STOP_PICKUP_COLOR,
            }))
          : data.pickup
            ? [{ point: data.pickup, color: PICKUP_COLOR }]
            : [];

        return rings
          .map(({ point, color }) => {
            const latitude = point[0];
            const longitude = point[1];
            const unit = circlePolygon(
              { latitude, longitude },
              1,
              RING_VERTEX_STEPS,
            );

            return {
              lat: latitude,
              lng: longitude,
              color,
              unit: unit ?? [],
            };
          })
          .filter((centre) => centre.unit.length > 0);
      }

      function sameCentres(first, second) {
        if (first.length !== second.length) return false;

        return first.every((centre, index) => {
          const other = second[index];
          return (
            centre.lat === other.lat &&
            centre.lng === other.lng &&
            centre.color === other.color
          );
        });
      }

      let ringCentres = buildRingCentres(mountData);

      function syncRings(data) {
        const next = buildRingCentres(data);
        if (sameCentres(ringCentres, next)) return;

        ringCentres = next;
        if (!showRing || !styleReady) return;

        map.getSource(RING_SOURCE)?.setData?.(
          ringReducedMotion ? staticRingData() : ringData(0),
        );
      }

      function syncRoute(data) {
        // The covered part is its own source, so it is updated even when the
        // remaining line is empty (arrival draws the whole route faded).
        drawCovered(data.covered ?? []);

        if (!styleReady) return;

        const lines = data.lines ?? [];
        if (lines.length > 0) {
          // The caller owns the line now: our own lookup must not compete with
          // it, so it is cancelled and any late answer is ignored.
          cancelLookup?.();
          drawnFromGeometry = true;
          removeArcFallback();
          drawRoute({ lines });
          return;
        }

        // The caller withdrew the geometry (arrived, or no fix): clear what we
        // drew for them, and leave a line from our own lookup alone.
        if (!drawnFromGeometry) return;

        drawnFromGeometry = false;
        drawnRoute = null;
        map.getSource(ROUTE_SOURCE)?.setData?.({
          type: "FeatureCollection",
          features: [],
        });
      }

      // The one place later renders reach the live map: markers move, the
      // route source is rewritten, the rings are re-centred. Nothing here
      // builds a second map.
      overlayRef.current = {
        sync(next) {
          syncMarkers(next);
          syncRings(next);
          syncRoute(next);
        },
      };

      function scaledRing(centre, radius) {
        return centre.unit.map(([lng, lat]) => [
          centre.lng + (lng - centre.lng) * radius,
          centre.lat + (lat - centre.lat) * radius,
        ]);
      }

      // One wave per centre. It travels for the first 85% of the 3.6 s cycle
      // (3.06 s, 12 m -> 60 m, opacity 0.22 -> 0) and rests for the last 15%
      // (0.54 s) parked at 60 m with no opacity at all. Without that rest the
      // reset from the rim back to 12 m would be a visible snap.
      function ringData(elapsed) {
        const cycle = (elapsed % RING_PERIOD_MS) / RING_PERIOD_MS;
        const travelling = cycle < RING_VISIBLE_SHARE;
        const progress = travelling ? cycle / RING_VISIBLE_SHARE : 1;
        const radius =
          RING_WAVE_START_METERS +
          (RING_RADIUS_METERS - RING_WAVE_START_METERS) * progress;
        const opacity = travelling
          ? RING_WAVE_OPACITY * (1 - progress) ** 1.6
          : 0;

        return {
          type: "FeatureCollection",
          features: ringCentres.map((centre) => ({
            type: "Feature",
            properties: { color: centre.color, opacity },
            geometry: {
              type: "Polygon",
              coordinates: [scaledRing(centre, radius)],
            },
          })),
        };
      }

      // Reduced motion: one still ring at the outer edge, no sweep at all.
      function staticRingData() {
        return {
          type: "FeatureCollection",
          features: ringCentres.map((centre) => ({
            type: "Feature",
            properties: { color: centre.color, opacity: RING_STATIC_OPACITY },
            geometry: {
              type: "Polygon",
              coordinates: [scaledRing(centre, RING_RADIUS_METERS)],
            },
          })),
        };
      }

      function addRings() {
        if (!showRing || ringsAdded) return;
        if (ringCentres.length === 0) return;

        ringsAdded = true;
        addSourceIfMissing(RING_SOURCE, {
          type: "geojson",
          data: ringReducedMotion ? staticRingData() : ringData(0),
        });

        // Insert under any line we have already drawn; if there is none yet,
        // the route layers are added later and land on top anyway.
        const before = [ROUTE_CASING_LAYER, ROUTE_LINE_LAYER, DIRECT_LAYER].find(
          (id) => map.getLayer(id),
        );

        addLayerIfMissing(
          {
            id: RING_FILL_LAYER,
            type: "fill",
            source: RING_SOURCE,
            paint: {
              "fill-color": ["get", "color"],
              // The fade travels with each wave in its feature properties.
              "fill-opacity": ["number", ["get", "opacity"], 0],
            },
          },
          before,
        );

        startRingPulse();
      }

      // --- the sweep -----------------------------------------------------
      // One rAF loop, one frame in flight at a time. It only rewrites the ring
      // source: never the camera, the canvas size or the pointer handlers.
      const ringMotionQuery =
        typeof window.matchMedia === "function"
          ? window.matchMedia("(prefers-reduced-motion: reduce)")
          : null;
      let ringReducedMotion = Boolean(ringMotionQuery?.matches);
      let ringFrame = null;
      let ringStartedAt = null;

      function pulseFrame(timestamp) {
        ringFrame = null;
        if (cancelled || ringReducedMotion || document.hidden) return;

        if (ringStartedAt === null) ringStartedAt = timestamp;

        const source = map.getSource(RING_SOURCE);
        // No source after a style swap, and none at all once the map is gone.
        if (!source?.setData) return;

        source.setData(ringData(timestamp - ringStartedAt));
        ringFrame = window.requestAnimationFrame(pulseFrame);
      }

      function startRingPulse() {
        if (!showRing || ringFrame !== null) return;
        if (ringReducedMotion || document.hidden) return;

        ringFrame = window.requestAnimationFrame(pulseFrame);
      }

      function stopRingPulse() {
        if (ringFrame === null) return;

        window.cancelAnimationFrame(ringFrame);
        ringFrame = null;
      }

      function handleRingMotion(event) {
        ringReducedMotion = Boolean(event.matches);

        if (ringReducedMotion) {
          stopRingPulse();
          ringStartedAt = null;
          map.getSource(RING_SOURCE)?.setData?.(staticRingData());
          return;
        }

        startRingPulse();
      }

      function handleRingVisibility() {
        if (document.hidden) {
          stopRingPulse();
          return;
        }

        startRingPulse();
      }

      ringMotionQuery?.addEventListener?.("change", handleRingMotion);
      document.addEventListener("visibilitychange", handleRingVisibility);

      // A style swap can drop every overlay element Mapbox appended for us.
      // Put back any marker that fell out of the document; never on zoom/move.
      function reattachMarkers() {
        const records = [...markers.values()].map((record) => record.marker);
        if (liveMarkerRef.current) records.push(liveMarkerRef.current);
        if (viewerMarkerRef.current) records.push(viewerMarkerRef.current);

        for (const marker of records) {
          const element = marker.getElement?.();
          if (element && !element.isConnected) marker.addTo(map);
        }
      }

      // One repair path for every style (re)load: the Standard style keeps
      // restyling itself after `load` (its basemap is an import) and the
      // light-v11 retry swaps the style outright, so sources, layers and
      // marker elements all have to be checked again.
      function syncOverlays() {
        if (!styleReady) return;

        try {
          if (
            showRing &&
            (!map.getSource(RING_SOURCE) || !map.getLayer(RING_FILL_LAYER))
          ) {
            ringsAdded = false;
          }
          if (!map.getSource(ROUTE_SOURCE)) routeLayersAdded = false;
          if (!map.getSource(DIRECT_SOURCE)) directLineAdded = false;
          if (!map.getSource(ARC_SOURCE)) arcAdded = false;
          if (!map.getSource(COVERED_SOURCE)) coveredAdded = false;

          addRings();

          if (queuedRoute) {
            const route = queuedRoute;
            queuedRoute = null;
            drawRoute(route);
          } else if (drawnRoute) {
            drawRoute(drawnRoute);
          } else if (wantsDirectLine) {
            addDirectLine();
          } else if (wantsArc) {
            addArcFallback();
          }

          // A style swap drops every source we own: put the faded part back.
          drawCovered(currentCovered);

          reattachMarkers();
        } catch (error) {
          reportFallback({
            code: "style-failed",
            message: error?.message ?? "the style loaded but could not be drawn",
          });
        }
      }

      // Reports the resolved route (or its absence) to the caller exactly once,
      // so a caller that stores the result cannot bounce a render straight back.
      let reported = false;

      function reportRoute(payload) {
        reported = true;

        const previous = reportedRouteRef.current;
        if (
          previous &&
          previous.key === routeKey &&
          sameRouteReport(previous.payload, payload)
        ) {
          return;
        }

        reportedRouteRef.current = { key: routeKey, payload };
        onRouteRef.current?.(payload);
      }

      let loadTimer = null;
      // A non-fatal error is logged once, not on every tile that fails.
      let loggedError = false;
      // The plain style is tried exactly once, and only after the Standard
      // style itself failed.
      let styleRetried = false;
      let styleFailed = false;

      function armLoadTimeout() {
        window.clearTimeout(loadTimer);
        loadTimer = window.setTimeout(() => {
          loadTimer = null;
          if (styleReady || cancelled) return;

          // A style that failed outright gets its one retry; a style that
          // simply never answered is a genuine timeout.
          if (!styleRetried && styleFailed) {
            retryWithPlainStyle();
            return;
          }

          reportFallback({ code: "timeout" });
        }, LOAD_TIMEOUT_MS);
      }

      function retryWithPlainStyle() {
        styleRetried = true;
        styleFailed = false;
        console.info(
          "[map] the Standard style did not load; retrying once with the plain style",
        );

        try {
          map.setStyle(FALLBACK_STYLE_URL);
        } catch (error) {
          reportFallback({
            code: "style-failed",
            message: error?.message ?? "the fallback style could not be applied",
          });
          return;
        }

        armLoadTimeout();
      }

      function handleStyleLoad() {
        styleReady = true;
        window.clearTimeout(loadTimer);
        loadTimer = null;

        // The one automatic camera move, and only if the user has not taken
        // over yet. A second style.load (Standard imports) or a route that
        // arrives later cannot move the map again.
        if (initialFit) fitOnce(initialFit.bounds, initialFit.options);

        syncOverlays();

        // Resize never moves the camera, so it is safe at any time.
        map.resize();
        window.requestAnimationFrame(() => map.resize());
      }

      map.on("load", handleStyleLoad);
      // Some builds only emit `style.load`, so listen for both.
      map.on("style.load", handleStyleLoad);
      // The Standard style's import resolves after `load`; styledata is the
      // only signal that the layers we added may have been dropped.
      map.on("styledata", () => {
        if (styleReady) syncOverlays();
      });

      // Only a refused key or a dead context is worth the fallback. A missing
      // sprite, a glyph range or one bad source is logged and the map stays.
      map.on("error", (event) => {
        const error = event?.error ?? event;
        const status = error?.status ?? null;
        const message = error?.message ?? null;
        const url = error?.url ?? null;

        if (status === 401 || status === 403) {
          reportFallback({ code: "token-rejected", status, message });
          return;
        }

        if (!styleReady && !styleRetried && isStyleFailure({ url, message })) {
          styleFailed = true;
          retryWithPlainStyle();
          return;
        }

        if (!loggedError) {
          loggedError = true;
          console.warn(
            "[map] non-fatal map error",
            status ?? "no status",
            message ?? url ?? "no message",
          );
        }
      });

      map.on("webglcontextlost", () => {
        reportFallback({ code: "context-lost" });
      });

      // One watchdog: did the style ever come up at all?
      armLoadTimeout();

      if (plannedGeometry.length > 0) {
        // The caller already has the line, so no request is made and no
        // distance or duration is invented for something we did not measure.
        const planned = { lines: plannedGeometry };
        drawnFromGeometry = true;
        if (styleReady) drawRoute(planned);
        else queuedRoute = planned;
        reportRoute(null);
      } else if (pickupPoint && dropoffPoint && variant !== "minimal") {
        // The driving route is an enhancement: it is fetched only when both pins
        // are known, and any failure leaves the dashed direct line in place.
        mapController = new AbortController();
        let routeCancelled = false;
        cancelLookup = () => {
          routeCancelled = true;
          mapController?.abort();
          cancelLookup = null;
        };

        fetchRoute(
          { latitude: pickupPoint[0], longitude: pickupPoint[1] },
          { latitude: dropoffPoint[0], longitude: dropoffPoint[1] },
          { signal: mapController.signal },
        )
          .then((route) => {
            if (routeCancelled) return;
            // Caller-supplied geometry is authoritative; a late answer from our
            // own lookup must not replace or sit under it.
            if (drawnFromGeometry) return;

            if (!route) {
              reportRoute(null);
              setRouteInfo({ key: routeKey, status: "unavailable" });
              if (!drawnRoute) {
                if (arcFallback) {
                  wantsArc = true;
                  addArcFallback();
                } else {
                  wantsDirectLine = true;
                  addDirectLine();
                }
              }
              return;
            }

            if (styleReady) drawRoute(route);
            else queuedRoute = route;

            reportRoute({
              distanceMeters: route.distanceMeters,
              durationSeconds: route.durationSeconds,
            });

            setRouteInfo({
              key: routeKey,
              status: "ready",
              summary: formatRouteSummary(
                route.distanceMeters,
                route.durationSeconds,
              ),
            });
          })
          .catch(() => {
            if (routeCancelled) return;

            reportRoute(null);
            setRouteInfo({ key: routeKey, status: "unavailable" });
            if (!drawnRoute) {
              if (arcFallback) {
                wantsArc = true;
                addArcFallback();
              } else {
                wantsDirectLine = true;
                addDirectLine();
              }
            }
          });

        teardown = () => {
          routeCancelled = true;
          cancelLookup = null;
        };
      } else if (arcFallback && pickupPoint && dropoffPoint) {
        // A preview draws its crescent straight away: the minimal variant never
        // asks for a road route, and the card wants the shape regardless.
        wantsArc = true;
        addArcFallback();
        reportRoute(null);
      } else {
        // Without both pins there is no driving route to report.
        reportRoute(null);
      }

      // Mapbox measures its canvas from this box, so the canvas has to follow
      // the box: the preview card, the 220px tracker card and the dialog all
      // change size under it.
      const resize = () => map.resize();
      // The observer also reports the box it found at observe time, and Mapbox
      // already has that size: only ask for a resize when the box really moved.
      let lastBox = {
        width: container.clientWidth,
        height: container.clientHeight,
      };
      const resizeIfChanged = (entries) => {
        const rect = entries?.[entries.length - 1]?.contentRect;
        const width = rect ? rect.width : container.clientWidth;
        const height = rect ? rect.height : container.clientHeight;
        if (width === lastBox.width && height === lastBox.height) return;

        lastBox = { width, height };
        map.resize();
      };
      const observer =
        typeof ResizeObserver === "function"
          ? new ResizeObserver(resizeIfChanged)
          : null;
      observer?.observe(container);
      window.addEventListener("resize", resize);
      const resizeTimer = window.setTimeout(resize, 0);

      teardown = () => {
        stopRingPulse();
        ringMotionQuery?.removeEventListener?.("change", handleRingMotion);
        document.removeEventListener("visibilitychange", handleRingVisibility);
        window.clearTimeout(loadTimer);
        window.clearTimeout(resizeTimer);
        window.clearTimeout(settleTimer);
        window.cancelAnimationFrame(settleFrame);
        window.removeEventListener("resize", resize);
        observer?.disconnect();
        if (mapController) mapController.abort();
        if (!reported) {
          // Aborted before a route arrived, so the caller drops its estimate.
          reportRoute(null);
        }
        markers.forEach(({ marker }) => marker.remove?.());
        markers.clear();
        overlayRef.current = null;
        liveMarkerRef.current = null;
        viewerMarkerRef.current = null;
        map.remove();
        mapRef.current = null;
      };
    })();

    return () => {
      cancelled = true;
      if (mapController) mapController.abort();
      teardown();
    };
    // Everything else (points, stops, geometry, labels) is an in-place update
    // through overlayRef, so it must never rebuild the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, interactive, scrollWheelZoom]);



  // The courier pin moves with the snapshot instead of rebuilding the map.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const point = livePointOf({
      latitude: liveLatitude,
      longitude: liveLongitude,
    });

    if (!point) {
      liveMarkerRef.current?.remove?.();
      liveMarkerRef.current = null;
      return;
    }

    if (liveMarkerRef.current) {
      liveMarkerRef.current.setLngLat(toLngLat(point));
      return;
    }

    liveMarkerRef.current = new mapboxgl.Marker({
      element: liveElement(),
      anchor: "center",
    })
      .setLngLat(toLngLat(point))
      .setPopup(
        new mapboxgl.Popup({ closeButton: false, offset: 12 }).setText(
          liveLabelRef.current,
        ),
      )
      .addTo(map);
  }, [liveLatitude, liveLongitude]);

  // The reader's own dot moves the same way the courier's does: one marker,
  // moved in place, never a rebuilt map and never a route lookup.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const point = livePointOf({
      latitude: viewerLatitude,
      longitude: viewerLongitude,
    });

    if (!point) {
      viewerMarkerRef.current?.remove?.();
      viewerMarkerRef.current = null;
      return;
    }

    if (viewerMarkerRef.current) {
      viewerMarkerRef.current.setLngLat(toLngLat(point));
      return;
    }

    viewerMarkerRef.current = new mapboxgl.Marker({
      element: viewerElement(),
      anchor: "center",
    })
      .setLngLat(toLngLat(point))
      .setPopup(
        new mapboxgl.Popup({ closeButton: false, offset: 12 }).setText("You"),
      )
      .addTo(map);
  }, [viewerLatitude, viewerLongitude]);

  // Retry hands control to the caller when it provides a handler (so a page can
  // remount the surface), otherwise the component re-initialises itself.
  function handleRetry() {
    if (typeof onRetry === "function") {
      onRetry();
      return;
    }

    reportedMapErrorRef.current = false;
    setFallbackReason(null);
    setAttempt((current) => current + 1);
  }

  const hasAnyPoint =
    usesStops ||
    livePointOf(pickup) !== null ||
    livePointOf(dropoff) !== null ||
    livePointOf(live) !== null ||
    livePointOf(viewer) !== null;
  // Either the caller offered a point (even an unusable one) or asked for a map:
  // in both cases the box stays on the page, with an explanation instead of a
  // blank gap. Nothing is rendered only when no point prop existed at all.
  const wantsMap = Boolean(pickup || dropoff || live || viewer) || usesStops;

  const fallbackCode = fallbackReason?.code ?? null;
  // Built at render time so the origin is the one the page is actually served
  // from, which is exactly what a token's URL restrictions are checked against.
  const fallbackDetail = fallbackReason
    ? describeFallback(fallbackReason, currentOrigin())
    : "";

  if (!wantsMap) return null;

  const showSummary = variant !== "minimal" && showRouteSummary && activeRoute;

  return (
    <div
      className={[
        "delivery-map",
        variant === "minimal" ? "delivery-map--minimal" : null,
        compact ? "delivery-map--compact" : null,
      ]
        .filter(Boolean)
        .join(" ")}
      data-has-point={hasAnyPoint ? "true" : "false"}
      data-provider={fallbackReason ? "hosted" : "mapbox"}
      data-fallback-reason={fallbackCode || undefined}
    >
      {hasAnyPoint ? (
        <div
          className="delivery-map-canvas"
          ref={containerRef}
          role="img"
          aria-label={title || "Delivery route map"}
        ></div>
      ) : (
        <p className="delivery-map-placeholder" role="status">
          Map appears once your address has coordinates.
        </p>
      )}

      {hasAnyPoint && fallbackReason && (
        <div className="delivery-map-fallback">
          <EmbeddedMapFrame title="Shared RePlate map" />
          <p className="delivery-map-fallback-note" role="status">
            {FALLBACK_NOTE}
          </p>
          {fallbackDetail && (
            <p className="delivery-map-fallback-detail">{fallbackDetail}</p>
          )}
          <button
            type="button"
            className="delivery-map-retry"
            onClick={handleRetry}
          >
            Try the detailed map again
          </button>
        </div>
      )}

      {showSummary && activeRoute.status === "ready" && activeRoute.summary && (
        <p className="delivery-route-summary" role="status">
          <i className="bi bi-signpost-2" aria-hidden="true"></i>
          {activeRoute.summary}
        </p>
      )}

      {showSummary && activeRoute.status === "unavailable" && !hasGeometry && (
        <p className="delivery-route-summary delivery-route-summary--muted" role="status">
          Route unavailable, showing a direct line.
        </p>
      )}
    </div>
  );
}
