import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  buildAdjacencyList,
  findShortestPath,
  findKShortestPaths,
  solveMultiStopRoute,
} from "../utils/routingUtils.js";

// ---------- fixtures ----------

// Small hand-made graph:
//   A -1- B -1- C -1- D      A -5- C (longer shortcut)      Z isolated
const smallNodes = ["A", "B", "C", "D", "Z"].map((id) => ({ id }));
const smallEdges = [
  { source: "A", target: "B", distance: 1 },
  { source: "B", target: "C", distance: 1 },
  { source: "A", target: "C", distance: 5 },
  { source: "C", target: "D", distance: 1 },
];

// Copied from server/seed.js (not imported: seed.js connects to MongoDB).
const warehouses = [
  { id: "delhi", name: "Delhi", lat: 28.7041, lng: 77.1025 },
  { id: "mumbai", name: "Mumbai", lat: 19.076, lng: 72.8777 },
  { id: "bengaluru", name: "Bengaluru", lat: 12.9716, lng: 77.5946 },
  { id: "kolkata", name: "Kolkata", lat: 22.5726, lng: 88.3639 },
  { id: "hyderabad", name: "Hyderabad", lat: 17.385, lng: 78.4867 },
  { id: "chennai", name: "Chennai", lat: 13.0827, lng: 80.2707 },
];
const seedEdges = [
  { source: "delhi", target: "mumbai", distance: 1424 },
  { source: "delhi", target: "kolkata", distance: 1472 },
  { source: "delhi", target: "hyderabad", distance: 1553 },
  { source: "mumbai", target: "hyderabad", distance: 711 },
  { source: "mumbai", target: "bengaluru", distance: 984 },
  { source: "hyderabad", target: "bengaluru", distance: 575 },
  { source: "hyderabad", target: "chennai", distance: 626 },
  { source: "hyderabad", target: "kolkata", distance: 1489 },
  { source: "bengaluru", target: "chennai", distance: 346 },
  { source: "chennai", target: "kolkata", distance: 1673 },
];

// ---------- independent helpers ----------

function edgeDistance(edges, a, b) {
  const e = edges.find(
    (x) => (x.source === a && x.target === b) || (x.source === b && x.target === a)
  );
  return e ? e.distance : undefined;
}

function pathLength(edges, path) {
  let total = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const d = edgeDistance(edges, path[i], path[i + 1]);
    assert.notEqual(d, undefined, `no edge ${path[i]}-${path[i + 1]}`);
    total += d;
  }
  return total;
}

// Floyd-Warshall all-pairs shortest distances (independent of the code under test).
function allPairs(nodes, edges) {
  const ids = nodes.map((n) => n.id);
  const d = {};
  for (const a of ids) {
    d[a] = {};
    for (const b of ids) d[a][b] = a === b ? 0 : Infinity;
  }
  for (const { source, target, distance } of edges) {
    if (distance < d[source][target]) {
      d[source][target] = distance;
      d[target][source] = distance;
    }
  }
  for (const k of ids)
    for (const i of ids)
      for (const j of ids)
        if (d[i][k] + d[k][j] < d[i][j]) d[i][j] = d[i][k] + d[k][j];
  return d;
}

function perms(arr) {
  if (arr.length <= 1) return [arr];
  return arr.flatMap((x, i) =>
    perms([...arr.slice(0, i), ...arr.slice(i + 1)]).map((p) => [x, ...p])
  );
}

function bruteForceBest(nodes, edges, startId, stops) {
  const d = allPairs(nodes, edges);
  let best = Infinity;
  for (const p of perms(stops)) {
    const seq = [startId, ...p];
    let total = 0;
    for (let i = 0; i < seq.length - 1; i++) total += d[seq[i]][seq[i + 1]];
    if (total < best) best = total;
  }
  return best;
}

// ---------- tests ----------

describe("buildAdjacencyList", () => {
  it("creates bidirectional entries and ignores edges with unknown nodes", () => {
    const adj = buildAdjacencyList(smallNodes, [
      ...smallEdges,
      { source: "A", target: "nope", distance: 9 },
    ]);
    assert.deepEqual(adj.Z, []);
    assert.ok(adj.A.some((n) => n.node === "B" && n.distance === 1));
    assert.ok(adj.B.some((n) => n.node === "A" && n.distance === 1));
    assert.equal(adj.A.length, 2);
  });
});

describe("findShortestPath", () => {
  it("returns distance 0 for the same node", () => {
    assert.deepEqual(findShortestPath(smallNodes, smallEdges, "A", "A"), {
      path: ["A"],
      distance: 0,
    });
  });

  it("finds the known shortest path on a small graph", () => {
    assert.deepEqual(findShortestPath(smallNodes, smallEdges, "A", "D"), {
      path: ["A", "B", "C", "D"],
      distance: 3,
    });
  });

  it("returns null for disconnected nodes", () => {
    assert.equal(findShortestPath(smallNodes, smallEdges, "A", "Z"), null);
  });

  it("returns null for an unknown node id", () => {
    assert.equal(findShortestPath(smallNodes, smallEdges, "A", "nope"), null);
    assert.equal(findShortestPath(smallNodes, smallEdges, "nope", "A"), null);
  });

  it("treats edges as undirected", () => {
    const forward = findShortestPath(smallNodes, smallEdges, "A", "D");
    const backward = findShortestPath(smallNodes, smallEdges, "D", "A");
    assert.equal(backward.distance, forward.distance);
    assert.deepEqual(backward.path, [...forward.path].reverse());

    const single = [{ source: "A", target: "B", distance: 7 }];
    const nodes = [{ id: "A" }, { id: "B" }];
    assert.equal(findShortestPath(nodes, single, "B", "A").distance, 7);
  });

  it("matches Floyd-Warshall for every pair in the seed dataset", () => {
    const d = allPairs(warehouses, seedEdges);
    for (const a of warehouses) {
      for (const b of warehouses) {
        const r = findShortestPath(warehouses, seedEdges, a.id, b.id);
        assert.equal(r.distance, d[a.id][b.id], `${a.id} -> ${b.id}`);
        assert.equal(pathLength(seedEdges, r.path), r.distance);
      }
    }
  });

  it("seed dataset: Delhi to Chennai goes via Hyderabad (2179)", () => {
    assert.deepEqual(findShortestPath(warehouses, seedEdges, "delhi", "chennai"), {
      path: ["delhi", "hyderabad", "chennai"],
      distance: 2179,
    });
  });
});

describe("findKShortestPaths", () => {
  it("returns two distinct loopless paths sorted ascending", () => {
    const res = findKShortestPaths(smallNodes, smallEdges, "A", "D", 2);
    assert.equal(res.length, 2);
    assert.deepEqual(res[0], { path: ["A", "B", "C", "D"], distance: 3 });
    assert.deepEqual(res[1], { path: ["A", "C", "D"], distance: 6 });
    assert.notDeepEqual(res[0].path, res[1].path);
    assert.ok(res[0].distance <= res[1].distance);
    for (const r of res) {
      assert.equal(new Set(r.path).size, r.path.length, "path must be loopless");
      assert.equal(pathLength(smallEdges, r.path), r.distance);
    }
  });

  it("returns fewer than k paths when fewer exist", () => {
    const line = [
      { source: "A", target: "B", distance: 1 },
      { source: "B", target: "C", distance: 1 },
    ];
    const nodes = [{ id: "A" }, { id: "B" }, { id: "C" }];
    const res = findKShortestPaths(nodes, line, "A", "C", 3);
    assert.equal(res.length, 1);
    assert.deepEqual(res[0].path, ["A", "B", "C"]);
  });

  it("returns an empty array when no path exists", () => {
    assert.deepEqual(findKShortestPaths(smallNodes, smallEdges, "A", "Z", 2), []);
  });

  it("first path equals findShortestPath's result", () => {
    const res = findKShortestPaths(smallNodes, smallEdges, "A", "D", 2);
    assert.deepEqual(res[0], findShortestPath(smallNodes, smallEdges, "A", "D"));

    const seedRes = findKShortestPaths(warehouses, seedEdges, "delhi", "chennai", 2);
    assert.deepEqual(
      seedRes[0],
      findShortestPath(warehouses, seedEdges, "delhi", "chennai")
    );
  });

  it("seed dataset: k=2 gives distinct loopless sorted paths", () => {
    const res = findKShortestPaths(warehouses, seedEdges, "delhi", "chennai", 2);
    assert.equal(res.length, 2);
    assert.notDeepEqual(res[0].path, res[1].path);
    assert.ok(res[0].distance <= res[1].distance);
    for (const r of res) {
      assert.equal(new Set(r.path).size, r.path.length);
      assert.equal(pathLength(seedEdges, r.path), r.distance);
    }
  });
});

describe("solveMultiStopRoute", () => {
  it("order starts at startId and visits every unique stop once", () => {
    const stops = ["mumbai", "hyderabad", "chennai"];
    const res = solveMultiStopRoute(warehouses, seedEdges, "delhi", stops);
    assert.equal(res.order[0], "delhi");
    assert.equal(res.order.length, stops.length + 1);
    assert.deepEqual([...res.order].sort(), ["delhi", ...stops].sort());
  });

  it("total distance equals the sum of leg distances", () => {
    const res = solveMultiStopRoute(warehouses, seedEdges, "delhi", [
      "mumbai",
      "chennai",
      "kolkata",
    ]);
    const sum = res.legs.reduce((s, l) => s + l.distance, 0);
    assert.equal(res.distance, sum);
    assert.equal(res.legs.length, res.order.length - 1);
    res.legs.forEach((leg, i) => {
      assert.equal(leg.from, res.order[i]);
      assert.equal(leg.to, res.order[i + 1]);
      assert.equal(pathLength(seedEdges, leg.path), leg.distance);
    });
    assert.equal(pathLength(seedEdges, res.path), res.distance);
  });

  it("ignores duplicate stops and a stop equal to startId", () => {
    const res = solveMultiStopRoute(warehouses, seedEdges, "delhi", [
      "mumbai",
      "mumbai",
      "delhi",
      "chennai",
      "chennai",
    ]);
    assert.equal(res.order.length, 3);
    assert.equal(res.order[0], "delhi");
    assert.deepEqual([...res.order].sort(), ["chennai", "delhi", "mumbai"]);
  });

  it("returns null if any stop is unreachable", () => {
    assert.equal(solveMultiStopRoute(smallNodes, smallEdges, "A", ["B", "Z"]), null);
  });

  it("returns null when there are no real stops", () => {
    assert.equal(solveMultiStopRoute(smallNodes, smallEdges, "A", []), null);
    assert.equal(solveMultiStopRoute(smallNodes, smallEdges, "A", ["A"]), null);
  });

  it("is optimal on a 4-stop seed-dataset problem (vs brute force)", () => {
    const stops = ["mumbai", "hyderabad", "bengaluru", "chennai"];
    const res = solveMultiStopRoute(warehouses, seedEdges, "delhi", stops);
    assert.equal(res.distance, bruteForceBest(warehouses, seedEdges, "delhi", stops));
  });

  it("is optimal for several other starts/stop sets (vs brute force)", () => {
    const cases = [
      ["chennai", ["delhi", "mumbai", "kolkata", "bengaluru"]],
      ["kolkata", ["mumbai", "bengaluru", "chennai", "hyderabad"]],
      ["bengaluru", ["delhi", "kolkata", "mumbai", "chennai"]],
    ];
    for (const [start, stops] of cases) {
      const res = solveMultiStopRoute(warehouses, seedEdges, start, stops);
      assert.equal(
        res.distance,
        bruteForceBest(warehouses, seedEdges, start, stops),
        `start=${start}`
      );
    }
  });

  it("is optimal on a hand-made 4-stop graph where greedy fails", () => {
    // Star-ish graph where nearest-neighbour is not optimal.
    const nodes = ["S", "a", "b", "c", "d"].map((id) => ({ id }));
    const edges = [
      { source: "S", target: "a", distance: 2 },
      { source: "S", target: "b", distance: 3 },
      { source: "a", target: "c", distance: 10 },
      { source: "b", target: "c", distance: 1 },
      { source: "c", target: "d", distance: 1 },
      { source: "a", target: "d", distance: 9 },
      { source: "b", target: "d", distance: 8 },
    ];
    const stops = ["a", "b", "c", "d"];
    const res = solveMultiStopRoute(nodes, edges, "S", stops);
    assert.equal(res.distance, bruteForceBest(nodes, edges, "S", stops));
  });
});
