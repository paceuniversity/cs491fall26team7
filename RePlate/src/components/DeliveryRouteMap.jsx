import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  MAP_ATTRIBUTION,
  TILE_PROVIDERS,
  nextTileProvider,
} from "../domain/mapTiles";
import {
  buildRouteUrl,
  formatRouteSummary,
  parseOsrmRoute,
} from "../domain/route";
import "./DeliveryRouteMap.css";

const PICKUP_COLOR = "#17c59c";
const DROPOFF_COLOR = "#0a647d";
const ROUTE_COLOR = "#376f5b";

function pinIcon(color) {
  return L.divIcon({
    className: "delivery-map-pin",
    html: `<span class="delivery-map-pin-dot" style="background:${color}"></span>`,
    iconSize: [22, 22],
    iconAnchor: [11, 22],
  });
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
  title,
  zoom = 14,
  pickupLabel = "Pickup",
  variant = "navigation",
  interactive = true,
  scrollWheelZoom = false,
}) {
  const containerRef = useRef(null);
  const [routeInfo, setRouteInfo] = useState(null);

  const pickupLatitude = pickup?.latitude ?? null;
  const pickupLongitude = pickup?.longitude ?? null;
  const dropoffLatitude = dropoff?.latitude ?? null;
  const dropoffLongitude = dropoff?.longitude ?? null;

  // The summary belongs to these coordinates only, so a re-render with new
  // points shows nothing until the new route resolves.
  const routeKey = `${pickupLatitude},${pickupLongitude};${dropoffLatitude},${dropoffLongitude};${variant}`;
  const activeRoute = routeInfo?.key === routeKey ? routeInfo : null;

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
    if (!pickupPoint && !dropoffPoint) return undefined;

    const map = L.map(container, {
      scrollWheelZoom,
      zoomControl: interactive,
      dragging: interactive,
      keyboard: interactive,
      doubleClickZoom: interactive,
      boxZoom: interactive,
      touchZoom: interactive,
      attributionControl: true,
    });

    let providerSwapped = false;

    function addTileLayer(provider) {
      const layer = L.tileLayer(provider.url, {
        subdomains: provider.subdomains,
        maxZoom: provider.maxZoom,
        attribution: `${MAP_ATTRIBUTION} | ${provider.label}`,
      });

      layer.on("tileerror", () => {
        if (providerSwapped) return;

        const nextProvider = nextTileProvider(provider.id);
        if (!nextProvider) return;

        providerSwapped = true;
        map.removeLayer(layer);
        addTileLayer(nextProvider);
      });

      layer.addTo(map);
    }

    addTileLayer(TILE_PROVIDERS[0]);

    if (pickupPoint) {
      L.marker(pickupPoint, {
        icon: pinIcon(PICKUP_COLOR),
        title: pickupLabel,
      })
        .addTo(map)
        .bindTooltip(pickupLabel);
    }

    if (dropoffPoint) {
      L.marker(dropoffPoint, {
        icon: pinIcon(DROPOFF_COLOR),
        title: "Drop-off",
      })
        .addTo(map)
        .bindTooltip("Drop-off");
    }

    let directLine = null;
    let controller = null;

    if (pickupPoint && dropoffPoint) {
      if (variant !== "minimal") {
        directLine = L.polyline([pickupPoint, dropoffPoint], {
          color: PICKUP_COLOR,
          weight: 4,
          opacity: 0.85,
          dashArray: "8 10",
        }).addTo(map);
      }
      map.fitBounds([pickupPoint, dropoffPoint], {
        padding: [36, 36],
        maxZoom: 15,
      });
    } else {
      map.setView(pickupPoint || dropoffPoint, zoom);
    }

    // The driving route is an enhancement: it is fetched only when both pins are
    // known, and any failure leaves the dashed direct line in place.
    if (pickupPoint && dropoffPoint && variant !== "minimal") {
      const url = buildRouteUrl(
        { latitude: pickupPoint[0], longitude: pickupPoint[1] },
        { latitude: dropoffPoint[0], longitude: dropoffPoint[1] },
      );

      if (url) {
        controller = new AbortController();
        let cancelled = false;

        fetch(url, { signal: controller.signal })
          .then((response) => (response.ok ? response.json() : null))
          .then((payload) => {
            if (cancelled) return;

            const route = parseOsrmRoute(payload);
            if (!route) {
              setRouteInfo({ key: routeKey, status: "unavailable" });
              return;
            }

            if (directLine) map.removeLayer(directLine);
            L.polyline(route.points, {
              color: ROUTE_COLOR,
              weight: 5,
              opacity: 0.9,
            }).addTo(map);

            if (
              Number.isFinite(route.distanceMeters) &&
              route.distanceMeters > straightLineMeters(pickupPoint, dropoffPoint)
            ) {
              map.fitBounds(
                L.latLngBounds(route.points),
                { padding: [36, 36], maxZoom: 15 },
              );
            }

            setRouteInfo({
              key: routeKey,
              status: "ready",
              summary: formatRouteSummary(
                route.distanceMeters,
                route.durationSeconds,
              ),
            });
          })
          .catch((error) => {
            if (cancelled || error?.name === "AbortError") return;
            setRouteInfo({ key: routeKey, status: "unavailable" });
          });
      }
    }

    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 0);

    return () => {
      window.clearTimeout(resizeTimer);
      if (controller) controller.abort();
      map.remove();
    };
  }, [
    dropoffLatitude,
    dropoffLongitude,
    interactive,
    pickupLabel,
    pickupLatitude,
    pickupLongitude,
    routeKey,
    scrollWheelZoom,
    variant,
    zoom,
  ]);

  if (!pickup && !dropoff) return null;

  const showSummary = variant !== "minimal" && activeRoute;

  return (
    <div
      className={
        variant === "minimal"
          ? "delivery-map delivery-map--minimal"
          : "delivery-map"
      }
    >
      <div
        className="delivery-map-canvas"
        ref={containerRef}
        role="img"
        aria-label={title || "Delivery route map"}
      ></div>

      {showSummary && activeRoute.status === "ready" && activeRoute.summary && (
        <p className="delivery-route-summary" role="status">
          <i className="bi bi-signpost-2" aria-hidden="true"></i>
          {activeRoute.summary}
        </p>
      )}

      {showSummary && activeRoute.status === "unavailable" && (
        <p className="delivery-route-summary delivery-route-summary--muted" role="status">
          Route unavailable. Showing the direct distance.
        </p>
      )}
    </div>
  );
}
