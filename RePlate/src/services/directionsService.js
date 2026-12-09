// Road routes for every map in the app. Mapbox Directions is asked first, from
// the browser, with the public key as the `access_token` query parameter — no
// proxy, no custom headers, so the browser's own Referer is what the key's URL
// restrictions see. If Mapbox refuses the request (a rejected key, a blocked
// origin), dies on the network, or answers with something that is not a route,
// the same pair is asked again through the keyless OSRM demo server, and that
// result is tagged `provider: "osrm"` so the UI can say who drew the line.
//
// Nothing here throws: a missing point, an aborted request, a rejected key or
// a malformed body all resolve to null, so a map can fall back to a straight
// line and a card can say "route unavailable".

import { toPoint } from "../domain/geo";
import { MAPBOX_ACCESS_KEY } from "../domain/mapboxConfig";
import {
  DEFAULT_PROFILE,
  buildDirectionsUrl,
  parseDirectionsRoute,
} from "../domain/mapboxDirections";
import { buildOsrmUrl, parseOsrmRoute } from "../domain/osrmRoute";

const CACHE_TTL_MS = 30 * 1000;
const CACHE_LIMIT = 20;

const PROVIDER_MAPBOX = "mapbox";
const PROVIDER_OSRM = "osrm";

// Identical for both providers: a GET with no custom headers at all. A header
// would make the call preflighted, and the preflight can drop the Referer the
// Mapbox key's URL restrictions check.
const FETCH_OPTIONS = Object.freeze({
  method: "GET",
  mode: "cors",
  credentials: "omit",
  referrerPolicy: "strict-origin-when-cross-origin",
  cache: "no-store",
});

// key -> { value, expires }, keyed by provider as well as by the coordinates:
// an OSRM answer must never shadow a later Mapbox one.
const cache = new Map();
// key -> Promise<outcome>, so identical concurrent calls share one request.
const inFlight = new Map();

export function clearDirectionsCache() {
  cache.clear();
  inFlight.clear();
}

// A missing or obviously non-Mapbox key (anything that is not a `pk.` public
// token) is not worth a guaranteed 401: skip straight to OSRM. Never log it.
export function hasUsableMapboxKey(key = MAPBOX_ACCESS_KEY) {
  return typeof key === "string" && key.trim().startsWith("pk.");
}

function readPoints(points) {
  if (!Array.isArray(points)) return null;

  const readable = points.map((value) => toPoint(value));
  return readable.every(Boolean) ? readable : null;
}

// Five decimal places is about a metre, which is the finest detail a route
// needs, and it keeps the key stable across tiny GPS jitter.
function cacheKey(points, profile, provider) {
  const coordinates = points
    .map((point) => `${point.latitude.toFixed(5)},${point.longitude.toFixed(5)}`)
    .join(";");

  return `${provider}|${profile}|${coordinates}`;
}

function readCache(key) {
  const entry = cache.get(key);
  if (!entry) return null;

  if (entry.expires <= Date.now()) {
    cache.delete(key);
    return null;
  }

  return entry;
}

function remember(key, value) {
  if (cache.size >= CACHE_LIMIT) {
    // Oldest insertion first: routes are cheap to ask for again.
    const oldest = cache.keys().next().value;
    cache.delete(oldest);
  }

  cache.set(key, { value, expires: Date.now() + CACHE_TTL_MS });
}

// One attempt with one provider. The status is kept even when the body is not a
// route, so the fallback decision can name 401/403 as an authentication issue
// rather than a generic failure.
async function requestOnce(url, parse, { fetchImpl, signal }) {
  if (signal?.aborted) return { route: null, status: null, kind: "aborted" };

  try {
    const response = await fetchImpl(url, { ...FETCH_OPTIONS, signal });
    const status = Number.isFinite(response?.status)
      ? Number(response.status)
      : null;

    if (!response?.ok) return { route: null, status, kind: "http" };

    try {
      const route = parse(await response.json());
      if (!route) return { route: null, status, kind: "unparsable" };
      return { route, status, kind: "ok" };
    } catch {
      return { route: null, status, kind: "unparsable" };
    }
  } catch {
    return { route: null, status: null, kind: "network" };
  }
}

function providerUrl(readable, provider, { profile, key }) {
  if (provider === PROVIDER_OSRM) return buildOsrmUrl(readable);
  return buildDirectionsUrl(readable, { profile, key });
}

async function loadForProvider(
  readable,
  provider,
  { signal, fetchImpl, profile, key },
) {
  const url = providerUrl(readable, provider, { profile, key });
  if (!url) return { route: null, status: null, kind: "skipped" };
  if (signal?.aborted) return { route: null, status: null, kind: "aborted" };

  const providerKey = cacheKey(readable, profile, provider);
  const cached = readCache(providerKey);
  if (cached) return { route: cached.value, status: null, kind: "ok" };

  let pending = inFlight.get(providerKey);
  if (!pending) {
    const parse =
      provider === PROVIDER_OSRM ? parseOsrmRoute : parseDirectionsRoute;
    pending = requestOnce(url, parse, { fetchImpl, signal }).then((outcome) =>
      outcome.route
        ? { ...outcome, route: { ...outcome.route, provider } }
        : outcome,
    );
    inFlight.set(providerKey, pending);
    pending
      .then((outcome) => {
        // Only a real route is worth caching; a failure is retried next time.
        if (outcome?.route) remember(providerKey, outcome.route);
      })
      .finally(() => {
        inFlight.delete(providerKey);
      });
  }

  return (
    (await withSignal(pending, signal)) ?? {
      route: null,
      status: null,
      kind: "aborted",
    }
  );
}

// Which failures are worth another provider: a key the site may not use, a
// dead network, or a 200 that carried no usable geometry. A rate limit or a
// bad request (429/422) is not something OSRM would fix, so it stays a failure.
function shouldTryFallback(outcome) {
  if (outcome.route) return false;
  if (outcome.kind === "skipped") return true;
  if (outcome.kind === "network" || outcome.kind === "unparsable") return true;

  return outcome.status === 401 || outcome.status === 403;
}

// A shared in-flight request belongs to whoever started it; another caller's
// abort must only detach that caller, never cancel the request for the rest.
function withSignal(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) return Promise.resolve(null);

  return new Promise((resolve) => {
    const settle = (value) => {
      signal.removeEventListener?.("abort", onAbort);
      resolve(value);
    };
    const onAbort = () => settle(null);

    signal.addEventListener?.("abort", onAbort, { once: true });
    promise.then(settle, () => settle(null));
  });
}

// `onFailure` gets the HTTP status (or null when the request itself died), so a
// caller can explain a rejected key or a rate limit instead of guessing.
export async function fetchJourney(
  points,
  {
    signal,
    fetchImpl = globalThis.fetch,
    profile = DEFAULT_PROFILE,
    key = MAPBOX_ACCESS_KEY,
    onFailure,
  } = {},
) {
  const readable = readPoints(points);
  if (!readable) {
    onFailure?.({ status: null });
    return null;
  }
  if (signal?.aborted) {
    onFailure?.({ status: null });
    return null;
  }

  let outcome = { route: null, status: null, kind: "skipped" };
  if (hasUsableMapboxKey(key)) {
    outcome = await loadForProvider(readable, PROVIDER_MAPBOX, {
      signal,
      fetchImpl,
      profile,
      key,
    });
  }

  if (!outcome.route && shouldTryFallback(outcome) && !signal?.aborted) {
    const fallback = await loadForProvider(readable, PROVIDER_OSRM, {
      signal,
      fetchImpl,
      profile,
      key,
    });

    if (fallback.route) {
      // The status only: never the URL, never the key.
      console.info("Route lookup fell back to OSRM", {
        status: outcome.status ?? null,
      });
      return fallback.route;
    }

    // Explain the failure that actually stopped the last attempt: a skipped
    // Mapbox key says nothing, so the OSRM status is the useful one.
    outcome = {
      route: null,
      status: outcome.status ?? fallback.status ?? null,
      kind: fallback.kind,
    };
  }

  if (outcome.route) return outcome.route;

  onFailure?.({ status: outcome.status ?? null });
  return null;
}

export async function fetchRoute(
  from,
  to,
  { signal, fetchImpl = globalThis.fetch, onFailure } = {},
) {
  const journey = await fetchJourney([from, to], {
    signal,
    fetchImpl,
    profile: DEFAULT_PROFILE,
    onFailure,
  });
  if (!journey) return null;

  return {
    distanceMeters: journey.distanceMeters,
    durationSeconds: journey.durationSeconds,
    points: journey.points,
    legs: journey.legs,
    provider: journey.provider,
  };
}
