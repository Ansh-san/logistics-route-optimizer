import { MAX_MULTI_STOPS } from "./routingUtils.js";

/**
 * Validates multi-stop request input before it reaches the solver.
 * @param {unknown} startId
 * @param {unknown} stopIds
 * @param {Iterable<string>} knownIds - ids of all known warehouses
 * @returns {{ok: true} | {ok: false, error: string}}
 */
export function validateMultiStopInput(startId, stopIds, knownIds) {
  if (typeof startId !== "string" || startId === "") {
    return { ok: false, error: "startId is required and must be a non-empty string" };
  }
  if (!Array.isArray(stopIds)) {
    return { ok: false, error: "stopIds is required and must be an array" };
  }
  if (stopIds.length === 0) {
    return { ok: false, error: "stopIds must not be empty" };
  }
  if (!stopIds.every((id) => typeof id === "string" && id !== "")) {
    return { ok: false, error: "stopIds must contain only non-empty strings" };
  }

  const known = new Set(knownIds);
  if (!known.has(startId)) {
    return { ok: false, error: `Unknown warehouse id: ${startId}` };
  }
  const unknownStop = stopIds.find((id) => !known.has(id));
  if (unknownStop !== undefined) {
    return { ok: false, error: `Unknown warehouse id: ${unknownStop}` };
  }

  const uniqueStops = new Set(stopIds);
  uniqueStops.delete(startId);
  if (uniqueStops.size > MAX_MULTI_STOPS) {
    return {
      ok: false,
      error: `Too many stops: ${uniqueStops.size} unique stops requested, the maximum is ${MAX_MULTI_STOPS}`,
    };
  }

  return { ok: true };
}
