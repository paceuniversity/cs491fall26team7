import { Component, Fragment, Suspense } from "react";
import "./MapPanel.css";

function LoadingIndicator() {
  return (
    <div className="map-panel-status" role="status" aria-live="polite">
      <i className="bi bi-arrow-repeat map-panel-spinner" aria-hidden="true"></i>
      <p>Loading map…</p>
    </div>
  );
}

class MapErrorBoundary extends Component {
  state = { failed: false, attempt: 0 };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.error("Map panel failed to load:", error);
  }

  handleRetry = () => {
    this.setState((current) => ({
      failed: false,
      attempt: current.attempt + 1,
    }));
  };

  render() {
    if (this.state.failed) {
      return (
        <div className="map-panel-status map-panel-status--error" role="alert">
          <i className="bi bi-exclamation-triangle" aria-hidden="true"></i>
          <p>
            Map unavailable right now. Your saved address is still stored, and
            you can edit it below or try again.
          </p>
          <button
            type="button"
            className="map-panel-retry"
            onClick={this.handleRetry}
          >
            Try again
          </button>
        </div>
      );
    }

    return <Fragment key={this.state.attempt}>{this.props.children}</Fragment>;
  }
}

export default function MapPanel({ children }) {
  return (
    <div className="map-panel">
      <MapErrorBoundary>
        <Suspense fallback={<LoadingIndicator />}>{children}</Suspense>
      </MapErrorBoundary>
    </div>
  );
}
