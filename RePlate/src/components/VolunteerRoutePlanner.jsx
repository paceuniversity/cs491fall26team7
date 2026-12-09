import { useEffect, useRef, useState } from "react";
import { describeStop } from "../domain/routePlan";
import { formatArrivalTime } from "../domain/route";
import {
  clearRoutePlanCache,
  planVolunteerRoute,
} from "../services/routePlanService";
import MapPanel from "./MapPanel";
import MapSurface from "./MapSurface";
import "./VolunteerRoutePlanner.css";

const KIND_LABELS = { pickup: "Pickup", delivery: "Delivery" };

const EMPTY_COPY = "Accept a delivery to see your recommended route.";

function kindLabelOf(stop) {
  return KIND_LABELS[stop?.kind] ?? "Stop";
}

function kindClassOf(stop) {
  return stop?.kind === "delivery" ? "delivery" : "pickup";
}

function distanceLabelOf(totalMeters) {
  const metres = Number.isFinite(totalMeters) ? totalMeters : 0;

  return metres >= 1000 ? `${(metres / 1000).toFixed(1)} km` : `${Math.round(metres)} m`;
}

function minutesLabelOf(totalSeconds) {
  const seconds = Number.isFinite(totalSeconds) ? totalSeconds : 0;
  const minutes = Math.max(1, Math.round(seconds / 60));

  return `${minutes} min`;
}

function unscheduledNote(count) {
  const singular = count === 1;
  const subject = singular ? "1 delivery is" : `${count} deliveries are`;
  const verb = singular ? "is" : "are";

  return `${subject} missing a pin and ${verb} not in the plan.`;
}

function Skeleton() {
  return (
    <div
      className="volunteer-route-skeleton"
      role="status"
      aria-label="Loading route plan"
    >
      <span className="volunteer-route-skeleton-bar volunteer-route-skeleton-bar--eyebrow" />
      <span className="volunteer-route-skeleton-bar volunteer-route-skeleton-bar--title" />
      <span className="volunteer-route-skeleton-bar volunteer-route-skeleton-bar--row" />
      <span className="volunteer-route-skeleton-bar volunteer-route-skeleton-bar--row" />
      <span className="volunteer-route-skeleton-bar volunteer-route-skeleton-bar--row" />
      <span className="volunteer-route-skeleton-block" />
    </div>
  );
}

export default function VolunteerRoutePlanner({
  assignments,
  origin,
  onSelectAssignment,
  refreshKey,
  // The navigation page already has the journey map on screen: there the plan
  // is the ordered list and its numbers, not a second map.
  showMap = true,
}) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ key: null, plan: null });

  const assignmentList = Array.isArray(assignments) ? assignments : [];
  const assignmentIdsKey = assignmentList
    .map((assignment) => assignment?.id)
    .sort()
    .join("|");
  const originKey = `${origin?.latitude},${origin?.longitude}`;
  const planKey = [
    assignmentIdsKey,
    originKey,
    String(refreshKey ?? ""),
    String(attempt),
  ].join("|");

  // The parent hands us a fresh array on every render, so the effect below keys
  // off strings instead. The matching inputs travel through this ref, which is
  // refreshed after every render and therefore already current when the
  // planning effect runs.
  const inputsRef = useRef({ assignments: assignmentList, origin });

  useEffect(() => {
    inputsRef.current = { assignments: assignmentList, origin };
  });

  useEffect(() => {
    let cancelled = false;

    async function loadPlan() {
      const inputs = inputsRef.current;
      let nextPlan;

      try {
        nextPlan = await planVolunteerRoute({
          assignments: inputs.assignments,
          origin: inputs.origin,
        });
      } catch {
        // A failed plan is shown as the empty state: the volunteer still needs a
        // usable card, and the refresh button retries.
        nextPlan = null;
      }

      if (cancelled) return;

      setResult({ key: planKey, plan: nextPlan ?? null });
    }

    loadPlan();

    return () => {
      cancelled = true;
    };
  }, [planKey]);

  const pending = result.key !== planKey;
  const plan = pending ? null : result.plan;

  if (pending && assignmentList.length > 0) {
    return <Skeleton />;
  }

  if (!plan) {
    return <p className="volunteer-route-empty">{EMPTY_COPY}</p>;
  }

  const stops = plan.order ?? [];
  // Arrival times live on the measured stop list; the order itself carries only
  // the routing input, so the rows come from `stops` when it is there.
  const rowStops = Array.isArray(plan.stops) ? plan.stops : stops;
  const unscheduledCount = plan.unscheduled?.length ?? 0;
  const unroutedCount = plan.unroutedLegs ?? 0;
  const drawnLines = Array.isArray(plan.lines) ? plan.lines : [];
  const drawnPoints = drawnLines.reduce((total, line) => total + line.length, 0);
  const summaryParts = [
    `${stops.length} stops`,
    distanceLabelOf(plan.totalMeters),
  ];
  if (plan.complete !== false) summaryParts.push(minutesLabelOf(plan.totalSeconds));

  const mapStops = stops.map((stop, index) => ({
    location: stop.location,
    kind: stop.kind,
    label: describeStop(stop, index),
  }));

  function handleRefresh() {
    clearRoutePlanCache();
    setAttempt((current) => current + 1);
  }

  return (
    <section
      className="volunteer-route"
      aria-label={`Route plan for ${stops.length} ${stops.length === 1 ? "stop" : "stops"}`}
    >
      <p className="volunteer-route-summary">{summaryParts.join(" · ")}</p>
      <ol className="volunteer-route-stops">
        {rowStops.map((stop, index) => (
          <li key={`${stop.assignmentId}-${stop.kind}-${index}`}>
            <button
              type="button"
              className="volunteer-route-stop"
              onClick={() => onSelectAssignment?.(stop.assignmentId)}
            >
              <span className="volunteer-route-number">{index + 1}</span>
              <span
                className={`volunteer-route-kind volunteer-route-kind--${kindClassOf(stop)}`}
              >
                {kindLabelOf(stop)}
              </span>
              <span className="volunteer-route-stop-label">
                {describeStop(stop, index)}
              </span>
              {Number.isFinite(stop.arrivesAt) && (
                <span className="volunteer-route-arrive">
                  Arrive by {formatArrivalTime(stop.arrivesAt, 0)}
                </span>
              )}
            </button>
          </li>
        ))}
      </ol>
      <div className="volunteer-route-notes">
        {plan.complete === false && (
          <p className="volunteer-route-note volunteer-route-note--muted">
            Some legs are estimated — check the map for live routing.
          </p>
        )}
        {unroutedCount > 0 && (
          <p className="volunteer-route-note volunteer-route-note--muted">
            {unroutedCount === 1
              ? "1 leg could not be routed and is not drawn."
              : `${unroutedCount} legs could not be routed and are not drawn.`}
          </p>
        )}
        {unscheduledCount > 0 && (
          <p className="volunteer-route-note">{unscheduledNote(unscheduledCount)}</p>
        )}
      </div>
      <button type="button" className="volunteer-route-refresh" onClick={handleRefresh}>
        Refresh route
      </button>
      {showMap && (
        <div className="volunteer-route-map">
          <MapPanel>
            <MapSurface
              stops={mapStops}
              routeGeometry={drawnLines.length > 0 ? drawnLines : undefined}
              variant="minimal"
              interactive
              scrollWheelZoom={false}
              title="Recommended route map"
            />
          </MapPanel>
        </div>
      )}
      <p className="volunteer-route-diag">
        {drawnPoints > 0
          ? `Route: ${drawnPoints} points · ${distanceLabelOf(plan.drawnMeters)} drawn · Mapbox`
          : "Route: no road line drawn (routing failed)"}
      </p>
    </section>
  );
}
