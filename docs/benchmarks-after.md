Benchmarked on 2026-12-23, AMD Ryzen 3 3250U (4 logical cores), Windows 10.0.26300, Node v24.18.0 (this is run 1 of 2; npm banner lines omitted).

Labels corrected after the run; all figures unchanged.

Rows where run 2's median differed from run 1 by more than 25% (relative to run 1): 12-node complete graph, 7 stops (median 1.551 ms vs 2.215 ms, +43%). All other rows' medians were within 25%. (Heap deltas were not compared; they are noise-level readings around 0 MB.)

# Benchmark results

- Node: v24.18.0
- OS: Windows_NT 10.0.26300 (win32 x64)
- CPU: AMD Ryzen 3 3250U with Radeon Graphics          (4 logical cores)
- global.gc() called before heap readings: yes (--expose-gc)
- Fast rows (first run < 100 ms): 3 warm-up runs, then median/min/max of 25 measured runs. Slower rows: one run.

## 1. findShortestPath (Dijkstra), random connected graphs, avg degree ~4

Median of 25 runs after 3 warm-ups; seeded RNG picks the start/end pairs.

| Nodes | Edges | Median | Min | Max |
|---:|---:|---:|---:|---:|
| 100 | 200 | 0.231 ms | 0.082 ms | 1.547 ms |
| 1000 | 2000 | 2.075 ms | 0.587 ms | 9.635 ms |
| 10000 | 20000 | 39.769 ms | 12.688 ms | 64.816 ms |

\* Each Dijkstra time includes building the adjacency list, because `findShortestPath` rebuilds it on every call.

## 2. solveMultiStopRoute (Held-Karp DP)

Rows whose first run is under 100 ms report median/min/max of 25 runs after 3 warm-ups; slower rows are a single run (Min/Max shown as "-"). Heap delta = heapUsed after the first run minus before it, with global.gc() called before each reading (so it is the memory still retained, result held, not the peak). The loop for a dataset stops once a run exceeds 30 s.

| Dataset | Stops | Orderings (n!, not enumerated) | Runs | Median | Min | Max | Heap delta |
|---|---:|---:|---:|---:|---:|---:|---:|
| 6-warehouse seed dataset | 3 | 6 | 25 | 0.241 ms | 0.218 ms | 0.395 ms | -0.02 MB |
| 6-warehouse seed dataset | 4 | 24 | 25 | 0.420 ms | 0.380 ms | 1.107 ms | 0.00 MB |
| 6-warehouse seed dataset | 5 | 120 | 25 | 0.495 ms | 0.426 ms | 0.854 ms | 0.00 MB |
| 12-node complete graph | 6 | 720 | 25 | 1.233 ms | 1.072 ms | 2.267 ms | -0.02 MB |
| 12-node complete graph | 7 | 5,040 | 25 | 1.551 ms | 1.429 ms | 2.716 ms | 0.00 MB |
| 12-node complete graph | 8 | 40,320 | 25 | 2.324 ms | 1.814 ms | 8.805 ms | -0.02 MB |
| 12-node complete graph | 9 | 362,880 | 25 | 3.044 ms | 2.276 ms | 8.725 ms | -0.02 MB |
| 12-node complete graph | 10 | 3,628,800 | 25 | 3.560 ms | 3.150 ms | 7.738 ms | -0.02 MB |
| 13-node complete graph | 11 | 39,916,800 | 25 | 7.233 ms | 4.571 ms | 18.162 ms | -0.02 MB |
| 13-node complete graph | 12 | 479,001,600 | 25 | 7.765 ms | 7.163 ms | 11.105 ms | -0.02 MB |
| 16-node complete graph | 15 | 1,307,674,368,000 | 25 | 46.583 ms | 44.350 ms | 54.858 ms | -0.02 MB |

## 3. findKShortestPaths (k=2), 1,000-node graph

Median of 25 runs after 3 warm-ups; seeded RNG picks the start/end pairs.

| Nodes | Median | Min | Max |
|---:|---:|---:|---:|
| 1000 | 15.438 ms | 9.400 ms | 31.626 ms |
