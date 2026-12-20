import { describe, it, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";

import { fetchRoadLeg } from "../utils/osrmClient.js";
import {
  getRoadEdges,
  sumPathDuration,
  SUCCESS_TTL_MS,
  FAILURE_TTL_MS,
} from "../utils/roadData.js";
import { findShortestPath } from "../utils/routingUtils.js";

// ---------- fixtures ----------

// Copied from server/seed.js (not imported: seed.js connects to MongoDB).
const warehouses = [
  { id: "delhi", name: "Delhi", lat: 28.7041, lng: 77.1025 },
  { id: "mumbai", name: "Mumbai", lat: 19.076, lng: 72.8777 },
  { id: "bengaluru", name: "Bengaluru", lat: 12.9716, lng: 77.5946 },
  { id: "kolkata", name: "Kolkata", lat: 22.5726, lng: 88.3639 },
  { id: "hyderabad", name: "Hyderabad", lat: 17.385, lng: 78.4867 },
  { id: "chennai", name: "Chennai", lat: 13.0827, lng: 80.2707 },
];
const storedEdges = [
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

const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

const okResponse = (distanceM, durationS) => ({
  ok: true,
  status: 200,
  json: async () => ({ code: "Ok", routes: [{ distance: distanceM, duration: durationS }] }),
});

// Turns an OSRM URL back into the warehouse pair it was requested for.
function pairFromUrl(url) {
  const m = String(url).match(/driving\/([-\d.]+),([-\d.]+);([-\d.]+),([-\d.]+)/);
  assert.ok(m, `unexpected URL ${url}`);
  const [, lng1, lat1, lng2, lat2] = m.map(Number);
  const find = (lng, lat) => warehouses.find((w) => w.lng === lng && w.lat === lat).id;
  return pairKey(find(lng1, lat1), find(lng2, lat2));
}

// Mock fetch that answers every leg from a table: pairKey -> { km, min }.
function installTableFetch(table, { failPair = null } = {}) {
  return mock.method(globalThis, "fetch", async (url) => {
    const key = pairFromUrl(url);
    if (key === failPair) return { ok: false, status: 500, json: async () => ({}) };
    const leg = table[key];
    return okResponse(leg.km * 1000, leg.min * 60);
  });
}

// Synthetic table: km = stored distance + offset, min = km / 1.0 (arbitrary).
function tableFromStored(overrides = {}) {
  const table = {};
  for (const e of storedEdges) {
    const key = pairKey(e.source, e.target);
    const km = overrides[key] ?? e.distance;
    table[key] = { km, min: Math.round(km / 2) };
  }
  return table;
}

afterEach(() => mock.restoreAll());

// ---------- osrmClient ----------

describe("fetchRoadLeg", () => {
  const from = { lat: 19.076, lng: 72.8777 };
  const to = { lat: 12.9716, lng: 77.5946 };

  it("returns rounded distance (1 decimal) and duration (whole minutes)", async () => {
    const f = mock.method(globalThis, "fetch", async () => okResponse(123456, 5430));
    const leg = await fetchRoadLeg(from, to);
    assert.deepEqual(leg, { distanceKm: 123.5, durationMin: 91 });
    const [url, opts] = f.mock.calls[0].arguments;
    assert.match(url, /^https:\/\/router\.project-osrm\.org\/route\/v1\/driving\/72\.8777,19\.076;77\.5946,12\.9716\?overview=false$/);
    assert.ok(opts.signal instanceof AbortSignal);
  });

  it("throws on an HTTP error", async () => {
    mock.method(globalThis, "fetch", async () => ({ ok: false, status: 503, json: async () => ({}) }));
    await assert.rejects(() => fetchRoadLeg(from, to), /HTTP 503/);
  });

  it('throws when code is not "Ok"', async () => {
    mock.method(globalThis, "fetch", async () => ({
      ok: true,
      status: 200,
      json: async () => ({ code: "NoRoute", routes: [] }),
    }));
    await assert.rejects(() => fetchRoadLeg(from, to), /NoRoute/);
  });

  it("throws on NaN, missing, zero or negative distance/duration", async () => {
    const bad = [
      { distance: NaN, duration: 100 },
      { duration: 100 },
      { distance: 1000 },
      { distance: 0, duration: 100 },
      { distance: 1000, duration: -5 },
      { distance: "1000", duration: 100 },
    ];
    for (const route of bad) {
      mock.method(globalThis, "fetch", async () => ({
        ok: true,
        status: 200,
        json: async () => ({ code: "Ok", routes: [route] }),
      }));
      await assert.rejects(() => fetchRoadLeg(from, to), /invalid distance\/duration/, JSON.stringify(route));
      mock.restoreAll();
    }
  });

  it("throws a clear error on timeout", async () => {
    mock.method(globalThis, "fetch", async () => {
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    });
    await assert.rejects(() => fetchRoadLeg(from, to), /timed out/);
  });
});

// ---------- getRoadEdges ----------

describe("getRoadEdges", () => {
  let clock;
  let cache;
  const now = () => clock;

  beforeEach(() => {
    clock = 1_000_000;
    cache = new Map();
  });

  it('uses OSRM values and source "osrm" when every leg succeeds', async () => {
    installTableFetch(tableFromStored({ "bengaluru|mumbai": 1000 }));
    const res = await getRoadEdges(warehouses, storedEdges, { now, cache });
    assert.equal(res.source, "osrm");
    assert.equal(res.edges.length, storedEdges.length);
    const mb = res.edges.find((e) => pairKey(e.source, e.target) === "bengaluru|mumbai");
    assert.equal(mb.distance, 1000);
    assert.equal(mb.durationMin, 500);
    for (const e of res.edges) assert.ok(Number.isFinite(e.durationMin));
  });

  it('falls back entirely to stored edges ("static", no mixing) if one leg fails', async () => {
    installTableFetch(tableFromStored({ "bengaluru|mumbai": 1000 }), {
      failPair: "chennai|hyderabad",
    });
    const res = await getRoadEdges(warehouses, storedEdges, { now, cache });
    assert.equal(res.source, "static");
    assert.deepEqual(
      res.edges,
      storedEdges.map((e) => ({ ...e, durationMin: null }))
    );
  });

  it("makes no fetch calls for a second call within 24 hours", async () => {
    const f = installTableFetch(tableFromStored());
    await getRoadEdges(warehouses, storedEdges, { now, cache });
    const callsAfterFirst = f.mock.callCount();
    assert.equal(callsAfterFirst, storedEdges.length);

    clock += SUCCESS_TTL_MS - 1;
    const again = await getRoadEdges(warehouses, storedEdges, { now, cache });
    assert.equal(again.source, "osrm");
    assert.equal(f.mock.callCount(), callsAfterFirst);

    clock += 2; // past 24 h
    await getRoadEdges(warehouses, storedEdges, { now, cache });
    assert.equal(f.mock.callCount(), callsAfterFirst * 2);
  });

  it("caches a failure for 60 seconds, then tries again", async () => {
    const f = installTableFetch(tableFromStored(), { failPair: "chennai|hyderabad" });
    await getRoadEdges(warehouses, storedEdges, { now, cache });
    const callsAfterFirst = f.mock.callCount();
    assert.ok(callsAfterFirst > 0);

    clock += FAILURE_TTL_MS - 1;
    const cached = await getRoadEdges(warehouses, storedEdges, { now, cache });
    assert.equal(cached.source, "static");
    assert.equal(f.mock.callCount(), callsAfterFirst, "no new fetches within 60 s");

    clock += 2; // past 60 s
    await getRoadEdges(warehouses, storedEdges, { now, cache });
    assert.ok(f.mock.callCount() > callsAfterFirst, "new attempt after 60 s");
  });

  it("recovers to osrm once OSRM works again after the failure window", async () => {
    installTableFetch(tableFromStored(), { failPair: "chennai|hyderabad" });
    assert.equal((await getRoadEdges(warehouses, storedEdges, { now, cache })).source, "static");
    mock.restoreAll();
    installTableFetch(tableFromStored());
    clock += FAILURE_TTL_MS + 1;
    assert.equal((await getRoadEdges(warehouses, storedEdges, { now, cache })).source, "osrm");
  });
});

// ---------- sumPathDuration ----------

describe("sumPathDuration", () => {
  const edges = [
    { source: "A", target: "B", distance: 1, durationMin: 10 },
    { source: "B", target: "C", distance: 1, durationMin: 20 },
    { source: "C", target: "D", distance: 1, durationMin: null },
  ];

  it("sums durations in both edge directions", () => {
    assert.equal(sumPathDuration(["A", "B", "C"], edges), 30);
    assert.equal(sumPathDuration(["C", "B", "A"], edges), 30);
  });

  it("returns null when an edge has a null duration", () => {
    assert.equal(sumPathDuration(["B", "C", "D"], edges), null);
  });

  it("returns null for an unknown edge", () => {
    assert.equal(sumPathDuration(["A", "C"], edges), null);
  });
});

// ---------- data source can change the answer ----------

describe("data source changes the chosen route", () => {
  // SYNTHETIC numbers, NOT real OSRM data. This only demonstrates that the
  // distance source can change which route is "shortest"; it makes no claim
  // that real OSRM data does so.
  it("stored data picks Bengaluru, synthetic OSRM-style data picks Hyderabad (Mumbai -> Chennai)", async () => {
    // Stored: via Bengaluru 984+346 = 1330, via Hyderabad 711+626 = 1337.
    const stored = findShortestPath(warehouses, storedEdges, "mumbai", "chennai");
    assert.deepEqual(stored.path, ["mumbai", "bengaluru", "chennai"]);
    assert.equal(stored.distance, 1330);

    // Synthetic OSRM: Mumbai-Bengaluru slightly longer (1000), Hyderabad-Chennai
    // slightly shorter (600): via Bengaluru 1346, via Hyderabad 1311.
    installTableFetch(tableFromStored({ "bengaluru|mumbai": 1000, "chennai|hyderabad": 600 }));
    const road = await getRoadEdges(warehouses, storedEdges, { now: () => 0, cache: new Map() });
    assert.equal(road.source, "osrm");

    const viaOsrm = findShortestPath(warehouses, road.edges, "mumbai", "chennai");
    assert.deepEqual(viaOsrm.path, ["mumbai", "hyderabad", "chennai"]);
    assert.equal(viaOsrm.distance, 1311);

    assert.notDeepEqual(stored.path, viaOsrm.path);
  });
});
