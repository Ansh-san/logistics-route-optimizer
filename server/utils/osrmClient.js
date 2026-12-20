// osrmClient.js
// Minimal server-side client for the public OSRM demo API.
// Used only to get road distance and driving time between two warehouses.

const OSRM_BASE_URL = "https://router.project-osrm.org/route/v1/driving";
const TIMEOUT_MS = 8000;

const isPositiveFinite = (n) => typeof n === "number" && Number.isFinite(n) && n > 0;

/**
 * Fetches the driving distance and duration between two points.
 * @param {{lat: number, lng: number}} from
 * @param {{lat: number, lng: number}} to
 * @returns {Promise<{distanceKm: number, durationMin: number}>}
 * @throws {Error} with a clear message on any failure
 */
export async function fetchRoadLeg(from, to) {
  if (!from || !to || ![from.lat, from.lng, to.lat, to.lng].every(Number.isFinite)) {
    throw new Error("OSRM: invalid coordinates");
  }

  const coords = `${from.lng},${from.lat};${to.lng},${to.lat}`;
  const url = `${OSRM_BASE_URL}/${coords}?overview=false`;

  let response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (err) {
    if (err?.name === "TimeoutError" || err?.name === "AbortError") {
      throw new Error(`OSRM: request timed out after ${TIMEOUT_MS} ms`);
    }
    throw new Error(`OSRM: request failed (${err?.message ?? err})`);
  }

  if (!response.ok) {
    throw new Error(`OSRM: HTTP ${response.status}`);
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("OSRM: response was not valid JSON");
  }

  if (data?.code !== "Ok") {
    throw new Error(`OSRM: unexpected response code ${data?.code}`);
  }

  const route = data.routes?.[0];
  if (!route || !isPositiveFinite(route.distance) || !isPositiveFinite(route.duration)) {
    throw new Error("OSRM: route has missing or invalid distance/duration");
  }

  return {
    distanceKm: Math.round(route.distance / 100) / 10, // metres -> km, 1 decimal
    durationMin: Math.round(route.duration / 60),
  };
}
