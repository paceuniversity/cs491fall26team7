import { Component, Suspense, lazy, useState } from "react";
import "./MapSurface.css";

// A rejected import must be retryable: the cached promise is dropped on failure
// so the next attempt really re-requests the module (a transient dev-server
// 404/504 is exactly the case that used to latch the page boundary).
let mapModulePromise = null;

function loadMapModule() {
  if (!mapModulePromise) {
    mapModulePromise = import("./DeliveryRouteMap.jsx").catch((error) => {
      mapModulePromise = null;
      throw error;
    });
  }

  return mapModulePromise;
}

// React caches a rejected lazy type forever, so a retry needs a different lazy
// instance. These three are created once at module scope (never during render);
// a retry simply moves to the next one, then stays put.
const MapAttemptOne = lazy(loadMapModule);
const MapAttemptTwo = lazy(loadMapModule);
const MapAttemptThree = lazy(loadMapModule);

// A module-level component, so the rendered type is static per attempt.
function CurrentMap({ attempt, ...props }) {
  if (attempt === 1) return <MapAttemptTwo {...props} />;
  if (attempt >= 2) return <MapAttemptThree {...props} />;

  return <MapAttemptOne {...props} />;
}

class MapLoadBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    // Visible on purpose: the dev-server 404/504 that caused it is otherwise
    // invisible once the fallback is on screen.
    console.error("Map failed to load:", error);
  }

  render() {
    if (this.state.failed) {
      return (
        <div
          className="map-surface-fallback map-surface-fallback--error"
          role="alert"
        >
          <p>Map unavailable right now.</p>
          <button type="button" onClick={this.props.onRetry}>
            Try again
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

// Lazy map loader with its own retry: the map module (and with it Mapbox GL) only
// downloads when a surface renders one, and a failed download stays recoverable
// here instead of latching the page's error boundary.
export default function MapSurface(props) {
  const [attempt, setAttempt] = useState(0);

  return (
    <MapLoadBoundary key={attempt} onRetry={() => setAttempt((n) => n + 1)}>
      <Suspense
        fallback={
          <div className="map-surface-fallback" role="status">
            Loading map…
          </div>
        }
      >
        <CurrentMap attempt={attempt} {...props} />
      </Suspense>
    </MapLoadBoundary>
  );
}
