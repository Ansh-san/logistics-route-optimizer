// routingUtils.js  (server-side copy)
// Identical algorithms to the frontend version, but WITHOUT the module-level
// reference-equality cache (_cachedNodes / _cachedEdges / _cachedAdjacency)
// which is unsafe in a shared Node process where successive requests may
// supply different edge arrays that happen to share the same object identity.

// ----- adjacency builder -----

export function buildAdjacencyList(nodes, edges) {
  const adjacency = {};
  nodes.forEach((n) => {
    adjacency[n.id] = [];
  });

  edges.forEach(({ source, target, distance }) => {
    if (!adjacency[source] || !adjacency[target]) return;
    adjacency[source].push({ node: target, distance });
    adjacency[target].push({ node: source, distance });
  });

  return adjacency;
}

// ----- min-priority queue (binary heap) -----

class MinPriorityQueue {
  constructor() {
    this._heap = [];
  }
  get size() {
    return this._heap.length;
  }
  enqueue(item, priority) {
    this._heap.push({ item, priority });
    this._bubbleUp(this._heap.length - 1);
  }
  dequeue() {
    const top = this._heap[0];
    const last = this._heap.pop();
    if (this._heap.length > 0) {
      this._heap[0] = last;
      this._bubbleDown(0);
    }
    return top?.item;
  }
  _bubbleUp(idx) {
    while (idx > 0) {
      const parent = Math.floor((idx - 1) / 2);
      if (this._heap[parent].priority <= this._heap[idx].priority) break;
      [this._heap[parent], this._heap[idx]] = [this._heap[idx], this._heap[parent]];
      idx = parent;
    }
  }
  _bubbleDown(idx) {
    const n = this._heap.length;
    while (true) {
      let smallest = idx;
      const left = 2 * idx + 1;
      const right = 2 * idx + 2;
      if (left < n && this._heap[left].priority < this._heap[smallest].priority) smallest = left;
      if (right < n && this._heap[right].priority < this._heap[smallest].priority) smallest = right;
      if (smallest === idx) break;
      [this._heap[smallest], this._heap[idx]] = [this._heap[idx], this._heap[smallest]];
      idx = smallest;
    }
  }
}

// ----- Dijkstra -----

/**
 * Finds the shortest path between two nodes using Dijkstra's algorithm.
 */
export function findShortestPath(nodes, edges, startId, endId) {
  if (startId === endId) return { path: [startId], distance: 0 };

  const adjacency = buildAdjacencyList(nodes, edges);
  if (!adjacency[startId] || !adjacency[endId]) return null;

  const distances = {};
  const previous = {};
  const visited = new Set();

  nodes.forEach((n) => {
    distances[n.id] = Infinity;
  });
  distances[startId] = 0;

  const pq = new MinPriorityQueue();
  pq.enqueue(startId, 0);

  while (pq.size > 0) {
    const current = pq.dequeue();
    if (visited.has(current)) continue;
    visited.add(current);

    if (current === endId) break;

    const neighbors = adjacency[current] || [];
    for (const { node: neighbor, distance } of neighbors) {
      if (visited.has(neighbor)) continue;
      const candidate = distances[current] + distance;
      if (candidate < distances[neighbor]) {
        distances[neighbor] = candidate;
        previous[neighbor] = current;
        pq.enqueue(neighbor, candidate);
      }
    }
  }

  if (distances[endId] === Infinity) return null;

  const path = [];
  let step = endId;
  while (step !== undefined) {
    path.unshift(step);
    step = previous[step];
  }

  return { path, distance: distances[endId] };
}

// ----- multi-stop route optimization (open-path TSP, Held-Karp DP) -----

export const MAX_MULTI_STOPS = 15;

/**
 * Solves an open-path TSP: visit all stopIds starting from startId,
 * minimizing total travel distance. Uses a Held-Karp bitmask DP,
 * O(2^k * k^2) time and O(2^k * k) memory for k unique stops.
 * Throws RangeError if there are more than MAX_MULTI_STOPS unique stops.
 */
export function solveMultiStopRoute(nodes, edges, startId, stopIds) {
  const uniqueStops = [...new Set(stopIds)].filter((id) => id !== startId);
  const k = uniqueStops.length;
  if (k === 0) return null;
  if (k > MAX_MULTI_STOPS) {
    throw new RangeError(
      `Too many stops: ${k} unique stops requested, the maximum is ${MAX_MULTI_STOPS}`
    );
  }

  // Pre-compute shortest path between every relevant pair
  const relevantNodes = [startId, ...uniqueStops];
  const pairCache = {};
  for (const a of relevantNodes) {
    for (const b of relevantNodes) {
      if (a === b) continue;
      const key = `${a}|${b}`;
      if (!pairCache[key]) {
        pairCache[key] = findShortestPath(nodes, edges, a, b);
      }
    }
  }

  const anyUnreachable = Object.values(pairCache).some((r) => r === null);
  if (anyUnreachable) return null;

  // Distance matrices: fromStart[j] = start -> stop j, between[i * k + j] = stop i -> stop j
  const fromStart = new Float64Array(k);
  const between = new Float64Array(k * k);
  for (let i = 0; i < k; i++) {
    fromStart[i] = pairCache[`${startId}|${uniqueStops[i]}`].distance;
    for (let j = 0; j < k; j++) {
      if (i !== j) between[i * k + j] = pairCache[`${uniqueStops[i]}|${uniqueStops[j]}`].distance;
    }
  }

  // dp[mask * k + j] = min distance from start, visiting exactly the stops in mask, ending at j
  const full = (1 << k) - 1;
  const dp = new Float64Array((1 << k) * k).fill(Infinity);
  const parent = new Int8Array((1 << k) * k).fill(-1);

  for (let j = 0; j < k; j++) dp[(1 << j) * k + j] = fromStart[j];

  for (let mask = 1; mask <= full; mask++) {
    for (let j = 0; j < k; j++) {
      if (!(mask & (1 << j))) continue;
      const cur = dp[mask * k + j];
      if (cur === Infinity) continue;
      for (let next = 0; next < k; next++) {
        if (mask & (1 << next)) continue;
        const nextMask = mask | (1 << next);
        const cand = cur + between[j * k + next];
        if (cand < dp[nextMask * k + next]) {
          dp[nextMask * k + next] = cand;
          parent[nextMask * k + next] = j;
        }
      }
    }
  }

  // Open path: best end stop over the full mask
  let last = 0;
  for (let j = 1; j < k; j++) {
    if (dp[full * k + j] < dp[full * k + last]) last = j;
  }

  // Reconstruct order via parent table
  const stopOrder = [];
  let mask = full;
  let j = last;
  while (j !== -1) {
    stopOrder.push(j);
    const p = parent[mask * k + j];
    mask &= ~(1 << j);
    j = p;
  }
  stopOrder.reverse();

  const sequence = [startId, ...stopOrder.map((i) => uniqueStops[i])];
  let total = 0;
  const legs = [];
  for (let i = 0; i < sequence.length - 1; i++) {
    const from = sequence[i];
    const to = sequence[i + 1];
    const leg = pairCache[`${from}|${to}`];
    total += leg.distance;
    legs.push({ from, to, distance: leg.distance, path: leg.path });
  }

  // Flatten legs into one continuous path
  const fullPath = [legs[0].path[0]];
  for (const leg of legs) {
    fullPath.push(...leg.path.slice(1));
  }

  return { order: sequence, path: fullPath, distance: total, legs };
}

// ----- Yen's k-shortest loopless paths -----

/**
 * Yen's algorithm — finds the k shortest loopless paths between two nodes.
 * Builds on the existing findShortestPath (Dijkstra) as its subroutine.
 *
 * @param {Array<{id: string}>} nodes
 * @param {Array<{source: string, target: string, distance: number}>} edges
 * @param {string} startId
 * @param {string} endId
 * @param {number} k - number of paths to find (e.g. 2)
 * @returns {Array<{path: string[], distance: number}>} sorted by distance ascending,
 *          length may be less than k if fewer distinct paths exist
 */
export function findKShortestPaths(nodes, edges, startId, endId, k) {
  const firstPath = findShortestPath(nodes, edges, startId, endId);
  if (!firstPath) return [];

  const A = [firstPath]; // finalized shortest paths, in order
  const B = [];          // candidate paths, sorted by distance when picked

  for (let ki = 1; ki < k; ki++) {
    const prevPath = A[ki - 1].path;

    for (let i = 0; i < prevPath.length - 1; i++) {
      const spurNode = prevPath[i];
      const rootPath = prevPath.slice(0, i + 1);

      // Remove edges that would recreate already-found paths sharing this root
      const edgesToRemove = new Set();
      for (const foundPath of A) {
        if (
          foundPath.path.length > i &&
          JSON.stringify(foundPath.path.slice(0, i + 1)) === JSON.stringify(rootPath)
        ) {
          edgesToRemove.add(`${foundPath.path[i]}|${foundPath.path[i + 1]}`);
        }
      }

      // Remove root path nodes (except spur node) from consideration to keep paths loopless
      const nodesToRemove = new Set(rootPath.slice(0, -1));

      const filteredEdges = edges.filter((e) => {
        const key1 = `${e.source}|${e.target}`;
        const key2 = `${e.target}|${e.source}`;
        if (edgesToRemove.has(key1) || edgesToRemove.has(key2)) return false;
        if (nodesToRemove.has(e.source) || nodesToRemove.has(e.target)) return false;
        return true;
      });

      const spurPathResult = findShortestPath(nodes, filteredEdges, spurNode, endId);
      if (!spurPathResult) continue;

      const rootDistance = rootPath.slice(0, -1).reduce((sum, nodeId, idx) => {
        const nextNode = rootPath[idx + 1];
        const edge = edges.find(
          (e) =>
            (e.source === nodeId && e.target === nextNode) ||
            (e.target === nodeId && e.source === nextNode)
        );
        return sum + (edge ? edge.distance : 0);
      }, 0);

      const totalPath = [...rootPath.slice(0, -1), ...spurPathResult.path];
      const totalDistance = rootDistance + spurPathResult.distance;

      const alreadyExists =
        A.some((p) => JSON.stringify(p.path) === JSON.stringify(totalPath)) ||
        B.some((p) => JSON.stringify(p.path) === JSON.stringify(totalPath));

      if (!alreadyExists) {
        B.push({ path: totalPath, distance: totalDistance });
      }
    }

    if (B.length === 0) break;

    B.sort((a, b) => a.distance - b.distance);
    A.push(B.shift());
  }

  return A;
}
