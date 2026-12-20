// roadData.js
// Builds the edge list used for routing. Connectivity always comes from the
// database; distances/durations come from OSRM when ALL legs can be fetched,
// otherwise the stored distances are used unchanged (never a mix).

import { fetchRoadLeg } from "./osrmClient.js";

export const SUCCESS_TTL_MS = 24 * 60 * 60 * 1000;
export const FAILURE_TTL_MS = 60 * 1000;

// Default module-level cache: key -> { kind: "ok" | "fail", until, legs?, pending? }
const defaultCache = new Map();

const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

function buildCacheKey(warehouses, edges) {
  const w = warehouses
    .map((x) => `${x.id}@${x.lat},${x.lng}`)
    .sort()
    .join(";");
  const e = edges.map((x) => pairKey(x.source, x.target)).sort().join(";");
  return `${w}#${e}`;
}

const asStatic = (edges) => ({
  edges: edges.map((e) => ({ ...e, durationMin: null })),
  source: "static",
});

function applyLegs(edges, legs) {
  return {
    edges: edges.map((e) => {
      const leg = legs[pairKey(e.source, e.target)];
      return { ...e, distance: leg.distanceKm, durationMin: leg.durationMin };
    }),
    source: "osrm",
  };
}

/**
 * @param {Array<{id: string, lat: number, lng: number}>} warehouses
 * @param {Array<{source: string, target: string, distance: number}>} edges
 * @param {{now?: () => number, legFetcher?: Function, cache?: Map}} [deps]
 * @returns {Promise<{edges: Array, source: "osrm" | "static"}>}
 */
export async function getRoadEdges(
  warehouses,
  edges,
  { now = Date.now, legFetcher = fetchRoadLeg, cache = defaultCache } = {}
) {
  const key = buildCacheKey(warehouses, edges);
  const t = now();
  const entry = cache.get(key);

  if (entry && entry.until > t) {
    if (entry.kind === "ok") return applyLegs(edges, entry.legs);
    if (entry.kind === "fail") return asStatic(edges);
    // kind === "pending": another request is already fetching
    if (entry.kind === "pending") {
      const settled = await entry.promise;
      return settled === null ? asStatic(edges) : applyLegs(edges, settled);
    }
  }

  const byId = Object.fromEntries(warehouses.map((w) => [w.id, w]));

  const promise = (async () => {
    try {
      const results = await Promise.all(
        edges.map((e) => {
          const from = byId[e.source];
          const to = byId[e.target];
          if (!from || !to) throw new Error(`Unknown warehouse on edge ${e.source}-${e.target}`);
          return legFetcher(from, to);
        })
      );
      const legs = {};
      edges.forEach((e, i) => {
        legs[pairKey(e.source, e.target)] = results[i];
      });
      return legs;
    } catch (err) {
      console.warn("Road data unavailable, using stored distances:", err.message);
      return null;
    }
  })();

  cache.set(key, { kind: "pending", until: Infinity, promise });
  const legs = await promise;

  if (legs === null) {
    cache.set(key, { kind: "fail", until: now() + FAILURE_TTL_MS });
    return asStatic(edges);
  }
  cache.set(key, { kind: "ok", until: now() + SUCCESS_TTL_MS, legs });
  return applyLegs(edges, legs);
}

/**
 * Sums durationMin along a path (undirected edge match).
 * Returns null if any edge is missing or has no duration; never guesses.
 */
export function sumPathDuration(path, edges) {
  if (!Array.isArray(path) || path.length === 0) return null;
  let total = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const edge = edges.find(
      (e) => (e.source === a && e.target === b) || (e.source === b && e.target === a)
    );
    if (!edge || !Number.isFinite(edge.durationMin)) return null;
    total += edge.durationMin;
  }
  return total;
}
