import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  MAP_ATTRIBUTION,
  TILE_PROVIDERS,
  getTileProviders,
  nextTileProvider,
} from "../domain/mapTiles";
import "./DeliveryRouteMap.css";

const PICKUP_COLOR = "#17c59c";
const DROPOFF_COLOR = "#0a647d";

function pinIcon(color) {
  return L.divIcon({
    className: "delivery-map-pin",
    html: `<span class="delivery-map-pin-dot" style="background:${color}"></span>`,
    iconSize: [22, 22],
    iconAnchor: [11, 22],
  });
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

  const pickupLatitude = pickup?.latitude ?? null;
  const pickupLongitude = pickup?.longitude ?? null;
  const dropoffLatitude = dropoff?.latitude ?? null;
  const dropoffLongitude = dropoff?.longitude ?? null;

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

    // The volunteer navigation map keeps its historical OSM tiles even when a
    // CARTO key is configured; only the business (minimal) map opts into
    // Positron.
    const tileProviders =
      variant === "navigation"
        ? getTileProviders({ carto: false })
        : TILE_PROVIDERS;

    function addTileLayer(provider) {
      const layer = L.tileLayer(provider.url, {
        subdomains: provider.subdomains,
        maxZoom: provider.maxZoom,
        attribution:
          provider.attribution ?? `${MAP_ATTRIBUTION} | ${provider.label}`,
      });

      // Positron is followed by the OSM-derived providers, so a key that CARTO
      // rejects (or a provider outage) still leaves a usable map on screen.
      layer.on("tileerror", () => {
        if (providerSwapped) return;

        const nextProvider = nextTileProvider(provider.id, tileProviders);
        if (!nextProvider) return;

        providerSwapped = true;
        map.removeLayer(layer);
        addTileLayer(nextProvider);
      });

      layer.addTo(map);
    }

    addTileLayer(tileProviders[0]);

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

    if (pickupPoint && dropoffPoint) {
      if (variant !== "minimal") {
        L.polyline([pickupPoint, dropoffPoint], {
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

    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 0);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
    };
  }, [
    dropoffLatitude,
    dropoffLongitude,
    interactive,
    pickupLabel,
    pickupLatitude,
    pickupLongitude,
    scrollWheelZoom,
    variant,
    zoom,
  ]);

  if (!pickup && !dropoff) return null;

  return (
    <div
      className={
        variant === "minimal"
          ? "delivery-map delivery-map--minimal"
          : "delivery-map"
      }
      role="img"
      aria-label={title || "Delivery route map"}
    >
      <div className="delivery-map-canvas" ref={containerRef}></div>
    </div>
  );
}
