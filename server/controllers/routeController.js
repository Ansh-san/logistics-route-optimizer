import Warehouse from "../models/Warehouse.js";
import Edge from "../models/Edge.js";
import { findShortestPath, solveMultiStopRoute, findKShortestPaths } from "../utils/routingUtils.js";
import { getRoadEdges, sumPathDuration } from "../utils/roadData.js";
import { validateMultiStopInput } from "../utils/validateMultiStop.js";

// Avoid float noise (e.g. 984.3 + 346.1 = 1330.4000000000001) in summed km.
const roundKm = (km) => Math.round(km * 10) / 10;


/**
 * POST /api/routes/shortest
 * Body: { source: string, destination: string }
 * Runs Dijkstra on the DB graph and returns { path, distance }.
 */
export async function shortest(req, res) {
  try {
    const { source, destination } = req.body;

    if (!source || !destination) {
      return res.status(400).json({ error: "source and destination are required" });
    }
    if (source === destination) {
      return res.json({ path: [source], distance: 0 });
    }

    const warehouses = await Warehouse.find().lean();
    const edges = await Edge.find().lean();

    const nodes = warehouses.map(({ _id, __v, ...w }) => w);
    const edgeList = edges.map(({ _id, __v, ...e }) => e);

    const { edges: routingEdges, source: distanceSource } = await getRoadEdges(nodes, edgeList);

    const result = findShortestPath(nodes, routingEdges, source, destination);

    if (!result) {
      return res.status(404).json({ error: "No route found between these warehouses" });
    }

    res.json({
      ...result,
      distance: roundKm(result.distance),
      distanceSource,
      durationMin: sumPathDuration(result.path, routingEdges),
    });
  } catch (err) {
    console.error("shortest route error:", err);
    res.status(500).json({ error: "Failed to compute shortest route" });
  }
}

/**
 * POST /api/routes/multi-stop
 * Body: { startId: string, stopIds: string[] }
 * Solves open-path TSP and returns { order, path, distance, legs }.
 */
export async function multiStop(req, res) {
  try {
    const { startId, stopIds } = req.body;

    if (!startId || !Array.isArray(stopIds) || stopIds.length === 0) {
      return res.status(400).json({ error: "startId and a non-empty stopIds array are required" });
    }

    const warehouses = await Warehouse.find().lean();

    const validation = validateMultiStopInput(
      startId,
      stopIds,
      warehouses.map((w) => w.id)
    );
    if (!validation.ok) {
      return res.status(400).json({ error: validation.error });
    }

    const edges = await Edge.find().lean();

    const nodes = warehouses.map(({ _id, __v, ...w }) => w);
    const edgeList = edges.map(({ _id, __v, ...e }) => e);

    const { edges: routingEdges, source: distanceSource } = await getRoadEdges(nodes, edgeList);

    const result = solveMultiStopRoute(nodes, routingEdges, startId, stopIds);

    if (!result) {
      return res.status(404).json({ error: "No valid route connects all selected stops" });
    }

    res.json({
      ...result,
      distance: roundKm(result.distance),
      legs: result.legs.map((leg) => ({ ...leg, distance: roundKm(leg.distance) })),
      distanceSource,
      durationMin: sumPathDuration(result.path, routingEdges),
    });
  } catch (err) {
    console.error("multi-stop route error:", err);
    res.status(500).json({ error: "Failed to compute multi-stop route" });
  }
}

/**
 * POST /api/routes/compare
 * Body: { source: string, destination: string }
 * Runs Yen's algorithm (k=2) and returns { routes: [{path, distance}] }.
 */
export async function compareRoutes(req, res) {
  try {
    const { source, destination } = req.body;

    if (!source || !destination) {
      return res.status(400).json({ error: "source and destination are required" });
    }
    if (source === destination) {
      return res.json({ routes: [{ path: [source], distance: 0 }] });
    }

    const warehouses = await Warehouse.find().lean();
    const edges = await Edge.find().lean();

    const nodes = warehouses.map(({ _id, __v, ...w }) => w);
    const edgeList = edges.map(({ _id, __v, ...e }) => e);

    const { edges: routingEdges, source: distanceSource } = await getRoadEdges(nodes, edgeList);

    const routes = findKShortestPaths(nodes, routingEdges, source, destination, 2);

    if (!routes || routes.length === 0) {
      return res.status(404).json({ error: "No route found between these warehouses" });
    }

    res.json({
      routes: routes.map((r) => ({
        ...r,
        distance: roundKm(r.distance),
        durationMin: sumPathDuration(r.path, routingEdges),
      })),
      distanceSource,
    });
  } catch (err) {
    console.error("compare routes error:", err);
    res.status(500).json({ error: "Failed to compute comparison routes" });
  }
}

