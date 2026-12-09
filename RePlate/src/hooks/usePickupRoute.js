// The pickup leg: where the recipient is now and the road to the business.
// One position request per open (never a watcher), one route lookup per pair of
// points, and nothing invented when either point is missing.

import { toPoint } from "../domain/geo";
import useOneShotPosition from "./useOneShotPosition";
import useRoadRoute from "./useRoadRoute";

export { POSITION_OPTIONS } from "./useOneShotPosition";

export default function usePickupRoute(destinationInput) {
  const destination = toPoint(destinationInput);
  const { origin, status, retry } = useOneShotPosition();
  const route = useRoadRoute(origin, destination);

  return { destination, origin, status, route, retry };
}
