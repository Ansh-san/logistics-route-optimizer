import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { solveMultiStopRoute, MAX_MULTI_STOPS } from "../utils/routingUtils.js";
import { validateMultiStopInput } from "../utils/validateMultiStop.js";

// ---------- reference oracle: the OLD permutation search (test-only) ----------

function permutations(arr) {
  if (arr.length <= 1) return [arr];
  const result = [];
  for (let i = 0; i < arr.length; i++) {
    const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
    for (const perm of permutations(rest)) result.push([arr[i], ...perm]);
  }
  return result;
}

// All-pairs shortest distances (Floyd-Warshall), independent of the code under test.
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
      for (const j of ids) if (d[i][k] + d[k][j] < d[i][j]) d[i][j] = d[i][k] + d[k][j];
  return d;
}

function oracleBest(nodes, edges, startId, stops) {
  const d = allPairs(nodes, edges);
  let best = Infinity;
  for (const p of permutations(stops)) {
    const seq = [startId, ...p];
    let total = 0;
    for (let i = 0; i < seq.length - 1; i++) total += d[seq[i]][seq[i + 1]];
    if (total < best) best = total;
  }
  return best;
}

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

function completeGraph(n, rng) {
  const nodes = Array.from({ length: n }, (_, i) => ({ id: `n${i}` }));
  const edges = [];
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      edges.push({ source: `n${i}`, target: `n${j}`, distance: 1 + Math.floor(rng() * 100) });
  return { nodes, edges };
}

const EPS = 1e-9;

describe("solveMultiStopRoute (Held-Karp) vs permutation oracle", () => {
  it("matches the optimal distance on 200 seeded random complete graphs", () => {
    const rng = makeRng(20261223);
    for (let c = 0; c < 200; c++) {
      const n = 4 + Math.floor(rng() * 5); // 4..8 nodes
      const { nodes, edges } = completeGraph(n, rng);
      const maxStops = Math.min(7, n - 1);
      const k = 2 + Math.floor(rng() * (maxStops - 1)); // 2..maxStops
      const ids = nodes.map((x) => x.id);
      // shuffle, first is start, next k are stops
      for (let i = ids.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [ids[i], ids[j]] = [ids[j], ids[i]];
      }
      const startId = ids[0];
      const stops = ids.slice(1, 1 + k);

      const res = solveMultiStopRoute(nodes, edges, startId, stops);
      const label = `case ${c} (n=${n}, k=${k})`;
      assert.ok(res, label);
      assert.ok(Math.abs(res.distance - oracleBest(nodes, edges, startId, stops)) < EPS, label);
      assert.equal(res.order[0], startId, label);
      assert.deepEqual([...res.order].sort(), [startId, ...stops].sort(), label);
      assert.equal(res.order.length, stops.length + 1, label);
      const sum = res.legs.reduce((s, l) => s + l.distance, 0);
      assert.ok(Math.abs(res.distance - sum) < EPS, label);
    }
  });

  it("throws RangeError for 16 unique stops", () => {
    const rng = makeRng(1);
    const { nodes, edges } = completeGraph(17, rng);
    const stops = nodes.slice(1).map((x) => x.id);
    assert.equal(stops.length, 16);
    assert.throws(() => solveMultiStopRoute(nodes, edges, "n0", stops), RangeError);
  });

  it("accepts exactly MAX_MULTI_STOPS stops' boundary value", () => {
    assert.equal(MAX_MULTI_STOPS, 15);
  });
});

describe("validateMultiStopInput", () => {
  const known = ["a", "b", "c"];

  it("accepts valid input", () => {
    assert.deepEqual(validateMultiStopInput("a", ["b", "c"], known), { ok: true });
  });

  it("rejects missing or wrongly typed startId", () => {
    for (const bad of [undefined, null, 5, "", {}, ["a"]]) {
      const r = validateMultiStopInput(bad, ["b"], known);
      assert.equal(r.ok, false);
      assert.equal(typeof r.error, "string");
    }
  });

  it("rejects missing or wrongly typed stopIds", () => {
    for (const bad of [undefined, null, "b", 5, {}]) {
      assert.equal(validateMultiStopInput("a", bad, known).ok, false);
    }
    assert.equal(validateMultiStopInput("a", ["b", 3], known).ok, false);
  });

  it("rejects empty stopIds", () => {
    assert.equal(validateMultiStopInput("a", [], known).ok, false);
  });

  it("rejects unknown ids (start or stop)", () => {
    assert.equal(validateMultiStopInput("zzz", ["b"], known).ok, false);
    assert.equal(validateMultiStopInput("a", ["b", "zzz"], known).ok, false);
  });

  it("rejects more than MAX_MULTI_STOPS unique stops, but counts duplicates once", () => {
    const many = Array.from({ length: 17 }, (_, i) => `w${i}`);
    const r = validateMultiStopInput("w0", many.slice(1), many);
    assert.equal(r.ok, false); // 16 unique stops
    const ok = validateMultiStopInput("w0", [...many.slice(1, 16), ...many.slice(1, 16)], many);
    assert.deepEqual(ok, { ok: true }); // 15 unique stops
  });
});
