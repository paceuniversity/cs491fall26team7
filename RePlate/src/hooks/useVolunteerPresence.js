// The volunteer's shared position for one delivery order, read live from the
// request document. One listener per open card/window, cleaned up on unmount and
// when the order is no longer active; a stale fix is reported as absent so no
// surface can freeze a dot.

import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";
import { readPresence } from "../domain/volunteerPresence";
import useNow from "./useNow";

export default function useVolunteerPresence(request, { enabled = true } = {}) {
  const requestId = typeof request?.id === "string" ? request.id : "";
  const now = useNow();
  // The last snapshot, keyed by the request it belongs to so a different order
  // never shows the previous volunteer's dot.
  const [feed, setFeed] = useState({
    requestId: "",
    location: null,
    volunteerName: "",
  });

  useEffect(() => {
    if (!enabled || !requestId) return undefined;

    const unsubscribe = onSnapshot(
      doc(db, "foodRequests", requestId),
      (snapshot) => {
        const data = snapshot?.data?.() ?? {};

        setFeed({
          requestId,
          location: data.volunteerLocation ?? null,
          volunteerName:
            typeof data.volunteerName === "string" ? data.volunteerName : "",
        });
      },
      // A refused read (the rules may not expose this field) must not break the
      // map: the request snapshot the caller already has stays as the source.
      () => {},
    );

    return () => {
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, [enabled, requestId]);

  const current =
    feed.requestId === requestId
      ? feed
      : {
          location: request?.volunteerLocation ?? null,
          volunteerName:
            typeof request?.volunteerName === "string"
              ? request.volunteerName
              : "",
        };

  const presence = readPresence(current.location, now.getTime());

  return {
    point: presence.stale ? null : presence.point,
    shared: Boolean(presence.point) && !presence.stale,
    stale: presence.stale,
    volunteerName: current.volunteerName,
  };
}
