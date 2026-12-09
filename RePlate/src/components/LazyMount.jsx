// Mounts its children only once the wrapper is near the viewport. A long order
// list must not build one Mapbox instance per card, but scrolling must never
// unmount one that is already showing, so "seen" is one way.

import { useEffect, useRef, useState } from "react";

const DEFAULT_ROOT_MARGIN = "300px 0px";

function observerAvailable() {
  return (
    typeof window !== "undefined" &&
    typeof window.IntersectionObserver === "function"
  );
}

export default function LazyMount({
  children,
  rootMargin = DEFAULT_ROOT_MARGIN,
  className = "",
}) {
  const ref = useRef(null);
  // Without an observer (older browsers, jsdom) there is nothing to wait for.
  const [visible, setVisible] = useState(() => !observerAvailable());

  useEffect(() => {
    if (visible || !observerAvailable()) return undefined;

    const node = ref.current;
    if (!node) return undefined;

    const observer = new window.IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;

        setVisible(true);
        observer.disconnect();
      },
      { rootMargin },
    );

    observer.observe(node);

    return () => observer.disconnect();
  }, [rootMargin, visible]);

  return (
    <div ref={ref} className={className || undefined}>
      {visible ? children : null}
    </div>
  );
}
