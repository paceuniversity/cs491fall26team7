// The volunteer's driving screen: one active delivery, the route from their
// live position, and the one action that moves it forward. The journey panel
// owns the routing; this page owns the list, the selector, the empty state and
// the screen-level chrome.

import { useEffect, useState } from "react";
import { DELIVERY_STATUS } from "../domain/delivery";
import { journeyTarget } from "../domain/volunteerJourney";
import {
  getAssignedDeliveries,
  updateDeliveryStatus,
} from "../services/deliveryService";
import { auth } from "../firebase";
import useVolunteerLocation from "../hooks/useVolunteerLocation";
import VolunteerJourneyPanel from "../components/VolunteerJourneyPanel";
import NavigateWithCard from "../components/NavigateWithCard";
import VolunteerRoutePlanner from "../components/VolunteerRoutePlanner";
import AccountMenu from "../components/AccountMenu";
import RePlateLogo from "../components/RePlateLogo";
import "./VolunteerNavigationPage.css";

const ACTIVE_STATUSES = [DELIVERY_STATUS.ACCEPTED, DELIVERY_STATUS.PICKED_UP];

function isActive(delivery) {
  return ACTIVE_STATUSES.includes(delivery?.status);
}

function businessNameOf(delivery) {
  return delivery?.businessName || delivery?.business || "";
}

function pickupAddressOf(delivery) {
  return delivery?.pickupAddress || delivery?.pickupArea || "";
}

function dropoffAddressOf(delivery) {
  return delivery?.deliveryAddress || delivery?.deliveryArea || "";
}

function asText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function timeLabel(value) {
  if (!value) return "";
  const date = typeof value.toDate === "function" ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function windowLabel(start, end) {
  const from = timeLabel(start);
  const to = timeLabel(end);
  if (!from && !to) return "";
  if (!to) return from;

  return `${from} to ${to}`;
}

function deliveryNameOf(delivery) {
  return delivery?.foodSummary || "Food delivery";
}

function locationLabel(status) {
  if (status === "active") return "Live position on";
  if (status === "denied") return "Location blocked";
  if (status === "unsupported") return "Location not available";
  if (status === "error") return "Location off";
  return "Waiting for location";
}

// Three visual tones for the pill: on (green), off (amber) and blocked (red).
function locationTone(status) {
  if (status === "active") return "on";
  if (status === "denied") return "blocked";
  return "off";
}

export default function VolunteerNavigationPage({
  profile,
  onNavigate = () => {},
  focusDeliveryId = "",
}) {
  const userId = profile?.uid;
  const role = profile?.role;

  const [deliveries, setDeliveries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [updatingId, setUpdatingId] = useState("");
  const [selectedId, setSelectedId] = useState(focusDeliveryId || "");
  // Bumped whenever the assignments change shape, so the planner replans its
  // multi-stop route against the legs that actually exist now.
  const [refreshCount, setRefreshCount] = useState(0);
  // The panel tells the page when its fullscreen map is open so the page's own
  // header and chips stay out of the dialog's way.
  const [mapExpanded, setMapExpanded] = useState(false);
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);

  // Approval is a delivery-list question, not a navigation one: the tab is
  // always there for a volunteer, and a volunteer who has not been approved yet
  // simply has nothing assigned, so this page shows its empty state rather than
  // a wall that would make the tab look broken.
  useEffect(() => {
    let active = true;

    async function loadDeliveries() {
      if (!userId || role !== "volunteer") {
        if (active) setLoading(false);
        return;
      }

      setLoading(true);
      setError("");
      try {
        const assigned = await getAssignedDeliveries(userId);
        if (active) {
          setDeliveries(Array.isArray(assigned) ? assigned : []);
          setRefreshCount((count) => count + 1);
        }
      } catch {
        if (active) {
          setError(
            "Your active deliveries could not be loaded. Check your connection and try again.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadDeliveries();
    return () => {
      active = false;
    };
  }, [role, userId]);

  const activeDeliveries = deliveries.filter(isActive);

  // One delivery is tracked at a time, and it drives the location hook, so the
  // browser only ever holds one watcher. A delivery that is finished, or an id
  // that is no longer active, falls through to the first remaining one.
  const trackedDelivery =
    activeDeliveries.find((delivery) => delivery.id === selectedId) ??
    activeDeliveries.find((delivery) => delivery.id === focusDeliveryId) ??
    activeDeliveries[0] ??
    null;

  const { position, status: locationStatus, requestLocation } =
    useVolunteerLocation({
      enabled: Boolean(trackedDelivery),
      deliveryId: trackedDelivery?.id ?? "",
      userId,
    });

  const target = trackedDelivery ? journeyTarget(trackedDelivery) : null;
  const stage =
    trackedDelivery?.status === DELIVERY_STATUS.PICKED_UP ? 2 : 1;
  const headline =
    stage === 2 ? "Delivering to the recipient" : "Heading to pickup";
  const destinationName =
    stage === 2
      ? asText(trackedDelivery?.recipientName) || "Recipient"
      : businessNameOf(trackedDelivery) || "the business";
  const destinationLine = [destinationName, target?.address]
    .filter(Boolean)
    .join(" · ");
  const pickupWindow = trackedDelivery
    ? windowLabel(trackedDelivery.pickupWindowStart, trackedDelivery.pickupWindowEnd)
    : "";
  // The hand-off line names the stop the volunteer is actually driving to.
  const navigateLabel = trackedDelivery
    ? stage === 2
      ? `Drop-off: ${
          asText(trackedDelivery.recipientName) ||
          target?.address ||
          "Recipient"
        }`
      : `Pickup: ${
          [businessNameOf(trackedDelivery), target?.address]
            .filter(Boolean)
            .join(" — ") || "the business"
        }`
    : "";

  async function handleAdvance(delivery, nextStatus) {
    if (!delivery || !nextStatus) return;

    setUpdatingId(delivery.id);
    setError("");
    setMessage("");

    try {
      const updated = await updateDeliveryStatus(delivery.id, userId, nextStatus);

      setRefreshCount((count) => count + 1);

      if (nextStatus === DELIVERY_STATUS.DELIVERED) {
        // The card leaves the page, the hook loses its delivery (and with it
        // the watcher), and the next active one, if any, takes over.
        setDeliveries((current) =>
          current.filter((row) => row.id !== delivery.id),
        );
        setSelectedId((current) => (current === delivery.id ? "" : current));
        setMessage(`${deliveryNameOf(delivery)} is now delivered.`);
        return;
      }

      setDeliveries((current) =>
        current.map((row) => (row.id === delivery.id ? updated : row)),
      );
      setMessage(`${deliveryNameOf(delivery)} is now picked up.`);
    } catch (statusError) {
      setError(
        statusError.message ||
          "The delivery status could not be updated. Refresh and try again.",
      );
    } finally {
      setUpdatingId("");
    }
  }

  if (!profile || role !== "volunteer") {
    return (
      <main className="volunteer-navigation">
        <h1>Navigation</h1>
        <p className="navigation-alert" role="alert">
          Sign in with a volunteer account to use navigation.
        </p>
      </main>
    );
  }

  return (
    <main
      className={
        mapExpanded
          ? "volunteer-navigation volunteer-navigation--fullscreen"
          : "volunteer-navigation"
      }
    >
      <div
        className="navigation-topbar"
        aria-hidden={mapExpanded || undefined}
      >
        <RePlateLogo className="replate-logo--header" />

        {profile && (
          <button
            type="button"
            className="navigation-account"
            aria-label="Account menu"
            aria-haspopup="dialog"
            aria-expanded={isAccountMenuOpen}
            onClick={() => setIsAccountMenuOpen(true)}
          >
            <i className="bi bi-person-circle" aria-hidden="true"></i>
          </button>
        )}
      </div>

      {isAccountMenuOpen && profile && (
        <AccountMenu
          user={auth.currentUser}
          profile={profile}
          role="volunteer"
          onClose={() => setIsAccountMenuOpen(false)}
          onNavigate={onNavigate}
        />
      )}

      <header
        className="navigation-hero"
        aria-hidden={mapExpanded || undefined}
      >
        <div className="navigation-hero-copy">
          <p className="navigation-eyebrow">RePlate volunteer</p>
          <h1>Navigation</h1>
          {trackedDelivery ? (
            <>
              <span className={`journey-chip journey-chip--stage-${stage}`}>
                Stage {stage} of 2
              </span>
              <h2 className="navigation-headline">{headline}</h2>
              <p className="navigation-destination">{destinationLine}</p>
            </>
          ) : (
            <p className="navigation-destination">
              Your live route, one delivery at a time.
            </p>
          )}
        </div>
        <span
          className={`navigation-live-pill navigation-live-pill--${locationTone(locationStatus)}`}
        >
          <i className="bi bi-broadcast" aria-hidden="true"></i>
          {locationLabel(locationStatus)}
        </span>
      </header>

      {loading && (
        <div className="navigation-skeleton" role="status" aria-live="polite">
          <span className="navigation-skeleton-chip" aria-hidden="true" />
          <span className="navigation-skeleton-title" aria-hidden="true" />
          <span className="navigation-skeleton-line" aria-hidden="true" />
          <span className="navigation-skeleton-map" aria-hidden="true" />
          <span className="navigation-sr-only">
            Loading your active deliveries…
          </span>
        </div>
      )}

      {error && (
        <p className="navigation-alert" role="alert">
          <i className="bi bi-exclamation-triangle-fill" aria-hidden="true"></i>
          <span>{error}</span>
        </p>
      )}

      {message && (
        <p className="navigation-message" role="status" aria-live="polite">
          <i className="bi bi-check-circle-fill" aria-hidden="true"></i>
          <span>{message}</span>
        </p>
      )}

      {!loading && activeDeliveries.length > 1 && (
        <div
          className="navigation-selector"
          role="group"
          aria-label="Choose a delivery to navigate"
          aria-hidden={mapExpanded || undefined}
        >
          {activeDeliveries.map((delivery) => (
            <button
              key={delivery.id}
              type="button"
              aria-pressed={delivery.id === trackedDelivery?.id}
              onClick={() => setSelectedId(delivery.id)}
            >
              <i className="bi bi-shop" aria-hidden="true"></i>
              {businessNameOf(delivery) || deliveryNameOf(delivery)}
              <span className="navigation-selector-stage">
                {delivery.status === DELIVERY_STATUS.PICKED_UP
                  ? "Drop-off"
                  : "Pickup"}
              </span>
            </button>
          ))}
        </div>
      )}

      {!loading && activeDeliveries.length > 0 && (
        <VolunteerRoutePlanner
          assignments={activeDeliveries}
          origin={position}
          onSelectAssignment={setSelectedId}
          refreshKey={refreshCount}
          showMap={false}
        />
      )}

      {!loading && trackedDelivery && (
        <div className="navigation-stage">
          <VolunteerJourneyPanel
            variant="page"
            delivery={trackedDelivery}
            position={position}
            locationStatus={locationStatus}
            onEnableLocation={requestLocation}
            onAdvance={(nextStatus) =>
              handleAdvance(trackedDelivery, nextStatus)
            }
            busy={updatingId === trackedDelivery.id}
            onExpandMap={setMapExpanded}
            showHeader={false}
          />
        </div>
      )}

      {!loading && trackedDelivery && (
        <NavigateWithCard
          destination={target}
          origin={position}
          label={navigateLabel}
        />
      )}

      {!loading && trackedDelivery && (
        <section className="navigation-details" aria-label="Delivery details">
          <p>
            <span className="navigation-detail-label">Pickup</span>
            <span className="navigation-detail-value">
              {pickupAddressOf(trackedDelivery) || "Not provided"}
            </span>
          </p>
          <p>
            <span className="navigation-detail-label">Drop-off</span>
            <span className="navigation-detail-value">
              {dropoffAddressOf(trackedDelivery) || "Not provided"}
            </span>
          </p>
          {pickupWindow && (
            <p>
              <span className="navigation-detail-label">Pickup window</span>
              <span className="navigation-detail-value">{pickupWindow}</span>
            </p>
          )}
          {timeLabel(trackedDelivery.acceptedAt) && (
            <p>
              <span className="navigation-detail-label">Accepted</span>
              <span className="navigation-detail-value">
                {timeLabel(trackedDelivery.acceptedAt)}
              </span>
            </p>
          )}
          {timeLabel(trackedDelivery.pickedUpAt) && (
            <p>
              <span className="navigation-detail-label">Picked up</span>
              <span className="navigation-detail-value">
                {timeLabel(trackedDelivery.pickedUpAt)}
              </span>
            </p>
          )}
        </section>
      )}

      {!loading && !trackedDelivery && (
        <section
          className="navigation-empty"
          aria-labelledby="navigation-empty-title"
        >
          <span className="navigation-empty-icon" aria-hidden="true">
            <i className="bi bi-signpost-split"></i>
          </span>
          <h2 id="navigation-empty-title">Nothing to navigate right now</h2>
          <p>
            Accept a delivery and it will appear here, with the route to the
            pickup and then to the recipient from wherever you are.
          </p>
          <button
            type="button"
            className="navigation-empty-action"
            onClick={() => onNavigate("volunteer-deliveries")}
          >
            Go to Volunteer Deliveries
          </button>
        </section>
      )}
    </main>
  );
}
