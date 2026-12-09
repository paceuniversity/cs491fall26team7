// Routing now runs on Mapbox Directions (see directionsService). This module
// keeps the historic `fetchRoute(pickup, dropoff, { signal, fetchImpl })`
// signature so every caller stays unchanged: DeliveryRouteMap, CourierTracking,
// ActiveOrderTracker and routePlanService.

export { fetchRoute } from "./directionsService";
