import { useEffect, useState } from "react";
import { formatCountdown, getCountdown } from "../domain/listingLifecycle";
import "./CountdownBadge.css";

const URGENT_MS = 60 * 60 * 1000;

function formatAriaLabel(remainingMinutes) {
  const minutesTotal = Math.max(0, Math.round(remainingMinutes));
  const hours = Math.floor(minutesTotal / 60);
  const minutes = minutesTotal % 60;
  const parts = [];

  if (hours > 0) parts.push(`${hours} hour${hours === 1 ? "" : "s"}`);
  if (minutes > 0 || parts.length === 0) {
    parts.push(`${minutes} minute${minutes === 1 ? "" : "s"}`);
  }

  return `Pickup ends in ${parts.join(" ")}`;
}

function useClock(enabled) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!enabled) return undefined;

    const update = () => setNow(new Date());
    const timer = setInterval(update, 30000);
    const handleVisibility = () => {
      if (document.visibilityState !== "hidden") update();
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", update);

    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", update);
    };
  }, [enabled]);

  return now;
}

export default function CountdownBadge({
  listing,
  now,
  compact = true,
  className = "",
}) {
  const isControlled = now !== undefined && now !== null;
  const clockNow = useClock(!isControlled);
  const effectiveNow = isControlled ? now : clockNow;

  const countdown = getCountdown(listing ?? {}, effectiveNow);

  if (countdown.isExpired || !countdown.end || !countdown.isWarning) {
    return null;
  }

  const isUrgent = countdown.remainingMs <= URGENT_MS;
  const classes = [
    "countdown-badge",
    compact ? "countdown-badge--compact" : "",
    isUrgent ? "countdown-badge--urgent" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  const label = formatAriaLabel(countdown.remainingMinutes);

  return (
    <span className={classes} aria-live="off" title={label}>
      <i className="bi bi-clock-history" aria-hidden="true"></i>
      <span aria-hidden="true">{formatCountdown(countdown.remainingMs)} left</span>
      <span className="countdown-badge-sr">{label}</span>
    </span>
  );
}
