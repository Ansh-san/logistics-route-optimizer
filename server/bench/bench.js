// Benchmark for server/utils/routingUtils.js
// Run with: npm run bench   (optionally: node --expose-gc bench/bench.js)
// Prints a markdown report. All figures come from real runs on this machine.

import os from "node:os";
import { performance } from "node:perf_hooks";
import {
  findShortestPath,
  findKShortestPaths,
  solveMultiStopRoute,
} from "../utils/routingUtils.js";

const TIME_LIMIT_MS = 30_000;

// ---------- seeded RNG (mulberry32) ----------
function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- graph generators ----------

// Connected random graph, ~2n edges (average degree about 4).
function randomConnectedGraph(n, seed) {
  const rng = makeRng(seed);
  const nodes = Array.from({ length: n }, (_, i) => ({ id: `n${i}` }));
  const edges = [];
  const seen = new Set();
  const addEdge = (a, b) => {
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (a === b || seen.has(key)) return false;
    seen.add(key);
    edges.push({
      source: `n${a}`,
      target: `n${b}`,
      distance: 1 + Math.floor(rng() * 100),
    });
    return true;
  };
  // random spanning tree guarantees connectivity
  for (let i = 1; i < n; i++) addEdge(i, Math.floor(rng() * i));
  // extra random edges up to 2n total
  const target = 2 * n;
  while (edges.length < target) {
    addEdge(Math.floor(rng() * n), Math.floor(rng() * n));
  }
  return { nodes, edges, rng };
}

function completeGraph(n, seed) {
  const rng = makeRng(seed);
  const nodes = Array.from({ length: n }, (_, i) => ({ id: `c${i}` }));
  const edges = [];
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      edges.push({
        source: `c${i}`,
        target: `c${j}`,
        distance: 1 + Math.floor(rng() * 100),
      });
  return { nodes, edges };
}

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

// ---------- helpers ----------

function median(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}


const fmtMs = (ms) => (ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${ms.toFixed(3)} ms`);
const fmtMB = (b) => `${b < 0 ? "-" : ""}${(Math.abs(b) / 1024 / 1024).toFixed(2)} MB`;

const WARMUPS = 3;
const RUNS = 25;
const FAST_THRESHOLD_MS = 100;

const gcAvailable = typeof global.gc === "function";
function heapNow() {
  if (gcAvailable) global.gc();
  return process.memoryUsage().heapUsed;
}

// 3 warm-up runs (not counted), then `runs` measured runs.
function measure(fn, runs = RUNS, warmups = WARMUPS) {
  for (let i = 0; i < warmups; i++) fn();
  const times = [];
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    fn();
    times.push(performance.now() - t0);
  }
  return times;
}

// ---------- benchmarks ----------

const out = [];
const log = (s = "") => out.push(s);

log("# Benchmark results");
log();
log(`- Node: ${process.version}`);
log(`- OS: ${os.type()} ${os.release()} (${os.platform()} ${os.arch()})`);
log(`- CPU: ${os.cpus()[0].model} (${os.cpus().length} logical cores)`);
log(`- global.gc() called before heap readings: ${gcAvailable ? "yes (--expose-gc)" : "NO (global.gc not available, heap numbers unreliable)"}`);
log(`- Fast rows (first run < ${FAST_THRESHOLD_MS} ms): ${WARMUPS} warm-up runs, then median/min/max of ${RUNS} measured runs. Slower rows: one run.`);
log();

// 1. Dijkstra
log("## 1. findShortestPath (Dijkstra), random connected graphs, avg degree ~4");
log();
log(`Median of ${RUNS} runs after ${WARMUPS} warm-ups; seeded RNG picks the start/end pairs.`);
log();
log("| Nodes | Edges | Median | Min | Max |");
log("|---:|---:|---:|---:|---:|");
const graphs = {};
for (const n of [100, 1000, 10000]) {
  const g = randomConnectedGraph(n, 12345 + n);
  graphs[n] = g;
  let idx = 0;
  const pairs = Array.from({ length: WARMUPS + RUNS }, () => [
    `n${Math.floor(g.rng() * n)}`,
    `n${Math.floor(g.rng() * n)}`,
  ]);
  const times = measure(() => {
    const [a, b] = pairs[idx++];
    findShortestPath(g.nodes, g.edges, a, b);
  });
  log(
    `| ${n} | ${g.edges.length} | ${fmtMs(median(times))} | ${fmtMs(Math.min(...times))} | ${fmtMs(Math.max(...times))} |`
  );
}
log();
log("\\* Each Dijkstra time includes building the adjacency list, because `findShortestPath` rebuilds it on every call.");
log();

// 2. Multi-stop
log("## 2. solveMultiStopRoute (Held-Karp DP)");
log();
log(
  `Rows whose first run is under ${FAST_THRESHOLD_MS} ms report median/min/max of ${RUNS} runs after ${WARMUPS} warm-ups; slower rows are a single run (Min/Max shown as "-"). ` +
    `Heap delta = heapUsed after the first run minus before it, with global.gc() called before each reading (so it is the memory still retained, result held, not the peak). ` +
    `The loop for a dataset stops once a run exceeds ${TIME_LIMIT_MS / 1000} s.`
);
log();
log("| Dataset | Stops | Orderings (n!, not enumerated) | Runs | Median | Min | Max | Heap delta |");
log("|---|---:|---:|---:|---:|---:|---:|---:|");

function factorial(n) {
  return n <= 1 ? 1 : n * factorial(n - 1);
}

function runMultiStop(label, nodes, edges, startId, allStops, counts) {
  for (const k of counts) {
    const stops = allStops.slice(0, k);
    const perms = factorial(k).toLocaleString("en-US");
    let firstMs, heap, res;
    try {
      const before = heapNow();
      const t0 = performance.now();
      res = solveMultiStopRoute(nodes, edges, startId, stops);
      firstMs = performance.now() - t0;
      heap = heapNow() - before;
    } catch (err) {
      log(`| ${label} | ${k} | ${perms} | - | FAILED: ${err.message} | - | - | - |`);
      log();
      log(`Stopped ${label} loop after an error at ${k} stops.`);
      return;
    }
    const nullNote = res ? "" : " (null result)";
    if (firstMs < FAST_THRESHOLD_MS) {
      const times = measure(() => solveMultiStopRoute(nodes, edges, startId, stops));
      log(
        `| ${label} | ${k} | ${perms} | ${RUNS} | ${fmtMs(median(times))}${nullNote} | ${fmtMs(Math.min(...times))} | ${fmtMs(Math.max(...times))} | ${fmtMB(heap)} |`
      );
    } else {
      log(`| ${label} | ${k} | ${perms} | 1 | ${fmtMs(firstMs)}${nullNote} | - | - | ${fmtMB(heap)} |`);
      if (firstMs > TIME_LIMIT_MS) {
        log();
        log(`Stopped ${label} loop: ${k}-stop run took more than ${TIME_LIMIT_MS / 1000} s.`);
        return;
      }
    }
  }
}

runMultiStop(
  "6-warehouse seed dataset",
  warehouses,
  seedEdges,
  "delhi",
  ["mumbai", "bengaluru", "kolkata", "hyderabad", "chennai"],
  [3, 4, 5]
);

const cg = completeGraph(12, 777);
runMultiStop(
  "12-node complete graph",
  cg.nodes,
  cg.edges,
  "c0",
  cg.nodes.slice(1).map((n) => n.id),
  [6, 7, 8, 9, 10]
);

// New rows (Held-Karp era): the 12-node graph holds at most 11 stops, so
// 11 and 12 stops use a 13-node graph, and 15 stops uses a 16-node graph.
const cg13 = completeGraph(13, 777);
runMultiStop(
  "13-node complete graph",
  cg13.nodes,
  cg13.edges,
  "c0",
  cg13.nodes.slice(1).map((n) => n.id),
  [11, 12]
);
const cg16 = completeGraph(16, 777);
runMultiStop(
  "16-node complete graph",
  cg16.nodes,
  cg16.edges,
  "c0",
  cg16.nodes.slice(1).map((n) => n.id),
  [15]
);
log();

// 3. Yen's
log("## 3. findKShortestPaths (k=2), 1,000-node graph");
log();
log(`Median of ${RUNS} runs after ${WARMUPS} warm-ups; seeded RNG picks the start/end pairs.`);
log();
{
  const g = graphs[1000];
  let idx = 0;
  const pairs = Array.from({ length: WARMUPS + RUNS }, () => [
    `n${Math.floor(g.rng() * 1000)}`,
    `n${Math.floor(g.rng() * 1000)}`,
  ]);
  const times = measure(() => {
    const [a, b] = pairs[idx++];
    findKShortestPaths(g.nodes, g.edges, a, b, 2);
  });
  log("| Nodes | Median | Min | Max |");
  log("|---:|---:|---:|---:|");
  log(`| 1000 | ${fmtMs(median(times))} | ${fmtMs(Math.min(...times))} | ${fmtMs(Math.max(...times))} |`);
}
log();

console.log(out.join("\n"));
