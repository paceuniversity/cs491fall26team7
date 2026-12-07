import { useEffect, useState } from "react";

// Shared ticking clock: one interval per page, refreshed whenever the tab becomes
// visible or regains focus so stale background tabs catch up immediately.
export default function useNow(intervalMs = 30000) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const update = () => setNow(new Date());
    const timer = setInterval(update, intervalMs);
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
  }, [intervalMs]);

  return now;
}
